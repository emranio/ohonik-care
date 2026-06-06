# Stage 6 — Progress, Adaptation & Multi-Stage Advancement

> **Purpose:** make the plan **grow with the user** (user-journey Part 6) — real client-rendered progress charts on `#/progress`, a deterministic **adaptation engine** that detects *breezing-through* vs *struggling* from the Stage-5 logs, **stage advancement** (Foundation→Build→Sustain) with a milestone ceremony, **ease-off** when struggling (never guilt), **life-change re-planning** (injury, Ramadan, new condition) that re-runs the **Stage-4 pipeline through the same safety layer**, and the **win-back** path for users who drift.
>
> **Reads with:** [`./11-data-model-and-api.md`](./11-data-model-and-api.md) (Progress module §12, `progress_snapshots`/`stage_advancements`/`goals` schema) · [`./15-ai-and-asset-pipeline.md`](./15-ai-and-asset-pipeline.md) (the AI pipeline + safety layer that re-plans dispose through; "what is NOT an AI asset" §9.5) · [`./12-design-system-and-ui.md`](./12-design-system-and-ui.md) (`StatCard`, `ProgressRing`, charts, celebration motion, `SafetyBanner`) · [`./13-url-routing-and-navigation.md`](./13-url-routing-and-navigation.md) (`#/progress` + `?tab`/`?panel`/`?modal`) · [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md) (offline charts, `progress_snapshots` LWW, `goals` server-authoritative, generation **intents** §9.3) · [`./16-auth-security-and-privacy.md`](./16-auth-security-and-privacy.md) (🔒 weight/measurement series, `phi.read`/`phi.export` audit) · [`./17-i18n-and-localization.md`](./17-i18n-and-localization.md) (the `progress` namespace) · [`./18-testing-quality-and-devops.md`](./18-testing-quality-and-devops.md).
>
> **Depends on:** [`./stage-05-daily-loop-and-tracking.md`](./stage-05-daily-loop-and-tracking.md) (the `meal_logs`/`workout_logs`/`checkins`/`water_logs`/`streaks` this stage reads) · [`./stage-04-ai-plans-and-safety-layer.md`](./stage-04-ai-plans-and-safety-layer.md) (the `POST /v1/plans/generate|regenerate` pipeline + `evaluatePlan` re-planning calls through) · [`./stage-02-intelligent-intake.md`](./stage-02-intelligent-intake.md) (profile/health edits feed the re-plan inputs).

---

## 1. Objective & why it matters

Stage 4 made the plan; Stage 5 made the habit. **Stage 6 makes the plan *alive*** — it notices, responds, and credits the user. Per the journey (Part 6), "the plan grows with me" is *both* a retention driver *and* the proof that the personalization is real. This is the difference between a static PDF and a coach.

Four responses, all from **real tracking data**, none guilt-tripping:

| Signal (from Stage-5 logs) | Product response | Persona moment (journey Part 6) |
|---|---|---|
| **Breezing through** (high adherence, low perceived effort, plateauing or hitting milestone) | Offer to **level up** a stage (Foundation→Build→Sustain) with a small **ceremony**; re-plan harder. | Nusrat at week 3: "the workouts feel easy, so the app *notices* and offers Stage 2 — Build." Rakib's multi-stage path. |
| **Struggling / missing sessions** (low adherence, high effort, skip streak, `stopped_unwell`) | **Ease off**: simplify, shorten, re-motivate — *never* guilt. Offer a lighter plan. | "It would rather keep someone moving gently than lose them." |
| **Life changes** (injury, Ramadan, new schedule, new condition/med) | User edits profile → **re-shape the plan around the new reality** by re-running Stage 4 with updated inputs **through the same safety layer**. | Karim adds a med; Sadia's pregnancy; everyone's Ramadan mode. |
| **Results showing** (weight trend, measurements, adherence, streak history) | Make the change **visible** and **credit the user** — the proof that keeps them coming back. | "the progress line, photos, and measurements make the change visible." |

Plus the **win-back** path (journey Part 7): users who drift get a warm "we miss you — your plan is still here," a **lighter restart** (so returning never feels like failure), and **resolutioner-wave** readiness (New Year / Ramadan motivation spikes).

**Non-negotiable carry-overs from the contract:**

