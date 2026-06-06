# Stage 4 — AI Plan Generation, Safety Layer & Plan Reveal

> The core engine: server-side OpenAI generation of diet + exercise plans, the deterministic **safety layer** that validates/adjusts/rejects every AI output, multi-stage goals on `plans.stage`, and the **"made for me" plan-reveal** experience (diet + exercise UI), offline-readable after first sync.
>
> **Reads with:** [`./15-ai-and-asset-pipeline.md`](./15-ai-and-asset-pipeline.md) (the AI pipeline + safety-layer contract — authoritative) · [`./11-data-model-and-api.md`](./11-data-model-and-api.md) (schema + endpoint contract) · [`./16-auth-security-and-privacy.md`](./16-auth-security-and-privacy.md) (PHI de-identification, audit, encryption) · [`./12-design-system-and-ui.md`](./12-design-system-and-ui.md) (primitives, PlaceholderAsset, glows/radii) · [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md) (server-authoritative plan mirror) · [`./13-url-routing-and-navigation.md`](./13-url-routing-and-navigation.md) · [`./17-i18n-and-localization.md`](./17-i18n-and-localization.md) · [`./18-testing-quality-and-devops.md`](./18-testing-quality-and-devops.md)
>
> **Depends on:** [`./stage-02-intelligent-intake.md`](./stage-02-intelligent-intake.md) (the `UserHealthProfile` source) · [`./stage-03-libraries-and-asset-pipeline.md`](./stage-03-libraries-and-asset-pipeline.md) (`exercise_library` / `food_library` + `assets`/`AssetPrompt`).

---

## 1. Objective & why it matters

This stage builds **the product**. Everything before it (auth, intake, libraries) exists to feed this moment: a user finishes intake and, after a short "building your plan…" beat, sees a plan that feels **made for them** — local food, their home, their budget, their health — and that is **provably safe**.

Two things must be true at once, and they are in tension:

