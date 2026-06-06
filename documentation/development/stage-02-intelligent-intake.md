# Stage 2 — The Intelligent Intake

> **Purpose:** Build the conditional, multi-step, **URL-driven** intake wizard — the heart of Ohonik Care — that turns "another health app" into "this app *gets* me." Captures goal → body → health → meds → daily-life → food → home, branches on conditions, fires the **safety checkpoint** for red-flag users, records **consent**, persists everything **offline-first** to `intake_sessions`, and on completion projects answers into the normalized `UserHealthProfile` tables that Stage 4 consumes.
>
> **Reads with:** [`./13-url-routing-and-navigation.md`](./13-url-routing-and-navigation.md) · [`./11-data-model-and-api.md`](./11-data-model-and-api.md) · [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md) · [`./12-design-system-and-ui.md`](./12-design-system-and-ui.md) · [`./15-ai-and-asset-pipeline.md`](./15-ai-and-asset-pipeline.md) · [`./17-i18n-and-localization.md`](./17-i18n-and-localization.md) · [`./16-auth-security-and-privacy.md`](./16-auth-security-and-privacy.md) · [`./18-testing-quality-and-devops.md`](./18-testing-quality-and-devops.md)
>
> **Stages:** depends on [`./stage-01-auth-and-profile.md`](./stage-01-auth-and-profile.md); feeds [`./stage-03-libraries-and-asset-pipeline.md`](./stage-03-libraries-and-asset-pipeline.md) (catalogs) and [`./stage-04-ai-plans-and-safety-layer.md`](./stage-04-ai-plans-and-safety-layer.md) (the reveal).

---

## 1. Objective & why it matters

> *"It doesn't feel like a form — it feels like a thoughtful friend asking good questions, one at a time."* — user-journey §3A.

The intake is where the single most important emotional transition happens: **Skeptical → Seen** (user-journey §8). It is the engine of the whole experience (user-journey Part 4). This stage must deliver:

- **Conditional depth, not breadth.** A healthy 22-year-old (Rakib) gets a short path; a 52-year-old with two conditions (Mr. Karim) gets a careful, thorough one. Branching is driven by the answers, joined from `health_conditions.followUps`.
- **Safety from the first question.** Allergies are **HARD exclusions**; red-flag conditions (pregnancy, CKD, heart, uncontrolled diabetes, severe hypertension, eating-disorder history, under-18) trigger the **safety checkpoint** — calm "we'll be careful + please confirm with your doctor + here's a summary to share" (user-journey §3C/3D, Part 7). The safety layer itself is Stage 4; this stage *captures the inputs and consent* and renders the checkpoint UI.
- **A caring feel.** One thing at a time · always explain *why* ("we ask this to keep your plan safe") · reassure on sensitive topics · show it's listening · **skip-and-return with nothing lost** (user-journey Part 4 design principles).
- **Offline-first & resumable.** A user can pause mid-flow, lose connectivity, relaunch, and land **exactly** on their saved step ([`./13`](./13-url-routing-and-navigation.md) §6.2, [`./14`](./14-offline-first-and-sync.md) §2).

