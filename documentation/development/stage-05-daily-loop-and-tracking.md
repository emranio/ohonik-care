# Stage 5 — Daily/Weekly Loop & Tracking

> **Purpose:** build the daily habit loop (user-journey Part 5) fully **offline-first** — the `#/today` home, two-tap meal logging, one-tap workout start/finish, all tracking (meals, workouts, check-ins, water), streaks, local reminders/notifications, gentle nudges, and the weekly recap — and **harden the sync engine** from [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md) under real write volume.
>
> **Reads with:** [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md) · [`./11-data-model-and-api.md`](./11-data-model-and-api.md) · [`./13-url-routing-and-navigation.md`](./13-url-routing-and-navigation.md) · [`./12-design-system-and-ui.md`](./12-design-system-and-ui.md) · [`./17-i18n-and-localization.md`](./17-i18n-and-localization.md) · [`./15-ai-and-asset-pipeline.md`](./15-ai-and-asset-pipeline.md) · [`./16-auth-security-and-privacy.md`](./16-auth-security-and-privacy.md) · [`./18-testing-quality-and-devops.md`](./18-testing-quality-and-devops.md) · stages [`./stage-04-ai-plans-and-safety-layer.md`](./stage-04-ai-plans-and-safety-layer.md) · [`./stage-06-progress-adaptation-and-stages.md`](./stage-06-progress-adaptation-and-stages.md)

---

## 1. Objective & why it matters

The plan from Stage 4 is just a document until the user *lives in it*. Stage 5 turns "I have a plan" into "I open Ohonik every day." Per the journey (Part 5), the product lives in small daily moments — and **habit is what beats the brutal churn that kills fitness apps** (`research-data.md`, `plan.md` §13).

Grounded in the personas:

- **Nusrat** logs dinner *in two taps* at 9pm on patchy home wifi. Logging must succeed **instantly, every time** — even offline. The streak ticking up is her reward. (Journey 3A, Part 5.)
- **Mr. Karim** is cautious with technology; a spinner or an error when the signal drops destroys the trust the safety layer built. The daily loop must be **calm, large-text-friendly, and never block on the network.** (Journey 3C.)
- **Rakib** follows workout structure on a student data plan; *workout instructions/structure are offline*, only the heavy video is network-gated; he taps **start → finish** and the streak holds. (Journey 3B.)
- **Sadia** does a quick evening check-in (energy, mood, weight) that feeds the weekly recap — gentle, never shaming (Part 5/Part 8).

So the contract for this stage: **the entire daily loop is 100% offline-first** (read-instant from Dexie, optimistic writes via the outbox), reminders fire locally without push infrastructure, and the sync engine survives real write volume (a day of logs, flaky reconnects, multi-device) **with zero data loss**.

This stage is also where [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md) stops being a spec and becomes a tested, hardened engine — meal/workout/checkin/water are the highest-volume LWW writers in the app.

---

## 2. Prerequisites / depends-on

| Needs | From | Why |
|---|---|---|
| Auth + session, Dexie scoped per user | [`./stage-01-auth-and-profile.md`](./stage-01-auth-and-profile.md) | logged-in `user_id`, offline session for guards |
| Intake complete → profile/health projected | [`./stage-02-intelligent-intake.md`](./stage-02-intelligent-intake.md) | `requireIntakeComplete` guard; allergens for swap safety |
| Libraries pre-pulled + `PlaceholderAsset` | [`./stage-03-libraries-and-asset-pipeline.md`](./stage-03-libraries-and-asset-pipeline.md) | meal/exercise names + media placeholders in `#/today` |
| **Active diet + exercise plans, safety-evaluated** | [`./stage-04-ai-plans-and-safety-layer.md`](./stage-04-ai-plans-and-safety-layer.md) | `GET /v1/plans/active` is the daily-loop source; swaps must respect safety |
| Sync engine skeleton (outbox, push/pull, cursor, conflict table) | [`./stage-00-foundations.md`](./stage-00-foundations.md) + [`./14`](./14-offline-first-and-sync.md) | Stage 5 hardens it; does not invent it |
| Design-system primitives + composites named | [`./12`](./12-design-system-and-ui.md) §11 | `ProgressRing`, `BottomSheet`, `MealCard`, `WorkoutBlock`, etc. |

**Feeds forward:** Stage 6 ([`./stage-06-progress-adaptation-and-stages.md`](./stage-06-progress-adaptation-and-stages.md)) consumes the logs/streaks/check-ins this stage writes to compute adherence, progress charts, and stage advancement.

---

## 3. Scope

### In scope

- `#/today` home: today's meals + workout at a glance, water, streak, reminders summary.
- **Two-tap meal logging** (eaten / skipped / swap / custom) via `?sheet=log-meal`.
- **One-tap workout start/finish** with a live session sheet (`?sheet=workout`), warm-up/blocks/cool-down readable offline.
- `#/track` tracking hub + log history; edit/delete logs.
- Daily **check-in** (weight / measurements / energy / mood / sleep), **water** logging, **streaks**.
- **Reminders** model + **local scheduling** (Capacitor LocalNotifications + web fallback) and **groundwork** for push (device-token registration only).
- **Gentle nudges** (water midday, evening check-in, "log your dinner") — local, journey-tone.
- **Weekly recap** surface (read-only summary built client-side from logs; the deeper progress/adaptation lives in Stage 6).
- **Sync hardening**: outbox batching/coalescing under volume, retry/backoff, conflict cases (LWW + checkin upsert collisions), Background Sync, two-device convergence, quota pressure.
- API: tracking endpoints already declared in [`./11` §11](./11-data-model-and-api.md); this stage wires them through the sync path and adds the hardened `/sync/*` behavior contract for high-volume tracking.
- i18n keys in `tracking` (+ a few `common`/`errors`), analytics events, DoD, tests incl. offline-edit-then-reconnect e2e.

### Out of scope (explicitly deferred)