- **Charts are NOT AI assets.** Weight/measurement/adherence trends and streak history are **client-rendered from real `checkins`/`*_logs` data** (Recharts/visx), offline from Dexie — never `assets` rows, never AI-generated ([`15`](./15-ai-and-asset-pipeline.md) §9.5, [`14`](./14-offline-first-and-sync.md) §2, locked decision #10).
- **The adaptation *detector* is deterministic** — plain, testable TypeScript over logs/adherence (like the safety layer, AI proposes / rules dispose). The detector decides *whether* to advance/ease; only the *re-plan* itself calls AI, and **every re-plan passes the Stage-4 safety layer** and persists a `safety_evaluations` row ([`./stage-04`](./stage-04-ai-plans-and-safety-layer.md)).
- **`goals.currentStage` is server-authoritative** and may be safety-clamped ([`14`](./14-offline-first-and-sync.md) §conflict). A red-flag user can be eased but **never auto-advanced past a safe ceiling**.

---

## 2. Prerequisites / depends-on

| Needs | From | Why |
|---|---|---|
| `meal_logs`, `workout_logs`, `checkins`, `water_logs`, `streaks` written + synced | [`./stage-05`](./stage-05-daily-loop-and-tracking.md) | the raw material for adherence/effort/trend computation |
| Server-authoritative streak recompute + `change_log`/`/v1/sync/pull` hardened | [`./stage-05`](./stage-05-daily-loop-and-tracking.md), [`./14`](./14-offline-first-and-sync.md) | adherence math reuses the same log scan; snapshots ride the pull |
| `POST /v1/plans/generate` + `/regenerate` + `evaluatePlan()` + fallbacks | [`./stage-04`](./stage-04-ai-plans-and-safety-layer.md) | re-planning re-runs this pipeline with new `stage`/inputs |
| `plans.stage` carries Foundation default; `goals.currentStage` exists | [`./stage-04`](./stage-04-ai-plans-and-safety-layer.md), [`11`](./11-data-model-and-api.md) §4.1–4.2 | Stage 4 *set* the stage; Stage 6 *advances* it |
| Profile/health edit endpoints (`profiles`, `user_health_conditions`, `food_preferences`) | [`./stage-01`](./stage-01-auth-and-profile.md)/[`./stage-02`](./stage-02-intelligent-intake.md) | life-change inputs (Ramadan, injury, new condition) |
| Design-system `StatCard`, `ProgressRing`, chart lazy-load, celebration motion, `SafetyBanner` | [`./12`](./12-design-system-and-ui.md) §11 | the `#/progress` UI + ceremony |
| Generation **intent** mechanism (`generation_intents` in `_kv`) | [`./14`](./14-offline-first-and-sync.md) §9.3 | offline re-plan requests queue + auto-resume |

**Feeds forward:** Stage 7 (community challenges read streaks/adherence), Stage 8 (Build/Sustain stages are premium-gated — the `forbidden` (403) hook left by Stage 4 is enforced here on `/stage/accept`), Stage 9 (controller cohorts/retention + win-back campaign authoring), Stage 10 (the server-side push *send* pipeline that delivers win-back/stage-up notifications).

---

## 3. Scope

### In scope

- **`#/progress` screen**: `StatCard` grid (weight delta, adherence %, current/longest streak, sessions done) + client-rendered charts (weight trend, measurements, adherence, streak history) via `?tab=`; chart detail / measurement picker via `?panel=`; "why this number" / methodology via `?modal=`.
- **Server progress reads**: `GET /v1/progress/summary`, `/series`, `/snapshots` (the §12 contract in [`11`](./11-data-model-and-api.md)).
- **`progress_snapshots`**: a scheduled server rollup (weekly per user) so charts have a cheap pre-aggregated source + a persisted history; client also computes live series from Dexie logs offline.
- **Adaptation engine (deterministic)**: `evaluateAdaptation(userId, goalId)` → `advance | ease | hold` from adherence/effort/trend signals; `adaptation_signals` config (controller-tunable like `safety_rules`).
- **Stage advancement**: `POST /v1/progress/stage/evaluate` + `/accept` → writes `stage_advancements`, bumps `goals.currentStage`, triggers a Stage-4 `regenerate` at the new stage; **milestone celebration** UI.
- **Ease-off**: same `evaluate`/`accept` surface with `recommendation:'ease'` → simplified re-plan (shorter sessions, gentler intensity, fewer slots) through the safety layer; calm, never-guilt copy.
- **Life-change re-planning**: profile/health edit → "your plan can adapt" prompt → re-run Stage-4 `generate`/`regenerate` with updated `UserHealthProfile` (injury contraindication, `fasting='ramadan'`, new condition). **Re-runs the safety layer**; red-flag transitions (e.g. new pregnancy) flip conservative mode + doctor-confirm.
- **Win-back**: server `inactivity` detector → gentle re-engagement `notifications` (pull-only) + a **lighter restart** offer (`POST /v1/progress/restart`); resolutioner-wave config (New Year/Ramadan windows).
- **Offline**: all charts/snapshots/summary readable from Dexie; advancement/ease/restart/re-plan are network-gated → queued **intent** + offline state, auto-resumed on reconnect.
- i18n `progress` namespace; analytics; DoD; tests.

### Out of scope (later stages)

- **Server-side push *delivery*** (FCM/APNs send) for win-back/stage-up — groundwork only; the send pipeline is [`./stage-10`](./stage-10-perf-pwa-packaging-release.md). We *create* the `notifications` rows (pull-only) here.
- **Premium gating** of Build/Sustain stages and advanced progress (e.g. measurement photos) — the **enforcement** (`forbidden` 403 on `/stage/accept` for a gated stage) lands in [`./stage-08`](./stage-08-monetization-and-payments.md); we leave the entitlement check hook here.
- **Controller** retention/cohort dashboards + win-back campaign authoring + `adaptation_signals` editor UI → [`./stage-09`](./stage-09-controller-admin.md) (we seed the config + leave read APIs).
- **Progress *photos*** capture/storage (media upload) — schema hook only; full media flow in [`./stage-10`](./stage-10-perf-pwa-packaging-release.md). Charts work without photos.
- The plan-generation pipeline and safety rules themselves — owned by [`./stage-04`](./stage-04-ai-plans-and-safety-layer.md); we *call* them.
- Community streak sharing / challenges → [`./stage-07`](./stage-07-community-and-coaching.md).

---

## 4. Deliverables

1. `#/progress` screen (offline-first) — `StatCard` grid + lazy-loaded charts (weight/measurements/adherence/streak) with `?tab`/`?panel`/`?modal` wiring.
2. Server `GET /v1/progress/summary|series|snapshots` wired to a shared `progressService` over logs/checkins/streaks.
3. `progress_snapshots` weekly rollup job (`computeProgressSnapshot`) + idempotent recompute, written to the LWW-synced table.
4. **Deterministic** `adaptation/engine.ts` (`evaluateAdaptation`) + `adaptation_signals` seed (advance/ease thresholds, controller-tunable).
5. `POST /v1/progress/stage/evaluate` + `/accept` (writes `stage_advancements`, bumps `goals.currentStage`, fires a Stage-4 `regenerate`); `POST /v1/progress/restart` (win-back lighter restart).
6. Life-change re-plan flow: profile/health edit → adaptation prompt → `regenerate` through the **same safety layer**; conservative-mode transitions handled.
7. **Milestone celebration** + **ease-off** + **win-back** UI moments (reduced-motion safe; calm tone).
8. Win-back server detector (`inactivityScan`) creating gentle `notifications`; resolutioner-window config.
9. Client live-series computation (Web Worker over Dexie logs) + offline charts; generation **intents** for offline re-plan.
10. `progress` i18n namespace (en complete, bn scaffolded); analytics events (§13); the Stage-6 DoD (§14) green.

---

## 5. Workstreams & granular task checklists

### 5.1 Shared packages (`@ohonik/types`) — do first (source of truth)

- [ ] `progress.schema.ts`: `ProgressSummary { weight:{currentKg?, startKg?, deltaKg?, trend:'down'|'up'|'flat'}, adherence:{ pct, window:'7d'|'30d', mealsPct, workoutsPct }, streak:{ current, longest, kind }, sessions:{ done, planned }, stage:{ current, since, advancementAvailable:boolean } }`.
- [ ] `ProgressSeriesRequest { metric:'weight'|'measurements'|'adherence'|'energy'|'mood', from:string, to:string, bucket:'day'|'week' }` + `ProgressSeries { metric, bucket, points:{ date:string, value:number|null }[], unit? }` (aligned to [`11`](./11-data-model-and-api.md) §12 `GET /v1/progress/series`).
- [ ] `ProgressMetrics` (the `progress_snapshots.metrics` JSONB, 🔒): `{ weightTrend:{date,kg}[], adherencePct, mealsPct, workoutsPct, streak:number, measurements?:Measurements, energyAvg?, moodAvg? }` — referenced by [`11`](./11-data-model-and-api.md) §4.6.
- [ ] `adaptation.schema.ts`: `AdaptationRecommendation { recommendation:'advance'|'ease'|'hold', fromStage:GoalStage, toStage?:GoalStage, reason:'breezing'|'struggling_ease'|'manual'|'hold', rationale_en:string, rationale_bn?:string, signals:AdaptationSignalResult[], requiresDoctorConfirm?:boolean }`; `AdaptationSignalResult { code, fired:boolean, value, threshold }`; `AdaptationSignalConfig { code, kind:'adherence'|'effort'|'trend'|'streak'|'skips'|'unwell', direction:'high'|'low', window:'7d'|'14d'|'28d', threshold:number, weight:number, active:boolean }`.
- [ ] `StageAcceptRequest { goalId:string, toStage:GoalStage, accept:boolean }` → `StageAcceptResponse { goal:Goal, advancement:StageAdvancement, regeneration?:{ intentId?:string, planIds?:string[] } }` (aligned to [`11`](./11-data-model-and-api.md) §12 `/accept`).
- [ ] `StageAdvancement` entity Zod (mirror `stage_advancements`, [`11`](./11-data-model-and-api.md) §4.6): `{ id, userId, goalId?, fromStage, toStage, reason, acceptedAt? }`.
- [ ] `RestartRequest { goalId:string, intensity?:'lighter' }` → `RestartResponse { regeneration:{ intentId?, planIds? }, easedStage:GoalStage }` (win-back).
- [ ] Extend `GoalStage` enum re-export `['foundation','build','sustain']` (already in [`11`](./11-data-model-and-api.md) §4.1) + a `STAGE_ORDER` helper (`foundation<build<sustain`).
- [ ] Re-use `AiRequest.purpose='adapt'` (already in the [`11`](./11-data-model-and-api.md) §4.4 enum string union) for re-plans triggered by adaptation, so cost/provenance is distinguishable from first-gen `diet_plan`/`exercise_plan`.
- [ ] CI schema-drift test covers the new Zod ↔ Drizzle pairs (`progress_snapshots`, `stage_advancements`) per [`18`](./18-testing-quality-and-devops.md).

### 5.2 Server — progress reads & snapshots

- [ ] `server/src/modules/progress/service.ts` — single source for `getSummary`, `getSeries`, `getSnapshots`, reusing the Stage-5 `computeStreak` helper and a shared `scanLogs(userId, range)` (one indexed scan over `meal_logs`/`workout_logs` by `(user_id, local_date)`).
- [ ] `adherence()`: per window, `mealsPct = logged_eaten_or_swapped / planned_meal_slots`, `workoutsPct = completed_sessions / planned_non_rest_sessions`; **rest days and `stopped_unwell` never count against adherence** (journey: rest is intentional, unwell is safety-correct). Compose into a single `adherencePct`.
- [ ] `weightTrend()`: ordered `checkins.weightKg` points; `deltaKg = latest - baseline(profiles.weightKg or first checkin)`; `trend` via simple linear slope over the window (no AI). 🔒 — gate behind ownership + `phi.read` audit when the series carries weight.
- [ ] `GET /v1/progress/summary` / `/series` / `/snapshots` (§8) — own-user only; `phi.read` audit row on any response returning weight/measurements ([`16`](./16-auth-security-and-privacy.md)).
- [ ] `computeProgressSnapshot(userId, periodStart, periodEnd)` — build `ProgressMetrics`, **upsert** `progress_snapshots` keyed by `(user_id, period_end)` (idempotent re-run yields same row), write `change_log` so it pulls to Dexie (LWW class, [`14`](./14-offline-first-and-sync.md) §conflict).
- [ ] Snapshot scheduler: a weekly cron (`progress:snapshot` task; Bun cron/worker) over active users; **also** computed lazily on `GET /summary` if the latest snapshot is stale, so a never-cron'd dev still works. Idempotent + safe to re-run.
- [ ] No raw PHI in `change_log.meta`/logs ([`11`](./11-data-model-and-api.md) §2.4 rule); pino redaction on the weight fields ([`16`](./16-auth-security-and-privacy.md)).

### 5.3 Server — the adaptation engine (deterministic) & stage advancement

- [ ] `adaptation/engine.ts`: `evaluateAdaptation(userId, goalId, rules) -> AdaptationRecommendation`. **Plain TS, no AI.** Pull the last 7/14/28d via `scanLogs` + streaks + weightTrend; run each `AdaptationSignalConfig`; aggregate by `weight`.
- [ ] **Breezing signals (→ advance):** adherence ≥ `advanceAdherence` (default 80%, 14d) AND avg `perceivedEffort` ≤ `lowEffort` (default 4/10) AND (milestone hit OR plateau on goal metric). **Never advance** if any session in window was `stopped_unwell`.
- [ ] **Struggling signals (→ ease):** adherence ≤ `easeAdherence` (default 40%, 7d) OR workout-skip streak ≥ `skipStreak` (default 3) OR any `stopped_unwell` OR avg effort ≥ `highEffort` (default 8/10). Ease **outranks** advance (safety/retention).
- [ ] **Hold** otherwise (the calm default — no nag).
- [ ] `adaptation/signals.ts` + `adaptation_signals` seed (controller-tunable, mirrors the `safety_rules` pattern — `code`, `kind`, `window`, `threshold`, `weight`, `active`). **Flagged addition:** `adaptation_signals` is a *new* config table (see §7), parallel to `safety_rules`; it tunes thresholds only, never writes code (new signal *kinds* need an engineering release, like [`15`](./15-ai-and-asset-pipeline.md) §5.2 rule types).
- [ ] **Safety ceiling:** a red-flag / conservative-mode user (from the active plan's `conservativeMode` / `requiresDoctorConfirm`) can be **eased** but **cannot auto-advance** past `foundation`→`build`; advancing such a user requires `requiresDoctorConfirm=true` on the recommendation and re-confirmation. The detector reads the catalog **codes** (non-PHI) for red-flag status, never encrypted detail ([`16`](./16-auth-security-and-privacy.md) §8.2).
- [ ] `POST /v1/progress/stage/evaluate` → run `evaluateAdaptation`; return `AdaptationRecommendation` (no state change; idempotent read-style POST). Cache per `(user, day)` to avoid recompute spam.
- [ ] `POST /v1/progress/stage/accept` (Idempotency-Key) → validate `STAGE_ORDER` transition is legal; **entitlement hook** (`requireStageEntitlement(toStage)` → `forbidden` 403 no-op until [`./stage-08`](./stage-08-monetization-and-payments.md)); write `stage_advancements { fromStage, toStage, reason, acceptedAt }`; bump `goals.currentStage` (server-authoritative, [`14`](./14-offline-first-and-sync.md) §conflict); **trigger `POST /v1/plans/regenerate`** at the new stage for both `diet` + `exercise` active plans → **runs the Stage-4 safety layer** → returns the regenerated `planIds`. On decline (`accept:false`) just record the offered advancement as not-accepted (so we don't re-nag immediately).
- [ ] **Ease-off accept:** `reason:'struggling_ease'` with `toStage` = same or one lower → regenerate with an `ease:true` flag passed into the Stage-4 prompt inputs (shorter sessions, gentler intensity, fewer meal complexity) — still through `evaluatePlan`.
- [ ] `notifications` rows created on a fired `advance`/`ease` recommendation (type `'stage_up'` / `'nudge'`) with `data.deeplink='#/progress?modal=stage-up'` — pull-only, **no send pipeline yet** ([`./stage-05`](./stage-05-daily-loop-and-tracking.md), send in [`./stage-10`](./stage-10-perf-pwa-packaging-release.md)).
- [ ] `audit_log`: `plan.generate` (the regenerate) already covered by Stage 4; add a `meta.reason='stage_advance'|'ease'|'life_change'|'win_back'` tag on the triggering request.

### 5.4 Server — life-change re-planning & win-back

- [ ] **Life-change re-plan**: when a profile/health write changes a re-plan-relevant field (`food_preferences.fasting`, a new `user_health_conditions` row, a `joint_injury`/`recent_surgery` condition, pregnancy flag) the service sets a `plan_stale` flag on the user's active plans (a derived signal returned by `GET /v1/plans/active` as `stale:true` + `staleReason`), so the client can prompt "your plan can adapt." The actual re-plan is the existing `POST /v1/plans/regenerate` with the **fresh `UserHealthProfile`** — re-assembled by `assembleHealthProfile()` ([`15`](./15-ai-and-asset-pipeline.md) §3) — so a **new contraindication/allergen/red-flag flows through the safety layer automatically**.
- [ ] **Red-flag transition guard:** if a re-plan's freshly-assembled profile newly trips a red flag (e.g. pregnancy added), the regenerated plan returns `conservativeMode=true` + `requiresDoctorConfirm=true` and the doctor-confirm + summary moment from Stage 4 re-appears. No special-casing — it's the same `evaluatePlan` gate.
- [ ] **Ramadan helper:** `food_preferences.fasting='ramadan'` is a first-class re-plan input (meal-timing shift, suhoor/iftar slots); the prompt template already accepts `fasting` ([`15`](./15-ai-and-asset-pipeline.md) §3 `UserHealthProfile.food.fasting`). No new endpoint — it's a profile edit + re-plan.
- [ ] **Win-back detector** `inactivityScan()`: a daily job flags users whose last `meal_logs`/`workout_logs`/`checkins` `local_date` is older than `WINBACK_INACTIVE_DAYS` (default 7 → gentle, 21 → stronger). Creates **one** gentle `notifications` row per escalation window (deduped via `audit`/last-notif check), `data.deeplink='#/today?modal=welcome-back'`, calm copy from `app_content` (CMS, [`./stage-09`](./stage-09-controller-admin.md)) falling back to i18n `progress.winback.*`.
- [ ] **Lighter restart** `POST /v1/progress/restart`: eases `goals.currentStage` to `foundation` (or holds), regenerates a **deliberately easy** re-entry plan (Stage-4 `regenerate` with `ease:true` + `restart:true`) — "coming back doesn't feel like failure." Records a `stage_advancements` row `reason:'struggling_ease'`.
- [ ] **Resolutioner wave:** `WINBACK_WINDOWS` config (New Year ~Dec 26–Jan 7, Ramadan dates per year) — during a window, `inactivityScan` lowers the inactivity threshold and uses campaign copy; controller authors the campaign in [`./stage-09`](./stage-09-controller-admin.md). Server reads the window config (feature_flags / app_content), no client logic.
- [ ] Win-back/stage-up notifications respect a **frequency cap** (≤1 win-back per `WINBACK_COOLDOWN_DAYS`, default 14) — never naggy (journey "never guilt").

### 5.5 app-frontend — `#/progress`, charts & adaptation moments

- [ ] `@/screens/progress/ProgressScreen.tsx` (route `#/progress`, guard `requireAuth + requireIntakeComplete`, [`13`](./13-url-routing-and-navigation.md) §routes) — **offline-first**: reads `useProgressSummary()` from Dexie-derived live series first, server `summary`/`snapshots` reconcile on pull.
- [ ] **`StatCard` grid** (the backbone, [`12`](./12-design-system-and-ui.md) §11): weight Δ (trend ▲/▼ **with icon, never color-only**), adherence %, current/longest streak, sessions done/planned; `2xl` radius, one tinted `--glow-*` on the headline card only.
- [ ] **Charts** (`?tab=`, REPLACE — no history spam): `tab=weight|measurements|adherence|streak`. Lazy-load the chart lib (`React.lazy` + Suspense + `Skeleton`, [`12`](./12-design-system-and-ui.md) §perf). Charts read **resolved CSS variables** at runtime (`getComputedStyle`) so they follow light/dark theme; `@ohonik/design-system/tokens` is the static fallback ([`12`](./12-design-system-and-ui.md) §charts).
  - [ ] `WeightTrendChart` (line/area, 🔒 — value labels masked in visual snapshots), `MeasurementsChart` (multi-series waist/hip/etc. via `?panel=measure&id=<key>`), `AdherenceChart` (weekly bars), `StreakHistoryChart` (calendar-heat / bars of streak length).
- [ ] `ChartDetail` panel (`?panel=metric&id=<metric>`, PUSH) — bigger chart + range scrubber; range filter via `?from`/`?to`/`?bucket` are **feature params alongside `panel`** (not reserved), set REPLACE.
- [ ] `MethodologyModal` (`?modal=why&id=adherence`, PUSH) — "how we count adherence / weight trend" (trust + the journey's "credit the user"). Plain i18n text, no AI.
- [ ] **Stage status card** on `#/progress`: shows `stage.current` badge (Foundation/Build/Sustain) + "since" + an **advancement available** affordance when `summary.stage.advancementAvailable`.
- [ ] **Milestone / stage-up ceremony** (`?modal=stage-up`, PUSH): celebratory `--gradient-accent` + `ProgressRing` fill + optional lazy confetti (canvas), **one-shot, reduced-motion → instant final state, disabled on low-power** ([`12`](./12-design-system-and-ui.md) §motion). Shows the recommendation rationale; CTA → `POST /stage/accept` (queued intent if offline) → on success, navigate to the regenerated `#/plan/exercise` reveal.
- [ ] **Ease-off moment** (`?modal=ease-off`, PUSH): calm `SafetyBanner`-toned card, **never guilt** copy ("Life gets busy — want a lighter week? Same goal, gentler pace."), CTA → accept ease (`/stage/accept` `reason:'struggling_ease'`) or "keep going."
- [ ] **Life-change prompt**: when `GET /v1/plans/active` returns `stale:true`, surface a gentle inline `Card`/banner on `#/today` and `#/progress` → `?modal=replan` (PUSH) explaining what changed → CTA re-runs `regenerate` (queued intent offline). If the re-plan returns `requiresDoctorConfirm`, the Stage-4 `?sheet=doctor-confirm` + `?modal=doctor-summary` moments re-appear (shared components).
- [ ] **Win-back moment** (`?modal=welcome-back`, PUSH, deep-linked from notification): warm "your plan is still here" + "pick up where you left off" + "start lighter" (`POST /progress/restart`). No streak-shaming; reset framed as a fresh start.
- [ ] `useProgress` hooks: `useProgressSummary()`, `useProgressSeries(metric,range)` (Web-Worker computed from Dexie for instant offline; server reconcile), `useAdaptation()` (`/stage/evaluate`, online), `useAcceptStage()`, `useRestart()`, `useReplan()` — each handles the **offline → intent** path ([`14`](./14-offline-first-and-sync.md) §9.3).
- [ ] Series compute in a **Web Worker** over Dexie logs ([`14`](./14-offline-first-and-sync.md) §worker) so large histories don't jank the main thread; post points back.
- [ ] All copy via `progress` namespace; numbers/dates via `fmt` (Bangla numerals when enabled, [`17`](./17-i18n-and-localization.md)); large-text/bn-safe (no fixed-height truncation, Karim).

### 5.6 app-frontend — offline & intents

- [ ] Charts/summary/snapshots fully render from Dexie (`progress_snapshots` mirror + live log scan) **offline** — no spinner gate ([`14`](./14-offline-first-and-sync.md) §offline-capable list includes "progress charts").
- [ ] `stage/accept`, `restart`, `replan` are **network-gated** → if offline, record a `generation_intent` (`_kv`, [`14`](./14-offline-first-and-sync.md) §9.3) tagged `reason` and show "we'll update your plan when you're back online"; **never a route failure** ([`13`](./13-url-routing-and-navigation.md) §offline).
- [ ] On reconnect, the sync worker drains the intent → calls the endpoint → pulls the new server-authoritative `plans`/`safety_evaluations`/`goals` ([`14`](./14-offline-first-and-sync.md) §9.3). Surface the result as the reveal/ceremony when the user is in-app.

### 5.7 controller-frontend — Stage-6 hooks only (full UI in stage-09)

- [ ] Seed `adaptation_signals` via migration/CLI now; the **editor UI** is [`./stage-09`](./stage-09-controller-admin.md).
- [ ] Seed/`WINBACK_WINDOWS` + `WINBACK_*` defaults (feature_flags / env); campaign *copy* lives in `app_content` authored in [`./stage-09`](./stage-09-controller-admin.md).
- [ ] Leave read-only APIs so stage-09 can build **retention/cohort + adaptation-outcome** dashboards from `stage_advancements` / `progress_snapshots` / `notifications`.

---

## 6. Data model additions / changes

Canonical tables in [`./11-data-model-and-api.md`](./11-data-model-and-api.md). Stage 6 **uses `progress_snapshots`, `stage_advancements`, `goals`, `notifications` as specified** and adds **one new controller-tunable config table** (`adaptation_signals`) parallel to `safety_rules`.

| Table | Status this stage | Notes |
|---|---|---|
| `progress_snapshots` ([`11`](./11-data-model-and-api.md) §4.6) | **written** (weekly rollup, idempotent upsert by `(user_id, period_end)`) | `metrics` = `ProgressMetrics` 🔒; LWW sync ([`14`](./14-offline-first-and-sync.md) §conflict); mirrored read-only-ish to Dexie. |
| `stage_advancements` ([`11`](./11-data-model-and-api.md) §4.6) | **written** on accept/ease/restart | `fromStage`/`toStage`/`reason ∈ breezing|manual|struggling_ease`/`acceptedAt`. |
| `goals` ([`11`](./11-data-model-and-api.md) §4.1) | **updated** `currentStage` | **server-authoritative** (safety-clamped, [`14`](./14-offline-first-and-sync.md) §conflict). |
| `plans` / `plan_meals` / `plan_workouts` / `safety_evaluations` ([`11`](./11-data-model-and-api.md) §4.2,4.5) | **re-written via Stage-4 regenerate** | new `version`, fresh `safety_evaluation_id`; server-authoritative read mirror. |
| `notifications` ([`11`](./11-data-model-and-api.md) §4.6) | **written** (`stage_up`/`nudge`) | pull-only; `data.deeplink` canonical hash; **no send pipeline yet**. |
| `ai_requests` ([`11`](./11-data-model-and-api.md) §4.4) | written every re-plan | `purpose='adapt'`; cost/provenance distinct from first-gen. |
| `checkins`/`meal_logs`/`workout_logs`/`streaks` ([`11`](./11-data-model-and-api.md) §4.6) | **read** | the adherence/effort/trend source. |
| `audit_log` ([`11`](./11-data-model-and-api.md) §2.4) | written | `phi.read` (weight series/summary), `plan.generate` (re-plan, `meta.reason`). |

**New config table (flagged addition — parallel to `safety_rules`):**

```ts
// drizzle: server/src/db/schema/adaptation_signals.ts
export const signalKind      = pgEnum('signal_kind', ['adherence','effort','trend','streak','skips','unwell']);
export const signalDirection = pgEnum('signal_direction', ['high','low']);

export const adaptation_signals = pgTable('adaptation_signals', {
  id:        uuid('id').primaryKey().defaultRandom(),
  code:      varchar('code', { length: 60 }).notNull().unique(),  // e.g. 'advance_adherence','ease_skip_streak'
  kind:      signalKind('kind').notNull(),
  direction: signalDirection('direction').notNull(),              // fires when value high|low vs threshold
  window:    varchar('window', { length: 8 }).notNull(),          // '7d'|'14d'|'28d'
  threshold: numeric('threshold', { precision: 8, scale: 2 }).notNull(),
  weight:    integer('weight').notNull().default(1),              // aggregation weight
  recommendation: varchar('recommendation', { length: 10 }).notNull(), // 'advance'|'ease'
  active:    boolean('active').notNull().default(true),           // editable in controller (stage-09)
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ activeIdx: index('adaptation_signals_active_idx').on(t.active) }));
```

> **Flagged deviation:** `adaptation_signals` is **not** in the canonical entity list (the brief lists `stage_advancements`/`progress_snapshots` but not a signal-config table). It is added here, named consistently, scoped exactly like `safety_rules` (controller-tunable thresholds, never code), and **never synced** (server-only, like `safety_rules` in [`11`](./11-data-model-and-api.md) §1 sync classes). The deterministic engine has sensible env-default thresholds and works without it; the table just makes them tunable. New signal *kinds* require an engineering release.

**Seed (`adaptation_signals` v1):**

| `code` | `kind` | `direction` | `window` | `threshold` | `recommendation` |
|---|---|---|---|---|---|
| `advance_adherence` | adherence | high | 14d | 80 | advance |
| `advance_low_effort` | effort | low | 14d | 4 | advance |
| `ease_low_adherence` | adherence | low | 7d | 40 | ease |
| `ease_skip_streak` | skips | high | 7d | 3 | ease |
| `ease_high_effort` | effort | high | 14d | 8 | ease |
| `ease_unwell` | unwell | high | 14d | 1 | ease |

> `unwell`/`skips` fire on any occurrence in the window (threshold = count). `ease` always outranks `advance` in aggregation. A red-flag/conservative plan caps the advance target at `build` and forces `requiresDoctorConfirm` (engine logic, §5.3).

**`progress_snapshots` Dexie store** already declared in [`14`](./14-offline-first-and-sync.md) (`progress_snapshots: 'id, user_id, snapshot_date, updated_at, _dirty, _deleted'`). `stage_advancements` is read via `goals`/`notifications` + the accept response (not a primary Dexie store; mirrored opportunistically if needed). No Dexie schema bump if Stage 0 shipped `SCHEMA_V1` with these stores.

---

## 7. API endpoints added

All under `/v1`, **role `user`**, obey the cross-cutting contract ([`11`](./11-data-model-and-api.md) §5): bearer JWT, error envelope, rate-limit headers, `Accept-Language`, `X-Device-Id`, `Idempotency-Key` on state-changing calls. The Progress module surface is exactly [`11`](./11-data-model-and-api.md) §12 + the win-back `restart`.

| Method · Path | Auth | Idem? | Req | Res |
|---|---|---|---|---|
| `GET /v1/progress/summary` | user | – | – | `200 ProgressSummary` (🔒 weight → `phi.read` audit) |
| `GET /v1/progress/series` | user | – | `?metric=weight\|measurements\|adherence\|energy\|mood&from=&to=&bucket=day\|week` | `200 ProgressSeries { metric, bucket, points:{date,value}[], unit? }` (real data, client-rendered — never AI) |
| `GET /v1/progress/snapshots` | user | – | `?from=&to=&limit=&cursor=` | `200 { items: ProgressSnapshot[], page }` |
| `POST /v1/progress/stage/evaluate` | user | – | `{ goalId }` | `200 AdaptationRecommendation { recommendation, fromStage, toStage?, reason, rationale_en, rationale_bn, signals, requiresDoctorConfirm? }` (no state change) |
| `POST /v1/progress/stage/accept` | user | **required** | `StageAcceptRequest { goalId, toStage, accept }` | `200 StageAcceptResponse { goal, advancement, regeneration?:{ intentId?, planIds? } }` (writes `stage_advancements`, bumps `goals.currentStage`, triggers Stage-4 `regenerate`) |
| `POST /v1/progress/restart` | user | **required** | `RestartRequest { goalId, intensity?:'lighter' }` | `200 RestartResponse { regeneration:{ intentId?, planIds? }, easedStage }` (win-back lighter restart) |

> Re-planning itself is **not** a new endpoint — `/stage/accept`, `/restart`, and the life-change flow all call the existing **`POST /v1/plans/regenerate`** ([`./stage-04`](./stage-04-ai-plans-and-safety-layer.md) §7) server-side, which runs `evaluatePlan` and persists `safety_evaluations`. The life-change "your plan can adapt" signal rides on the existing `GET /v1/plans/active` response as `stale:true` + `staleReason` (additive, backward-compatible field).

**`POST /v1/progress/stage/accept` pipeline:**
```
validate STAGE_ORDER(fromStage → toStage) legal     [illegal → 422 validation_error]
  → requireStageEntitlement(toStage)                [gated & not entitled → 403 forbidden (no-op until stage-08)]
  → if redFlag/conservative & toStage>build         [→ requiresDoctorConfirm; block auto, need confirm]
  → write stage_advancements(reason, acceptedAt)
  → bump goals.currentStage (server-authoritative)
  → for each active plan (diet, exercise):
        POST /v1/plans/regenerate {stage:toStage, ease:(reason==='struggling_ease')}
          → Stage-4 pipeline → evaluatePlan → persist plan + safety_evaluations  [ALWAYS]
  → create notification(type='stage_up')            (pull-only; send later)
  → audit_log(plan.generate, meta.reason='stage_advance'|'ease')
  → return 200 { goal, advancement, regeneration:{ planIds } }
```

**Errors** ([`11`](./11-data-model-and-api.md) §5.2): `validation_error` (400/422, illegal stage transition / bad range), `forbidden` (403, premium-gated stage — [`./stage-08`](./stage-08-monetization-and-payments.md), or doctor-confirm required), `conflict` (409, stale `goal.version`), `provider_error` (502, re-plan AI down → offline-queue/intent; never an unsafe plan), `rate_limited` (429), `not_found` (404, goal not owned). Re-plan inherits Stage-4's guarantee: **no unsafe plan, no raw error instead of a (fallback) plan.**

---

## 8. URL routes & UI states added

Hash path + query per [`./13-url-routing-and-navigation.md`](./13-url-routing-and-navigation.md). `#/progress` already exists in the route table ([`13`](./13-url-routing-and-navigation.md) §routes, `progress` namespace); Stage 6 adds its query-param layers. Reserved params only; PUSH for things Back should dismiss, REPLACE for view tweaks.

| Route / state | URL | Layer & policy |
|---|---|---|
| Progress home | `#/progress` | screen (`requireAuth + requireIntakeComplete`) |
| Chart tab | `#/progress?tab=weight` (`weight\|measurements\|adherence\|streak`) | **tab — REPLACE** |
| Chart range (rides alongside) | `#/progress?tab=weight&from=2026-05-01&to=2026-06-01&bucket=week` | feature params — **REPLACE** |
| Chart detail panel | `#/progress?panel=metric&id=weight` | **detail panel — PUSH** |
| Measurement series picker | `#/progress?panel=measure&id=waist` | **detail panel — PUSH** |
| Methodology ("how we count this") | `#/progress?modal=why&id=adherence` | **modal — PUSH** |
| Stage-up / milestone ceremony | `#/progress?modal=stage-up` (deep-link from `stage_up` notif) | **modal — PUSH** |
| Ease-off offer | `#/progress?modal=ease-off` | **modal — PUSH** |
| Life-change re-plan prompt | `#/progress?modal=replan` or `#/today?modal=replan` | **modal — PUSH** |
| Win-back welcome | `#/today?modal=welcome-back` (deep-link from win-back notif) | **modal — PUSH** |
| Doctor-confirm (red-flag re-plan) | `#/plan/exercise?sheet=doctor-confirm` / `#/plan/diet?...` | **bottom-sheet — PUSH** (shared with Stage 4) |
| Doctor summary (red-flag re-plan) | `#/plan/diet?modal=doctor-summary` | **modal — PUSH** (shared with Stage 4) |

- Deep links restore state **offline** (e.g. `#/progress?tab=weight` cold-loads the weight chart from the Dexie mirror; `#/progress?modal=stage-up` shows the ceremony with the cached recommendation).
- Network-gated actions (accept stage / restart / re-plan) render an **offline state + queued intent**, never a route failure ([`13`](./13-url-routing-and-navigation.md) §offline, [`14`](./14-offline-first-and-sync.md) §9.3).
- Overlay/tab wiring uses `useUrlState` + `useTab`/`usePanel`/`useModal` ([`13`](./13-url-routing-and-navigation.md) §useUrlState); ceremony/ease/win-back modals are **history entries** so Capacitor Back dismisses them one layer at a time.

---

## 9. Offline behavior

Per [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md). Progress charts are an explicitly offline-capable surface ([`14`](./14-offline-first-and-sync.md) §1, §2.42).

| Capability | Offline? | Mechanism |
|---|---|---|
| View `#/progress` summary + StatCards | ✅ | `progress_snapshots` Dexie mirror + live log scan; no spinner gate. |
| Weight / measurements / adherence / streak charts | ✅ | **Client-rendered from real `checkins`/`*_logs`** via Web Worker over Dexie — never AI assets ([`15`](./15-ai-and-asset-pipeline.md) §9.5). |
| Streak history | ✅ | From `streaks` + log-derived calendar; server streak reconciles on pull. |
| Methodology / why modals | ✅ | Static i18n text. |
| See "advancement available" badge | ✅ (advisory) | From last-pulled `summary.stage.advancementAvailable`; authoritative `evaluate` is online. |
| **Stage evaluate** (`/stage/evaluate`) | ❌ network | Deterministic but runs server-side over canonical logs; advisory hint shown offline. |
| **Accept stage / ease / restart / re-plan** | ❌ network | Yield server-authoritative plan + safety rows; offline → **generation_intent** queued ([`14`](./14-offline-first-and-sync.md) §9.3), "we'll update when you're online," auto-resumed on reconnect. |
| Snapshot recompute | ❌ network | Server job; result pulled into Dexie. |
| Win-back / stage-up notification | ⚠️ read-cached | Server-created, pull-only; shows last-pulled. |

**Sync touchpoints:** `progress_snapshots` ride the standard **pull** (LWW class, [`14`](./14-offline-first-and-sync.md) §conflict — dated point-in-time, multi-device same-day rare). `goals.currentStage` is **server-authoritative** — a stage bump always overwrites the client on pull ([`14`](./14-offline-first-and-sync.md) §540). Re-planned `plans`/`plan_meals`/`plan_workouts`/`safety_evaluations` pull as server-authoritative read-only mirrors ([`14`](./14-offline-first-and-sync.md) §541–543). Generation **intents** (offline re-plan/accept/restart) live in `_kv`, not the outbox ([`14`](./14-offline-first-and-sync.md) §9.3, §671) — they produce server-side rows we only mirror.

---

## 10. AI / asset involvement

- **Charts are NOT AI assets** — repeat of the locked rule ([`15`](./15-ai-and-asset-pipeline.md) §9.5, [`14`](./14-offline-first-and-sync.md) §2, decision #10). Weight/measurement/adherence/streak visuals are client-rendered from real data with Recharts/visx and must work offline from Dexie. No `assets` rows, no generation jobs in this stage.
- **The adaptation detector is deterministic** (`adaptation/engine.ts`) — plain TS over logs/adherence/effort/trend, like the safety layer. **No AI decides whether to advance/ease.**
- **AI is used only for the re-plan itself**, via the existing Stage-4 pipeline ([`15`](./15-ai-and-asset-pipeline.md) §2–§7): `assembleHealthProfile()` → OpenAI (server-only) → `evaluatePlan()` (safety disposes) → persist. Logged as `ai_requests.purpose='adapt'` for cost/provenance. **Every re-plan passes the safety layer and writes a `safety_evaluations` row** ([`./stage-04`](./stage-04-ai-plans-and-safety-layer.md) DoD).
- **Rationale text** (`rationale_en`/`rationale_bn` on the recommendation, win-back/ease copy) is **template-keyed i18n / CMS (`app_content`)**, *not* AI free-text — deterministic, translatable, calm-by-default ([`17`](./17-i18n-and-localization.md) §12.3, mirrors [`./stage-05`](./stage-05-daily-loop-and-tracking.md) nudge discipline). Any future AI "smart coaching note" must pass the same template/safety discipline (out of scope).
- **Privacy:** the re-plan receives the same **de-identified `UserHealthProfile`** as Stage 4 (no name/phone/DOB; `ref` hash); the adaptation detector reads **cleartext condition codes** (non-PHI FKs) for the red-flag ceiling, not encrypted detail ([`16`](./16-auth-security-and-privacy.md) §8.2).

---

## 11. i18n keys / namespaces added

Namespace **`progress`** — already declared in [`17`](./17-i18n-and-localization.md) §4 ("charts, snapshots, stage advancement, milestone celebrations", loaded by `#/progress`). English complete now; `bn/progress.json` scaffolded same-shape (`__UNTRANSLATED__` → falls back to en). No hardcoded user-facing strings. Numbers/dates/units via `fmt` (Bangla numerals when enabled). Domain content (food/condition names in a re-plan) comes from server `name_en`/`name_bn`, **not** these keys ([`17`](./17-i18n-and-localization.md) §1).

```jsonc
// packages/i18n/src/resources/en/progress.json  (additions)
{
  "title": "Your progress",
  "stat": {
    "weight": "Weight", "weight_delta": "{delta, number} kg {dir, select, down {down} up {up} flat {steady} other {}}",
    "adherence": "Staying on track", "adherence_pct": "{pct, number}%",
    "streak": "Current streak", "streak_best": "Best: {count, plural, one {# day} other {# days}}",
    "sessions": "Sessions", "sessions_done": "{done} of {planned}"
  },
  "tab": { "weight": "Weight", "measurements": "Measurements", "adherence": "On track", "streak": "Streak" },
  "chart": {
    "empty": "Log a few days and your trend will show up here.",
    "weight_title": "Weight over time", "measurements_title": "Measurements",
    "adherence_title": "How consistent you've been", "streak_title": "Your streak history",
    "range": { "7d": "7 days", "30d": "30 days", "90d": "90 days", "all": "All" }
  },
  "measure": { "waist": "Waist", "hip": "Hip", "chest": "Chest", "arm": "Arm" },
  "why": {
    "adherence": "We count a day as 'on track' when you log your meals and do (or rest) your session — rest days and stopping when unwell never count against you.",
    "weight": "Your trend is the gentle line through your check-ins, not any single day."
  },
  "stage": {
    "badge": "{stage, select, foundation {Foundation} build {Build} sustain {Sustain} other {Plan}}",
    "since": "Since {date}",
    "current": "You're on {stage, select, foundation {Foundation} build {Build} sustain {Sustain} other {your plan}}",
    "available": "Ready for the next step?"
  },
  "advance": {
    "title": "You're flying 🎉",
    "body": "You've been steady and these sessions feel easy now. Want to level up to {toStage, select, build {Build} sustain {Sustain} other {the next stage}}?",
    "cta_accept": "Level me up", "cta_later": "Maybe later",
    "celebrate": "Welcome to {toStage, select, build {Build} sustain {Sustain} other {your new stage}}!"
  },
  "ease": {
    "title": "Life gets busy — and that's okay",
    "body": "Want a lighter week? Same goal, gentler pace. We'd rather keep you moving than have you stop.",
    "cta_accept": "Give me a lighter week", "cta_keep": "I'm good, keep going",
    "done": "Eased off — be kind to yourself."
  },
  "replan": {
    "stale_title": "Your plan can adapt",
    "stale_body": "Something changed for you — want us to reshape your plan around it?",
    "reason": { "fasting": "Ramadan / fasting", "injury": "An injury or recovery", "condition": "A new health note", "schedule": "A new schedule" },
    "cta": "Update my plan", "updating": "Reshaping your plan…"
  },
  "winback": {
    "title": "We've missed you",
    "body": "Your plan is still right here. Want to pick up where you left off?",
    "cta_resume": "Pick up where I left off",
    "cta_restart": "Start lighter instead",
    "restart_note": "No streak pressure — a gentle restart, just for you.",
    "restarting": "Setting up a gentle restart…"
  },
  "offline": {
    "replan_queued": "We'll update your plan as soon as you're back online.",
    "accept_queued": "We'll move you up as soon as you're back online."
  }
}
```

- Bangla scaffold via `bun run i18n:scaffold`; parity/ICU validity gated by `bun run i18n:check` ([`17`](./17-i18n-and-localization.md) §13). ICU `select` for stage/direction; ICU `plural` for streak days. `progress` namespace lazy-loaded on the route; `common`/`errors` preloaded.
- **No locale in any progress URL** ([`17`](./17-i18n-and-localization.md) §11). All numbers/dates via `fmt`.

---

## 12. Analytics / telemetry events

Client + server events (PII-free — use `goalId`/`planId`/enums/counts, **never** a raw weight or note, mirroring [`./stage-05`](./stage-05-daily-loop-and-tracking.md) §12 and [`16`](./16-auth-security-and-privacy.md)).

| Event | Where | Properties |
|---|---|---|
| `progress.viewed` | client | `{ tab, offline, hasSnapshots }` |
| `progress.chart_viewed` | client | `{ metric, bucket, range }` |
| `progress.methodology_opened` | client | `{ metric }` |
| `adaptation.evaluated` | server | `{ goalId, recommendation, reason, firedSignals }` (counts only) |
| `adaptation.advance_offered` | server | `{ goalId, fromStage, toStage }` |
| `adaptation.ease_offered` | server | `{ goalId, fromStage, toStage }` |
| `stage.advance_accepted` / `stage.advance_declined` | client | `{ goalId, fromStage, toStage }` |
| `stage.eased` | client | `{ goalId, fromStage, toStage }` |
| `stage.celebration_shown` | client | `{ toStage, reducedMotion }` |
| `replan.prompted` | client | `{ staleReason }` |
| `replan.triggered` | client | `{ staleReason, offlineQueued }` |
| `replan.required_doctor_confirm` | server | `{ goalId, newRedFlag }` (watch — pregnancy/CKD transitions) |
| `winback.notification_created` | server | `{ inactiveDays, window }` (`window` = `normal`\|`newyear`\|`ramadan`) |
| `winback.welcome_opened` | client | `{ inactiveDays }` |
| `winback.restart_accepted` | client | `{ goalId }` |
| `progress.snapshot_computed` | server | `{ userId-hashed?, periodEnd }` (ops; no PHI) |
| `ai_cost_recorded` (purpose=adapt) | server | `{ purpose:'adapt', model, tokensIn, tokensOut, costUsd }` (from `ai_requests`, powers stage-09) |

> 🔒 **Privacy:** no raw weight/measurement values, no free-text notes in any event — counts/booleans/enums/deltas only ([`16`](./16-auth-security-and-privacy.md)). Surfaced on the controller retention/adaptation dashboard ([`./stage-09`](./stage-09-controller-admin.md)).

---

## 13. Acceptance criteria / Definition of Done

**Progress visualisation**
- [ ] `#/progress` renders the `StatCard` grid + charts **instantly from Dexie, offline** (no spinner gate); cold-start shows shimmer skeletons only; chart lib is lazy-loaded.
- [ ] Weight / measurements / adherence / streak charts are **client-rendered from real data** (no `assets` row, no AI call) and **follow the active theme** (read resolved CSS vars); 🔒 weight values handled as sensitive and masked in visual snapshots.
- [ ] `?tab=` switches charts via **REPLACE** (no history spam); `?panel=metric` PUSHes (Back closes); range params REPLACE; deep-link `#/progress?tab=weight` cold-loads offline.
- [ ] Adherence definition is correct: **rest days and `stopped_unwell` never count against the user**; methodology modal explains it.
- [ ] `GET /v1/progress/series` returns real points; `summary` returns stage + `advancementAvailable`; weight responses write a `phi.read` audit row.

**Adaptation & stages**
- [ ] The adaptation detector is **deterministic** (no AI) and unit-tested; `evaluate` returns `advance|ease|hold` with fired signals + localized rationale.
- [ ] **Breezing** profile (high adherence + low effort + milestone) → `advance`; **struggling** profile (low adherence / skip streak / `stopped_unwell` / high effort) → `ease`; **ease outranks advance**.
- [ ] **Accepting advance** writes `stage_advancements`, bumps `goals.currentStage` (server-authoritative), and **triggers a Stage-4 `regenerate` that passes `evaluatePlan` and writes a fresh `safety_evaluations` row** for each active plan.
- [ ] **Milestone ceremony** plays (gradient + ProgressRing + optional confetti), **reaches final state instantly under `prefers-reduced-motion`** and is disabled on low-power.
- [ ] **Ease-off** path produces a simpler plan (shorter/gentler) through the safety layer with **calm, never-guilt copy**.
- [ ] A **red-flag / conservative-mode** user **cannot auto-advance past `build`**; such an advancement sets `requiresDoctorConfirm` and routes through the doctor-confirm + summary moment.

**Life-change re-planning**
- [ ] A re-plan-relevant profile/health edit sets `stale:true` on `GET /v1/plans/active`; the client prompts "your plan can adapt"; triggering it **re-runs the Stage-4 pipeline with the fresh `UserHealthProfile`**.
- [ ] A **new contraindication / allergen / red flag** (e.g. pregnancy added, injury) is enforced automatically by the same safety layer in the re-plan (no special-casing); Ramadan (`fasting='ramadan'`) reshapes meal timing.

**Win-back**
- [ ] `inactivityScan` creates **one** gentle, non-naggy `notifications` row per escalation window (frequency-capped); deep-links to `#/today?modal=welcome-back`.
- [ ] **Lighter restart** (`POST /v1/progress/restart`) eases the stage and regenerates an easy re-entry plan (no streak shaming); resolutioner-window config alters thresholds/copy.

**Offline & cross-cutting**
- [ ] All progress reads work offline; **accept/ease/restart/re-plan degrade to a queued intent + offline state** (never a route failure) and **auto-resume on reconnect** ([`14`](./14-offline-first-and-sync.md) §9.3).
- [ ] i18n: every `progress` key present in en + scaffolded bn; `i18n:check` green; no hardcoded strings; numbers/dates via `fmt`.
- [ ] Analytics emitted with **no PHI values**; `ai_requests.purpose='adapt'` recorded for cost.
- [ ] a11y: ≥44px targets, trend deltas use **icon + text, never color-only**; bn/large-text no clipping; reduced-motion honored.

---

## 14. Test plan

Per [`./18-testing-quality-and-devops.md`](./18-testing-quality-and-devops.md). The adaptation engine and the **safety carry-through on re-plan** get the most scrutiny.

**Server unit (`bun test`, mocks for db/ai)** — `server/src/modules/progress/**/*.test.ts`, `server/src/adaptation/**/*.test.ts`:
- [ ] `adherence()`: rest days / `stopped_unwell` excluded; window math; div-by-zero (no planned sessions) safe.
- [ ] `weightTrend()`: slope sign (down/up/flat), baseline from profile vs first checkin, missing-data gaps → `null` points.
- [ ] `computeProgressSnapshot()`: **idempotent** (re-run = same `progress_snapshots` row); upsert by `(user_id, period_end)`; writes `change_log`.
- [ ] `evaluateAdaptation()` **boundary tests**: adherence exactly at 80%/40% thresholds ±1; effort at 4/8 ±1; skip streak at 3; **ease outranks advance** when both fire.
- [ ] **Red-flag ceiling:** conservative/red-flag profile → `advance` capped at `build`, `requiresDoctorConfirm=true`; never auto-advances to `sustain`.
- [ ] `STAGE_ORDER` transition validation (foundation→build ok; sustain→foundation = ease ok; foundation→sustain skip = rejected/clamped per policy).

**Server integration (`bun test` + test Postgres)** — `server/test/integration/progress/**`:
- [ ] `POST /stage/accept` end-to-end: writes `stage_advancements`, bumps `goals.currentStage`, calls `regenerate` for diet+exercise, **`safety_evaluations` rows written**, returns `planIds`; idempotency replay returns the same result.
- [ ] **Safety carry-through:** accepting advance for a user whose fresh profile newly trips a red flag → regenerated plan is `conservativeMode` + `requiresDoctorConfirm` (the safety layer still disposes); **no unsafe plan, no raw error** (re-uses Stage-4 "no-raw-error" suite).
- [ ] Life-change: add `joint_injury` condition → `GET /v1/plans/active` returns `stale:true`; `regenerate` excludes the contraindicated movement (the §5.4 guard via `exercise_library.contraindications`).
- [ ] `/restart` eases stage + regenerates an easier plan; `stage_advancements.reason='struggling_ease'`.
- [ ] `inactivityScan` creates exactly one win-back notification per window and respects the cooldown (no double-nag); resolutioner window lowers threshold.
- [ ] `GET /progress/summary` with weight writes `phi.read`; series ownership enforced (403 on another user's).

**Frontend unit/component (vitest + Testing Library, `fake-indexeddb`)** — `app-frontend/**/*.test.tsx`:
- [ ] Charts render from a Dexie-mirrored `progress_snapshots` + logs with **network offline**; empty-state when no data.
- [ ] `?tab=` REPLACE (no history spam); `?panel=metric` PUSH (Back closes); deep-link `#/progress?tab=weight` cold-mounts the right chart.
- [ ] Stage-up ceremony reaches final state **instantly under `prefers-reduced-motion`**; confetti not mounted under reduced-motion.
- [ ] Offline accept/restart/re-plan records a `generation_intent` and shows the offline copy (not a failure); reconnect drains it.
- [ ] Trend delta shows **icon + text** (color-only assertion fails the test).

**E2E (Playwright)** — `e2e/`:
- [ ] **Advance ceremony:** seed a "breezing" log history → `#/progress` shows advancement available → open `?modal=stage-up` → accept → regenerated plan reveal; offline-reload restores the chart.
- [ ] **Ease-off:** seed a "struggling" history → ease-off offer → accept → simpler plan, calm copy, no guilt language present.
- [ ] **Life-change re-plan:** edit profile (add Ramadan / injury) → "plan can adapt" → re-plan → (injury) movement excluded; (red-flag) doctor-confirm sheet appears.
- [ ] **Win-back:** simulate inactivity → welcome-back deep-link `#/today?modal=welcome-back` cold (offline) → "start lighter" queued then resumes online.
- [ ] **Back-button stack:** `#/progress` → `?panel=metric` → `?modal=why` → Back ×N unwinds overlays one layer at a time.
- [ ] Visual snapshots: `#/progress` (with/without data) light/dark × en/bn, **weight values masked** ([`18`](./18-testing-quality-and-devops.md) §visual).

**Coverage:** server overall ≥85% ([`18`](./18-testing-quality-and-devops.md) §2); `adaptation/**` held to a high bar (it gates plan changes) and any re-plan path is covered by the Stage-4 `safety/**` 100% gate it calls into.

---

## 15. Risks & mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Auto-advancing a user who shouldn't (red-flag/conservative) into a harder plan | Low | Critical | Deterministic engine + **safety ceiling** (`build` cap + `requiresDoctorConfirm`); the re-plan **always** re-runs `evaluatePlan` — the safety layer is the backstop ([`./stage-04`](./stage-04-ai-plans-and-safety-layer.md)). |
| Adaptation feels naggy / guilt-trips a struggling user (churn — the opposite of intent) | Medium | High | "Ease" outranks "advance"; calm never-guilt copy (journey Part 6); frequency caps on offers; "hold" is the quiet default; dismiss is one tap. |
| Mis-detecting breezing vs struggling from noisy logs | Medium | Medium | Multi-signal, windowed, weighted thresholds (controller-tunable `adaptation_signals`); rest/unwell excluded from adherence; require sustained windows (14d) for advance. |
| Re-plan AI down blocks a stage change | Medium | Medium | Re-plan inherits Stage-4 budgets → **fallback template, never an error**; offline → queued intent, auto-resume; ceremony shows shimmer not a dead spinner. |
| Charts accidentally treated as AI assets / can't render offline | Low | High | Hard contract: client-rendered from Dexie real data only ([`15`](./15-ai-and-asset-pipeline.md) §9.5); CI guard that `#/progress` makes no `assets`/AI calls; offline e2e. |
| 🔒 Weight/measurement series leaks via logs/analytics/snapshots | Low | Critical | `phi.read` audit on weight responses; analytics carry counts/deltas only (no raw values); pino redaction; `ProgressMetrics` 🔒-marked; visual snapshots mask values ([`16`](./16-auth-security-and-privacy.md)). |
| Snapshot job drift / double-run corrupts history | Low | Medium | `computeProgressSnapshot` **idempotent** upsert by `(user_id, period_end)`; lazy recompute on stale `GET /summary` so a missed cron self-heals. |
| Stage bump conflicts with an offline client edit | Low | Low | `goals.currentStage` **server-authoritative** — pull always wins ([`14`](./14-offline-first-and-sync.md) §540); client never edits stage locally. |
| Win-back becomes spam at scale | Medium | Medium | Per-user cooldown (`WINBACK_COOLDOWN_DAYS`), one row per escalation window, controller-tunable; send pipeline (stage-10) adds quiet-hours/opt-out. |
| `adaptation_signals` (added table) seen as an undocumented deviation | Low | Low | Flagged in §6, scoped exactly like `safety_rules`, env-defaults work without it, never-synced, no new signal *kinds* without an engineering release. |

---

*Next: the stage advancements, snapshots, and win-back notifications written here feed [`./stage-07-community-and-coaching.md`](./stage-07-community-and-coaching.md) (challenges over streaks/adherence) and [`./stage-09-controller-admin.md`](./stage-09-controller-admin.md) (retention/cohort + adaptation-outcome dashboards + the `adaptation_signals`/win-back campaign editors); the actual push **send** for stage-up/win-back lands in [`./stage-10-perf-pwa-packaging-release.md`](./stage-10-perf-pwa-packaging-release.md). The re-plan pipeline and safety layer remain owned by [`./stage-04-ai-plans-and-safety-layer.md`](./stage-04-ai-plans-and-safety-layer.md); data/API contract in [`./11-data-model-and-api.md`](./11-data-model-and-api.md).*