**Output of this stage:** a completed `intake_sessions` projected into `profiles`, `goals`, `user_health_conditions`, `user_medications`, `user_allergies`, `food_preferences`, `lifestyle`, `home_setup`, `consents` — i.e. the canonical sources from which [`./15`](./15-ai-and-asset-pipeline.md) §3 assembles `UserHealthProfile`. This stage does **not** generate a plan (that's Stage 4); on completion it routes the user toward the reveal.

---

## 2. Prerequisites / depends-on

| Needs from prior stages | Where |
|---|---|
| Auth + session (phone+name+password), `requireAuth` loader, `next=` round-trip | [`./stage-01-auth-and-profile.md`](./stage-01-auth-and-profile.md), [`./16`](./16-auth-security-and-privacy.md) |
| `profiles` table + `/v1/profile` bundle, PHI audit (`phi.read`/`phi.write`) | [`./stage-01-auth-and-profile.md`](./stage-01-auth-and-profile.md), [`./11`](./11-data-model-and-api.md) §3.1, §7 |
| Dexie DB, outbox, sync engine (`/v1/sync/push`, `/v1/sync/pull`), conflict table | [`./14`](./14-offline-first-and-sync.md) — `intake_session` is already a registered sync entity |
| HashRouter + `useUrlState` + `useStep`/`useModal`/`useSheet`/`<UrlSheet>` primitives | [`./13`](./13-url-routing-and-navigation.md) §5–§7 |
| `@ohonik/design-system` primitives (`OptionCard`, `FormField`, `Select`, `NumberStepper`, `SafetyBanner`, `BottomSheet`…) | [`./12`](./12-design-system-and-ui.md) §11 |
| `@ohonik/i18n` config + `intake` namespace scaffold | [`./17`](./17-i18n-and-localization.md) §4, §5 |
| `@ohonik/types` Zod source-of-truth + `@ohonik/api-client` | [`./10`](./10-architecture-and-repo.md), [`./11`](./11-data-model-and-api.md) |

**Tables that already exist in the schema** (from [`./11`](./11-data-model-and-api.md) §3): `intake_sessions`, `health_conditions`, `medications`, `allergens`, `user_health_conditions`, `user_medications`, `user_allergies`, `food_preferences`, `lifestyle`, `home_setup`, `consents`, `goals`. This stage **uses** them; it does not redefine them (see §7).

---

## 3. Scope

### In scope
- The full **URL-driven branching wizard** at `#/intake?step=…&section=…` with PUSH-per-step history.
- **Data-driven question schema** (`GET /v1/intake/schema`) so the wizard is rendered from server config + catalog `followUps`, not hardcoded.
- **Autosave per step** to Dexie + outbox, server-merged via `PATCH /v1/intake/session`; **resume** via `GET /v1/intake/session`.
- **Branching logic**: condition follow-ups (`?section=`), under-18 extra-care, goal-detail safe-pace echo, fasting/Ramadan, home-object selection.
- **Hard allergen capture** and the **red-flag → safety-checkpoint** UI (calm banner + doctor-share offer; the *evaluation* is Stage 4).
- **Consent & privacy step** writing `consents('health_data')`, `consents('privacy')`, optional `consents('marketing')` / `consents('doctor_share')`.
- **Completion projection** (`POST /v1/intake/session/complete`) into the normalized tables, with required-step validation.
- **Catalog seed data** for `health_conditions` (with `followUps`), `medications`, `allergens`.
- **i18n keys** (`intake` namespace, en complete + bn scaffold), reassurance/help/why-we-ask microcopy.
- **Analytics** for step funnel, branch hits, drop-off, resume.
- The **`requireIntakeComplete` guard** completing its contract (Stage 1 introduced the loader; this stage flips the status that satisfies it).

### Out of scope (explicitly later stages)
- **Plan generation, the safety rules engine, doctor-summary content generation** → [`./stage-04-ai-plans-and-safety-layer.md`](./stage-04-ai-plans-and-safety-layer.md). (This stage renders the checkpoint *moment* and offers the share, but the generated summary is Stage 4; before then the share CTA is disabled with a "ready after we build your plan" note.)
- **Library browse / asset generation** → Stage 3. (We seed catalogs here; we reference `food_library`/`exercise_library` ids in `loves/dislikes/objects` opportunistically once Stage 3 lands, but free-text is always allowed.)
- **The reveal screen** (`#/today`/plan reveal) → Stage 4/5. This stage's `reveal` step is a thin "building your plan…" handoff that calls Stage 4's generate.
- **Editing health from `#/profile`** post-intake → Stage 1/6 (re-shape). The intake itself is one-time + resumable; re-edits go through profile.
- **SMS OTP** — designed-not-active per locked decision #7; no intake gating on verification.

---

## 4. Deliverables

| # | Deliverable | Where it lives |
|---|---|---|
| D1 | `IntakeAnswers`, `IntakeStepId`, `IntakeSchema`, `FollowUpQuestion`, `BranchFlags`, `IntakeStepRequest`, `IntakeProjection` Zod schemas | `@ohonik/types` |
| D2 | Intake API: `GET/POST/PATCH /v1/intake/session`, `POST /v1/intake/session/complete`, `GET /v1/intake/schema` | `/server` |
| D3 | Completion **projector** service (answers → normalized tables, idempotent) | `/server` |
| D4 | Catalog seed: `health_conditions` (+`followUps`), `medications`, `allergens` | `/server` + `/infra` seed |
| D5 | `#/intake` screen shell + 12 step components + branch sub-sections | `/app-frontend` |
| D6 | `useIntake` hook (Dexie read + outbox write + URL step driver) | `/app-frontend` |
| D7 | `intake` i18n namespace (en complete, bn scaffolded) | `@ohonik/i18n` |
| D8 | `@ohonik/api-client` intake methods | `@ohonik/api-client` |
| D9 | Tests: unit (projector, branching, conflict-merge), component (steps), e2e (4 personas, resume, offline, back-stack) | per [`./18`](./18-testing-quality-and-devops.md) |
| D10 | Analytics events wired (§13) | both layers |

---

## 5. Step / branch map (canonical)

The **URL-facing step ids are the contract** from [`./13`](./13-url-routing-and-navigation.md) §6.1. `intake_sessions.current_step` mirrors them. Doc [`./11`](./11-data-model-and-api.md) §3.2 lists shorter aliases in a comment; we treat the §13 ids as canonical and keep an explicit alias map (so the server `currentStep` value and the URL `?step=` agree). **All persistence uses the canonical id.**

```
welcome → intent → goal-detail → body-baseline → health → medications →
daily-life → food-world → home-setup → [safety-checkpoint] → consent → reveal
```

| Canonical `?step=` id | §11 alias | Question (i18n) | Writes into `answers.*` | Branches |
|---|---|---|---|---|
| `welcome` | `welcome` | "Tell us about you" intro + start | — | always shown; not in `completedSteps` |
| `intent` | `intent` | "What would you love to achieve?" | `goal.type` | **branches the whole plan** (7 goal types) |
| `goal-detail` | `goal` | "How much, by when?" | `goal.target`, `goal.timeline`, `goal.area` | shown unless `intent ∈ {feel_better}`; for `tone_area` adds `area`; echoes server `safePace` |
| `body-baseline` | `body` | age/sex/height/weight/measurements/blood group | `body.*` | **age < 18 → `under18` flag** (extra-care + parental note); `sex=female` enables pregnancy sub-section in `health` |
| `health` | `health` | grouped, sensitive condition screening | `health.conditions[]`, per-condition `detail` | **THE branching chapter** — each selection opens a `?section=` follow-up |
| `medications` | `medications` | regular meds & supplements | `medications[]` | skippable; informs safety limits |
| `daily-life` | `lifestyle` | sleep/work/commute/activity/sports/stress | `lifestyle.*` | — |
| `food-world` | `food` | diet/halal/loves/dislikes/allergies/meals/fasting/cook/budget | `food.*`, `food.allergies[]` | **allergies = HARD exclusions**; `fasting=ramadan` flag |
| `home-setup` | `home` | space/objects/privacy/intensity/time/minutes/days | `home.*` | objects shape exercise plan |
| `safety-checkpoint` | `safety` | calm red-flag care message + doctor-share offer | `safety.acknowledged`, `safety.wantsDoctorSummary` | **only present when `branchFlags.redFlag === true`** (see §5.3) |
| `consent` | `consent` | plain-language privacy + consents | `consents.*` | always shown (required) |
| `reveal` | `review` | "building your plan…" handoff | — | calls Stage 4 generate; not a question |

### 5.1 `health` sub-sections (`?section=`)

Sub-sections are the conditional follow-ups, joined from `health_conditions.followUps`. Each is **its own PUSH history entry** so Back returns the user to the condition list, not out of the whole chapter ([`./13`](./13-url-routing-and-navigation.md) §6.3).

| `?section=` | Triggered by selecting (condition code) | Follow-up captures | Red-flag? |
|---|---|---|---|
| `heart` | `heart_disease` | type, controlled?, doctor-cleared for activity? | **yes** |
| `blood-pressure` | `hypertension` | controlled?, severe? (→ `hypertension_severe`), meds? | severe → **yes** |
| `diabetes` | `prediabetes` / `diabetes_t2` | type, controlled? (→ `diabetes_uncontrolled`), on insulin? | uncontrolled → **yes** |
| `kidney` | `ckd` | stage (1–5 → `ckd_advanced` if ≥4), on dialysis?, doctor advice? | **yes** |
| `pregnancy` | `pregnancy` | weeks, trimester, complications?, doctor-following? | **yes** |
| `thyroid` | `thyroid` / `autoimmune` | type, controlled?, meds? | no |
| `clotting` | `clotting_disorder` | on blood thinners? (links meds) | no (caution) |
| `joints` | `joint_injury` / `recent_surgery` | site, recent surgery date, mobility limits | no (movement caution) |
| `digestive` | `digestive` | type, trigger foods | no |
| `breathing` | `asthma` / `respiratory` | severity, exercise-induced? | no (intensity caution) |
| `dizziness` | (stamina/migraine flag) | frequency, on-exertion? | no |
| `mental-wellbeing` | `eating_disorder_history` | sensitive, optional, non-judgemental | **yes** |

> **Sensitivity rule:** the `mental-wellbeing` / eating-history section is **opt-in and skippable**, framed with maximum warmth ([`./17`](./17-i18n-and-localization.md) `intake.health.eating.*`). It is never required, but if disclosed it sets the `eating_disorder_history` red flag (conservative, no-deficit downstream).

### 5.2 Branch derivation (server-computed `branchFlags`)

`PATCH /v1/intake/session` recomputes `branchFlags` from the merged answers each save (single source of truth, so the URL/UI never decides safety):

```ts
// @ohonik/types — recomputed server-side, mirrored to Dexie & used by the wizard
export const BranchFlags = z.object({
  under18:          z.boolean(),   // body.ageYears < 18  (also condition under_18)
  pregnancy:        z.boolean(),
  redFlag:          z.boolean(),   // ANY red-flag condition/flag present (drives safety-checkpoint step)
  conservative:     z.boolean(),   // redFlag || under18  (Stage 4 reads this too)
  redFlagCodes:     z.array(z.string()),  // e.g. ['ckd','hypertension_severe']
  requiresDoctorConfirm: z.boolean(),     // mirror of red-flag set (UI hint; Stage-4 is authoritative)
});
```

**Red-flag set (canonical, from [`./15`](./15-ai-and-asset-pipeline.md) §6.3):**
`pregnancy` · `ckd` / `ckd_advanced` · `heart_disease` · `diabetes_uncontrolled` · `hypertension_severe` · `eating_disorder_history` · `under_18`.

> The intake **captures** flags and renders the calm checkpoint; the **authoritative** `conservative_mode` / `requiresDoctorConfirm` decisions are re-derived by the Stage-4 safety engine from the projected tables — never trusted from the client.

### 5.3 Safety-checkpoint step insertion

`safety-checkpoint` is injected into the step sequence **only when `branchFlags.redFlag === true`**. Because each step is a history entry and the *next-step* decision is computed from `branchFlags` (server-mirrored), the step appears for Mr. Karim and Sadia but is skipped entirely for Nusrat/Rakib — and pressing Back never lands on a step the user never saw ([`./13`](./13-url-routing-and-navigation.md) §6.3).

```ts
// app-frontend: next-step resolver (pure function of step + branchFlags)
const ORDER: IntakeStepId[] = [
  'welcome','intent','goal-detail','body-baseline','health','medications',
  'daily-life','food-world','home-setup','safety-checkpoint','consent','reveal',
];
function nextStep(cur: IntakeStepId, f: BranchFlags): IntakeStepId {
  let i = ORDER.indexOf(cur) + 1;
  while (i < ORDER.length) {
    const s = ORDER[i];
    if (s === 'safety-checkpoint' && !f.redFlag) { i++; continue; }     // skip if not red-flag
    if (s === 'goal-detail' && currentGoalIsFeelBetter()) { i++; continue; }
    return s;
  }
  return 'reveal';
}
```

---

## 6. Workstreams (granular task checklists)

### 6.1 Shared packages

**`@ohonik/types`**
- [ ] Define `IntakeStepId` union (canonical ids from §5) + `STEP_ALIAS` map (canonical ↔ §11 short alias).
- [ ] Define `IntakeAnswers` (deep, conditional): `goal`, `body`, `health`, `medications`, `food`, `lifestyle`, `home`, `safety`, `consents` sub-objects, all `.partial()`-friendly for autosave.
- [ ] Define `FollowUpQuestion` (matches `health_conditions.followUps`): `{ id, kind: 'single'|'multi'|'number'|'bool'|'text'|'date', labelKey, options?, redFlagIf?, setsConditionCode? }`.
- [ ] Define `IntakeSchema` (`{ steps: StepDef[], conditions: ConditionDef[], allergens, medications }`) returned by `GET /v1/intake/schema`.
- [ ] Define `BranchFlags` (§5.2), `IntakeSession` (mirror of [`./11`](./11-data-model-and-api.md) §3.2), `IntakeStepRequest`, `IntakeCompleteResponse`, `IntakeProjection`.
- [ ] Per-step **field-level Zod validators** (e.g. `BodyBaseline` requires age 13–100, height 80–250cm, weight 25–300kg) reused on both client & server.
- [ ] Register `intake_session` payload schema with the sync entity validator map ([`./14`](./14-offline-first-and-sync.md) §6.2).
- [ ] Unit: every `IntakeAnswers` sub-schema round-trips; `STEP_ALIAS` is bijective.

**`@ohonik/api-client`**
- [ ] `intake.getSession()`, `intake.startSession()`, `intake.saveStep(req)`, `intake.complete(idemKey)`, `intake.getSchema({ etag })`.
- [ ] Wire `Idempotency-Key` on `complete` ([`./11`](./11-data-model-and-api.md) §6).
- [ ] ETag-aware `getSchema` (304 → cached).

**`@ohonik/i18n`**
- [ ] Author `en/intake.json` (complete) per §12; mirror `bn/intake.json` (values `__UNTRANSLATED__`-prefixed where Bangla pending) per [`./17`](./17-i18n-and-localization.md) §5.
- [ ] Add `intake` to the namespace registry's lazy import map ([`./17`](./17-i18n-and-localization.md) §6) — already listed; ensure both en/bn entries resolve.

### 6.2 Server (Bun + Hono + Drizzle)

- [ ] **Route module** `server/src/modules/intake/` (`routes.ts`, `service.ts`, `projector.ts`, `schema.ts`, `branchFlags.ts`).
- [ ] `GET /v1/intake/session` — get/create the user's `in_progress` session; returns `IntakeSession`. Writes `phi.read` audit row.
- [ ] `POST /v1/intake/session` — start (or **restart**: archive prior to `abandoned`, create fresh). Idempotent for an existing `in_progress`.
- [ ] `PATCH /v1/intake/session` — merge a step's `answers`, append `step` to `completedSteps`, **recompute `branchFlags`** (`branchFlags.ts`), bump `version`, set `currentStep = max(server, client)` (resume never regresses, [`./14`](./14-offline-first-and-sync.md) §8.1). `409 conflict` on stale `version`.
- [ ] `GET /v1/intake/schema` — assemble from a static step config + `health_conditions.followUps` join + active `medications`/`allergens`; `ETag` from a hash of catalog `updated_at` max. `200 IntakeSchema`.
- [ ] `POST /v1/intake/session/complete` — `Idempotency-Key` required; validate **required steps complete** (`intent`, `body-baseline`, `health`, `food-world`, `home-setup`, `consent`; `goal-detail` required unless `feel_better`; `safety-checkpoint` ack required iff `redFlag`); run **projector** (§6.2 below); set `status='completed'`, `completedAt`; write `consents('health_data')`. `422 unprocessable` listing missing steps in `details`.
- [ ] **Projector** (`projector.ts`) — in **one DB transaction**, idempotent (re-running on the same session yields the same rows; use upsert on natural keys):
  - [ ] `profiles`: DOB (from age+today, or stored), sex, height, weight, measurements, bloodGroup, `isPregnant`/`pregnancyWeeks` (from pregnancy section), compute `bmi`.
  - [ ] `goals`: type, target, timeline, area, `currentStage='foundation'`, **server-set `safePace`** (gentle, never crash — e.g. ≤0.5kg/wk; pregnancy → maintenance/nourish). (`safePace` echoed back during `goal-detail` save; see §8.)
  - [ ] `user_health_conditions`: one row per selected condition + `detail` from its section; unique `(userId, conditionCode)` upsert; tombstone removed ones (`deletedAt`).
  - [ ] `user_medications`: catalog code or free-text + dosage.
  - [ ] `user_allergies`: catalog code or free-text + severity — **HARD exclusions** (never silently dropped).
  - [ ] `food_preferences`, `lifestyle`, `home_setup`: 1:1 upsert by `userId`.
  - [ ] `consents`: `health_data`, `privacy`, and any opted `marketing`/`doctor_share` with `policyVersion`.
  - [ ] All projected rows are syncable entities → bump `version`, append to server `change_log` so other devices pull them ([`./14`](./14-offline-first-and-sync.md) §7.3).
- [ ] **`safePace` computation** in `service.ts` (deterministic, conservative; reused by Stage 4's profile assembler — keep a single helper).
- [ ] PHI audit: every read/write of health columns writes `audit_log` per [`./16`](./16-auth-security-and-privacy.md).
- [ ] **Catalog seed** (`server/src/db/seed/`): `health_conditions` with `group`, `severity`, `isRedFlag`, `nameEn`/`nameBn`, and `followUps` JSON (§5.1); `medications` (common BD: `metformin`, `amlodipine`, `losartan`, `atenolol`, `warfarin`, `levothyroxine`, `insulin`, `omeprazole`, statins…) with `class`/`interactsWith`; `allergens` (`prawn`, `shellfish`, `fish`, `peanut`, `tree_nut`, `milk`, `egg`, `gluten`, `soy`, `sesame`, `mustard`). Make seed **idempotent** (upsert by `code`).
- [ ] Validate sync-push path: `intake_session` ops arriving via `/v1/sync/push` hit the **same** service merge logic (recompute `branchFlags`) — no divergence between REST and sync ([`./11`](./11-data-model-and-api.md) §11 note).
- [ ] Tests: projector idempotency; required-step validation; `branchFlags` derivation per condition; restart archives prior session; ETag on schema.

### 6.3 app-frontend (React 19 + Vite)

- [ ] **Route** `#/intake` registered with `requireAuth` (NOT `requireIntakeComplete`, else infinite redirect) — already in [`./13`](./13-url-routing-and-navigation.md) §2; add the chunk.
- [ ] **Resume resolver**: on mount with no `?step=`, REPLACE to `intakeSession.current_step ?? 'welcome'` ([`./13`](./13-url-routing-and-navigation.md) §6.2). Source from Dexie (offline-ok).
- [ ] **`<IntakeScreen>` shell** (composite, lives in app per [`./12`](./12-design-system-and-ui.md) §11.6 `IntakeStep`): header with `ProgressBar` (step N of M, where M excludes skipped branches), Back affordance (relies on hardware/browser Back), "Skip for now" where allowed, glassmorphic chrome.
- [ ] **`useIntake()` hook**: `{ session, answers, branchFlags, step, saveAnswer(patch), goNext(), goToStep(id), skip() }`. Reads from Dexie via `intake.repo`; writes optimistically (Dexie + outbox) then `goToStep` via `useStep('intake')` (PUSH).
- [ ] **`useStep('intake')`** drives `?step=` (PUSH); `?section=` for follow-ups (PUSH) via `setSection`.
- [ ] **Step components** (`src/screens/intake/steps/`), each pure-from-URL:
  - [ ] `WelcomeStep` — intro, single "Let's start" → `goToStep('intent')`.
  - [ ] `IntentStep` — `OptionCard` grid of 7 goals ([`./12`](./12-design-system-and-ui.md) §11.2 "workhorse of the intake"); single-select; help text per option.
  - [ ] `GoalDetailStep` — target/timeline via `NumberStepper`/`Input`; renders the server **safe-pace echo** ("we'll aim for a steady ~0.5 kg/week"); `area` selector for `tone_area`.
  - [ ] `BodyBaselineStep` — age (or DOB), sex `RadioGroup`, height/weight with unit `suffix`, optional measurements, blood group `Select`. Under-18 → inline parental-guidance note.
  - [ ] `HealthStep` — grouped condition `CheckboxGroup`/`Chip` multi-select; selecting a condition with `followUps` opens its `?section=` follow-up sheet/sub-step; reassurance microcopy on entry; the eating-history group is opt-in.
  - [ ] `health/sections/*` — one component per `?section=` (§5.1), rendered from `FollowUpQuestion[]`.
  - [ ] `MedicationsStep` — `Select` (searchable) from catalog + free-text add + dosage; skippable.
  - [ ] `DailyLifeStep` — occupation/sleep/activity/commute/sports/stress.
  - [ ] `FoodWorldStep` — diet/halal toggle, loves/dislikes `Chip` input (catalog-assisted once Stage 3, free-text always), **allergies multi-select (with "we'll exclude these completely, always" help)**, meals/day, meal times, fasting (`none`/`ramadan`/`intermittent`), who cooks, budget tier.
  - [ ] `HomeSetupStep` — space, objects (`OptionCard` grid: chair, water bottles, bag, wall, towel, stairs, rice bag…), privacy preference, intensity comfort, preferred time, session minutes, days/week.
  - [ ] `SafetyCheckpointStep` — `SafetyBanner variant="conservative"` ([`./12`](./12-design-system-and-ui.md) §11.4): calm title, doctor-confirm copy, **"Get a summary to share" CTA** (disabled with "ready once your plan is built" note — actual summary is Stage 4 at `?modal=doctor-summary`), an "I understand" acknowledge sets `safety.acknowledged`.
  - [ ] `ConsentStep` — plain-language privacy note; required `health_data` + `privacy` toggles; optional `marketing`/`doctor_share`; link to `#/legal/privacy` & `#/legal/consent`; cannot proceed without required consents (`SafetyBanner variant="blocker"` if attempted).
  - [ ] `RevealStep` — "building your plan…" `ProgressBar`; if offline → friendly "we'll build it the moment you're back online" (AI is network-gated, [`./14`](./14-offline-first-and-sync.md) §2); on success calls Stage 4 generate then `navigate('/today', { replace: true })`.
- [ ] **`FormField` "why we ask this"** info popover on every sensitive field ([`./12`](./12-design-system-and-ui.md) §11.2) carrying `intake.*.why` copy.
- [ ] **Validation**: per-step Zod from `@ohonik/types`; inline `error` + `role="alert"`; block `goNext()` until valid; allow `skip()` only on non-required steps.
- [ ] **Prefetch** the next-likely step chunk while answering ([`./13`](./13-url-routing-and-navigation.md) §10).
- [ ] **Guard completion**: on `complete` success, flip cached `intake_sessions.status='completed'` in Dexie so `requireIntakeComplete` passes immediately offline.
- [ ] Reduced-motion + a11y: focus moves to step heading on step change; `OptionCard` space/enter; `aria-current` on progress.
- [ ] Tests: step components render from URL; branch into `?section=kidney`, Back returns to condition list; required-step gating; consent blocker.

### 6.4 controller-frontend (Next.js static export)

Minimal here — catalog management is fully specified in [`./stage-09-controller-admin.md`](./stage-09-controller-admin.md). This stage only needs the **data** to exist (seed). Optional convenience:
- [ ] (Optional, can defer to Stage 9) Read-only **catalog viewer** at `/libraries/conditions` to verify `followUps` seed renders. CRUD + `followUps` editor is Stage 9.

---

## 7. Data model additions / changes

**No new tables.** All intake tables are already defined in [`./11`](./11-data-model-and-api.md) §3 (`intake_sessions`, `health_conditions`, `medications`, `allergens`, `user_health_conditions`, `user_medications`, `user_allergies`, `food_preferences`, `lifestyle`, `home_setup`, `consents`) and `goals`/`profiles` in §3.1/§4.1. This stage **populates and wires** them.

Clarifications / conventions this stage pins down (no schema change, just usage contracts):

| Column | This stage's contract |
|---|---|
| `intake_sessions.current_step` | stores the **canonical §5 id** (== URL `?step=`); resume never regresses (max merge, [`./14`](./14-offline-first-and-sync.md) §8.1). |
| `intake_sessions.answers` (jsonb 🔒) | shape = `IntakeAnswers` (D1). Working copy; projected on complete. PHI — audited. |
| `intake_sessions.branchFlags` (jsonb) | shape = `BranchFlags` (§5.2). **Server-computed only.** |
| `intake_sessions.completedSteps` | canonical ids; drives the progress bar denominator (minus skipped branches). |
| `health_conditions.followUps` (jsonb) | shape = `FollowUpQuestion[]` (D1); authored in seed (§6.2), editable in controller (Stage 9). |
| `health_conditions.isRedFlag` | drives `safety-checkpoint` injection; canonical red-flag set per §5.2. Severe sub-states (`hypertension_severe`, `ckd_advanced`, `diabetes_uncontrolled`) are **derived in the follow-up section** and stored as their own condition codes via `setsConditionCode`. |
| `user_allergies` | **HARD exclusion** — projector never drops; allergy *removals* are conflict-cautious ([`./14`](./14-offline-first-and-sync.md) §8.4). |
| `consents.policyVersion` | from a `PRIVACY_POLICY_VERSION` constant; bumping it re-prompts on next intake/profile edit. |
| `goals.safePace` (jsonb) | **server-set**, never client-set; conservative. |

> **Seed migration:** add a `0002_seed_catalogs` (or seed script invoked by `bun run db:seed`) populating the three catalogs. Idempotent upsert by `code`. Lives under `/infra` or `/deploy` seed scripts ([`./10`](./10-architecture-and-repo.md)).

---

## 8. API endpoints added

All under `/v1`, JWT (`user` role) per [`./16`](./16-auth-security-and-privacy.md). These match [`./11`](./11-data-model-and-api.md) §8 verbatim; signatures below are the build contract.

| Method | Path | Auth | Req | Res |
|---|---|---|---|---|
| GET | `/v1/intake/session` | user | – | `200 IntakeSession` (creates if none) |
| POST | `/v1/intake/session` | user | `{ restart?: boolean }` | `200 IntakeSession` |
| PATCH | `/v1/intake/session` | user | `IntakeStepRequest { step, answers: Partial<IntakeAnswers>, version }` | `200 IntakeSession` (merged; `branchFlags` recomputed). `409 conflict` (stale version), `400 validation_error` |
| POST | `/v1/intake/session/complete` | user + `Idempotency-Key` | – | `200 IntakeCompleteResponse { intakeSession, projected: { profile, goal, conditions, medications, allergies, foodPreferences, lifestyle, homeSetup, consents } }`. `422 unprocessable { details: { missingSteps: IntakeStepId[] } }` |
| GET | `/v1/intake/schema` | user | `If-None-Match` | `200 IntakeSchema` (ETag) / `304` |

**`IntakeStepRequest` (D1):**
```ts
export const IntakeStepRequest = z.object({
  step: IntakeStepId,
  answers: IntakeAnswers.partial(),     // only this step's slice
  version: z.number().int(),            // optimistic concurrency
});
```

**`PATCH` server behavior:** validate `answers` against the step's slice schema → deep-merge into `answers` jsonb (per-key last-writer, matching the sync merge in [`./14`](./14-offline-first-and-sync.md) §8.1) → recompute `branchFlags` → `currentStep = max(server,client)` → `completedSteps = union(server, [step])` → `version+1` → return full session. **The server response is authoritative**; the client reconciles its Dexie copy.

**`goal-detail` safe-pace round-trip:** when `step='goal-detail'`, the PATCH response includes the recomputed `goal.safePace` inside `answers.goal` so the UI can echo "we'll aim for a steady ~0.5 kg/week" (user-journey §3A "sets a safe, realistic pace and says so").

**Offline note:** the app-frontend primarily mutates the session via the **outbox → `/v1/sync/push`** (`entity: 'intake_session'`), not direct PATCH; both paths run the same merge service ([`./11`](./11-data-model-and-api.md) §11). Direct PATCH exists for online-first / first-write scenarios. `complete` is **online-only** (it kicks off network-gated generation in the next step) — see §10.

---

## 9. URL routes & UI states added

Per [`./13`](./13-url-routing-and-navigation.md) §3 conventions (exact param names; PUSH/REPLACE policy):

| URL | Meaning | Policy |
|---|---|---|
| `#/intake` | wizard root; resume resolver REPLACEs to saved step | REPLACE (resolver) |
| `#/intake?step=<id>` | the active step (canonical ids §5) | **PUSH** per step |
| `#/intake?step=health&section=<sub>` | a condition follow-up (§5.1) | **PUSH** |
| `#/intake?step=safety-checkpoint` | red-flag care moment (only if `redFlag`) | **PUSH** |
| `#/intake?step=reveal` | "building your plan…" handoff | **PUSH** |
| `#/intake?step=consent&sheet=privacy-details` | privacy detail bottom-sheet (optional deep view) | **PUSH** (`<UrlSheet name="privacy-details">`) |

- **Back walks the user's actual path** (including only branches they saw) with zero custom back-stack code — overlays/steps *are* history entries ([`./13`](./13-url-routing-and-navigation.md) §4, §6.3).
- **Deep-link / "Continue your intake"**: `#/intake` (no step) → resolver lands on saved `current_step` from Dexie (offline-ok).
- **Reserved params** respected: `step`, `section`, `sheet` only; condition context rides as descriptive names if ever needed (none required here since `section` carries it).
- **`#/` resolver** (Stage 1/13 §8.3): session + intake-incomplete → REPLACE to `#/intake`. `requireIntakeComplete` (other screens) → redirect to `#/intake` until `status='completed'`.

---

## 10. Offline behavior (per [`./14`](./14-offline-first-and-sync.md))

| Capability | Offline? | Mechanism |
|---|---|---|
| Render any intake step + restore via URL | ✅ | URL = state; chunk + `intake` i18n precached by SW ([`./13`](./13-url-routing-and-navigation.md) §9.3, [`./17`](./17-i18n-and-localization.md) §6) |
| Read schema (questions, follow-ups, catalogs) | ✅ | `IntakeSchema` + catalogs (`health_conditions`/`medications`/`allergens`) are **pull-only catalogs**, pre-pulled into Dexie ([`./14`](./14-offline-first-and-sync.md) §2, [`./11`](./11-data-model-and-api.md) §1) |
| Answer steps / autosave / resume | ✅ | optimistic Dexie write to `intake_sessions` + one **outbox** op (`entity:'intake_session'`) per save ([`./14`](./14-offline-first-and-sync.md) §6) |
| `branchFlags` while offline | ✅ (provisional) | client computes a **provisional** mirror for UI flow; **server recompute is authoritative** on sync — both use the same `@ohonik/types` derivation helper to avoid drift |
| Complete intake → projection | ⚠️ deferred | the **projection** can run on sync, but `complete` triggers **network-gated plan generation** (Stage 4). Offline: mark session "ready to complete", show "we'll build your plan the moment you're back online" (RevealStep), drain on reconnect |
| AI plan generation / media | ❌ | network-required ([`./14`](./14-offline-first-and-sync.md) §2) |

**Sync touchpoints:**
- Dexie store `intake_sessions: 'id, user_id, status, current_step, updated_at, _dirty'` ([`./14`](./14-offline-first-and-sync.md) §4.3) — already declared.
- **Conflict policy** = client-wins-unless-server-newer; `answers` merged **per-step key** (last writer per step), `current_step = max(server,client)` so **resume never regresses** ([`./14`](./14-offline-first-and-sync.md) §8.1, handler `intakeAnswerMerge` §8.3).
- **Allergy safety override**: an offline allergy *removal* that conflicts is **not auto-applied** — keep the allergy, flag a `_conflict`, require explicit re-confirm ([`./14`](./14-offline-first-and-sync.md) §8.4). The intake UI must surface this.
- **Push-before-pull** ensures the server has the latest answers before it computes `branchFlags`/returns the session ([`./14`](./14-offline-first-and-sync.md) §7).

---

## 11. AI / asset involvement (per [`./15`](./15-ai-and-asset-pipeline.md))

This stage is **the input side** of the AI contract, with **no AI calls of its own** (plan generation is Stage 4):

- The completed, projected tables are exactly the sources [`./15`](./15-ai-and-asset-pipeline.md) §3.1 reads to **assemble `UserHealthProfile`** (`assembleHealthProfile.ts`). This stage's job is to make that assembly **valid**: `UserHealthProfile.parse(...)` must pass, else generation 409s as `intake_incomplete` ([`./15`](./15-ai-and-asset-pipeline.md) §3.3). The completion **required-step validation** (§6.2) is the guard that prevents that 409.
- **`safePace`** and the de-identification mapping (no name/phone/exact DOB to the model) are honored: the projector stores age-derived fields; the assembler de-identifies ([`./15`](./15-ai-and-asset-pipeline.md) §3.3).
- **Safety checkpoint UI only.** The deterministic safety engine, doctor-summary generation, and `?modal=doctor-summary` content are Stage 4 ([`./15`](./15-ai-and-asset-pipeline.md) §5–§6). This stage renders the calm `SafetyBanner` checkpoint and the (Stage-4-gated) share CTA.
- **Assets:** none generated here. Intake uses **icons (lucide-react)** and `OptionCard` art via the branded `PlaceholderAsset` only where a tasteful illustration slot exists (e.g. WelcomeStep hero) — persisting a `prompt` JSON per [`./15`](./15-ai-and-asset-pipeline.md)/[`./12`](./12-design-system-and-ui.md) §11.5 if such a slot is used. No real exercise/food imagery in intake.
- **`intake-assist` (later)** — `POST /v1/ai/intake-assist` for suggested follow-ups is explicitly **out of scope** ([`./15`](./15-ai-and-asset-pipeline.md) §4.3 "later").

---

## 12. i18n keys / namespaces (per [`./17`](./17-i18n-and-localization.md))

Namespace: **`intake`** (already registered, [`./17`](./17-i18n-and-localization.md) §4 — loaded on the `#/intake` route). Keys are lowercase dot-paths; domain codes reused as segments (e.g. `condition.ckd.label`). en complete now; bn scaffolded with `__UNTRANSLATED__` fallback.

Key skeleton (extends the [`./17`](./17-i18n-and-localization.md) §5 worked example):
```jsonc
{
  "title": "Tell us about you",
  "subtitle": "We'll build a plan that fits your food, your home, and your health — safely.",
  "cta": { "start": "Let's start", "next": "Continue", "back": "Back", "skip": "Skip for now",
           "finish": "Build my plan" },
  "progress": "Step {current} of {total}",
  "why": { "label": "Why we ask this", "default": "We ask this so we can keep your plan safe." },
  "intent": {
    "question": "What would you love to achieve?",
    "lose_weight":  { "title": "Lose weight",   "help": "We'll set a safe, realistic pace." },
    "build_muscle": { "title": "Build muscle",   "help": "Progressive home strength." },
    "get_stronger": { "title": "Get stronger",   "help": "Build real, usable strength." },
    "tone_area":    { "title": "Tone a specific area", "help": "Focus where you want." },
    "improve_stamina": { "title": "Improve stamina", "help": "Energy that lasts the day." },
    "manage_condition": { "title": "Manage a condition", "help": "Careful, doctor-aware coaching." },
    "feel_better":  { "title": "Just feel better", "help": "Gentle, sustainable habits." }
  },
  "goal_detail": { "question": "How much, and by when?",
    "safe_pace": "We'll aim for a steady {pace} — safe and lasting." },
  "body": { "title": "Tell us a little about your body",
    "no_judgement": "This is your starting point — no judgement, ever.",
    "under18": "Because you're under 18, we'll keep things extra gentle and suggest a parent or guardian helps." },
  "health": {
    "intro": "Now, the important part — your health.",
    "reassure": "Thanks for telling us — this helps us keep your plan safe and steady.",
    "group": { "cardio": "Heart & blood pressure", "metabolic": "Blood sugar", "renal": "Kidney",
               "reproductive": "Pregnancy", "other": "Other" },
    "eating": { "label": "Anything about eating or body image you'd like us to know?",
                "help": "Totally optional and private. We only ask so we can be kind and careful." },
    "allergy": { "label": "Any food allergies?", "help": "We'll exclude these completely, always." }
  },
  "section": { "kidney": { "stage": "What stage is it?", "dialysis": "Are you on dialysis?" },
               "pregnancy": { "weeks": "How many weeks?" } },
  "condition": { "hypertension": { "label": "High blood pressure" }, "ckd": { "label": "Kidney disease" },
                 "prediabetes": { "label": "Pre-diabetic" }, "pregnancy": { "label": "Pregnant" } },
  "medications": { "question": "Anything you take regularly?", "add": "Add a medicine", "skip_help": "You can skip this." },
  "daily_life": { "question": "What does a normal day look like?" },
  "food": { "question": "Let's talk food.", "loves": "Foods you love", "dislikes": "Foods you'd rather avoid",
            "budget": "Your budget", "fasting": { "ramadan": "I fast during Ramadan" } },
  "home": { "question": "And exercising at home?", "objects": "What do you have around?",
            "privacy": "I want to work out privately" },
  "safety_checkpoint": {
    "title": "We'll build a careful plan",
    "body": "Because of what you shared, we'll keep your plan gentle and safe.",
    "doctor": "We strongly recommend confirming it with your doctor.",
    "summary_cta": "Get a summary to share",
    "summary_pending": "Your summary will be ready once we've built your plan.",
    "ack": "I understand"
  },
  "consent": { "title": "Your privacy",
    "health_data": "I agree my health details are used only to keep my plan safe.",
    "privacy": "I've read the privacy note.",
    "marketing": "Send me tips & offers (optional).",
    "doctor_share": "I'm okay generating a doctor-shareable summary (optional).",
    "required_error": "Please accept the required items to continue." },
  "reveal": { "building": "Building your plan…", "offline": "We'll build it the moment you're back online." }
}
```

- Condition/allergen/medication **display labels** prefer server-localized `name_en`/`name_bn` from the catalogs (domain content, [`./17`](./17-i18n-and-localization.md) §0 path 2); the `intake` namespace covers **UI chrome + reassurance**.
- All numbers/units via `fmt` helpers ([`./17`](./17-i18n-and-localization.md) §9); never string-concat.
- bn: mirror file, same keys; CI key-parity check must pass ([`./17`](./17-i18n-and-localization.md) §13–14).

---

## 13. Analytics / telemetry events

Per [`./18`](./18-testing-quality-and-devops.md) telemetry conventions; no PHI in event payloads (use codes/booleans, never names or free-text health detail).

| Event | Props | Why |
|---|---|---|
| `intake_started` | `{ resumed:boolean }` | top-of-funnel; resume rate |
| `intake_step_viewed` | `{ step, section?, branchFlags:{under18,redFlag,pregnancy} }` | per-step funnel; **codes only** |
| `intake_step_completed` | `{ step, msOnStep }` | drop-off + friction by step |
| `intake_step_skipped` | `{ step }` | which optional steps get skipped |
| `intake_branch_opened` | `{ section }` | which condition follow-ups fire |
| `intake_redflag_flagged` | `{ codes:string[] }` | red-flag prevalence (condition codes only) |
| `intake_safety_checkpoint_viewed` | `{ codes:string[] }` | does the checkpoint render |
| `intake_doctor_summary_requested` | `{}` | demand for the share (even though Stage-4 gated) |
| `intake_consent_recorded` | `{ kinds:string[], policyVersion }` | consent compliance audit |
| `intake_completed` | `{ totalMs, stepsSeen:number, redFlag:boolean }` | conversion to reveal |
| `intake_resumed_offline` | `{ step }` | offline-restore working |
| `intake_conflict_surfaced` | `{ entity, reason }` | sync/allergy conflict UX |

---

## 14. Acceptance criteria / Definition of Done

- [ ] Visiting `#/intake` with no `?step=` REPLACEs to the saved `current_step` (or `welcome`), **online and offline**.
- [ ] Each `goNext()` PUSHes `?step=`; **hardware/browser Back walks back** through only the steps/branches the user saw (Playwright back-stack test passes).
- [ ] Selecting `ckd`/`pregnancy`/`heart_disease`/severe-BP/uncontrolled-diabetes/eating-history, or age < 18, **inserts `safety-checkpoint`** and sets `branchFlags.redFlag`; selecting none **skips it entirely**.
- [ ] A condition with `followUps` opens `?section=`; **Back from a section returns to the condition list**, not out of `health`.
- [ ] Allergies entered are projected to `user_allergies` and **never silently dropped**; an offline allergy-removal conflict is surfaced, not auto-applied.
- [ ] Every save persists to Dexie + outbox **before** any network; killing the network mid-intake loses **nothing**; relaunch resumes on the exact step.
- [ ] `branchFlags` shown to the user always matches the **server recomputation** after sync (same `@ohonik/types` helper).
- [ ] `complete` validates required steps; missing steps return `422` with `details.missingSteps`; the UI deep-links the user to the first missing step.
- [ ] On `complete`, the projector writes all 9 normalized targets in **one transaction**, **idempotently** (re-run = same rows), bumps versions, and emits change-log entries other devices pull.
- [ ] After completion, `intake_sessions.status='completed'` (server + Dexie); `requireIntakeComplete` now passes and `#/today`/plan routes are reachable; `requireAuth`-only `#/intake` no longer auto-redirected away mid-flow.
- [ ] Consent step **blocks** progression without `health_data` + `privacy`; recorded consents carry `policyVersion`.
- [ ] The projected tables make `UserHealthProfile.parse(...)` succeed for all four personas (asserted in a server test) — no `intake_incomplete` 409 from Stage 4.
- [ ] Safety-checkpoint copy is **calm, never alarmist** (`SafetyBanner variant="conservative"`), and the doctor-summary CTA is present but correctly **gated until Stage 4**.
- [ ] Catalog seed is idempotent; `health_conditions.followUps`, red-flag flags, and `medications`/`allergens` codes match the canonical lists ([`./15`](./15-ai-and-asset-pipeline.md) §6.2, §6.3).
- [ ] No hardcoded user-facing strings (i18n lint passes); en/bn `intake` key-parity passes ([`./17`](./17-i18n-and-localization.md)).
- [ ] No direct `location.hash` reads/writes or `useState`-backed overlay open-state (Biome custom rule, [`./13`](./13-url-routing-and-navigation.md) §11).
- [ ] PHI access on intake endpoints writes `audit_log` rows ([`./16`](./16-auth-security-and-privacy.md)).
- [ ] A11y: focus moves to step heading on change; OptionCards keyboard-operable; errors announced; reduced-motion respected.

---

## 15. Test plan (per [`./18`](./18-testing-quality-and-devops.md))

**Unit — `bun test` (server):**
- [ ] `branchFlags.ts`: each condition/age input → correct `redFlag`/`under18`/`pregnancy`/`redFlagCodes`; severe sub-states (`hypertension_severe`, `ckd_advanced`, `diabetes_uncontrolled`) derived from follow-up answers.
- [ ] Projector: idempotency (run twice → identical rows); condition removal tombstones; allergy never dropped; `safePace` conservative for each goal (and maintenance for pregnancy).
- [ ] `complete` required-step validation incl. `goal-detail`-only-if-not-`feel_better` and `safety-checkpoint`-ack-iff-redFlag.
- [ ] PATCH merge: per-key answer merge; `current_step = max`; version conflict → 409; ETag on `/schema`.
- [ ] Seed idempotency.

**Unit — vitest (shared/app):**
- [ ] `IntakeAnswers` schemas; `STEP_ALIAS` bijection; per-step validators (age/height/weight bounds).
- [ ] `nextStep` resolver skips `safety-checkpoint` when not red-flag and `goal-detail` for `feel_better`.
- [ ] `intakeAnswerMerge` conflict handler ([`./14`](./14-offline-first-and-sync.md) §8.3) — per-step last-writer; resume never regresses; allergy-removal cautious path.

**Component — Testing Library:**
- [ ] Each step renders purely from URL; required-field gating blocks `Continue`; `Skip` only where allowed.
- [ ] `HealthStep` selecting a condition opens its `?section=`; `SafetyCheckpointStep` shows `conservative` banner + gated summary CTA; `ConsentStep` blocker without required consents.

**E2E — Playwright (the four personas):**
- [ ] **Nusrat** (lose weight, pre-diabetic, prawn allergy): short path, **no** safety-checkpoint, prawn captured as hard allergy, safe-pace echo shown, completes → reaches reveal/today.
- [ ] **Rakib** (build muscle, no conditions): shortest path, completes fast.
- [ ] **Mr. Karim** (hypertension + ckd + meds, 52): `?section=blood-pressure` + `?section=kidney` fire, **safety-checkpoint appears**, doctor-summary CTA present (gated), meds recorded.
- [ ] **Sadia** (pregnant, 5 months): pregnancy section, `pregnancy` red-flag, safety-checkpoint, goal cannot be weight-loss (handoff note).
- [ ] **Back-stack:** drawer → step → section, Back 3× unwinds correctly, app doesn't exit until the `welcome` root ([`./13`](./13-url-routing-and-navigation.md) §4.2).
- [ ] **Offline restore:** kill SW network mid-intake, relaunch deep URL, resume on saved step, finish answering offline, reconnect → outbox drains, server `branchFlags` match.
- [ ] **Resume deep-link:** `#/intake` (no step) lands on saved `current_step`.

**A11y / visual:** axe checks on each step; reduced-motion snapshot; Bangla-locale render (font swap, no overflow) per [`./17`](./17-i18n-and-localization.md) §11.

**Capacitor smoke (defer to [`./stage-10`](./stage-10-perf-pwa-packaging-release.md)):** real-device hardware Back unwinds intake steps/sections one layer at a time.

---

## 16. Risks & mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| **Client/server `branchFlags` drift** (offline provisional vs server) | Wrong steps shown; safety gap | Single derivation helper in `@ohonik/types` used both sides; server is authoritative on sync; Stage-4 safety engine re-derives from projected tables regardless. |
| **Intake feels like a form** (the #1 product risk, user-journey §8/§9) | Loses the Skeptical→Seen moment | One-thing-at-a-time `OptionCard` steps, "why we ask" affordance, reassurance microcopy, skip-and-return, safe-pace echo "show it's listening." UX reviewed against persona scripts. |
| **Allergy false-negative** (offline removal conflict) | Hard-exclusion failure → harm | Allergy removals never auto-applied; conflict surfaced + re-confirm ([`./14`](./14-offline-first-and-sync.md) §8.4); projector never drops allergies. |
| **Resume regresses to earlier step** | User re-answers, frustration | `current_step = max(server,client)`; merge per-step; offline-restore e2e test. |
| **Completion offline** (AI is network-gated) | Dead-end at reveal | RevealStep shows "ready when online"; projection deferrable; outbox drains on reconnect; `complete` retried idempotently. |
| **Step-id divergence** (§13 canonical vs §11 alias) | Resume mismatch, broken deep-links | `STEP_ALIAS` map + bijection test; persistence + URL both use canonical ids. |
| **Sensitive-question discomfort** (health, eating history) | Drop-off, distrust | Grouped, opt-in eating section; warm copy; "private, used only to keep you safe"; consent transparency. |
| **PHI leakage in analytics/logs** | Privacy/compliance breach | Events carry codes/booleans only; no names/free-text; PHI audited; de-identification enforced before any AI ([`./16`](./16-auth-security-and-privacy.md), [`./15`](./15-ai-and-asset-pipeline.md) §3.3). |
| **Catalog/seed drift from safety codes** | Branching/safety misfire downstream | Condition/allergen codes are the canonical enums shared with `safety_rules` & `exercise_library.contraindications`; seed asserted against the canonical lists in CI. |
| **Over-eager required-step validation** blocks legit short paths | Healthy users can't finish | Required set is minimal (`intent`, `body-baseline`, `health`, `food-world`, `home-setup`, `consent`); `goal-detail` conditional; meds/daily-life optional. |
