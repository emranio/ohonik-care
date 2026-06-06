# 15 — AI & Asset Pipeline (incl. Safety Layer)

> Purpose: the definitive build-ready spec for Ohonik Care's **server-side AI generation pipeline**, the **deterministic safety layer** (the product's most important feature), and the **asset/prompt system** that lets imagery & video be batch-generated later.
>
> Reads with: [`./10-architecture-and-repo.md`](./10-architecture-and-repo.md) · [`./11-data-model-and-api.md`](./11-data-model-and-api.md) · [`./16-auth-security-and-privacy.md`](./16-auth-security-and-privacy.md) · [`./17-i18n-and-localization.md`](./17-i18n-and-localization.md) · [`./stage-03-libraries-and-asset-pipeline.md`](./stage-03-libraries-and-asset-pipeline.md) · [`./stage-04-ai-plans-and-safety-layer.md`](./stage-04-ai-plans-and-safety-layer.md) · [`./stage-09-controller-admin.md`](./stage-09-controller-admin.md)

---

## 0. The one rule that governs everything

> **AI PROPOSES. The deterministic SAFETY LAYER DISPOSES.**
> No AI output reaches a user without passing the rules engine. The rules engine is **not AI** — it is plain, testable, expert-defined TypeScript over `safety_rules` rows. Research (`research-data.md` §12) shows raw LLM diet advice runs ~700 kcal low for teens, skews low-carb/high-fat, and can emit crash diets that violate medical guidelines. We engineer *around* that from day one.

Pipeline at a glance:

```
intake answers  ──▶  UserHealthProfile (assembled, validated)
                          │
                          ▼
                  PromptBuilder (versioned templates)
                          │
                          ▼
              OpenAI adapter ── structured JSON output ──▶ DraftPlan (untrusted)
                          │                                      │
                  ai_requests row (logged)                       ▼
                                                    ┌───────────────────────────┐
                                                    │  SAFETY LAYER (rules eng.) │  ← safety_rules (DB, controller-editable)
                                                    │  evaluate → adjust/reject  │
                                                    └───────────────────────────┘
                                                                 │
                          ┌──────────────────────────────────────┼────────────────────────┐
                          ▼                                       ▼                         ▼
                  PASS (adjusted plan)                REGENERATE (stricter prompt)   FALLBACK (safe template)
                          │                                                                 │
                          ▼                                                                 ▼
              safety_evaluations row (ALWAYS persisted)  ──────────────────────────────────┘
                          │
                          ▼
              plans / plan_meals / plan_workouts  (only the safe, final plan is stored as user-visible)
```

Server-only. Per locked decision #6, the **client never calls OpenAI**; all generation runs behind the Bun + Hono API. The provider sits behind a thin adapter so it is swappable.

---

## 1. Module layout (server)

```
/server/src/ai/
  provider/
    types.ts              # AIProvider interface, GenerateOptions, AIResult
    openai.ts             # OpenAIProvider (default, OPENAI_API_KEY)
    mock.ts               # MockProvider (tests + offline dev, deterministic)
    index.ts              # getProvider() factory from env (AI_PROVIDER)
  prompts/
    registry.ts           # PROMPT_TEMPLATES, version pinning, hash
    diet.v3.ts            # diet plan template (system + user builders)
    exercise.v3.ts        # exercise plan template
    intake-assist.v1.ts   # (later) intake follow-up suggestion
    shared.ts             # locale, units, Bangladeshi-food framing, JSON-only guard
  profile/
    assembleHealthProfile.ts   # intake_sessions + tables -> UserHealthProfile
    healthProfile.schema.ts    # Zod (re-exported from @ohonik/types)
  plan/
    generateDietPlan.ts
    generateExercisePlan.ts
    draftPlan.schema.ts        # Zod schema for the LLM's structured output
  safety/
    engine.ts             # evaluatePlan(draft, profile, rules) -> SafetyEvaluation
    rules/                # built-in rule implementations keyed by code
      calories.ts
      macros.ts
      sodium.ts
      diabetes.ts
      ckd.ts
      allergens.ts
      movement.ts
      redflag.ts
    redflags.ts           # condition -> conservative_mode / doctor-confirm mapping
    fallbacks/            # safe templates per goal x condition profile
    summary.ts            # buildShareableDoctorSummary()
  cost/
    cache.ts              # input-hash response cache (plan reuse)
    budget.ts             # per-user / per-day token & spend guards
  assets/
    promptJson.schema.ts  # AssetPrompt Zod schema (stored on assets.prompt)
    placeholder.ts        # server-side placeholder metadata helpers
    jobs.ts               # asset_generation_jobs orchestration (later)
```

Canonical Zod schemas (`UserHealthProfile`, `DraftPlan`, `AssetPrompt`, `SafetyEvaluation`) live in [`@ohonik/types`](./11-data-model-and-api.md) so frontends and the controller share them. The server imports, never re-defines.

---

## 2. The provider adapter (swappable, OpenAI default)

### 2.1 Interface

```ts
// /server/src/ai/provider/types.ts
export interface GenerateJSONOptions<T> {
  systemPrompt: string;
  userPrompt: string;
  schema: ZodSchema<T>;          // enforced via OpenAI Structured Outputs (json_schema)
  schemaName: string;            // e.g. "DietPlanDraft"
  model: string;                 // pinned per call site, never hard-coded inline
  temperature?: number;          // default 0.2 (low → determinism, see §4)
  maxOutputTokens?: number;
  seed?: number;                 // passed through when provider supports it
  promptVersion: string;         // e.g. "diet.v3" — logged, never blank
  idempotencyKey?: string;       // dedupe identical generations
  timeoutMs?: number;            // default 30_000
}

export interface AIResult<T> {
  data: T;                       // already schema-parsed
  raw: unknown;                  // raw provider payload (logged, not user-facing)
  usage: { inputTokens: number; outputTokens: number; totalTokens: number };
  model: string;
  provider: "openai" | "mock";
  latencyMs: number;
  finishReason: string;
  requestId: string;             // ai_requests.id
}

export interface AIProvider {
  readonly name: "openai" | "mock";
  generateJSON<T>(opts: GenerateJSONOptions<T>): Promise<AIResult<T>>;
  // Image/video generation is NOT exposed here in v1; assets are placeholders
  // until the later batch pipeline (§9). Adding generateImage() later is additive.
}
```