- Progress **charts**, weekly *adaptation* logic, stage advancement ceremony → [`./stage-06`](./stage-06-progress-adaptation-and-stages.md). (We render a *recap card*; the charts page is Stage 6.)
- **Server-side push delivery** (FCM/APNs send pipeline) → Stage 6/10. We register device tokens and design the schema hooks now; we do **not** send remote push yet.
- Plan **generation/regeneration** and the safety rules engine → [`./stage-04`](./stage-04-ai-plans-and-safety-layer.md). Swaps here only *choose among plan-provided, already-safe* `swaps`; a "regenerate" is an intent handed to Stage 4.
- Community streak sharing, challenges → [`./stage-07`](./stage-07-community-and-coaching.md).
- Paywall gating of advanced tracking → [`./stage-08`](./stage-08-monetization-and-payments.md) (this stage's loop is free-tier).

---

## 4. Deliverables

1. `#/today` screen (offline-first, two-tap log, one-tap workout) + bottom-nav default for active users.
2. `#/track` tracking hub with history, edit, delete; all LWW, offline-first.
3. Logging overlays: `?sheet=log-meal`, `?sheet=workout`, `?sheet=log-water`, `?sheet=checkin` (+ `?modal=meal` detail) — all URL-driven per [`./13`](./13-url-routing-and-navigation.md).
4. Tracking Dexie repos + mutation hooks (optimistic write + outbox append) for `meal_logs`, `workout_logs`, `checkins`, `water_logs`, `streaks`, `reminders`, `notifications`.
5. Streak engine: client-optimistic display + **server-authoritative recompute** on sync (per [`./14` §8.1](./14-offline-first-and-sync.md)).
6. Reminders: local scheduling adapter (`ReminderScheduler` interface) with Capacitor + web impls; reminder CRUD via `PUT /v1/track/reminders`.
7. Notifications inbox (server-pulled) + in-app nudge surfacing.
8. Weekly recap card (read-only, client-computed) on `#/today` / `#/track`.
9. **Sync-engine hardening**: batching, coalescing, backoff, poison-op quarantine, Background Sync wake, two-device convergence — proven by tests.
10. i18n `tracking` namespace, analytics events, full test suite incl. the offline-edit-then-reconnect Playwright spec.

---

## 5. Workstreams & granular task checklists

### 5.1 Server (Bun + Hono + Drizzle)

Tables already exist in [`./11` §4.6](./11-data-model-and-api.md). This stage wires the **service layer** so both the direct REST endpoints (§11) and `/v1/sync/push` (§13) hit identical logic, and hardens streak math + the change-log.

**Tracking service (shared by REST + sync)**
- [ ] `server/src/modules/tracking/service.ts` — single source for `logMeal`, `editMeal`, `logWorkout`, `editWorkout`, `upsertCheckin`, `upsertWater`, `setReminders`. Both `routes.ts` (REST) and `sync/apply.ts` call it.
- [ ] Validate every payload with the entity Zod schema from `@ohonik/types` (`MealLog`, `WorkoutLog`, `Checkin`, `WaterLog`, `Reminder`).
- [ ] `meal_logs`/`workout_logs`: insert-or-update by `id` (client-minted UUID v7 accepted on create — no id remapping, [`./14` §4.1](./14-offline-first-and-sync.md)). Bump `version`, stamp authoritative `updated_at`.
- [ ] `checkins`/`water_logs`: **upsert keyed by `(user_id, local_date)`** (unique partial index already in schema). A create op for an existing date resolves to update under LWW.
- [ ] Enforce ownership: every write asserts `payload.user_id === ctx.userId`; reject `forbidden` otherwise.
- [ ] 🔒 `checkins.weight_kg`/`measurements` are SENSITIVE — writes to them go through the same audit path as profile PHI ([`./16`](./16-auth-security-and-privacy.md)); a `phi.read` audit row on `GET /v1/track/day` if it returns weight.

**Streak engine (server-authoritative)**
- [ ] `server/src/modules/tracking/streaks.ts` — `recomputeStreaks(userId, kinds)`. Streaks are **derived from logs**, never trusted from the client ([`./14` §8.1](./14-offline-first-and-sync.md): `streaks` = server-authoritative recompute).
- [ ] On any accepted `meal_logs`/`workout_logs` write, recompute the relevant `streaks` rows (`daily`, `workout`, `meal_log`) for that user using `local_date` continuity (gap > 1 day → reset `current`; update `longest`).
- [ ] Recompute is **idempotent** (re-running over the same logs yields the same value) — safe under duplicate pushes.
- [ ] Each recompute that changes a streak emits a `change_log` row for `streaks` so the device pulls the authoritative value (client's optimistic streak is advisory).
- [ ] Rest days don't break a `workout` streak (a plan `is_rest` day or an explicit `rest`/`skipped` log keeps `daily` alive per the journey's "rest days built in on purpose").

**Sync hardening (the heart of this stage)**
- [ ] `POST /v1/sync/push` ([`./11` §13.1](./11-data-model-and-api.md)) — per-op apply, each in its own transaction; per-op result (`applied|duplicate|conflict|rejected`); never fail the whole batch on one bad op.
- [ ] **Idempotency**: persist seen `op_id`s per `(user_id, op_id)` with a 7-day window (`OP_DEDUP_WINDOW`); replay → `duplicate` + the authoritative row ([`./14` §7.1](./14-offline-first-and-sync.md)).
- [ ] **Conflict detection**: compare incoming `baseVersion` to current `version`; for LWW entities (`meal_log`/`workout_log`/`checkin`/`water_log`) apply higher `clientUpdatedAt` vs server `updated_at` (tie → server) and report `conflict` with `serverEntity` only when the server value won.
- [ ] **Reject** server-authoritative entities pushed by mistake (`plan*`/`safety*`/`subscription*`) → `rejected` + `forbidden`.
- [ ] `payload_too_large` (413) when `ops.length > MAX_PUSH_OPS` (default 200) or body exceeds size cap; client batches at `PUSH_BATCH_SIZE=100`.
- [ ] `change_log(user_id, server_seq, entity, entity_id, op, version, changed_at, source_device_id)` written on **every** accepted write (REST or sync) so pull converges across devices; `source_device_id` set to skip self-echo cheaply ([`./14` §7.3](./14-offline-first-and-sync.md)).
- [ ] `GET /v1/sync/pull` ([`./11` §13.2](./11-data-model-and-api.md)) returns `change_log` rows `> cursor`, paginated (`PULL_LIMIT=500`, `hasMore`), advancing `device_sync.pull_cursor`.
- [ ] **Rate-limit bucket** for sync = per-user, generous ([`./16`](./16-auth-security-and-privacy.md)); a chatty offline-recovery drain must not 429.
- [ ] pino structured logs on `/sync/*`: outbox batch size, conflicts/op, push latency, cursor lag (for the telemetry in §13).

**Reminders & notifications**
- [ ] `PUT /v1/track/reminders` — replace the reminder set (tombstones removed rows, sync-aware); validate `time_local` `HH:MM` + `days int[] 0..6`.
- [ ] `GET /v1/track/reminders` — list (also pulled into Dexie for offline scheduling).
- [ ] `notifications` are **server-created** (nudges/streak/system) and **pull-only** to the client; mark-read via `POST /v1/notifications/:id/read` (sync-pulled `read_at`).
- [ ] `POST /v1/notifications/devices` — accept `{ token, platform }`, store for **future** push (no send pipeline now); idempotent on `(user_id, token)`.

### 5.2 app-frontend (React 19 + Vite, offline-first)

**Dexie repos & query hooks** (repo layer is the *only* Dexie accessor — [`./14` §4.1](./14-offline-first-and-sync.md))
- [ ] `src/db/repos/tracking.repo.ts` — `getTodayBundle(date)`, `logMeal`, `editMealLog`, `deleteMealLog`, `logWorkoutStart`, `logWorkoutFinish`, `editWorkoutLog`, `upsertCheckin`, `upsertWater`, `getDay(date)`, `getLogHistory(range)`, `getStreaks()`.
- [ ] Every mutation = **one atomic Dexie transaction**: domain `put` (`_dirty=1`, fresh `updated_at`, client UUID v7 id) **+** `outbox.append` ([`./14` §6.1](./14-offline-first-and-sync.md)); then `syncEngine.requestPush()` (debounced 500ms).
- [ ] Coalescing relied upon for rapid edits (e.g. water `+`/`-` taps) — repo appends; outbox coalesces pending `upsert→upsert` on same `(entity, entity_id)` ([`./14` §6.2](./14-offline-first-and-sync.md)).
- [ ] `checkins`/`water_logs` use a **stable id derived from `(user_id, local_date)`** (deterministic UUID v5 over user+date) so a same-day re-log coalesces to one row and one outbox op (matches the server unique-per-date constraint) — no duplicate rows offline.
- [ ] `src/query/hooks/useToday.ts` — `useLiveQuery(() => trackingRepo.getTodayBundle(today))` → `{ meals, mealLogs, workout, workoutLogs, water, streak, reminders }`; re-renders on optimistic write **and** pull-apply.
- [ ] `useDay(date)`, `useStreaks()`, `useLogMeal()`, `useStartWorkout()`, `useFinishWorkout()`, `useCheckin()`, `useWater()`, `useReminders()` — mutation hooks wrap the repo; expose `isPending`/optimistic state for the per-row "not yet synced" dot.
- [ ] Reads filter `_deleted=0`; deletes are tombstones (soft) until pull confirms.

**`#/today` screen** (`src/screens/today/`)
- [ ] `TodayScreen.tsx` — sections: greeting + date, **StreakBadge**, today's meals (`MealCard[]`), today's workout (`WorkoutSummaryCard` or rest-day state), `WaterTracker`, evening check-in prompt, weekly recap teaser.
- [ ] Two-tap meal log: each `MealCard` shows a primary "Log" action → opens `?sheet=log-meal&slot=<slot>&mealId=<plan_meal_id>` (tap 1), the sheet's default "Ate it" confirms (tap 2). Skipped/Swap/Custom are secondary actions in the sheet.
- [ ] One-tap workout: `WorkoutSummaryCard` "Start" → `?sheet=workout` (live session); "Finish" inside logs `workout_logs.status='completed'`. A single "Mark done" path for users who did it elsewhere.
- [ ] Offline-first render: all data from Dexie; **no spinner gate** — show shimmer `Skeleton` only on truly-cold first paint, otherwise last-known data instantly ([`./12` §11.5](./12-design-system-and-ui.md), [`./14` §5.3](./14-offline-first-and-sync.md)).
- [ ] Rest day → encouraging `EmptyState` (journey: rest is intentional, never a gap).
- [ ] Large-text safe (Mr. Karim): no fixed-height truncation; bn wrapping checked ([`./17` §14.2](./17-i18n-and-localization.md)).

**Logging overlays** (URL-driven, [`./13` §7](./13-url-routing-and-navigation.md))
- [ ] `MealLogSheet` mounted by `<UrlSheet name="log-meal">` — status segmented control (`eaten|skipped|swapped|custom`), portion `NumberStepper`, swap picker (from plan `swaps`), custom-food add (from `food_library`), notes. PUSH → Back closes.
- [ ] `WorkoutSessionSheet` mounted by `<UrlSheet name="workout">` — warm-up → blocks (`WorkoutBlock` with sets/reps/rest timer) → cool-down; per-block "done" check; "Stopped (felt unwell)" maps to `status='stopped_unwell'` (journey safety tone). PUSH.
- [ ] `WaterLogger` mounted by `<UrlSheet name="log-water">` — glass `+`/`-` with `NumberStepper`; optimistic, coalesced. PUSH.
- [ ] `CheckinSheet` mounted by `<UrlSheet name="checkin">` — weight (`Input` suffix kg), measurements (optional), energy/mood `Slider` 1..5, sleep hours, notes; one row per `local_date` (upsert). PUSH. 🔒 fields.
- [ ] `MealDetail` mounted by `<UrlModal name="meal">` (`&id=`) — plan meal detail with `PlaceholderAsset`, macros, swaps; "Log" CTA inside. PUSH.
- [ ] Every sheet/modal: deep-link restorable (`#/today?sheet=checkin` cold-loads open), swipe-down/scrim/Esc → `close()` = `history.back` when top ([`./13` §7](./13-url-routing-and-navigation.md)).

**`#/track` hub** (`src/screens/track/`)
- [ ] `TrackScreen.tsx` — `?tab=` (REPLACE): `tab=today|meals|workouts|checkins|water`; date scrubber; history list (virtualize > ~50 rows, [`./12` §14](./12-design-system-and-ui.md)).
- [ ] Edit/delete a log → reopens the matching sheet with `&id=`; delete = tombstone + outbox `delete` op.
- [ ] Filters via `?filter=`/`?sort=` (REPLACE) for history (e.g. `filter=skipped`, `sort=-date`).

**Streaks**
- [ ] `StreakBadge` composite — optimistic increment on a same-day first qualifying log; shows `current`/`longest` (tabular-nums); **celebratory** moment (`--gradient-accent` animated, `ProgressRing`, optional confetti) on milestones (7/30/100), reduced-motion safe ([`./12` §9](./12-design-system-and-ui.md)).
- [ ] After pull, **server streak overwrites** the optimistic value silently (no jarring correction; animate only on increase).

**Reminders & nudges**
- [ ] `src/features/reminders/scheduler.ts` — `ReminderScheduler` interface: `schedule(reminders)`, `cancelAll()`, `requestPermission()`.
- [ ] `CapacitorReminderScheduler` (Capacitor `@capacitor/local-notifications`) + `WebReminderScheduler` (best-effort `Notification` API + in-app fallback when permission denied/web). Selected via platform detection.
- [ ] On reminders change (pull or local edit) → re-schedule local notifications from the Dexie `reminders` mirror; deep-link payload uses canonical hashes (e.g. `deeplink: '#/today?sheet=log-water'`, [`./13` §9.2](./13-url-routing-and-navigation.md)).
- [ ] In-app **nudges** (when app is open): a quiet `Toast`/inline card driven by time-of-day + un-logged state (water not logged by 3pm, dinner not logged by 9pm, no check-in by 8pm). Local heuristic, no server call; respects "never shaming" tone.
- [ ] Settings: reminders editor under `#/settings?tab=reminders` (uses `PUT /v1/track/reminders`).

**Notifications inbox**
- [ ] `NotificationsDrawer` via `<UrlDrawer name="notifications">` — pull-only `notifications` list; mark-read appends an outbox op (`notifications` read flag is the one client-writable field; server is otherwise authoritative).
- [ ] Unread badge on the `AppBar` bell; count from `useLiveQuery` over `notifications` where `read_at IS NULL`.

**Weekly recap**
- [ ] `WeeklyRecapCard` — client-computed from last 7 days of Dexie logs: days logged, workouts done, streak, water adherence, a single gentle line (i18n, ICU). **Read-only** here; tapping → `#/progress` (Stage 6). No AI asset — real data only ([`./14` §2](./14-offline-first-and-sync.md), locked decision #10).

**Sync engine hardening (client side)**
- [ ] Verify outbox coalescing handles the day's volume (many water/meal taps) → one op per `(entity,id)` pending ([`./14` §6.2](./14-offline-first-and-sync.md)).
- [ ] Background Sync registration `ohonik-outbox` on offline write; foreground triggers (focus/reconnect/interval/post-write debounce) as primary on Capacitor ([`./14` §10.4, §12](./14-offline-first-and-sync.md)).
- [ ] Per-row "not yet synced" dot while `_dirty=1`; global sync pill status (`offline — N changes will sync`) — never blocks UI ([`./14` §11.2](./14-offline-first-and-sync.md)).
- [ ] Conflict surfacing: LWW logs auto-resolve **silently** (no `_conflicts` record); a 🔒 weight checkin same-day cross-device conflict creates a calm banner only if values differ materially ([`./14` §11.1](./14-offline-first-and-sync.md)).
- [ ] Quota: ensure tracking writes are exempt from pruning while `_dirty=1` ([`./14` §14](./14-offline-first-and-sync.md)).

### 5.3 controller-frontend (admin)

Minimal for this stage (tracking is a user surface), but two read-only/ops additions:
- [ ] **Sync health panel** on the ops dashboard (`/` or `/metrics`): outbox depth distribution, conflicts/day, push failures, avg sync latency, cursor lag — read from `GET /v1/admin/metrics` ([`./11` §21](./11-data-model-and-api.md), telemetry §13 here).
- [ ] **User detail → tracking tab** (audited): a read-only view of a user's recent logs/check-ins for support, behind `phi.read` audit ([`./11` §21](./11-data-model-and-api.md), [`./16`](./16-auth-security-and-privacy.md)). No edit.
- [ ] (No new admin CRUD — reminders/notifications are user-owned; nudge *copy* is `app_content`, managed in [`./stage-09`](./stage-09-controller-admin.md).)

### 5.4 Shared packages

**`@ohonik/types`**
- [ ] Confirm/finish entity Zod: `MealLog`, `WorkoutLog`, `Checkin`, `WaterLog`, `Streak`, `Reminder`, `Notification` (already listed [`./11` §23](./11-data-model-and-api.md)).
- [ ] Request schemas: `MealLogRequest`, `MealLogEditRequest`, `WorkoutLogRequest`, `WorkoutLogEditRequest`, `CheckinUpsertRequest`, `WaterUpsertRequest`, `RemindersPutRequest` (+ responses).
- [ ] `SyncEntity` includes `meal_log|workout_log|checkin|water_log|streak|reminder` (already, [`./11` §13.1](./11-data-model-and-api.md)); confirm `SyncOp`/`SyncPushRequest`/`SyncPullResponse` cover tracking.
- [ ] Shared **streak math** helper `computeStreak(logs, kind)` (pure) so server (recompute) and client (optimistic display) agree on the algorithm.

**`@ohonik/api-client`**
- [ ] Typed methods: `track.logMeal`, `track.editMeal`, `track.logWorkout`, `track.editWorkout`, `track.upsertCheckin`, `track.upsertWater`, `track.day`, `track.streaks`, `track.reminders.get/put`, `notifications.list/read/readAll/registerDevice`, plus `sync.push`, `sync.pull` (used by the sync worker).
- [ ] All carry `Accept-Language` from `i18n.language`, `X-Device-Id`, idempotency where required ([`./11` §5.6–5.7](./11-data-model-and-api.md), [`./17` §11.3](./17-i18n-and-localization.md)).

**`@ohonik/i18n`**
- [ ] `tracking` namespace populated (en + bn scaffold) — §12 here.

**`@ohonik/design-system`**
- [ ] No new primitives; confirm composites consumed: `ProgressRing`, `BottomSheet`, `Drawer`, `Tabs`, `SegmentedControl`, `NumberStepper`, `Slider`, `StatCard`, `Chip`, `Toast`, `PlaceholderAsset`, `EmptyState`, `Skeleton`. App-level composites `MealCard`, `WorkoutBlock`, `StreakBadge`, `CheckinSheet`, `WaterTracker` live in app-frontend ([`./12` §11.6](./12-design-system-and-ui.md)).

---

## 6. Data model additions / changes

Canonical tables are defined in [`./11-data-model-and-api.md`](./11-data-model-and-api.md) §4.6 — Stage 5 **uses them as-is**; the only additive change is the server-side sync change-log (already specified conceptually in [`./14` §7.3](./14-offline-first-and-sync.md)) and one column flag.

| Table | Status in this stage | Notes |
|---|---|---|
| `meal_logs` | use | LWW; `local_date` drives streaks; `status` ∈ `eaten\|skipped\|swapped\|custom`. |
| `workout_logs` | use | LWW; `status` ∈ `completed\|partial\|skipped\|stopped_unwell`; `perceivedEffort` (RPE) optional. |
| `checkins` | use | **upsert by `(user_id, local_date)`**; 🔒 `weight_kg`/`measurements`; energy/mood/sleep. |
| `water_logs` | use | **upsert by `(user_id, local_date)`**; `glasses`/`ml`. |
| `streaks` | use | **server-recomputed**; client optimistic only. |
| `reminders` | use | `kind` ∈ `meal\|workout\|water\|checkin`; `time_local` `HH:MM`; `days int[]`. |
| `notifications` | use | server-created, pull-only; `read_at` is the one client-writable field. |

**Additive server-side (sync infrastructure, [`./14` §7.3](./14-offline-first-and-sync.md)):**

```sql
-- per-user monotonic change log (drives /v1/sync/pull convergence)
CREATE TABLE change_log (
  user_id          uuid    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  server_seq       bigserial NOT NULL,          -- global monotonic source for cursors
  entity           text    NOT NULL,            -- 'meal_log' | 'workout_log' | 'checkin' | ...
  entity_id        uuid    NOT NULL,
  op               text    NOT NULL,            -- 'upsert' | 'delete'
  version          integer NOT NULL,
  source_device_id varchar(64),                 -- to skip self-echo on pull
  changed_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, server_seq)
);
CREATE INDEX change_log_user_seq_idx ON change_log (user_id, server_seq);

-- op idempotency ledger (7-day window) — makes drain→retry safe
CREATE TABLE sync_op_log (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  op_id      uuid NOT NULL,
  result     text NOT NULL,                      -- 'applied' | 'duplicate' | 'conflict' | 'rejected'
  entity     text NOT NULL,
  entity_id  uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, op_id)
);
CREATE INDEX sync_op_log_gc_idx ON sync_op_log (created_at);  -- prune > OP_DEDUP_WINDOW
```

> These are **server-only sync plumbing** (not user data, not mirrored to Dexie). `device_sync` (cursor per user/device) is already in [`./11` §2.5](./11-data-model-and-api.md). Migration via drizzle-kit in the same release.

**Dexie stores** already declared in [`./14` §4.3](./14-offline-first-and-sync.md) (`meal_logs`, `workout_logs`, `checkins`, `water_logs`, `streaks`, `reminders`, `notifications`, plus `outbox`, `_sync_meta`, `_conflicts`). No Dexie schema bump needed if Stage 0 shipped `SCHEMA_V1`.

---

## 7. API endpoints (added/wired)

All under `/v1`, role `user`, obey the cross-cutting contract ([`./11` §5](./11-data-model-and-api.md)): error envelope, rate-limit headers, `Idempotency-Key` on creates, `Accept-Language`, `X-Device-Id`. The **app-frontend primarily writes via the offline outbox → `/v1/sync/push`**; these REST endpoints back online clients, admin, and the shared service layer ([`./11` §11](./11-data-model-and-api.md)).

| Method | Path | Auth | Req → Res | Notes |
|---|---|---|---|---|
| POST | `/v1/track/meals` | user | `MealLogRequest` → `201 MealLog` | Idempotent (`Idempotency-Key` or sync `opId`); recomputes streaks. |
| PATCH | `/v1/track/meals/:id` | user | `MealLogEditRequest` → `200 MealLog` | LWW on sync; `409 conflict` returns server row. |
| DELETE | `/v1/track/meals/:id` | user | → `204` | Soft-delete (tombstone). |
| POST | `/v1/track/workouts` | user | `WorkoutLogRequest` → `201 WorkoutLog` | `status`, `durationMin`, `perceivedEffort`, `blocksDone`. |
| PATCH | `/v1/track/workouts/:id` | user | `WorkoutLogEditRequest` → `200 WorkoutLog` | e.g. start→finish update. |
| DELETE | `/v1/track/workouts/:id` | user | → `204` | Tombstone. |
| PUT | `/v1/track/checkins/:localDate` | user | `CheckinUpsertRequest` → `200 Checkin` | One row per local date; 🔒; LWW. |
| PUT | `/v1/track/water/:localDate` | user | `WaterUpsertRequest` → `200 WaterLog` | One row per local date; LWW. |
| GET | `/v1/track/day/:localDate` | user | → `200 { meals, workouts, checkin?, water? }` | Day bundle (online/support; client reads Dexie). |
| GET | `/v1/track/streaks` | user | → `200 { streaks: Streak[] }` | Server-authoritative values. |
| GET | `/v1/track/reminders` | user | → `200 { reminders: Reminder[] }` | Pulled to Dexie for offline scheduling. |
| PUT | `/v1/track/reminders` | user | `RemindersPutRequest` → `200 { reminders }` | Replace set; tombstones removed. |
| GET | `/v1/notifications` | user | `?unread=true&limit=&cursor=` → `200 { items, page }` | Pull-only inbox. |
| POST | `/v1/notifications/:id/read` | user | → `200 Notification` | Sets `read_at`. |
| POST | `/v1/notifications/read-all` | user | → `200 { updated: n }` | |
| POST | `/v1/notifications/devices` | user | `{ token, platform }` → `201 { id }` | Push **groundwork only** (no send pipeline yet). |
| POST | `/v1/sync/push` | user | `SyncPushRequest` → `200 SyncPushResponse` | **Hardened** here: per-op result, idempotency, batching, conflict. |
| GET | `/v1/sync/pull` | user | `?since=&entities=&limit=` → `200 SyncPullResponse` | Change-log cursor pagination; tracking + streaks + notifications. |

**Request shapes** (Zod, `@ohonik/types`, aligned to [`./11`](./11-data-model-and-api.md)):

```ts
// MealLogRequest — POST /v1/track/meals
{ id?: string,           // client UUID v7 (offline create)
  planMealId?: string, loggedAt: string /*ISO*/, localDate: string /*YYYY-MM-DD*/,
  slot?: 'breakfast'|'lunch'|'dinner'|'snack',
  status: 'eaten'|'skipped'|'swapped'|'custom',
  items?: FoodItem[], calories?: number, notes?: string,
  version?: number }

// WorkoutLogRequest — POST /v1/track/workouts
{ id?: string, planWorkoutId?: string, loggedAt: string, localDate: string,
  status: 'completed'|'partial'|'skipped'|'stopped_unwell',
  durationMin?: number, perceivedEffort?: number /*1..10*/, blocksDone?: Json, notes?: string,
  version?: number }

// CheckinUpsertRequest — PUT /v1/track/checkins/:localDate   🔒
{ weightKg?: number, measurements?: Measurements,
  energy?: number /*1..5*/, mood?: number /*1..5*/, sleepHours?: number, notes?: string,
  version?: number }

// WaterUpsertRequest — PUT /v1/track/water/:localDate
{ glasses?: number, ml?: number, version?: number }

// RemindersPutRequest — PUT /v1/track/reminders
{ reminders: { id?: string, kind: 'meal'|'workout'|'water'|'checkin',
               timeLocal: string /*HH:MM*/, days: number[] /*0..6*/, enabled: boolean }[] }
```

`/v1/sync/push` + `/v1/sync/pull` wire shapes are authoritative in [`./11` §13](./11-data-model-and-api.md); the hardened *behavior* contract is [`./14` §7–8](./14-offline-first-and-sync.md).

---

## 8. URL routes & UI states added

Per the canonical conventions ([`./13` §2–3](./13-url-routing-and-navigation.md)). No new top-level paths beyond the already-declared `#/today` and `#/track`; everything else is **query-param layering** on those.

| Hash path | Screen | Guard |
|---|---|---|
| `#/today` | Daily loop home | `requireAuth` + `requireIntakeComplete` |
| `#/track` | Tracking hub & history | `requireAuth` + `requireIntakeComplete` |

**Layered UI states (param + history policy):**

| Intent | URL | Policy |
|---|---|---|
| Log a meal | `#/today?sheet=log-meal&slot=dinner&mealId=meal_8842` | PUSH (Back closes) |
| Meal detail | `#/today?modal=meal&id=meal_8842` | PUSH |
| Swap a meal (from detail) | `#/today?modal=meal&id=meal_8842&sheet=swap` | PUSH (stacked) |
| Start/run workout | `#/today?sheet=workout` | PUSH |
| Log water | `#/today?sheet=log-water` (or `#/track?sheet=log-water`) | PUSH |
| Daily check-in | `#/today?sheet=checkin` | PUSH |
| Notifications inbox | `#/today?drawer=notifications` | PUSH |
| Track hub tabs | `#/track?tab=meals` (`today\|meals\|workouts\|checkins\|water`) | REPLACE |
| History filter/sort | `#/track?tab=meals&filter=skipped&sort=-date` | REPLACE |
| Edit a log | `#/track?tab=meals&sheet=log-meal&id=mlog_991` | PUSH |
| Reminders editor | `#/settings?tab=reminders` | REPLACE (tab) |

**Deep-link / notification targets** (canonical hashes carried in `notification.data.deeplink`, [`./13` §9.2](./13-url-routing-and-navigation.md)):
- water nudge → `#/today?sheet=log-water`
- evening check-in nudge → `#/today?sheet=checkin`
- "log your dinner" → `#/today?sheet=log-meal&slot=dinner`
- streak milestone → `#/today` (StreakBadge celebration auto-plays once)

All overlays are **history entries** so the Capacitor hardware Back unwinds them one layer at a time; each URL **fully restores** its UI state on cold/offline reload ([`./13` §4, §9.3](./13-url-routing-and-navigation.md)).

---

## 9. Offline behavior

Per [`./14`](./14-offline-first-and-sync.md). The daily loop is the canonical offline-first surface.

| Action | Offline? | Path |
|---|---|---|
| View `#/today` / `#/track` | ✅ | Dexie `getTodayBundle`/`getDay` via `liveQuery`. |
| Log meal (eaten/skip/swap/custom) | ✅ write | Optimistic Dexie `put` + outbox `upsert`; LWW. |
| Start/finish workout | ✅ write | Same; start then finish coalesce to one op while pending. |
| Check-in (weight/mood/etc.) | ✅ write | Upsert by `(user,date)`; LWW; 🔒. |
| Water +/- | ✅ write | Coalesced upsert; one op despite many taps. |
| Streak display | ✅ optimistic | Client increments; server recompute reconciles on next pull. |
| Local reminders fire | ✅ | Scheduled from Dexie `reminders` via Capacitor LocalNotifications (no server). |
| In-app nudges | ✅ | Local time-of-day heuristic over Dexie state. |
| Weekly recap | ✅ | Computed client-side from Dexie logs. |
| Notifications inbox | ⚠️ read-cached | Server-created; shows last-pulled; mark-read queues an op. |
| Remote push delivery | ❌ | Network + server pipeline (not in this stage). |

**Sync touchpoints (hardened in this stage):**
- **Write** → Dexie + outbox + `requestPush()` (debounce 500ms) ([`./14` §6, §12](./14-offline-first-and-sync.md)).
- **Push** drains batched ops (≤100) → `POST /v1/sync/push`; per-op `applied|duplicate|conflict|rejected`; idempotent on `op_id` ([`./14` §7.1](./14-offline-first-and-sync.md)).
- **Pull** advances cursor over `change_log`, applies in one transaction, defers to conflict policy on `_dirty` rows; pulls back server-authoritative **streaks** + **notifications** ([`./14` §7.2](./14-offline-first-and-sync.md)).
- **Triggers**: focus/visibility, reconnect, 60s interval (foreground), post-write debounce, **SW Background Sync `ohonik-outbox`**, manual "Sync now" ([`./14` §12](./14-offline-first-and-sync.md)).
- **Conflict policy (in practice)**:
  - `meal_logs`/`workout_logs`/`checkins`/`water_logs` → **LWW** (greater `updated_at`; tie → server); auto-resolved silently, no `_conflicts` record ([`./14` §8.1](./14-offline-first-and-sync.md)).
  - `streaks` → **server recompute wins** always (never trust a client streak).
  - 🔒 same-day **weight** check-in edited on two devices with different values → calm `_conflicts` banner ("you logged two weights today — keep which?"), default to newer; never silent loss of a health value ([`./14` §8.4, §11.1](./14-offline-first-and-sync.md)).
  - `reminders` → client-wins-unless-server-newer.
- **Quota**: `_dirty=1` tracking rows + un-acked outbox ops are exempt from pruning; media purged first ([`./14` §14](./14-offline-first-and-sync.md)).

---

## 10. AI / asset involvement

Minimal and indirect ([`./15-ai-and-asset-pipeline.md`](./15-ai-and-asset-pipeline.md)).

- **No AI in the tracking write path.** Logs/check-ins/streaks are real user data; nothing is generated.
- **Imagery** in `#/today`/sheets (meal photos, exercise illustration/video) is rendered via `PlaceholderAsset` from the `assets` row's `prompt` JSON until generated — labelled placeholder now, SW-cached media later ([`./12` §11.5](./12-design-system-and-ui.md), [`./15`](./15-ai-and-asset-pipeline.md), [`./14` §10.2](./14-offline-first-and-sync.md)).
- **Weekly recap & nudge copy** are **template-keyed i18n strings with ICU**, *not* AI free-text — deterministic, translatable, calm-by-default ([`./17` §12.3](./17-i18n-and-localization.md)). (Any future AI "smart nudge" must pass through the same template/safety discipline — out of scope here.)
- **Swaps** offered in `MealLogSheet` come from the plan's already-safety-evaluated `plan_meals.swaps` ([`./stage-04`](./stage-04-ai-plans-and-safety-layer.md)); choosing a swap is a *log*, not a regeneration. A "this no longer fits me / regenerate" action records a **generation intent** ([`./14` §9.3](./14-offline-first-and-sync.md)) handed to Stage 4 — never a local plan edit.

---

## 11. i18n keys / namespaces

Namespace **`tracking`** (route-loaded on `#/today` + `#/track`, [`./17` §4](./17-i18n-and-localization.md)). Ship `en` complete; scaffold `bn` (`__UNTRANSLATED__` placeholders, per-key fallback). A handful of additions to `common` (units) and `errors` (sync/network). Keys are `snake_case` dot-paths with role suffixes ([`./17` §5](./17-i18n-and-localization.md)); plurals/units via ICU; numbers/dates via `fmt`.

```jsonc
// packages/i18n/src/resources/en/tracking.json (excerpt)
{
  "today": {
    "greeting": "{name}, here's today",
    "meals_title": "Today's meals",
    "workout_title": "Today's session",
    "rest_day": { "title": "Rest day — on purpose", "help": "Recovery is part of the plan. See you tomorrow." },
    "water_title": "Water",
    "checkin_prompt": "How did today feel?"
  },
  "meal": {
    "log_cta": "Log",
    "status": { "eaten": "Ate it", "skipped": "Skipped", "swapped": "Swapped", "custom": "Something else" },
    "swap_cta": "Swap this meal",
    "custom_add": "Add what you ate",
    "logged_toast": "Logged — {willSync, select, true {will sync} other {saved}}"
  },
  "workout": {
    "start_cta": "Start",
    "finish_cta": "Finish",
    "mark_done": "Mark as done",
    "warmup": "Warm-up", "cooldown": "Cool-down",
    "block": { "sets": "{count, plural, one {# set} other {# sets}}", "rest": "Rest {sec}s" },
    "stopped_unwell": "I stopped — didn't feel well",
    "effort": "How hard was it?"
  },
  "water": { "add": "Add a glass", "remove": "Remove", "count": "{count, plural, one {# glass} other {# glasses}}" },
  "checkin": {
    "title": "Evening check-in",
    "weight": "Weight", "energy": "Energy", "mood": "Mood", "sleep": "Sleep", "notes": "Anything to note?",
    "saved": "Saved your check-in"
  },
  "streak": {
    "current": "{count, plural, one {# day streak} other {# day streak}}",
    "longest": "Best: {count, plural, one {# day} other {# days}}",
    "milestone": "{count} days! Genuinely well done 🎉"
  },
  "reminders": {
    "title": "Reminders",
    "kind": { "meal": "Meal", "workout": "Workout", "water": "Water", "checkin": "Check-in" },
    "permission_denied": "Turn on notifications to get gentle reminders.",
    "add": "Add a reminder"
  },
  "nudge": {
    "water": "A glass of water? You're at {count} so far today.",
    "dinner": "Don't forget to log dinner whenever you're ready.",
    "checkin": "A quick check-in before bed?"
  },
  "recap": {
    "title": "Your week",
    "days_logged": "{count, plural, one {# day logged} other {# days logged}}",
    "workouts": "{count, plural, one {# workout} other {# workouts}}",
    "encourage": "Steady and kind to yourself — that's how this works."
  },
  "sync": {
    "offline": "Offline — {count, plural, one {# change will sync} other {# changes will sync}}",
    "saved_offline": "Saved — will sync when you're back online",
    "synced": "All changes saved",
    "conflict_weight": "You logged two weights today — keep which?"
  }
}
```

```jsonc
// additions to common.json (units already partly present, §9.2 of ./17)
"unit": { "glass": "{count, plural, one {# glass} other {# glasses}}",
          "kg": "{count, number} kg", "min": "{count, plural, one {# min} other {# min}}" }
```

```jsonc
// additions to errors.json (sync/network)
"sync": { "push_failed": "Couldn't sync just now — we'll try again.",
          "needs_review": "A change needs your review." }
```

- Bangla scaffold via `bun run i18n:scaffold`; parity/ICU validity gated by `bun run i18n:check` ([`./17` §13](./17-i18n-and-localization.md)).
- **No locale in any tracking URL** ([`./17` §11](./17-i18n-and-localization.md)). All numbers/dates/units via `fmt` (Bangla numerals when enabled).

---

## 12. Analytics / telemetry events

Two streams ([`./18` §"observability"](./18-testing-quality-and-devops.md), [`./14` §11.3](./14-offline-first-and-sync.md)):

**(A) Product analytics** (client → analytics endpoint when online; queued offline, fired on reconnect — analytics is **not** a tracking write and never blocks the loop). Event names = `area.action`, snake_case props.

| Event | Props |
|---|---|
| `today.viewed` | `{ hasWorkout, isRestDay, mealsPlanned, offline }` |
| `meal.logged` | `{ status, slot, viaSwap, offline, twoTap }` |
| `meal.swapped` | `{ fromFoodId, toFoodId }` |
| `workout.started` | `{ planWorkoutId, offline }` |
| `workout.finished` | `{ durationMin, perceivedEffort, completion, stoppedUnwell, offline }` |
| `water.logged` | `{ glasses, offline }` |
| `checkin.saved` | `{ hasWeight, energy, mood, offline }` (no raw weight value sent — 🔒) |
| `streak.incremented` | `{ kind, current }` |
| `streak.milestone` | `{ kind, milestone }` |
| `reminder.set` | `{ kind, count }` |
| `reminder.fired` | `{ kind, opened }` (local notification → app open) |
| `nudge.shown` / `nudge.tapped` | `{ kind }` |
| `recap.viewed` | `{ daysLogged, workouts }` |

> 🔒 **Privacy:** analytics events carry **no PHI values** — never the actual weight/measurements, never free-text notes. Counts/booleans/enums only ([`./16`](./16-auth-security-and-privacy.md)). Mirrors `audit_log.meta` rule "no raw PHI values" ([`./11` §2.4](./11-data-model-and-api.md)).

**(B) Sync/ops telemetry** (server pino on `/sync/*` + a few client gauges):

| Metric | Where | Use |
|---|---|---|
| `sync.outbox_depth` | client gauge | unsynced backlog (alert if growing) |
| `sync.push_batch_size` / `sync.push_latency_ms` | server | throughput under volume |
| `sync.op_result{status}` | server counter | `applied/duplicate/conflict/rejected` rates |
| `sync.conflicts_per_day{entity}` | server | conflict hotspots (expect ~0 for LWW logs) |
| `sync.cursor_lag` | server | how far a device is behind (multi-device) |
| `sync.poison_ops` | both | quarantined ops (must be ~0; alert) |
| `streak.recompute_ms` | server | streak recompute cost |

Surfaced on the controller **Sync health panel** (§5.3).

---

## 13. Acceptance criteria / Definition of Done

**Daily loop (offline-first)**
- [ ] `#/today` renders today's meals + workout + water + streak **instantly from Dexie**, offline, with last-known data (no spinner gate); cold-start shows shimmer skeletons only.
- [ ] **Two-tap meal log** works offline: tap "Log" → sheet → "Ate it" writes a `meal_logs` row optimistically and appends exactly one outbox op.
- [ ] **One-tap start + one-tap finish** workout writes/updates a `workout_logs` row offline; start→finish while offline coalesces to a single pending op.
- [ ] Water +/- is optimistic and **coalesced** to one op per day regardless of tap count.
- [ ] Check-in upserts one row per `local_date`; re-opening shows existing values; 🔒 weight/measurements handled as sensitive.
- [ ] Streak shows an optimistic increment immediately, then reconciles to the **server-recomputed** value after pull with no jarring correction.
- [ ] Rest day renders an encouraging state and does **not** break the daily streak.
- [ ] Every overlay is URL-driven and **deep-link/offline restorable** (`#/today?sheet=checkin` cold-loads open); Capacitor Back closes overlays one layer at a time.

**Reminders / notifications / nudges**
- [ ] Reminders editable in `#/settings?tab=reminders`; saved via `PUT /v1/track/reminders`; local notifications scheduled from Dexie (Capacitor) with correct `deeplink` payloads.
- [ ] Local reminders fire at the configured time **without the network/server**; tapping deep-links to the right sheet.
- [ ] In-app nudges appear from a **local heuristic** (un-logged state × time-of-day), calm tone, never shaming, dismissible.
- [ ] Notifications inbox shows pulled `notifications`; mark-read syncs; unread badge live.

**Sync hardening**
- [ ] `POST /v1/sync/push` returns a **per-op** result; one bad op never fails the batch; server-authoritative entities pushed by mistake → `rejected/forbidden`.
- [ ] **Idempotency** proven: replaying an `op_id` returns `duplicate` and does not double-apply (drain→crash→retry safe).
- [ ] **Two-device convergence**: a log made on device A appears on device B after pull; self-echo is a no-op.
- [ ] **Conflict policy** matches [`./14` §8.1](./14-offline-first-and-sync.md): logs LWW (silent), streaks server-recompute, weight cross-device conflict surfaces a calm banner with no data loss.
- [ ] Backoff with jitter on transport/5xx; 401 → refresh → resume queue; **poison op quarantined** after 5 non-transient failures without blocking the outbox.
- [ ] Background Sync drains the outbox after the tab/app is closed (best-effort) **and** foreground triggers drain on reconnect/focus.
- [ ] **No data loss on any failure path** — `_dirty` rows + un-acked ops survive reload, quota pressure, and logout-protection rules.

**Cross-cutting**
- [ ] All user-facing strings via `tracking`/`common`/`errors` i18n; bn scaffolded; `i18n:check` green; numbers/dates via `fmt`.
- [ ] Analytics events emitted with **no PHI values**; sync/ops telemetry visible on the controller sync-health panel.
- [ ] a11y: ≥44px targets, labelled controls, reduced-motion honored (streak celebration → instant final state), bn/large-text no clipping ([`./12` §15](./12-design-system-and-ui.md)).

---

## 14. Test plan

Per [`./18-testing-quality-and-devops.md`](./18-testing-quality-and-devops.md). Offline is a first-class target.

**Unit — server (`bun test`)**
- [ ] `computeStreak` / `recomputeStreaks`: continuity, gap reset, longest update, rest-day handling, **idempotency** (re-run = same result).
- [ ] `/v1/sync/push` apply: `applied/duplicate/conflict/rejected` per op; idempotency ledger; `payload_too_large` over the cap; reject of server-authoritative entities.
- [ ] LWW resolution (`updated_at` tie → server) for each tracking entity; checkin/water upsert-by-date collision.
- [ ] `change_log` written on every accepted write; cursor pagination + `hasMore`.

**Unit — client (vitest, `fake-indexeddb` for Dexie)**
- [ ] Each mutation = atomic Dexie row (`_dirty=1`) + **one** outbox op (idempotent `op_id`).
- [ ] Outbox **coalescing** under volume (many water taps → one pending op; start+finish → one op; create+delete-before-ack → both dropped).
- [ ] Deterministic checkin/water id from `(user,date)` prevents duplicate rows offline.
- [ ] Optimistic streak display vs server-recompute reconcile (no flicker on equal/greater).
- [ ] `useUrlState`/overlay wiring for `sheet=log-meal|workout|log-water|checkin`, `modal=meal`, `drawer=notifications`, `tab=` (REPLACE) ([`./13` §12](./13-url-routing-and-navigation.md)).

**Component (vitest + Testing Library)**
- [ ] `MealLogSheet`/`WorkoutSessionSheet`/`CheckinSheet`/`WaterLogger` mount **purely from the URL**; scrim/Esc/swipe call `close()`.
- [ ] `#/today` renders en + bn; missing-bn key falls back to en (no raw keys/blanks).
- [ ] `StreakBadge` celebration reaches final state instantly under `prefers-reduced-motion`.
- [ ] Reminder scheduler adapter selection (Capacitor vs web) + permission-denied fallback path.

**E2E (Playwright, incl. offline — the headline test)**
- [ ] **Offline meal log syncs on reconnect, idempotently**: warm app online → `setOffline(true)` → log 2 meals + a check-in (UI optimistic instantly) → **reload offline** (state persists from Dexie) → `setOffline(false)` → outbox drains via `POST /v1/sync/push` → rows appear server-side **exactly once** (drain-twice no-op).
- [ ] **Two-device convergence**: two browser contexts (two `X-Device-Id`s); log on A → pull on B reflects it; concurrent same-log edit → LWW resolves.
- [ ] **Weight conflict held safely**: two devices set a different weight for the same date offline → reconnect → calm conflict banner, neither value lost.
- [ ] **Back-button stack**: `#/today` → open `?sheet=workout` → `?sheet=log-water` (stack) → Back ×N unwinds overlays then double-back-to-exit at root ([`./13` §12](./13-url-routing-and-navigation.md)).
- [ ] **Background Sync**: queue writes offline → background tab → reconnect → outbox drains without foreground ([`./18` §7](./18-testing-quality-and-devops.md)).
- [ ] **Deep-link nudge**: open `#/today?sheet=checkin` cold (offline) → check-in sheet open and savable.
- [ ] Visual snapshots: `#/today` (with/without workout, rest day) in light/dark × en/bn, dynamic counts masked ([`./18` §visual](./18-testing-quality-and-devops.md)).

**Quota**
- [ ] Simulate `QuotaExceededError` during a big pull → media purged, **outbox intact**, pull retried; `_dirty` tracking rows never evicted ([`./14` §14](./14-offline-first-and-sync.md)).

---

## 15. Risks & mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| **High write volume** (a day of water/meal taps) bloats outbox / spams pushes | Battery, data, server load | Outbox **coalescing** (one op per `(entity,id)`), 500ms debounce on post-write push, batch ≤100, interval cleared when hidden ([`./14` §6.2, §7.4, §12](./14-offline-first-and-sync.md)). |
| **Duplicate logs offline** (re-tap check-in/water) | Confusing data, duplicate rows | Deterministic `(user,date)` id + server unique-per-date upsert → coalesces to one row/op. |
| **Optimistic streak diverges** from server | Trust dent ("my streak dropped!") | Server is authoritative & **recomputes idempotently**; client only ever *increments* optimistically and reconciles silently on pull; animate only on increase. |
| **Lost ACK → double-apply** on retry | Data corruption | `op_id` idempotency ledger (7-day window) → `duplicate` ([`./14` §7.1](./14-offline-first-and-sync.md)). |
| **A bad op blocks the whole queue** | All logging stuck | Per-op results + **poison-op quarantine** (fail N=5 → `failed`, excluded, reported) ([`./14` §7.5](./14-offline-first-and-sync.md)). |
| **🔒 weight conflict silently dropped** across devices | Health data loss, safety/trust | Surface a calm `_conflicts` banner; never auto-discard a divergent health value ([`./14` §8.4, §11.1](./14-offline-first-and-sync.md)). |
| **Capacitor Background Sync unreliable** (iOS WebView) | Writes wait for next foreground | Foreground triggers (focus/reconnect) are **primary**; Background Sync is best-effort only ([`./14` §10.4, §12](./14-offline-first-and-sync.md)). |
| **Local notification permission denied** | Reminders silent | Graceful in-app nudge fallback; never block the loop; clear settings copy ([`./12`/journey calm tone]). |
| **Nudges feel naggy/shaming** | Churn (opposite of intent) | Local, low-frequency, journey-tone copy ("never shaming"); user-controllable; analytics on dismissal to tune ([journey Part 5/8]). |
| **Network blocked by route** (media/AI offline) | Broken-feeling screen | Daily-loop routes always resolve; media → `PlaceholderAsset`; regenerate → queued **intent** ([`./13` §9.3](./13-url-routing-and-navigation.md), [`./14` §9.3](./14-offline-first-and-sync.md)). |
| **Clock skew** corrupts LWW / `local_date` | Wrong-day logs, bad streaks | `client_ts` + server `server_time` for skew estimate; `local_date` computed from device tz and stamped at write; server trusts `local_date` for day-bucketing ([`./14` §7.1](./14-offline-first-and-sync.md)). |

---

*Next: the logs, streaks, and check-ins written here are the raw material for [`./stage-06-progress-adaptation-and-stages.md`](./stage-06-progress-adaptation-and-stages.md) — real client-rendered progress charts, weekly adaptation, and the multi-stage advancement ceremony. Sync-engine internals live in [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md); the data/API contract in [`./11-data-model-and-api.md`](./11-data-model-and-api.md).*