1. **It must feel personal and alive** (user-journey Part 1, "The reveal" = *"This was made for me"*; North-Star moment, Part 9 #3). That is the AI's job.
2. **It must never harm them.** Raw LLM diet advice runs ~700 kcal low for teens, skews low-carb/high-fat, and can emit crash diets ([`15`](./15-ai-and-asset-pipeline.md) §0, `research-data.md` §12). That is the **deterministic safety layer's** job.

The locked rule (`15` §0): **AI PROPOSES, the deterministic SAFETY LAYER DISPOSES.** No AI output reaches a user without passing the rules engine. The safety layer is plain, testable TypeScript over `safety_rules` rows — not AI — and **every** generation persists a `safety_evaluations` audit row.

Grounding in the four personas (user-journey Part 3, codified in `15` §6.5):

| Persona | Goal | What the reveal must do |
|---|---|---|
| **Nusrat** (pre-diabetic, prawn allergy, lose weight) | `lose_weight` | Steady-blood-sugar plan, **no prawn ever**, gentle deficit, budget swaps. `pass_adjusted`. |
| **Rakib** (healthy, 22, build muscle, student budget) | `build_muscle` | Budget-tier high-protein, **surplus** (more rice), progresses faster, shows Foundation→Build→Sustain path. `pass`/light `pass_adjusted`. |
| **Karim** (HTN + early CKD, on meds, 52) | `feel_better` / `manage_condition` | Low-salt, controlled protein/minerals, gentle low-impact, **conservative_mode + confirm-with-doctor + shareable summary**. `pass_adjusted`, `requiresDoctorConfirm`. |
| **Sadia** (pregnant ~5 months) | `feel_better` | **Never a weight-loss plan** (`forbidDeficit`), pregnancy-safe movements only, +nutrition, doctor-confirm + summary. `pass_adjusted`/`fallback`. |

If we win this moment — depth + safety + warmth — we win the user.

---

## 2. Prerequisites / depends-on

- [`./stage-02-intelligent-intake.md`](./stage-02-intelligent-intake.md): completed intake projects into `profiles`, `goals`, `user_health_conditions`, `user_medications`, `user_allergies`, `food_preferences`, `lifestyle`, `home_setup`, `consents`. The intake `complete` endpoint must have run and set `consents('health_data')`.
- [`./stage-03-libraries-and-asset-pipeline.md`](./stage-03-libraries-and-asset-pipeline.md): `exercise_library` (with `contraindications[]`, `alt_movement_id`, `assetId`), `food_library` (with `allergens[]`, `perServing`, `costTier`, `tags`, `assetId`), and each library row's `assets` placeholder row + `AssetPrompt`.
- Infra ([`./10-architecture-and-repo.md`](./10-architecture-and-repo.md)): Postgres up, `OPENAI_API_KEY` / `OPENAI_MODEL_PLANS` env present (or `AI_PROVIDER=mock` for dev/test), R2/MinIO not required this stage (assets stay placeholders).
- Shared: `@ohonik/types` with the intake/profile schemas already merged.

---

## 3. Scope

### In scope
- Server `AIProvider` adapter (OpenAI default, Mock for tests) with OpenAI Structured Outputs ([`15`](./15-ai-and-asset-pipeline.md) §2).
- `assembleHealthProfile()` → de-identified `UserHealthProfile` (computes BMI/BMR/TDEE/redFlags/conservativeMode) ([`15`](./15-ai-and-asset-pipeline.md) §3).
- Versioned prompt registry + `diet.v3` / `exercise.v3` templates; `DraftPlan` Zod schemas ([`15`](./15-ai-and-asset-pipeline.md) §4).
- The **deterministic safety layer**: 6-phase `evaluatePlan()`, all v1 rule types, red-flag → conservative_mode + requiresDoctorConfirm, catalog-driven refill, regenerate-stricter loop, safe-template fallback ([`15`](./15-ai-and-asset-pipeline.md) §5–§7).
- `safety_rules` seed (default + conservative params) and `safety_evaluations` audit (always written).
- Multi-stage goals on `plans.stage` (Foundation/Build/Sustain) — set at generation, advanced in stage-06.
- Endpoints: `POST /v1/plans/generate`, `/v1/plans/:id`, `/v1/plans/active`, `/v1/plans/:id/activate`, `/v1/plans/:id/regenerate`, `/v1/plans/:id/doctor-summary`, `GET /v1/safety/evaluations/:id`.
- `ai_requests` logging + `cost_usd`, response cache, token/spend budgets.
- Shareable doctor summary (`buildShareableDoctorSummary`).
- app-frontend: **plan reveal** experience; **diet plan UI** (days, meals, budget tiers, swaps, shopping list, `?modal=meal`); **exercise plan UI** (sessions, blocks, warmup/cooldown, movement detail with `PlaceholderAsset` video, "stop if you feel…" guidance); doctor-confirm sheet + summary modal.
- All plan views offline-readable after first sync (server-authoritative mirror into Dexie).

### Out of scope (later stages)
- Asset *generation* (batch `asset_generation_jobs`) — placeholders only now ([`15`](./15-ai-and-asset-pipeline.md) §9, stage-03 owns authoring, stage-10 runs batch).
- Tracking / logging from the plan ([`./stage-05-daily-loop-and-tracking.md`](./stage-05-daily-loop-and-tracking.md)).
- Stage *advancement* recommendations (`/v1/progress/stage/*`, `stage_advancements`) — Stage 4 only sets the initial stage ([`./stage-06-progress-adaptation-and-stages.md`](./stage-06-progress-adaptation-and-stages.md)).
- Premium gating of `build`/`sustain` stages → enforced in [`./stage-08-monetization-and-payments.md`](./stage-08-monetization-and-payments.md) (we leave the `forbidden` (403) hook).
- Controller safety-rules editor / cost dashboards / asset batch trigger → [`./stage-09-controller-admin.md`](./stage-09-controller-admin.md) (Stage 4 seeds rules + leaves the read APIs).
- `POST /v1/ai/doctor-summary` async variant + `/v1/ai/intake-assist` (we ship the synchronous `GET /v1/plans/:id/doctor-summary` here).

---

## 4. Deliverables

- `server/src/ai/**` per [`15`](./15-ai-and-asset-pipeline.md) §1 module layout (provider, prompts, profile, plan, safety, cost).
- `safety_rules` Drizzle model + seed migration with all v1 `rule_type`s (default + conservative params, scoped).
- `evaluatePlan()` engine + each rule in `safety/rules/` with unit + boundary tests; 3 property tests + 4 persona regression tests.
- Safe-template fallbacks per `(goal × conservative × condition-bucket)`, CI-asserted to pass `evaluatePlan`.
- `@ohonik/types`: `UserHealthProfile`, `DietPlanDraft`, `ExercisePlanDraft`, `SafetyEvaluation`, `Violation`, `Adjustment`, `PlanGenerateRequest/Response`, `PlanWithMeals`, `PlanWithWorkouts`, `SharableDoctorSummary`, `Plan`, `PlanMeal`, `PlanWorkout`.
- Plan endpoints wired through the pipeline; `safety_evaluations` always persisted; `plans.safety_evaluation_id` linked.
- app-frontend screens `@/screens/plan/diet`, `@/screens/plan/exercise`, the `PlanReveal` flow, overlays (`?modal=meal`, `?modal=meal-swap`, `?panel=movement`, `?sheet=doctor-confirm`, `?modal=doctor-summary`, `?modal=shopping-list`), Dexie plan mirror.
- `plan` i18n namespace additions (en complete, bn scaffolded) + `errors` keys for `safety_blocked` / `provider_error`.
- Analytics events (§13) and the Stage-4 Definition of Done (§14) all green.

---

## 5. Workstreams & granular task checklists

### 5.1 Shared packages (`@ohonik/types`) — do first (source of truth)

- [ ] `health-profile.schema.ts`: `UserHealthProfile` exactly per [`15`](./15-ai-and-asset-pipeline.md) §3.2 (de-identified `ref`, `demographics`, `goal`, `conditions`, `medications`, `allergies`, `food`, `lifestyle`, `home`, `derived{bmr,tdee,redFlags,conservativeMode}`).
- [ ] `draft-plan.schema.ts`: `DietPlanDraft` + `ExercisePlanDraft` per [`15`](./15-ai-and-asset-pipeline.md) §4.2 (the **untrusted** LLM output shape).
- [ ] `safety.schema.ts`: `SafetyEvaluation` (per [`15`](./15-ai-and-asset-pipeline.md) §5.1), `Violation { ruleCode, ruleType, severity, detail }`, `Adjustment { path, action, before, after, reason }`, `SafetyOutcome` enum `['pass','pass_adjusted','regenerate','fallback','blocked']`.
- [ ] `plan.schema.ts`: `Plan`, `PlanMeal`, `PlanWorkout`, `PlanSummary`, `FoodItem`, `Macros`, `Swap`, `Movement`, `WorkoutBlock` aligned to the Drizzle tables in [`11`](./11-data-model-and-api.md) §4.2; `PlanWithMeals = { plan, meals }`, `PlanWithWorkouts = { plan, workouts }`.
- [ ] `plan-api.schema.ts`: `PlanGenerateRequest { goalId, type, stage?, regenerateStricter? }`, `PlanGenerateResponse { plan, meals?, workouts?, safety:{evaluationId,outcome,conservativeMode,requiresDoctorConfirm,violations,adjustments} }`.
- [ ] `doctor-summary.schema.ts`: `SharableDoctorSummary` per [`15`](./15-ai-and-asset-pipeline.md) §6.4.
- [ ] Add `safety_blocked`, `provider_error` to `errors.ts` `ErrorCode` (already present in [`11`](./11-data-model-and-api.md) §5.2 — re-export only).
- [ ] CI schema-drift test (per [`18`](./18-testing-quality-and-devops.md)) covers the new Zod ↔ Drizzle pairs.

### 5.2 Server — AI provider & profile

- [ ] `ai/provider/types.ts`: `AIProvider`, `GenerateJSONOptions<T>`, `AIResult<T>` ([`15`](./15-ai-and-asset-pipeline.md) §2.1).
- [ ] `ai/provider/openai.ts`: `OpenAIProvider` — `response_format: json_schema` (strict), `zod-to-json-schema` memoized at module load, model from `OPENAI_MODEL_PLANS`, key from `OPENAI_API_KEY` only. **Re-parse with Zod after** (defense in depth).
- [ ] `ai/provider/mock.ts`: deterministic `MockProvider` keyed off prompt hash; configurable to emit **unsafe** drafts (900 kcal crash diet, prawn for an allergic user, contraindicated movement) so safety tests have real violations.
- [ ] `ai/provider/index.ts`: `getProvider()` from `AI_PROVIDER` env (`openai` | `mock`).
- [ ] `ai/profile/assembleHealthProfile.ts`: read `profiles`/`goals`/`user_*`/`food_preferences`/`lifestyle`/`home_setup`; **decrypt PHI detail server-side** but pass only de-identified data to the model (no name/phone/DOB; `ref = sha256(userId + serverPepper)`); compute `bmi`, `bmr` (Mifflin-St Jeor), `tdee` (activity factor), `isMinor`, `redFlags`, `conservativeMode`, `safePaceNote`. Conditions come from **cleartext catalog codes** (per [`16`](./16-auth-security-and-privacy.md) §8.2 — codes are non-PHI FKs).
- [ ] `UserHealthProfile.parse()` must pass before any generation; on failure → `409 conflict` (`intake_incomplete`), no provider call.
- [ ] `ai/prompts/registry.ts` + `diet.v3.ts` + `exercise.v3.ts` + `shared.ts`: stable byte-identical system block (for OpenAI prompt caching), pre-fed hard constraints (min calories, macro ranges, EXCLUDED allergens, excluded movements), "Bangladeshi foods / home & no-equipment movements", JSON-only contract; user-prompt serializes `UserHealthProfile` + offered catalog slice. **Prompt version pinned at call site.**

### 5.3 Server — generation pipeline

- [ ] `ai/plan/generateDietPlan.ts` / `generateExercisePlan.ts`: orchestrate assemble → cache check → generate → `evaluatePlan` → persist.
- [ ] Determinism & failure ladder ([`15`](./15-ai-and-asset-pipeline.md) §4.4): `temperature 0.2`, `seed` when supported; ≤2 transport retries (250ms/1s + jitter, 5xx/timeout only, never 4xx); ≤1 schema re-ask; 30s per-call timeout, 75s pipeline budget → fallback.
- [ ] `ai_requests` row written on **every** call (ok/retry/schema_fail/timeout/error), with `purpose` (`diet_plan`|`exercise_plan`|`doctor_summary`), `provider`, `model`, `promptVersion`, `inputHash`, `rawOutput` (🔒 server-only), tokens, `latencyMs`, `cost_usd` (token usage × model rate). `userId` set (raw output never returned to client).
- [ ] `cost/cache.ts`: response cache keyed `inputHash = sha256(systemPrompt + userPrompt + model + promptVersion)`; reuse prior `DraftPlan` on hit; invalidated by template bump (in the hash) or explicit `regenerateStricter`.
- [ ] `cost/budget.ts`: per-user/day generation cap + global daily spend ceiling (env); on breach → serve cache/fallback, log, alert; never silently fail.
- [ ] Persist: only the **final safe** plan into `plans` (+ `plan_meals` for diet / `plan_workouts` for exercise) with `status='draft'`, `stage`, `version=1`, `aiRequestId`, `safetyEvaluationId`, `conservativeMode`, `summary` (notes_en/notes_bn/doctorNote?). Map `DraftPlan.days[].meals[]` → `plan_meals` rows (per `dayOfWeek`+`slot`), `DraftPlan.days[].blocks[]` → `plan_workouts` rows.

### 5.4 Server — the safety layer (the most important code)

- [ ] `safety/engine.ts`: `evaluatePlan(draft, profile, rules) -> SafetyEvaluation`. **Copy-mutate** the draft; record every change as an `Adjustment`. 6 ordered phases ([`15`](./15-ai-and-asset-pipeline.md) §5.4):
  1. **RED-FLAG GATE** — `redflag.ts`/`pregnancy_safe`/`minor_safeguard`: set `conservativeMode` + `requiresDoctorConfirm`; in conservative mode all `adjust` caps switch to conservative `params`.
  2. **HARD EXCLUSIONS** — `allergens.ts` (`hard_allergen`, **remove + flag refill**, zero-tolerance), `movement.ts` (`movement_contraindication`, remove + prefer `alt_movement_id`).
  3. **CONDITION LIMITS** — `sodium.ts`, `diabetes.ts` (`carb_control`), `ckd.ts` (`protein_mineral_balance`), `intensity_cap` — clamp/replace.
  4. **ENERGY & MACROS** — `calories.ts` (`min_calories` block floor, `calorie_deficit_cap`), `macros.ts` (`macro_range`).
  5. **REFILL & RECONCILE** — fill removed slots/blocks from `food_library`/`exercise_library` filtered by already-passed constraints; recompute daily totals; no step-2/3 reintroduction. **Deterministic catalog selection, not a second AI call.**
  6. **FINAL VERDICT** — any remaining `severity:'block'` → `outcome:'regenerate'` (≤1) then `'fallback'`; else `'pass'`/`'pass_adjusted'`.
- [ ] `safety/rules/*` — one module per `rule_type` in [`11`](./11-data-model-and-api.md) §4.5 `rule_type` enum + [`15`](./15-ai-and-asset-pipeline.md) §5.3 taxonomy. Each reads its `params` and `profile`; fail-safe scoping (ambiguous `condition_scope` ⇒ rule applies).
- [ ] `safety/redflags.ts`: red-flag set → conservative_mode + doctor-confirm = `pregnancy`, `ckd`/`ckd_advanced`, `heart_disease`, `diabetes_uncontrolled`, `hypertension_severe`, `eating_disorder_history`, `under_18` ([`15`](./15-ai-and-asset-pipeline.md) §6.3).
- [ ] `safety/fallbacks/*`: curated safe templates keyed `(goal × conservativeMode × primary-condition-bucket)`, built from catalog items; CI asserts each passes `evaluatePlan`.
- [ ] `safety/summary.ts`: `buildShareableDoctorSummary(profile, evaluation, plan, lang)` → `SharableDoctorSummary` (localized condition/med names, `keyConstraintsApplied[]`, disclaimer).
- [ ] Regenerate-stricter ([`15`](./15-ai-and-asset-pipeline.md) §5.5): augment system prompt with the specific violations from the failed attempt; one re-call; re-evaluate; failure → fallback.
- [ ] `safety_evaluations` row written on **every** outcome (`pass`/`pass_adjusted`/`regenerate`/`fallback`/`blocked`); store `passed`, `violations`, `adjustments`, `requiresDoctorConfirm`, `conservativeMode`, `outcome`, `rules_version_snapshot`. Link `plans.safety_evaluation_id`. **No path returns a raw error instead of a (possibly fallback) plan; no path lets an unsafe plan reach the user.**

### 5.5 Server — endpoints (see §8)

- [ ] `POST /v1/plans/generate` (Idempotency-Key required, strict per-user AI rate bucket). Full pipeline; `plan.status='draft'`.
- [ ] `POST /v1/plans/:id/regenerate` (Idempotency-Key; `regenerateStricter?`); archives the prior draft of same type if regenerating.
- [ ] `POST /v1/plans/:id/activate` (archives prior **active** of same type → `archived`; sets `activatedAt`, `status='active'`).
- [ ] `GET /v1/plans/:id`, `GET /v1/plans/active`, `GET /v1/plans` (`?type=&status=`).
- [ ] `GET /v1/plans/:id/doctor-summary?lang=en|bn` (only when `requiresDoctorConfirm`; writes `phi.export` audit per [`16`](./16-auth-security-and-privacy.md)).
- [ ] `GET /v1/safety/evaluations/:id` and `?planId=` (read-only, own plan; "why is my plan like this").
- [ ] `forbidden` (403) hook on `stage` not in user's entitlement (no-op until stage-08 wires premium).
- [ ] Plan reads flow into sync pull as **server-authoritative** ([`14`](./14-offline-first-and-sync.md) §sync classes) — no plan writes via outbox.

### 5.6 app-frontend — plan reveal + plan UI

- [ ] `@/screens/plan/reveal` (or reveal phase of `#/today`): "building your plan…" state → shimmer skeleton ([`12`](./12-design-system-and-ui.md) §9) while `POST /v1/plans/generate` runs; on success a **2xl-radius hero card with `glow-primary`** + a tasteful celebratory motion (transform/opacity only, respects `prefers-reduced-motion`). Copy: `plan.reveal.*`.
- [ ] If `requiresDoctorConfirm` → open `?sheet=doctor-confirm` (calm "we'll be careful + confirm with your doctor + here's a summary") with a CTA to the summary.
- [ ] `@/screens/plan/diet` (`#/plan/diet`): day selector via `?tab=day-<n>` (REPLACE), `MealCard` list per slot, per-day calorie/macro ring (client-rendered, real numbers), `budgetTier` chip, "Shopping list" CTA (`?modal=shopping-list`), conservative-mode banner if set.
- [ ] `MealDetail` modal (`?modal=meal&id=<planMealId>`): food items, serving, calories/macros, swaps, "why this meal" note (from `PlanSummary`/safety). Swap opens `?modal=meal-swap&mealId=&dayId=` (PUSH) listing `swaps` + safe `food_library` alternatives.
- [ ] `ShoppingList` modal (`?modal=shopping-list`): aggregate `food_items` across the active week into a categorized buyable list with budget-tier totals; offline-computed from Dexie plan mirror.
- [ ] `@/screens/plan/exercise` (`#/plan/exercise`): session selector via `?tab=day-<n>` (REPLACE), warmup → blocks → cooldown sections, `intensity` chip, rest-day state, est. minutes.
- [ ] `MovementDetail` panel (`?panel=movement&id=<exerciseLibraryId>`): `PlaceholderAsset` (kind=`video`, play affordance) from the library `AssetPrompt` ([`15`](./15-ai-and-asset-pipeline.md) §9.3), instructions, equipment (everyday objects), `safetyNotes`, and a prominent **"stop if you feel… (dizzy, chest pain, breathless)"** card for conservative/red-flag users. Show `alt_movement` link when present.
- [ ] `DoctorSummary` modal (`#/plan/diet?modal=doctor-summary` / `#/plan/exercise?modal=doctor-summary`): printable/shareable view from `GET /v1/plans/:id/doctor-summary`; locale-aware.
- [ ] "Made for me" personalization touches: surface the rationale, the user's own foods/objects, budget tier, stage badge (Foundation/Build/Sustain) on the hero.
- [ ] Dexie plan mirror: `plans`, `plan_meals`, `plan_workouts` stores ([`14`](./14-offline-first-and-sync.md) §4.3) are read-only mirrors; all plan screens read from Dexie via repos so they work offline after first sync.
- [ ] Network-gated states: generation/regeneration require network → show an **offline state** (not a route failure) per [`14`](./14-offline-first-and-sync.md)/[`13`](./13-url-routing-and-navigation.md) §offline; queue intent and retry on reconnect.
- [ ] All copy via `plan` namespace; condition/food names from server `name_en`/`name_bn` (domain content, [`17`](./17-i18n-and-localization.md) §1).

### 5.7 controller-frontend — Stage-4 hooks only (full UI in stage-09)

- [ ] Seed `safety_rules` via migration/CLI now; the **editor UI** is stage-09.
- [ ] Leave read-only API + audit plumbing so stage-09 can build the safety-outcome + AI-cost dashboards from `safety_evaluations` / `ai_requests`.
- [ ] No asset generation trigger this stage (placeholders only).

---

## 6. Data model additions / changes

All canonical, defined in [`./11-data-model-and-api.md`](./11-data-model-and-api.md). Stage 4 **adds the safety_rules seed** and **exercises** the plan/AI/safety tables; no new columns beyond what `11` already specifies.

| Table | Used as | Notes |
|---|---|---|
| `plans` ([`11`](./11-data-model-and-api.md) §4.2) | written (server-authoritative) | `stage`, `version`, `status='draft'→'active'→'archived'`, `aiRequestId`, `safetyEvaluationId`, `conservativeMode`, `summary`. |
| `plan_meals` ([`11`](./11-data-model-and-api.md) §4.2) | written | per `dayOfWeek`+`slot`; `foodItems`, `calories`, `macros`, `budgetTier`, `swaps`. |
| `plan_workouts` ([`11`](./11-data-model-and-api.md) §4.2) | written | per `dayOfWeek`; `warmup`, `blocks`, `cooldown`, `intensity`, `estMinutes`, `isRest`. |
| `ai_requests` ([`11`](./11-data-model-and-api.md) §4.4) | written every call | `purpose`, `inputHash`, `rawOutput` (🔒), tokens, `cost_usd`, `status`. |
| `safety_rules` ([`11`](./11-data-model-and-api.md) §4.5) | **seeded** + read | all v1 `rule_type`s with default + conservative `params`, scoped via `condition_scope`, `priority` (lower runs first), `active`. |
| `safety_evaluations` ([`11`](./11-data-model-and-api.md) §4.5) | **written every outcome** | `passed`, `violations`, `adjustments`, `requiresDoctorConfirm`, `conservativeMode`, `outcome`, rules-version snapshot. |
| `goals` ([`11`](./11-data-model-and-api.md) §4.1) | read + `currentStage` | initial `stage` mirrors `goals.currentStage`; advancement is stage-06. |
| `exercise_library` / `food_library` ([`11`](./11-data-model-and-api.md) §4.3) | read | catalog refs + `contraindications`/`allergens`/`perServing`/`alt_movement_id` drive the safety engine. |
| `audit_log` ([`11`](./11-data-model-and-api.md) §2.4) | written | `plan.generate`, `phi.export` (doctor summary), `phi.read` (profile assembly read). |

**Safety-rules seed (migration) — v1 set** (codes illustrative; `params` carry default + conservative):

| `code` | `rule_type` | `severity` | `condition_scope` | `params` (default → conservative) |
|---|---|---|---|---|
| `min_cal_female_adult` | `min_calories` | block | `{sex:'female', ageMin:18}` | `{floor:1200}` |
| `min_cal_male_adult` | `min_calories` | block | `{sex:'male', ageMin:18}` | `{floor:1500}` |
| `min_cal_minor` | `min_calories` | block | `{ageMax:17}` | `{floorByAge:true, noDeficit:true}` |
| `deficit_cap` | `min_calories`/`calorie_deficit_cap`* | block | `null` | `{maxDeficitPct:20}` → `{maxDeficitPct:0}` |
| `macro_band` | `macro_range` | block | `null` | `{carbsPctMin:45,carbsPctMax:65,proteinPctMin:15,proteinPctMax:30,fatPctMin:20,fatPctMax:35}` |
| `sodium_htn` | `sodium_limit` | block | `{conditions:['hypertension','hypertension_severe','ckd','heart_disease']}` | `{sodiumMgMax:2000}` → `{sodiumMgMax:1500}` |
| `carb_control_dm` | `carb_control` | block | `{conditions:['prediabetes','diabetes_t2','diabetes_uncontrolled']}` | `{maxAddedSugarG:25, evenCarbDistribution:true, giCeiling:'medium'}` |
| `ckd_protein_mineral` | `protein_limit`+`mineral_limit`* | block | `{conditions:['ckd','ckd_advanced']}` | `{maxProteinGPerKg:0.8, maxPotassiumMg:2000, maxPhosphorusMg:900}` |
| `hard_allergen` | `allergen_exclude` | block | `null` (reads `profile.allergies`) | `{}` |
| `movement_contra` | `movement_contraindication` | block | `null` (reads library `contraindications`) | `{}` |
| `intensity_cap_risk` | `intensity_cap` | block | `{conditions:['hypertension_severe','heart_disease','ckd','pregnancy']}` | `{maxIntensity:'gentle', noHighImpact:true, noBreathHold:true}` |
| `pregnancy_safe` | `require_doctor`(+block effects) | red_flag | `{pregnancy:true}` | `{forbidDeficit:true, safeMovementTagsOnly:true, addKcal:300}` |
| `minor_safeguard` | `require_doctor` | red_flag | `{ageMax:17}` | `{noDeficit:true, conservative:true}` |
| `red_flag_doctor` | `require_doctor` | red_flag | `{conditions:['ckd','ckd_advanced','heart_disease','diabetes_uncontrolled','hypertension_severe','eating_disorder_history']}` | `{}` |

\* `11` §4.5 ships the `rule_type` enum `['min_calories','macro_range','sodium_limit','carb_control','protein_limit','mineral_limit','allergen_exclude','movement_contraindication','intensity_cap','require_doctor']`. The richer taxonomy in [`15`](./15-ai-and-asset-pipeline.md) §5.3 (e.g. `calorie_deficit_cap`, `protein_mineral_balance`, `pregnancy_safe`, `minor_safeguard`) is **implemented as parameterized variants of these enum types** in `safety/rules/` (deficit logic lives inside `min_calories`; mineral logic inside `protein_limit`/`mineral_limit`). **Flagged deviation:** no new `rule_type` enum values are added — the engine maps `15`'s named rules onto `11`'s enum + `params`. If a future rule needs a genuinely new type, it requires an engineering release ([`15`](./15-ai-and-asset-pipeline.md) §5.2).

---

## 7. API endpoints added

All under `/v1`, **role `user`**, obey the cross-cutting contract ([`11`](./11-data-model-and-api.md) §5): bearer JWT, error envelope, rate-limit headers, `Accept-Language`. Plan generation is **network-required** ([`14`](./14-offline-first-and-sync.md), locked decision #5) and **server-only** for OpenAI (locked decision #6).

| Method · Path | Auth | Idem? | Req | Res |
|---|---|---|---|---|
| `POST /v1/plans/generate` | user | **required** | `PlanGenerateRequest { goalId, type:'diet'\|'exercise', stage?, regenerateStricter? }` | `201 PlanGenerateResponse { plan, meals?\|workouts?, safety:{ evaluationId, outcome, conservativeMode, requiresDoctorConfirm, violations, adjustments } }` |
| `POST /v1/plans/:id/regenerate` | user | **required** | `{ regenerateStricter?: boolean }` | `201 PlanGenerateResponse` |
| `POST /v1/plans/:id/activate` | user | recommended | – | `200 Plan` (archives prior active of same type) |
| `GET /v1/plans/active` | user | – | – | `200 { diet?: PlanWithMeals, exercise?: PlanWithWorkouts }` |
| `GET /v1/plans/:id` | user | – | – | `200 { plan, meals?: PlanMeal[], workouts?: PlanWorkout[] }` |
| `GET /v1/plans` | user | – | `?type=diet\|exercise&status=draft\|active\|archived&limit=&cursor=` | `200 { items: Plan[], page }` |
| `GET /v1/plans/:id/doctor-summary` | user | – | `?lang=en\|bn` | `200 { summary: SharableDoctorSummary, shareToken? }` (only when `requiresDoctorConfirm`; writes `phi.export`) |
| `GET /v1/safety/evaluations/:id` | user | – | – | `200 SafetyEvaluation` (own plan) |
| `GET /v1/safety/evaluations` | user | – | `?planId=` | `200 { items: SafetyEvaluation[] }` |

**`POST /v1/plans/generate` pipeline (the heart):**
```
assemble UserHealthProfile (de-identified)  →  UserHealthProfile.parse() [fail → 409 intake_incomplete]
  → cost cache check (inputHash)            [hit → reuse DraftPlan, skip OpenAI]
  → OpenAIProvider.generateJSON(schema)     → write ai_requests (always)
  → evaluatePlan(draft, profile, rules)     → 6 phases
       pass / pass_adjusted → persist plan(+meals|workouts, status=draft) + safety_evaluations
       regenerate → 1 stricter re-call → re-evaluate
       fallback   → safe template          → persist + safety_evaluations(outcome=fallback)
  → ALWAYS write safety_evaluations; link plans.safety_evaluation_id
  → write audit_log(plan.generate)
  → return 201
```

**Errors** ([`11`](./11-data-model-and-api.md) §5.2): `validation_error` (400), `conflict` (409, `intake_incomplete` / stale state), `safety_blocked` (422, could not be made safe — returns violations + suggested next action; should be effectively unreachable because fallback always yields a safe plan, but kept as the contract), `provider_error` (502, OpenAI down → client may retry / offline-queue), `forbidden` (403, premium-gated stage — stage-08), `rate_limited` (429).

---

## 8. URL routes & UI states added

Hash path + query per [`./13-url-routing-and-navigation.md`](./13-url-routing-and-navigation.md). Reserved params only; PUSH for things Back should dismiss, REPLACE for view tweaks.

| Route / state | URL | Layer & policy |
|---|---|---|
| Plan reveal | (reveal phase on `#/today` or `#/plan/diet` after generate) | screen transition |
| Diet plan | `#/plan/diet` | screen (`requires auth + intake-complete + has-plan`) |
| Diet day select | `#/plan/diet?tab=day-3` | **tab — REPLACE** |
| Meal detail | `#/plan/diet?modal=meal&id=meal_8842` | **modal — PUSH** |
| Meal swap | `#/plan/diet?modal=meal-swap&mealId=meal_8842&dayId=day_3` | **modal — PUSH** (descriptive context names) |
| Shopping list | `#/plan/diet?modal=shopping-list` | **modal — PUSH** |
| Exercise plan | `#/plan/exercise` | screen |
| Session select | `#/plan/exercise?tab=day-3` | **tab — REPLACE** |
| Movement detail | `#/plan/exercise?panel=movement&id=ex_211` | **detail panel — PUSH** |
| Doctor-confirm | `#/plan/diet?sheet=doctor-confirm` (or `#/plan/exercise?...`) | **bottom-sheet — PUSH** (red-flag users) |
| Doctor summary | `#/plan/diet?modal=doctor-summary` / `#/plan/exercise?modal=doctor-summary` | **modal — PUSH** |
| Why this plan (safety) | `#/plan/diet?modal=why&id=<evaluationId>` | **modal — PUSH** (renders `SafetyEvaluation`) |

- Deep links restore state offline (e.g. `#/plan/diet?modal=meal&id=...` cold-loads with the modal open from the Dexie mirror).
- Network-gated actions (generate/regenerate) render an offline state, never a route failure ([`13`](./13-url-routing-and-navigation.md) §offline).
- Overlay/tab wiring uses `useUrlState` + the `useModal`/`useSheet`/`usePanel`/`useTab` hooks ([`13`](./13-url-routing-and-navigation.md) §useUrlState).

---

## 9. Offline behavior

Per [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md). Plans are **server-authoritative**; clients hold a read-only mirror.

| Capability | Offline? | Mechanism |
|---|---|---|
| View diet/exercise plan, days, meals, movements | ✅ after first sync | Dexie `plans`/`plan_meals`/`plan_workouts` stores; UI reads via repos. |
| Shopping list, calorie/macro rings | ✅ | Computed client-side from the Dexie plan mirror + real numbers (no AI). |
| Movement `PlaceholderAsset` | ✅ | Placeholder needs no network ([`15`](./15-ai-and-asset-pipeline.md) §9.3); real video media is SW-cached cache-first when generated later. |
| Doctor summary (already generated) | ✅ read | Mirrored with the plan; re-fetch for share token requires network. |
| **Generate / regenerate a plan** | ❌ network | OpenAI is server-only; pipeline runs online. Offline → queued intent + offline state, retried on reconnect. |
| **Safety evaluation** | ❌ network | Runs server-side with generation; result pulled into Dexie. |
| Activate a plan | ⚠️ writes via standard endpoint (online); status change pulled back. |

Sync touchpoints: after a successful generate/activate, a **pull** ([`14`](./14-offline-first-and-sync.md) §pull) brings the new/updated `plans`/`plan_meals`/`plan_workouts`/`safety_evaluations` rows down (server-authoritative class — no client writes, no outbox ops for plans). Conflict policy: **server wins** for all plan/safety tables.

---

## 10. AI / asset involvement

- **AI generation** is the spine of this stage — fully specified by [`./15-ai-and-asset-pipeline.md`](./15-ai-and-asset-pipeline.md) (§2 provider, §3 profile, §4 calls, §5–§7 safety + outcome ladder, §8 cost). This file is the **stage build plan** for that spec; it does not redefine the contract.
- **Assets:** **placeholders only.** Library movement/food imagery and video render via `<PlaceholderAsset>` from the persisted `AssetPrompt` ([`15`](./15-ai-and-asset-pipeline.md) §9.1–§9.3) authored in stage-03. No `asset_generation_jobs` run here.
- **Not AI assets:** the per-day calorie/macro rings and any plan-derived charts are **client-rendered from real numbers** (Recharts/visx), never `assets` rows ([`15`](./15-ai-and-asset-pipeline.md) §9.5, [`12`](./12-design-system-and-ui.md)).
- **Privacy:** the model receives a **de-identified** `UserHealthProfile` (no name/phone/DOB; `ref` hash only); the safety engine reads **cleartext condition codes** (non-PHI FKs), not the encrypted detail columns ([`16`](./16-auth-security-and-privacy.md) §8.2). `ai_requests.rawOutput` is 🔒 server-only and retention-capped.

---

## 11. i18n keys / namespaces added

Namespace **`plan`** ([`17`](./17-i18n-and-localization.md) §namespaces; `#/plan/*`, `#/library/*`). English complete now; `bn/plan.json` scaffolded same-shape (`__UNTRANSLATED__` placeholders fall back to en). No hardcoded user-facing strings. Domain content (food/condition/movement names) comes from server `name_en`/`name_bn`, **not** these keys ([`17`](./17-i18n-and-localization.md) §1).

```jsonc
// packages/i18n/src/locales/en/plan.json  (additions)
{
  "reveal": {
    "building": "Building your plan…",
    "ready_title": "Made for you",
    "ready_subtitle": "Built around your food, your home, and your health — safely.",
    "stage_badge": "{stage, select, foundation {Foundation} build {Build} sustain {Sustain} other {Plan}}",
    "see_diet": "See your meals", "see_exercise": "See your workouts"
  },
  "diet": {
    "title": "Your meal plan",
    "day": "Day {n}",
    "slot": { "breakfast": "Breakfast", "lunch": "Lunch", "dinner": "Dinner", "snack": "Snack" },
    "calories": "{count} kcal",
    "macros": { "protein": "Protein", "carbs": "Carbs", "fat": "Fat" },
    "budget_tier": "{tier, select, low {Budget-friendly} mid {Balanced} high {Premium} other {{tier}}}",
    "swaps_title": "Easy swaps",
    "shopping_list": "Shopping list",
    "why_meal": "Why this meal"
  },
  "exercise": {
    "title": "Your workout plan",
    "session": "Session {n}",
    "rest_day": "Rest day",
    "warmup": "Warm-up", "blocks": "Workout", "cooldown": "Cool-down",
    "sets_reps": "{sets} × {reps}", "duration": "{sec}s", "rest": "Rest {sec}s",
    "intensity": "{level, select, gentle {Gentle} moderate {Moderate} challenging {Challenging} other {{level}}}",
    "est_minutes": "{count, plural, one {# minute} other {# minutes}}",
    "equipment_everyday": "Using what you have at home"
  },
  "movement": {
    "instructions": "How to do it",
    "safety_notes": "Good to know",
    "stop_if": "Stop if you feel…",
    "stop_signs": "dizzy, chest pain, breathless, or any pain",
    "alt": "Try an easier version"
  },
  "safety": {
    "conservative_banner": "We've kept this plan extra careful for you.",
    "why_title": "Why your plan looks like this",
    "adjusted": "We adjusted some items to keep you safe.",
    "allergen_removed": "Removed items with {allergen} — never in your plan.",
    "sodium_capped": "Kept salt low for your blood pressure.",
    "protein_balanced": "Carefully balanced protein and minerals.",
    "no_high_impact": "Chose gentle, low-impact movements."
  },
  "doctor": {
    "confirm_title": "We'll build a careful plan",
    "confirm_body": "This is a supportive plan — please confirm it with your doctor. Here's a summary you can share.",
    "view_summary": "View doctor summary",
    "summary_title": "Summary for your doctor",
    "share": "Share", "print": "Print",
    "disclaimer": "Ohonik Care is a supportive coach, not medical treatment — keep seeing your doctor."
  }
}
```

```jsonc
// packages/i18n/src/locales/en/errors.json  (additions, keyed by ErrorCode — [17] §12)
{
  "safety_blocked": "We couldn't make this plan safe enough. We've used a safe starter plan instead.",
  "provider_error": "Our planner is busy right now. We'll keep trying — your plan will appear shortly."
}
```

- `stage_badge`, `slot`, `budget_tier`, `intensity` use ICU `select`; `est_minutes` uses ICU `plural` ([`17`](./17-i18n-and-localization.md) §key rules). `plan` namespace is lazy-loaded per route; `errors`/`common` preloaded.

---

## 12. Analytics / telemetry events

Client + server events (naming per project convention; PII-free — use `planId`/`evaluationId`/`outcome`, never health detail).

| Event | Where | Properties |
|---|---|---|
| `plan_generate_started` | client | `{ goalId, type, stage }` |
| `plan_generate_succeeded` | server | `{ planId, type, outcome, conservativeMode, requiresDoctorConfirm, latencyMs, cacheHit }` |
| `plan_generate_failed` | server | `{ type, errorCode }` (e.g. `provider_error`) |
| `plan_revealed` | client | `{ planId, type, stage }` (the wow moment fired) |
| `plan_activated` | client | `{ planId, type }` |
| `plan_regenerated` | client | `{ planId, type, regenerateStricter }` |
| `safety_outcome` | server | `{ evaluationId, outcome, violationCount, adjustmentCount }` (powers stage-09 dashboard) |
| `safety_fallback_used` | server | `{ goal, conditionBucket }` (watch this — high values = prompt/quality regression) |
| `doctor_summary_viewed` | client | `{ planId, lang }` |
| `doctor_summary_shared` | client | `{ planId }` |
| `meal_detail_opened` | client | `{ planMealId }` |
| `meal_swap_opened` / `meal_swapped` | client | `{ planMealId }` |
| `shopping_list_opened` | client | `{ planId }` |
| `movement_detail_opened` | client | `{ exerciseLibraryId, isPlaceholder:true }` |
| `ai_cost_recorded` | server | `{ purpose, model, tokensIn, tokensOut, costUsd }` (from `ai_requests`) |

---

## 13. Acceptance criteria / Definition of Done

Mirrors [`15`](./15-ai-and-asset-pipeline.md) §11, scoped to Stage 4 and made testable:

- [ ] **Client never calls OpenAI.** No OpenAI key/SDK in `app-frontend`/`controller-frontend` bundles (CI bundle check). All generation behind `AIProvider`, server-only.
- [ ] **No unsafe plan reaches the user**, and **no raw error is returned instead of a plan** — both proven by tests (property + "no-raw-error" suite).
- [ ] **Every generation persists `ai_requests` AND `safety_evaluations`**, even on fallback/timeout; `plans.safety_evaluation_id` is always set on a returned plan.
- [ ] The **three guarantees** each have a passing property test: (1) no generated diet below the calorie floor; (2) zero allergen items ever; (3) no contraindicated movement ever.
- [ ] **All four persona regression tests pass** and assert the §1/`15` §6.5 behaviors (Nusrat no-prawn + pre-diabetic, Rakib surplus + budget, Karim low-salt/protein-mineral/low-impact + doctor-confirm, Sadia no-deficit + pregnancy-safe + doctor-confirm).
- [ ] **Multi-stage** is real: a generated plan carries `stage` (Foundation default) and the hero shows the stage badge; the schema supports Build/Sustain (advancement is stage-06).
- [ ] **Plan reveal** renders the "made for me" hero (2xl radius, `glow-primary`, reduced-motion-safe) and surfaces real personalization (user foods/objects, budget tier, stage).
- [ ] **Diet UI** shows days, meals, budget tiers, swaps, and an offline-computed shopping list; `?modal=meal` deep-links and restores offline.
- [ ] **Exercise UI** shows sessions, warmup/blocks/cooldown, movement detail with `PlaceholderAsset` video and a visible "stop if you feel…" card for conservative/red-flag users; `?panel=movement` restores offline.
- [ ] **Red-flag users** get `conservativeMode=true` + `requiresDoctorConfirm=true`, the `?sheet=doctor-confirm` moment, and a doctor summary (`?modal=doctor-summary`) listing applied constraints, in en (bn scaffolded).
- [ ] **Cost controls active:** identical profile+template → cache hit (no second OpenAI call); per-user/day + global spend caps enforced.
- [ ] **All plan screens are offline-readable** after first sync (Dexie mirror); generate/regenerate degrade to an offline state, not a route failure.
- [ ] **Safety-rules seed** present with default + conservative params; an edited rule changes the next generation's behavior (integration test — the editor UI is stage-09).
- [ ] i18n: every `plan` key present in en + scaffolded bn; key-parity check passes; no hardcoded strings (lint guard).

---

## 14. Test plan

Per [`./18-testing-quality-and-devops.md`](./18-testing-quality-and-devops.md). The safety layer gets the **most** testing and a dedicated `safety-coverage` CI gate at **100%** that blocks merge.

**Server unit (`bun test`, mocks for db/ai)** — `server/test/safety/**`, `server/src/safety/**/*.test.ts`:
- [ ] Each rule in `safety/rules/*` with **boundary tests** (e.g. exactly at the calorie floor, one below; sodium at cap ±1mg; protein g/kg edges; GI ceiling boundary).
- [ ] `evaluatePlan` phase ordering: a draft with an allergen + a sodium overage + a sub-floor total exercises phases 2→3→4→5 and yields `pass_adjusted` with the correct `adjustments[]` log.
- [ ] Red-flag gate flips conservative params (sodium 2000→1500, deficit→0, intensity→gentle).
- [ ] Refill is deterministic: removed prawn slot → safe fish/dal at matching calories, no reintroduced violation.
- [ ] Fallback templates: CI asserts **every** `(goal × conservative × condition-bucket)` template passes `evaluatePlan`.

**Property tests** (`fast-check`) — [`18`](./18-testing-quality-and-devops.md) §3.2:
- [ ] `∀ DietPlanDraft, Profile`: result diet daily total ≥ floor.
- [ ] `∀ DietPlanDraft (with allergens), allergic Profile`: zero allergen items in result.
- [ ] `∀ ExercisePlanDraft, condition Profile`: no movement whose `contraindications` intersect conditions.

**Persona regression** — `server/test/safety/personas.test.ts` ([`18`](./18-testing-quality-and-devops.md) §3.3): one test per persona asserting the exact §1 / `15` §6.5 outcomes and `outcome`/`requiresDoctorConfirm` values.

**Server integration (`bun test` + test Postgres)** — `server/test/integration/v1/plans/**`:
- [ ] `POST /v1/plans/generate` end-to-end with `MockProvider` emitting an **unsafe** draft → response is **safe**, `ai_requests` + `safety_evaluations` rows written, `plan.status='draft'`, idempotency replay returns the same plan.
- [ ] `intake_incomplete` → 409 before any provider call.
- [ ] `provider_error` path (mock throws) → either fallback plan (preferred) or `502` per contract; no partial unsafe persist.
- [ ] cache hit on identical input (no second provider call); budget breach → fallback served.
- [ ] activate archives prior active of same type; regenerate-stricter writes a second `ai_requests` and a fresh `safety_evaluations`.
- [ ] `GET /v1/plans/:id/doctor-summary` only for `requiresDoctorConfirm`, writes `phi.export`.
- [ ] "No raw error" test: forced timeouts/parse-failures still return a plan ([`18`](./18-testing-quality-and-devops.md) §3.4).

**Contract** (`packages/api-client` + server, shared Zod) — req/res for all §7 endpoints match.

**Frontend unit/component (vitest + Testing Library)** — `app-frontend/**/*.test.tsx`:
- [ ] Plan reveal renders hero + stage badge; `prefers-reduced-motion` disables continuous motion.
- [ ] Diet day tab REPLACE (no history spam); meal modal PUSH (Back closes); swap sheet PUSH; deep-link `?modal=meal&id=` cold-mounts.
- [ ] Movement panel renders `PlaceholderAsset` video + "stop if you feel…" for conservative users.
- [ ] Plan screens read from Dexie mirror with network offline (mocked) and still render.
- [ ] Shopping list aggregates correctly from a mirrored plan.

**E2E (Playwright)** — `e2e/`:
- [ ] Finish intake → generate → reveal → view diet + exercise → open meal/movement → (red-flag persona) doctor-confirm + summary, online then offline-reload.
- [ ] Visual regression on the reveal hero + plan cards, light/dark, en (bn scaffold).

**Coverage:** server overall ≥85% ([`18`](./18-testing-quality-and-devops.md) §2); `safety/**` = **100%** via the dedicated `safety-coverage` job.

---

## 15. Risks & mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| LLM emits an unsafe plan (crash diet, allergen, contraindicated movement) | High | Critical | The whole safety layer: deterministic rules, pre-fed constraints, property tests, persona tests, 100% coverage gate. The model is untrusted by design. |
| Over-aggressive safety adjustments make plans feel generic/bland (kills the "wow") | Medium | High | Catalog-driven refill at matching calories/macros from the user's *loved* foods first; regenerate-stricter before fallback; fallbacks are curated & local, not error screens; persona tests assert the plan still reflects the user. |
| Fallback overused → users get templates, not personalization | Medium | High | `safety_fallback_used` telemetry alarmed; bounded regenerate first; tune prompts/constraints; fallbacks still built from local catalog. |
| OpenAI latency/outage blocks the reveal | Medium | High | 30s/75s budgets → fallback template (never an error); `provider_error` offline-queues; reveal shows shimmer not a spinner-of-death. |
| Cost blow-up from regenerations/retries | Medium | Medium | Bounded loops (≤2 transport, ≤1 schema, ≤1 regenerate), low temp + seed for cache hits, response cache, per-user/day + global spend caps, `ai_requests.cost_usd` dashboard (stage-09). |
| PHI leaks to the model or logs | Low | Critical | De-identified `UserHealthProfile` (no name/phone/DOB; `ref` hash); safety engine uses cleartext **codes** not encrypted detail; `rawOutput` 🔒 server-only + retention-capped; pino redaction ([`16`](./16-auth-security-and-privacy.md)). |
| `15` taxonomy vs `11` `rule_type` enum mismatch | Low | Medium | Documented mapping (§6): `15`'s named rules implemented as parameterized variants of `11`'s enum types; no new enum values without an engineering release. |
| Doctor-confirm friction frustrates red-flag users | Low | Medium | Calm, supportive copy ("we'll be careful", shareable summary), non-blocking sheet — the plan is usable; the summary is a gift to share, not a gate. |
| Plan/sync server-authoritative conflicts overwrite client view | Low | Low | Plans never written via outbox; server-wins is the only policy; client mirror is read-only ([`14`](./14-offline-first-and-sync.md)). |