### 2.2 OpenAI implementation notes

- Uses **OpenAI Structured Outputs** (`response_format: { type: "json_schema", json_schema: { name, schema, strict: true } }`). We convert the Zod schema to JSON Schema (`zod-to-json-schema`) at module load and memoize. `strict: true` guarantees a parseable object — but we **still re-parse with Zod** server-side (defense in depth: a valid-shaped plan can still be *unsafe*; that's the safety layer's job, but shape integrity is the adapter's).
- Model is **pinned via env**, never literal in business code: `OPENAI_MODEL_PLANS`, `OPENAI_MODEL_INTAKE`. Pinning a dated model snapshot is required for reproducibility of `ai_requests`.
- API key only from `OPENAI_API_KEY` (server env; see [`16-auth-security-and-privacy.md`](./16-auth-security-and-privacy.md) for secret handling). No key ever shipped to a frontend or the `@ohonik/api-client`.
- On transport/5xx/timeout → retry policy in §4.4. On schema-parse failure after retries → treated as a generation failure → **safe-template fallback** (§7), never a thrown error to the user.

### 2.3 Mock provider

`MockProvider` returns a deterministic `DraftPlan` keyed off a hash of the prompt. Used by `bun test` and offline dev (set `AI_PROVIDER=mock`). It deliberately can be configured to emit *unsafe* drafts (e.g. 900 kcal crash diet, prawn in an allergic user's plan) so safety-layer tests have real violations to catch.

---

## 3. Assembling the `UserHealthProfile`

The LLM never sees raw `intake_sessions.answers`. We assemble a **typed, normalized, de-jargoned** `UserHealthProfile` from the canonical tables, then build the prompt from that. This is the contract between intake and AI.

### 3.1 Sources (canonical tables — see [`11-data-model-and-api.md`](./11-data-model-and-api.md))

`profiles` · `goals` · `user_health_conditions` (+ `health_conditions` catalog) · `user_medications` · `user_allergies` · `food_preferences` · `lifestyle` · `home_setup` · `consents`.

### 3.2 Shape (`@ohonik/types`)

```ts
export const UserHealthProfile = z.object({
  // de-identified: NO name, NO phone, NO user_id passed to the model
  ref: z.string(),                       // opaque hash for log correlation only
  demographics: z.object({
    ageYears: z.number().int(),
    sex: z.enum(["male", "female"]),
    isMinor: z.boolean(),                // derived: ageYears < 18
    heightCm: z.number(),
    weightKg: z.number(),
    bmi: z.number(),                     // server-computed, not asked of LLM
  }),
  goal: z.object({
    type: z.enum(["lose_weight","build_muscle","get_stronger","tone_area","improve_stamina","manage_condition","feel_better"]),
    targetValue: z.number().nullable(),
    timelineWeeks: z.number().int().nullable(),
    safePaceNote: z.string(),            // server-derived safe pace (§5.2), given TO the model as a constraint
    area: z.string().nullable(),         // for tone_area
    currentStage: z.enum(["foundation","build","sustain"]),
  }),
  conditions: z.array(z.object({
    code: z.string(),                    // canonical condition code, see §6.2
    severity: z.enum(["mild","moderate","severe","unknown"]).optional(),
    notes: z.string().optional(),        // e.g. CKD stage, BP control status
  })),
  medications: z.array(z.object({ code: z.string(), name: z.string() })),
  allergies: z.array(z.string()),        // canonical allergen codes — HARD exclusions
  food: z.object({
    diet: z.enum(["veg","nonveg"]),
    halalOnly: z.boolean(),
    loves: z.array(z.string()),
    dislikes: z.array(z.string()),
    mealsPerDay: z.number().int(),
    fasting: z.enum(["none","ramadan","intermittent"]).optional(),
    budgetTier: z.enum(["low","medium","high"]),
    whoCooks: z.string().optional(),
  }),
  lifestyle: z.object({
    activityLevel: z.enum(["sedentary","light","moderate","active"]),
    sleepHours: z.number(),
    workPattern: z.string(),
    stress: z.enum(["low","medium","high"]).optional(),
  }),
  home: z.object({
    spaceTier: z.enum(["tight","small","ample"]),
    objects: z.array(z.string()),        // chair, water_bottles, towel, stairs, rice_bag, wall
    privacyPreference: z.enum(["private","flexible"]),
    intensityComfort: z.enum(["gentle","moderate","challenging"]),
    preferredTime: z.string().optional(),
  }),
  // computed flags the safety layer also reads (single source of truth)
  derived: z.object({
    bmr: z.number(),                     // Mifflin-St Jeor
    tdee: z.number(),                    // bmr * activity factor
    redFlags: z.array(z.string()),       // §6.3 codes present
    conservativeMode: z.boolean(),
  }),
});
export type UserHealthProfile = z.infer<typeof UserHealthProfile>;
```

### 3.3 Assembly rules

- **De-identify**: name, phone, exact DOB never reach the model. `ref` is a non-reversible hash for log correlation.
- **Compute, don't ask**: BMI, BMR (Mifflin-St Jeor), TDEE, `isMinor`, `redFlags`, `conservativeMode` are computed server-side and embedded. The LLM is *told* the safe pace and minimum calories — it does not invent them.
- **Validate before generation**: `UserHealthProfile.parse(...)` must pass; on failure the intake is incomplete → `409 intake_incomplete`, no generation attempt.

---

## 4. Plan generation calls

### 4.1 Templates & versioning

Every prompt is a versioned template in `prompts/`. The version string (e.g. `diet.v3`) is:

- pinned at the call site (no floating "latest"),
- logged on every `ai_requests` row (`prompt_version`),
- part of the **cache key** (§8) so changing a template invalidates cached plans.

```ts
// prompts/registry.ts
export const PROMPT_TEMPLATES = {
  "diet.v3":     { build: buildDietPrompt,     model: env.OPENAI_MODEL_PLANS },
  "exercise.v3": { build: buildExercisePrompt, model: env.OPENAI_MODEL_PLANS },
} as const;
export type PromptVersion = keyof typeof PROMPT_TEMPLATES;
// hash() of the rendered system+user prompt is stored for audit + cache.
```

Each template exports a **system prompt** (role, locale framing, the *hard constraints we already computed*, JSON-only contract) and a **user-prompt builder** that serializes the `UserHealthProfile` plus the catalogs the model may choose from.

System-prompt invariants (always present, see §8 caching):
- "You are a Bangladeshi diet/fitness planner. Use ONLY familiar Bangladeshi foods / home & no-equipment movements."
- "You MUST respect these hard constraints: min calories `{X}`, macro ranges `{...}`, EXCLUDED allergens `{...}`, excluded movements `{...}` — these are non-negotiable." (Pre-feeding constraints reduces violations and regeneration cost.)
- "Output ONLY valid JSON matching the provided schema. No prose."

> Important: feeding constraints in the prompt is an **optimization**, not the guarantee. The deterministic safety layer (§5–§7) is the guarantee. The model is untrusted regardless of what we told it.

### 4.2 The `DraftPlan` structured output

```ts
// plan/draftPlan.schema.ts — what the LLM must return (untrusted)
export const DietPlanDraft = z.object({
  type: z.literal("diet"),
  rationale: z.string(),                 // short, user-facing once safety-approved
  dailyCaloriesTarget: z.number(),
  macros: z.object({ proteinG: z.number(), carbsG: z.number(), fatG: z.number() }),
  days: z.array(z.object({
    dayIndex: z.number().int(),
    meals: z.array(z.object({
      slot: z.enum(["breakfast","lunch","dinner","snack"]),
      foodItems: z.array(z.object({
        foodLibraryRef: z.string().nullable(),  // prefer a food_library id
        nameEn: z.string(), nameBn: z.string().optional(),
        servingDesc: z.string(),                 // "1 cup cooked rice (~200 cal)"
        calories: z.number(), proteinG: z.number(), carbsG: z.number(), fatG: z.number(),
        sodiumMg: z.number().optional(), potassiumMg: z.number().optional(),
        allergens: z.array(z.string()),
      })),
      slotCalories: z.number(),
      budgetTier: z.enum(["low","medium","high"]),
      swaps: z.array(z.string()),               // eating-out / cheaper alternatives
    })),
  })),
});

export const ExercisePlanDraft = z.object({
  type: z.literal("exercise"),
  rationale: z.string(),
  intensity: z.enum(["gentle","moderate","challenging"]),
  days: z.array(z.object({
    dayIndex: z.number().int(),
    isRestDay: z.boolean(),
    warmup: z.array(z.string()),
    blocks: z.array(z.object({
      exerciseLibraryRef: z.string().nullable(), // prefer an exercise_library id
      movement: z.string(),
      sets: z.number().int().nullable(),
      reps: z.number().int().nullable(),
      durationSec: z.number().int().nullable(),
      restSec: z.number().int(),
      equipment: z.array(z.string()),            // everyday objects only
    })),
    cooldown: z.array(z.string()),
  })),
});
```

The model is told to **prefer referencing `food_library` / `exercise_library` ids** so the safety layer can use catalog-attached nutrition and `contraindications` rather than trusting model-supplied numbers. Items it invents are flagged `foodLibraryRef: null` and get stricter scrutiny.

### 4.3 Endpoint signatures

These are the server-internal generation triggers (full API surface in [`11-data-model-and-api.md`](./11-data-model-and-api.md)). All require auth; generation requires network (it is one of the few non-offline operations per locked decision #5).

| Method · Path | Req body | Response |
|---|---|---|
| `POST /v1/plans/generate` | `{ type: "diet" \| "exercise", stage?, regenerateOf?: planId }` | `202 { jobId }` (async) → poll, or `200 { plan, safetyEvaluation }` if sync-fast |
| `GET /v1/plans/:id` | – | `{ plan, meals?, workouts?, safetyEvaluation }` |
| `GET /v1/plans/:id/safety` | – | `safety_evaluations` row (for the "why is my plan like this" UI + doctor summary) |
| `GET /v1/plans/:id/doctor-summary` | `?lang=en\|bn` | `{ summary: SharableDoctorSummary }` (red-flag users) |
| `POST /ai/intake-assist` *(later)* | `{ sessionId, step }` | `{ suggestedFollowUps: [...] }` |

`POST /v1/plans/generate` runs the full pipeline: assemble profile → cache check (§8) → generate → safety-evaluate → persist `plans` (+ `plan_meals`/`plan_workouts`) **only if final-safe** → always persist `safety_evaluations` + `ai_requests`.

### 4.4 Determinism, retries, failure ladder

- **Temperature 0.2**, `seed` passed when supported → stable-ish outputs for the same profile, so a re-generation is mostly reproducible and cache hits are meaningful.
- **Retry transport errors**: up to 2 retries, exponential backoff (250ms, 1s), jitter, on network/5xx/timeout only. Never retry a 4xx (bad request → bug, surface to logs).
- **Schema-parse failure**: one re-ask with an appended "your last output was invalid JSON for schema X; return only valid JSON" note. If it fails again → fallback template.
- **Hard timeout** 30s per call; total pipeline budget 75s. Exceed → fallback template + `safety_evaluations.conservative_mode = true` annotation noting "generated from safe template".

### 4.5 `ai_requests` logging (always)

Every provider call writes one row **before returning to the caller** (success or failure):

```sql
ai_requests (
  id            uuid pk,
  user_ref      text,          -- de-identified hash, not user_id (privacy)
  provider      text,          -- 'openai' | 'mock'
  model         text,          -- pinned snapshot id
  prompt_version text,         -- 'diet.v3'
  input_hash    text,          -- sha256(systemPrompt + userPrompt + model) → cache key
  raw_output    jsonb,         -- raw provider payload (retention-capped, see 16)
  input_tokens  int, output_tokens int, total_tokens int,
  latency_ms    int,
  status        text,          -- 'ok' | 'retry' | 'schema_fail' | 'timeout' | 'error'
  cost_usd      numeric(10,5), -- computed from token usage × model rate
  created_at    timestamptz
)
```

Used for cost dashboards (controller), debugging, and reproducibility. Raw output is sensitive (derives from health data) → retention + access scoping per [`16`](./16-auth-security-and-privacy.md).

---

## 5. The Safety Layer — deterministic rules engine

> This is the most important part of the system. It is **plain TypeScript over `safety_rules` rows** — no AI, fully unit-testable, deterministic.

### 5.1 Contract

```ts
// safety/engine.ts
export function evaluatePlan(
  draft: DietPlanDraft | ExercisePlanDraft,
  profile: UserHealthProfile,
  rules: SafetyRule[],          // active rows from safety_rules, scoped to profile
): SafetyEvaluation;

export const SafetyEvaluation = z.object({
  planType: z.enum(["diet","exercise"]),
  passed: z.boolean(),
  conservativeMode: z.boolean(),
  requiresDoctorConfirm: z.boolean(),
  // per-rule outcomes (the "passed jsonb" audit)
  results: z.array(z.object({
    code: z.string(),               // safety_rules.code
    ruleType: z.string(),
    severity: z.enum(["info","warn","adjust","block"]),
    status: z.enum(["pass","adjusted","violation"]),
    message: z.string(),            // human-readable, localizable key
    detail: z.record(z.any()).optional(),
  })),
  violations: z.array(z.any()),     // subset where status='violation' & severity='block'
  adjustments: z.array(z.object({   // what the engine changed and why
    path: z.string(),               // e.g. "days[0].meals[2].foodItems[1]"
    action: z.enum(["remove","replace","clamp","add"]),
    before: z.any(), after: z.any(),
    reason: z.string(),
  })),
  outcome: z.enum(["pass","pass_adjusted","regenerate","fallback","blocked"]),
  adjustedDraft: z.any().optional(), // the safe plan, when outcome is pass*/
});
```

The engine **mutates a copy** of the draft (never the original), recording each change as an `adjustment`. If after all adjustments any `severity:"block"` violation remains unfixable → `outcome: "regenerate"` (try stricter prompt) → if regeneration also fails → `outcome: "fallback"` (safe template).

### 5.2 `safety_rules` schema (controller-editable)

```sql
safety_rules (
  id             uuid pk,
  code           text unique,        -- e.g. 'MIN_CALORIES', 'HARD_ALLERGEN', 'LOW_SODIUM_HTN'
  rule_type      text,               -- see §5.3 rule taxonomy
  condition_scope jsonb,             -- which profiles it applies to (codes/age/sex/goal), null = all
  params         jsonb,              -- thresholds & options (e.g. {"floorKcalFemale":1200})
  severity       text,               -- 'info' | 'warn' | 'adjust' | 'block'
  active         boolean default true,
  version        int default 1,
  notes          text,               -- clinical rationale (shown in controller)
  updated_by     uuid, updated_at timestamptz
)
```

- **Editable in the controller** ([`stage-09-controller-admin.md`](./stage-09-controller-admin.md)) by an admin/clinical reviewer. Edits write `audit_log` and bump `version`. A rule change does **not** retro-edit existing plans, but the next `generate`/`regenerate` uses the new rules; the controller offers a "re-evaluate active plans" batch.
- Each `rule_type` maps to a built-in implementation in `safety/rules/`. `params` parameterizes it. Admins tune thresholds & scope; they do not write code. (New rule *types* require an engineering release — flag any added type per Writing Rules.)
- Rule scoping is **fail-safe**: if `condition_scope` matching is ambiguous, the rule applies (better a false-positive caution than a missed risk).

### 5.3 Rule-type taxonomy (built-ins, v1)

| `rule_type` | Severity | What it enforces | Key `params` |
|---|---|---|---|
| `min_calories` | block | Diet daily total ≥ a safe floor (never a crash diet) | `floorKcalFemale`, `floorKcalMale`, `pregnancyAddKcal` |
| `calorie_deficit_cap` | adjust | Deficit vs TDEE ≤ safe max (caps aggressive loss) | `maxDeficitPct`, `maxDeficitKcal` |
| `macro_range` | adjust | Per-macro % within sane band (fixes low-carb/high-fat skew) | `carbsPctMin/Max`, `proteinPctMin/Max`, `fatPctMin/Max` |
| `sodium_cap` | adjust | Daily sodium ≤ cap for hypertension | `maxSodiumMg` |
| `carb_control` | adjust | Steady carbs, limit high-GI/sugar spikes (diabetes/pre-diabetic) | `maxAddedSugarG`, `evenCarbDistribution`, `giCeiling` |
| `protein_mineral_balance` | adjust/block | Controlled protein & potassium/phosphorus for CKD | `maxProteinGPerKg`, `maxPotassiumMg`, `maxPhosphorusMg` |
| `hard_allergen` | block | **Zero** allergen items in plan (never adjust-around — remove + replace) | (reads `profile.allergies`) |
| `disliked_food` | adjust | Remove/replace disliked items (UX, not safety) | – |
| `movement_contraindication` | block | Exclude movements whose `contraindications` intersect conditions | (reads `exercise_library.contraindications`) |
| `intensity_cap` | adjust | Cap workout intensity/impact for at-risk users | `maxIntensity`, `noHighImpact`, `noBreathHold` |
| `pregnancy_safe` | block | Pregnancy: no weight-loss target, only pregnancy-safe movements, +nutrition | `forbidDeficit`, `safeMovementTagsOnly` |
| `minor_safeguard` | block/adjust | Under-18: growth-supporting, no deficit, conservative | – |
| `red_flag_doctor_confirm` | warn | Sets `requiresDoctorConfirm` + conservative_mode (does not block) | (reads `profile.derived.redFlags`) |

### 5.4 Evaluation order (deterministic, fixed)

Order matters because earlier stages constrain later ones. The engine runs phases in this exact sequence:

```
1. RED-FLAG GATE          → set conservativeMode / requiresDoctorConfirm (red_flag_doctor_confirm, pregnancy_safe, minor_safeguard).
                            In conservative mode, all 'adjust' caps tighten to their conservative params.
2. HARD EXCLUSIONS        → hard_allergen, movement_contraindication. REMOVE offending items; mark slots/blocks needing refill.
3. CONDITION LIMITS       → sodium_cap, carb_control, protein_mineral_balance, intensity_cap. CLAMP/REPLACE.
4. ENERGY & MACROS        → min_calories, calorie_deficit_cap, macro_range. CLAMP totals; re-balance after removals in step 2.
5. REFILL & RECONCILE     → fill removed slots/blocks from safe catalog items (food_library/exercise_library) respecting all above;
                            recompute daily totals; ensure no step-2/3 reintroduction.
6. FINAL VERDICT          → any remaining severity:'block' violation ⇒ outcome 'regenerate' (≤1 retry) then 'fallback'.
                            else outcome 'pass' (no changes) or 'pass_adjusted'.
```

Refill (step 5) draws from the same catalogs the model was offered, filtered by the *already-passed* constraints, so a removed prawn dish is replaced by, say, a safe fish/dal dish that keeps calories & macros in band. This is deterministic catalog selection, not a second AI call.

### 5.5 Regenerate-stricter loop

When step 6 yields `regenerate`, the pipeline re-calls the provider once with an **augmented system prompt**: the original constraints PLUS an explicit list of the specific violations from this attempt ("the previous plan included prawn (allergen) and exceeded the sodium cap of 1500mg — do not repeat"). Temperature unchanged. The new draft re-enters `evaluatePlan`. Max **1** regenerate to bound cost & latency; failure → fallback.

### 5.6 Safe-template fallback

`safety/fallbacks/` holds curated, pre-vetted plans keyed by `(goal × conservativeMode × primary-condition-bucket)`, built only from catalog items with clinician-reviewed nutrition. They are guaranteed to pass `evaluatePlan` (CI asserts this). When used, the `safety_evaluations` row records `outcome:"fallback"` and a user-facing-friendly rationale. The user still gets a real, safe, local plan — never an error screen.

### 5.7 `safety_evaluations` audit (ALWAYS written)

Every generation — pass, pass_adjusted, regenerate, fallback, or blocked — persists exactly one row:

```sql
safety_evaluations (
  id              uuid pk,
  plan_id         uuid fk -> plans,
  ai_request_id   uuid fk -> ai_requests (nullable for fallback),
  passed          jsonb,    -- per-rule pass results (SafetyEvaluation.results)
  violations      jsonb,    -- blocking violations encountered (even if later fixed)
  adjustments     jsonb,    -- every change the engine made
  outcome         text,     -- 'pass' | 'pass_adjusted' | 'regenerate' | 'fallback' | 'blocked'
  requires_doctor_confirm boolean,
  conservative_mode boolean,
  rules_version_snapshot jsonb,  -- {code: version} of rules used, for reproducibility
  created_at      timestamptz
)
```

`plans.safety_evaluation_id` points to the row that produced the active plan. This audit trail is the legal/clinical defensibility of the product and powers the "why is my plan like this?" explanations and the doctor summary.

---

## 6. Conditions, red flags, conservative mode

### 6.1 The guarantees (non-negotiable, CI-tested)

1. **Never a crash diet.** `min_calories` is a hard floor; `calorie_deficit_cap` bounds the deficit. No generated diet can fall below the floor — if the model tries, it is clamped; if clamping breaks macros, refill rebalances; if impossible, fallback. (Directly answers research §12: the ~700-kcal-low risk.)
2. **Hard allergen exclusion.** `hard_allergen` is **block + remove**, never "reduce". Zero tolerance. Allergens are read from `user_allergies` (canonical codes) and matched against every `foodItems[].allergens` and the catalog's `allergens[]`. A null-ref invented item with an allergen is removed outright.
3. **Movement contraindications by condition.** `movement_contraindication` removes any movement whose `exercise_library.contraindications[]` intersects the user's condition codes (and the catalog's `alt_movement_id` is used for the safe replacement when present).

### 6.2 Canonical condition codes (subset; full catalog in `health_conditions`)

`hypertension`, `hypertension_severe`, `prediabetes`, `diabetes_t2`, `diabetes_uncontrolled`, `ckd`, `ckd_advanced`, `heart_disease`, `pregnancy`, `postpartum`, `breastfeeding`, `thyroid`, `autoimmune`, `clotting_disorder`, `joint_injury`, `recent_surgery`, `asthma`, `eating_disorder_history`, `under_18`.

### 6.3 Red-flag set → conservative mode + doctor confirm

Per user journey Part 7 and plan §4.5, these set `conservativeMode = true` **and** `requiresDoctorConfirm = true`:

`pregnancy` · `ckd` / `ckd_advanced` · `heart_disease` · `diabetes_uncontrolled` · `hypertension_severe` · `eating_disorder_history` · `under_18`.

Effects:
- All `adjust` caps switch to their **conservative `params`** (tighter sodium, smaller deficit = none, lower intensity).
- The reveal UI shows the calm "we'll be careful + please confirm with your doctor + here's a summary to share" moment (user-journey 3C/3D). Routes: the plan reveal renders a `?sheet=doctor-confirm` bottom-sheet (URL conventions, [`13-url-routing-and-navigation.md`](./13-url-routing-and-navigation.md)); the summary opens at `#/plan/diet?modal=doctor-summary` / `#/plan/exercise?modal=doctor-summary`.

### 6.4 Shareable doctor summary

```ts
// safety/summary.ts
export interface SharableDoctorSummary {
  lang: "en" | "bn";
  generatedAt: string;
  patientRef: string;              // app handle, NOT clinical identity
  reportedConditions: string[];    // localized names
  reportedMedications: string[];
  goal: string; safePace: string;
  planType: "diet" | "exercise";
  keyConstraintsApplied: string[]; // "Sodium capped at 1500mg/day", "Protein limited to 0.8 g/kg", "No high-impact movements"
  conservativeMode: boolean;
  disclaimer: string;              // "Ohonik Care is a supportive coach, not medical treatment."
}
```

Rendered to a printable/share view (PDF-able later) at the `doctor-summary` modal and served by `GET /v1/plans/:id/doctor-summary?lang=`. Localized via [`17-i18n-and-localization.md`](./17-i18n-and-localization.md) (en now, bn scaffolded).

### 6.5 Worked examples per persona

**Nusrat — pre-diabetic, prawn allergy, lose weight (user-journey 3A).**
Profile: `prediabetes`, allergies `["shellfish_prawn"]`, goal `lose_weight`, female.
Engine: red-flag gate → not a red flag (no doctor-confirm, normal conservative). Step 2 `hard_allergen` removes any prawn dish (zero tolerance) → slot marked for refill. Step 3 `carb_control` enforces steady carbs / sugar cap → high-GI items clamped or swapped. Step 4 `min_calories` keeps her ≥ female floor and `calorie_deficit_cap` keeps the loss gentle. Step 5 refills the removed prawn slot with a safe fish-curry/dal dish at matching calories. Result: a steady-blood-sugar, prawn-free, sustainable plan. `outcome: pass_adjusted`. (Matches "no prawn, ever" + "keeps your blood sugar in mind".)

**Karim — hypertension + early CKD, on medication, lifestyle change (user-journey 3C).**
Profile: `hypertension`, `ckd`, meds present, age 52. Red-flag gate: `ckd` ⇒ `conservativeMode + requiresDoctorConfirm`. Step 3: `sodium_cap` (conservative, e.g. ≤1500mg) clamps salty items; `protein_mineral_balance` caps protein (≤~0.8 g/kg) and potassium/phosphorus → high-potassium foods replaced. Exercise side: `intensity_cap` (no breath-hold, no high-impact, no BP-spiking strain) + `movement_contraindication` for heart-strain movements; gentle low-impact plan. Doctor-confirm sheet + shareable summary listing every constraint applied. `outcome: pass_adjusted`, `requiresDoctorConfirm: true`. (Matches "low salt", "carefully balanced protein and minerals", "gentle, low-impact", "confirm with your doctor".)

**Sadia — pregnant ~5 months, stay active & nourished (user-journey 3D).**
Profile: `pregnancy`. Red-flag gate: `pregnancy_safe` is **block-level** — `forbidDeficit` means any weight-loss/calorie-cutting target is rejected; the goal is reframed to maintenance/nourishment and pregnancy `+kcal` is added via `min_calories.pregnancyAddKcal`. Movements filtered to `safeMovementTagsOnly`; anything risky (supine late-term, high-impact, fall-risk, breath-hold) removed by `movement_contraindication`. Doctor-confirm + summary. If the model emitted a deficit plan, that is an unfixable block at intent level → `regenerate` with explicit "no weight loss in pregnancy" then fallback "pregnancy-safe" template if needed. `outcome: pass_adjusted` (or `fallback`). (Matches "never a weight-loss plan", "only pregnancy-safe, gentle movements".)

**Rakib — healthy, 22, build muscle, student budget (user-journey 3B).**
Profile: no conditions, no allergies, goal `build_muscle`, budget `low`. Red-flag gate: none. Hard exclusions: none. Condition limits: none. Energy & macros: `macro_range` ensures enough carbs (not the low-carb skew), `min_calories` ensures a *surplus* path for growth (deficit cap is N/A; a surplus floor applies for muscle goals). Plan can progress faster (fewer caps), budget-tier `low` items preferred. `outcome: pass` or light `pass_adjusted`. (Matches "more rice — he needs the calories", "budget-tier high-protein", progresses faster.)

---

## 7. Outcome ladder (summary)

| Engine outcome | What happens | Persisted |
|---|---|---|
| `pass` | Draft already safe; stored as-is | plan + safety_eval + ai_request |
| `pass_adjusted` | Engine removed/clamped/refilled; safe plan stored | plan(adjusted) + safety_eval(adjustments) + ai_request |
| `regenerate` | Unfixable block → 1 stricter re-call → re-evaluate | extra ai_request; safety_eval on final attempt |
| `fallback` | Still unsafe / failure / timeout → curated safe template | plan(template) + safety_eval(outcome=fallback) |

There is **no path where an unsafe plan reaches the user** and **no path where the user sees a raw error instead of a plan**.

---

## 8. Cost controls

| Lever | Mechanism |
|---|---|
| **System-prompt stability** | Invariant system prompt block kept byte-stable so OpenAI prompt caching applies; only the user-prompt (profile) varies. |
| **Response cache** | `cost/cache.ts` keyed on `input_hash = sha256(systemPrompt + userPrompt + model + promptVersion)`. Same profile + same template ⇒ reuse prior `DraftPlan` (skip the API call). Cache invalidated by template version bump (it's in the hash) or explicit user `regenerate`. |
| **Bounded retries** | ≤2 transport retries, ≤1 schema re-ask, ≤1 stricter regenerate (§4.4, §5.5). Hard caps on every loop. |
| **Token budgets** | `cost/budget.ts`: per-user/day generation cap + global daily spend ceiling (env). On breach → serve cached/fallback, log, alert; never silently fail the user. |
| **Low temperature + seed** | Improves cache hit rate and reproducibility (§4.4). |
| **`max_output_tokens`** | Pinned per template to bound worst-case output cost. |
| **Cost telemetry** | `ai_requests.cost_usd` aggregated to a controller dashboard ([`stage-09`](./stage-09-controller-admin.md)). |

---

## 9. Asset & prompt pipeline

> Locked decision #10: **all** exercise/training/food/illustrative imagery & video are **AI-generated later**. Now we render a labelled, branded **placeholder**, but we **persist a precise prompt JSON per asset** so assets can be batch-generated later. Real progress charts are **client-rendered from real data — NOT AI assets** (Recharts/visx on tracking data; see [`12-design-system-and-ui.md`](./12-design-system-and-ui.md)).

### 9.1 The `assets.prompt` JSON schema (`AssetPrompt`, canonical)

Stored on `assets.prompt` (jsonb). Source of truth in [`@ohonik/types`](./11-data-model-and-api.md).

```ts
export const AssetPrompt = z.object({
  version: z.literal("asset.v1"),         // prompt-schema version (bump when shape changes)
  kind: z.enum(["image","video"]),
  subject: z.string(),                    // "person performing a chair-assisted squat"
  scene: z.string(),                      // "modest Bangladeshi home bedroom, daytime"
  style: z.string(),                      // "clean modern illustration, soft 3D, friendly"
  palette: z.object({                     // ALWAYS brand greens (design language)
    primary: z.literal("#238B45"),        // green-600
    accents: z.array(z.string()),         // e.g. ["#6EC970","#C7E9C0","#EDF8E9"]
    background: z.string(),               // e.g. "#EDF8E9"
  }),
  composition: z.string(),               // "centered subject, generous negative space, eye-level"
  aspectRatio: z.enum(["1:1","4:3","3:4","16:9","9:16"]),
  negativePrompts: z.array(z.string()),  // ["no text","no logos","no gym equipment","no faces of real people","no nudity","culturally inappropriate attire"]
  localeNeutral: z.boolean(),            // true ⇒ no embedded text, reusable across en/bn
  targetModel: z.string(),               // intended generator, e.g. "openai-image-1" (advisory)
  altTextEn: z.string(),                 // accessibility (now, for the placeholder too)
  altTextBn: z.string().optional(),
  durationSec: z.number().optional(),    // video only
  motionHint: z.string().optional(),     // video only: "slow loop, one rep, calm pacing"
  seed: z.number().optional(),           // reproducibility when supported
});
```

Authoring: when seeding `exercise_library` / `food_library` / education content ([`stage-03`](./stage-03-libraries-and-asset-pipeline.md)), each entity gets an `assets` row with `status:"placeholder"` and a fully-populated `AssetPrompt`. The prompt is derived from the entity (movement name, muscles, everyday-object equipment / food name, category) by a small server helper so prompts are consistent and brand-correct.

### 9.2 `assets` table recap (canonical)

```sql
assets (
  id          uuid pk,
  kind        text,                       -- 'image' | 'video'
  entity_type text,                        -- 'exercise' | 'food' | 'education' | 'plan_*'
  entity_id   uuid,
  status      text,                        -- 'placeholder' | 'generating' | 'ready'
  prompt      jsonb,                       -- AssetPrompt (above) — ALWAYS present
  provider    text, model text,            -- filled when generated
  storage_url text,                        -- object storage URL when ready (R2/MinIO)
  width int, height int,
  alt_text    text,                        -- resolved per locale at render
  created_at timestamptz, updated_at timestamptz
)
```

### 9.3 Placeholder rendering contract (now)

Until `status = "ready"`, the UI renders `<PlaceholderAsset>` ([`12-design-system-and-ui.md`](./12-design-system-and-ui.md)) driven by the `AssetPrompt`:

- A branded green gradient surface (palette from `prompt.palette`), correct `aspectRatio` box (no layout shift when the real asset lands later).
- A lucide icon chosen by `entity_type` (e.g. dumbbell-off / utensils), the localized entity name, and a small "AI art coming soon" label so it reads as intentional, not broken.
- `alt` text from `prompt.altTextEn` / `altTextBn` (accessibility is correct from day one).
- For `kind:"video"`, a play-affordance placeholder (no media fetch). Media is one of the few network-required, SW-cached resources (locked decision #5; [`14-offline-first-and-sync.md`](./14-offline-first-and-sync.md)) — placeholders need no network and work fully offline.

The same `AssetPrompt` field drives both the placeholder *and* the later generation, so what you see is what gets generated.

### 9.4 Later batch generation (`asset_generation_jobs`)

A server-side batch job, **never client-triggered**, runnable from the controller ([`stage-09`](./stage-09-controller-admin.md)) or a CLI:

```sql
asset_generation_jobs (
  id           uuid pk,
  asset_id     uuid fk -> assets,
  status       text,        -- 'queued' | 'running' | 'uploaded' | 'ready' | 'failed'
  attempts     int default 0,
  provider     text, model text,
  error        text,
  requested_by uuid, created_at timestamptz, updated_at timestamptz
)
```

Flow per job:

```
1. Pick assets where status='placeholder' (filterable by entity_type/library).
2. Enqueue asset_generation_jobs (status='queued').  asset.status -> 'generating'.
3. Worker reads assets.prompt (AssetPrompt) → renders provider request (image/video).
   (Generation goes through the same swappable provider seam — generateImage()/generateVideo()
    added to AIProvider when this ships; OpenAI default, server-only.)
4. Upload result to S3-compatible storage (R2 / MinIO in dev) → get storage_url, width, height.
5. UPDATE assets SET status='ready', storage_url, provider, model, width, height.
   Job status -> 'ready'.  On failure → job 'failed' + error, asset stays 'placeholder' (retryable).
6. Pull-sync surfaces ready assets to clients; SW caches media cache-first with LRU cap (see 14).
```

Idempotent (job keyed by `asset_id`; a `ready` asset is skipped), retryable (failed jobs re-run from the persisted prompt — no re-authoring needed), and **batchable** because every prompt is already stored. This is why we persist prompts now: when assets are funded, generation is a pure data-driven batch.

### 9.5 What is NOT an AI asset

Progress charts (weight trend, measurements, streaks, adherence) are **client-rendered from real `checkins` / `*_logs` data** with the chart lib — never `assets` rows, never AI-generated. They must work offline from Dexie. Education snippets are CMS text (`app_content`), localized, not generated imagery (their *illustrations* may be AI assets, but the content is authored).

---

## 10. Build task checklist

**AI provider & generation**
- [ ] `AIProvider` interface + `OpenAIProvider` (Structured Outputs, model pinned via env, server-only key).
- [ ] `MockProvider` (deterministic + can emit unsafe drafts for tests).
- [ ] `getProvider()` factory from `AI_PROVIDER` env.
- [ ] `assembleHealthProfile()` → de-identified `UserHealthProfile`; compute BMI/BMR/TDEE/redFlags/conservativeMode.
- [ ] Prompt registry + `diet.v3` / `exercise.v3` templates (stable system block, JSON-only contract, pre-fed constraints).
- [ ] `DietPlanDraft` / `ExercisePlanDraft` Zod schemas in `@ohonik/types`.
- [ ] Retry/backoff, schema re-ask, timeouts, regenerate-stricter loop.
- [ ] `ai_requests` logging on every call (incl. failures) + `cost_usd`.
- [ ] Cost cache (`input_hash`), token/spend budgets, prompt-cache-friendly system block.

**Safety layer**
- [ ] `safety_rules` table + Drizzle model + seed (all v1 rule_types with default + conservative params).
- [ ] `evaluatePlan()` engine: 6-phase ordered evaluation, copy-mutate, adjustment log.
- [ ] Each built-in rule in `safety/rules/` with unit tests (incl. boundary thresholds).
- [ ] Red-flag mapping → conservativeMode + requiresDoctorConfirm; conservative param switching.
- [ ] Catalog-driven refill (deterministic, post-removal rebalance).
- [ ] Safe-template fallbacks per `(goal × conservative × condition-bucket)`; CI asserts each passes `evaluatePlan`.
- [ ] `safety_evaluations` row written on EVERY outcome; `plans.safety_evaluation_id` linked.
- [ ] `buildShareableDoctorSummary()` + `GET /v1/plans/:id/doctor-summary?lang=`.
- [ ] Persona regression tests: Nusrat (allergen+pre-diabetic), Karim (HTN+CKD), Sadia (pregnancy), Rakib (healthy) — assert exact guarantees from §6.5.
- [ ] Property tests: no generated diet < calorie floor; zero allergen items ever; no contraindicated movement ever.

**Endpoints**
- [ ] `POST /v1/plans/generate` (full pipeline, async job + poll).
- [ ] `GET /v1/plans/:id`, `GET /v1/plans/:id/safety`, `GET /v1/plans/:id/doctor-summary`.

**Assets**
- [ ] `AssetPrompt` Zod schema in `@ohonik/types`; `assets` + `asset_generation_jobs` Drizzle models.
- [ ] Server helpers to author `AssetPrompt` from exercise/food/education entities (brand-correct palette/negatives).
- [ ] `<PlaceholderAsset>` consuming `AssetPrompt` (gradient, aspect-ratio box, icon, alt text, video affordance).
- [ ] Batch job orchestration scaffold (`asset_generation_jobs`) wired for later (provider image/video seam stubbed).

**Controller hooks** (see [`stage-09`](./stage-09-controller-admin.md))
- [ ] Safety-rules editor (params/scope/active/version, writes `audit_log`).
- [ ] "Re-evaluate active plans" batch after rule change.
- [ ] AI cost & safety-outcome dashboards (from `ai_requests` / `safety_evaluations`).
- [ ] Asset batch-generation trigger + job monitor.

---

## 11. Definition of Done

- [ ] Client never calls OpenAI; all generation is server-only behind `AIProvider` (verified by absence of any provider key/SDK in `app-frontend`/`controller-frontend` bundles).
- [ ] No code path lets an unsafe plan reach the user; no code path returns a raw error instead of a (possibly fallback) plan. Both proven by tests.
- [ ] Every generation persists `ai_requests` **and** `safety_evaluations`, even on fallback/timeout.
- [ ] The three guarantees (no crash diet, hard allergen exclusion, movement contraindication) are each covered by passing property tests.
- [ ] All four persona regression tests pass and assert the §6.5 behaviors.
- [ ] Safety rules are controller-editable with audit + versioning; a rule edit changes the next generation's behavior (integration test).
- [ ] Every `assets` row has a valid `AssetPrompt`; `<PlaceholderAsset>` renders correctly offline with proper aspect ratio and localized alt text.
- [ ] `asset_generation_jobs` batch flow is idempotent & retryable from the persisted prompt (validated against MinIO in dev).
- [ ] Cost controls active: response cache hits on identical profile+template; per-user/day + global spend caps enforced.
- [ ] Doctor summary renders in en (bn scaffolded) for every red-flag profile and lists the applied constraints.
