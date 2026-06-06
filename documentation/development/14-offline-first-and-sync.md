# 14 — Offline-First & Sync Engine

**Purpose:** the definitive, build-ready contract for how `app-frontend` works offline — the Dexie local DB, the read/write paths, the outbox op-log, the push/pull sync engine, the per-entity conflict policy, the Service Worker caching strategy, Web Worker offloading, and storage/quota handling.
**Reads with:** [`./10-architecture-and-repo.md`](./10-architecture-and-repo.md) · [`./11-data-model-and-api.md`](./11-data-model-and-api.md) · [`./13-url-routing-and-navigation.md`](./13-url-routing-and-navigation.md) · [`./15-ai-and-asset-pipeline.md`](./15-ai-and-asset-pipeline.md) · [`./16-auth-security-and-privacy.md`](./16-auth-security-and-privacy.md) · [`./18-testing-quality-and-devops.md`](./18-testing-quality-and-devops.md) · stages [`./stage-00-foundations.md`](./stage-00-foundations.md), [`./stage-05-daily-loop-and-tracking.md`](./stage-05-daily-loop-and-tracking.md), [`./stage-10-perf-pwa-packaging-release.md`](./stage-10-perf-pwa-packaging-release.md)

---

## 0. TL;DR (the contract in one screen)

- **Read path:** UI never reads the network directly. UI → TanStack Query → a thin **Dexie repository** → IndexedDB. Network only *refreshes* Dexie in the background.
- **Write path:** every mutation writes **optimistically to Dexie** AND appends one **outbox** op. The UI re-renders instantly from Dexie. The sync engine drains the outbox to the server later.
- **Sync engine:** `push` (drain `outbox` → `POST /v1/sync/push`, idempotent op ids, batched, retry/backoff) then `pull` (`GET /v1/sync/pull?since=<cursor>` → apply server changes → advance per-entity cursors). Server is authoritative.
- **Cursors:** the server keeps a `device_sync` row per `(user_id, device_id)` and returns a monotonic cursor; the client persists per-entity cursors in Dexie `_sync_meta`.
- **Conflicts:** resolved by a fixed **per-entity policy** (LWW for logs, server-authoritative for plans/safety, client-wins-unless-server-newer for profile). No silent data loss; non-trivial conflicts surface to the user.
- **Offline-capable:** intake, today/plan viewing, all tracking, library browse, progress charts, settings, theme/locale. **Network-required:** auth, AI plan generation, payments, community, media (image/video) fetch, OTP (future).
- **Heavy work** (sync drain, bulk pull apply, large queries, chart aggregation) runs in a **Web Worker**; Service Worker handles caching + Background Sync.

---

## 1. Why offline-first (grounded in the journey)

The journey (`user-journey.md`) is built around fragile, intermittent moments where the network must never be the blocker:

- **Nusrat** logs dinner "in two taps" at 9pm on patchy home wifi — logging must succeed instantly, every time (journey Part 5).
- **Mr. Karim** is "cautious with technology" — an app that spins or errors when the signal drops destroys the trust the safety layer worked to build (Part 3C).
- **Rakib** follows form videos on a student data plan — workout *structure* and instructions must be readable offline; only the heavy video is network-gated (Part 3B).
- The plan and `research-data.md` both call out **connectivity & data cost** as a top risk: "Lightweight, works on modest connections, key features available offline" (`plan.md` §13).

So the rule is: **the daily loop is 100% offline; only generation, payments, auth, community, and media touch the network.**

---

## 2. What is offline-capable vs network-required

| Capability | Offline? | Notes |
|---|---|---|
| Onboarding intake (all steps, resume) | ✅ Full offline | `intake_sessions.answers` persisted to Dexie; outbox syncs. AI plan at the end is network-gated. |
| View today (`#/today`) | ✅ | Reads `plan_meals` / `plan_workouts` from Dexie. |
| View active plans (`#/plan/diet`, `#/plan/exercise`) | ✅ | Read-only mirror of server plans. |
| Meal / workout logging (`#/track`) | ✅ Write offline | Optimistic Dexie write + outbox. LWW. |
| Check-ins, water, weight, mood | ✅ Write offline | Same path. |
| Streaks, progress charts (`#/progress`) | ✅ | Charts computed **client-side from real logs** (never AI assets). |
| Library browse (`#/library/exercises`, `#/library/foods`) | ✅ Read offline | Pre-pulled on first sync; text + metadata only. |
| Settings, theme, locale (`#/settings`) | ✅ | Local prefs in Dexie + `localStorage` mirror for instant boot. |
| **Auth** (register/login/refresh) | ❌ Network | See [`./16-auth-security-and-privacy.md`](./16-auth-security-and-privacy.md). Session token cached; expiry handled gracefully offline (read-only). |
| **AI plan generation / regeneration** | ❌ Network | Online-only; queued intent if offline (§9.3). [`./15-ai-and-asset-pipeline.md`](./15-ai-and-asset-pipeline.md). |
| **Safety evaluation** | ❌ Network | Runs server-side with generation; results pulled down. [`./04`/safety](./stage-04-ai-plans-and-safety-layer.md). |
| **Media** (exercise/food images, videos) | ⚠️ Cache-first | SW caches after first online view; placeholders shown otherwise (§10.2). |
| **Payments** (bKash/Nagad/card) | ❌ Network | [`./stage-08-monetization-and-payments.md`](./stage-08-monetization-and-payments.md). |
| **Community** (posts, challenges) | ❌ Network | Network-required by locked decision #5; may read-only-cache later. |

---

## 3. Layered architecture

```
            ┌─────────────────────────────────────────────────────────────┐
            │                      React 19 UI (hash routing)              │
            │   components read via hooks → never fetch() directly          │
            └───────────────┬───────────────────────────┬─────────────────┘
                            │ read                       │ write
                            ▼                            ▼
            ┌───────────────────────────┐   ┌──────────────────────────────┐
            │   @tanstack/react-query    │   │   mutation hooks (optimistic) │
            │  (in-memory cache + status)│   │  write Dexie + append outbox  │
            └───────────────┬───────────┘   └───────────────┬──────────────┘
                            │ queryFn                        │
                            ▼                                ▼
            ┌───────────────────────────────────────────────────────────────┐
            │           Dexie repository layer  (db/repos/*.ts)             │
            │   typed CRUD + liveQuery; the ONLY module that touches Dexie   │
            └───────────────────────────┬───────────────────────────────────┘
                                        │
                                        ▼
            ┌───────────────────────────────────────────────────────────────┐
            │                 Dexie (IndexedDB) — local mirror              │
            │   domain stores + outbox + _sync_meta + _conflicts + media_meta │
            └───────────────────────────┬───────────────────────────────────┘
                                        │
                       ┌────────────────┴───────────────────┐
                       ▼                                     ▼
            ┌─────────────────────┐               ┌──────────────────────────┐
            │  Sync Engine (Web   │  push/pull    │  @ohonik/api-client      │
            │  Worker)            │──────────────▶│  → Bun/Hono /sync/*      │
            │  drain outbox, apply│               └──────────────────────────┘
            │  pull, resolve conf.│
            └─────────────────────┘
                       ▲
                       │ triggers (focus/reconnect/interval/SW bg-sync)
            ┌─────────────────────────────────────────────────────────────┐
            │  Service Worker (Workbox): app-shell precache, media cache,  │
            │  API SWR, Background Sync queue → wakes Sync Engine          │
            └─────────────────────────────────────────────────────────────┘
```

**File layout (`app-frontend/src`):**

```
src/db/
  index.ts                 # OhonikDB class (Dexie schema + versions)
  schema.ts                # store definitions + index strings (single source)
  migrations.ts            # versioned upgrade callbacks
  repos/
    profile.repo.ts        # one repo per domain area (typed CRUD + liveQuery)
    intake.repo.ts
    plans.repo.ts
    tracking.repo.ts
    libraries.repo.ts
    assets.repo.ts
    outbox.repo.ts
    syncMeta.repo.ts
    conflicts.repo.ts
src/sync/
  engine.ts                # orchestration (push then pull), runs in worker
  push.ts                  # outbox drain
  pull.ts                  # cursor pull + apply
  conflict.ts              # per-entity resolution table + handlers
  triggers.ts              # focus/reconnect/interval wiring (main thread)
  worker.ts                # Web Worker entry, Comlink-exposed API
  backoff.ts               # retry schedule
  types.ts                 # Op, PushReq/Res, PullReq/Res (from @ohonik/types)
src/query/
  keys.ts                  # query key factory
  client.ts                # QueryClient + persister to Dexie
  hooks/                   # useToday, usePlan, useLogMeal, ... (read+mutate)
sw.ts                      # vite-plugin-pwa injectManifest entry
```

> The **op/request/response shapes** below are mirrored in `@ohonik/types` (Zod = source of truth) so the Bun server and the client validate the *same* schema. See [`./11-data-model-and-api.md`](./11-data-model-and-api.md).

---

## 4. The Dexie database

### 4.1 Principles

1. **Mirror the server, don't reinvent it.** Dexie store names mirror the canonical Postgres tables verbatim (`profiles`, `plan_meals`, `meal_logs`, …) so reasoning is 1:1.
2. **Server ids are the primary keys.** All synced rows use the server UUID (`id`) as the Dexie PK. Rows created offline get a **client-generated UUID v7** (time-ordered) *that becomes the permanent id* — the server accepts client ids on create (idempotent upsert), so there is **no id remapping**.
3. **Every synced row carries sync metadata columns** (added on top of the domain shape): `updated_at` (ISO), `version` (int), `_dirty` (0/1 — has unsynced local change), `_deleted` (0/1 — tombstone), `_origin` (`'server' | 'local'`).
4. **Only the repo layer touches Dexie.** Components and the sync engine call repos; this keeps indexes, tombstones, and dirty flags consistent.
5. **One DB, one open connection**, shared across main thread and Web Worker via the same IndexedDB (Dexie handles cross-context). Heavy bulk ops happen in the worker.

### 4.2 Database name & versioning

- DB name: `ohonik` (one per origin). **Scoped per user:** on login we verify `users.id` matches the stored `_session.userId`; on user switch we **wipe** non-shared stores (keep `exercise_library`, `food_library`, `app_content` — they are user-agnostic) to avoid leaking one user's health data into another's view. Full wipe on logout if "remember device" is off (see [`./16`](./16-auth-security-and-privacy.md)).
- Schema is **versioned**; bumping `.version(n)` with an `.upgrade()` callback is the only way to change stores. Never mutate stores in place.

### 4.3 Store map (Dexie schema)

Dexie index string syntax: `&` unique, `*` multi-entry, `[a+b]` compound, leading field = primary key. `++` (auto-increment) is used **only** for `outbox.seq`.

```ts
// src/db/schema.ts  — version 1
export const SCHEMA_V1 = {
  // ── Profile / intake ────────────────────────────────────────────────
  profiles:            'id, user_id, updated_at, _dirty, _deleted',
  intake_sessions:     'id, user_id, status, current_step, updated_at, _dirty',
  user_health_conditions: 'id, user_id, condition_code, updated_at, _dirty, _deleted',
  user_medications:    'id, user_id, updated_at, _dirty, _deleted',
  user_allergies:      'id, user_id, allergen_code, updated_at, _dirty, _deleted',
  food_preferences:    'id, user_id, updated_at, _dirty',
  lifestyle:           'id, user_id, updated_at, _dirty',
  home_setup:          'id, user_id, updated_at, _dirty',
  consents:            'id, user_id, kind, updated_at, _dirty',

  // ── Goals / plans (read-mirror; server-authoritative) ───────────────
  goals:               'id, user_id, type, status, updated_at, _dirty, _deleted',
  plans:               'id, user_id, type, status, stage, version, updated_at',
  plan_meals:          'id, plan_id, [plan_id+day_of_week], slot, updated_at',
  plan_workouts:       'id, plan_id, [plan_id+day_of_week], updated_at',
  safety_evaluations:  'id, plan_id, updated_at',     // read-only audit mirror

  // ── Libraries (user-agnostic, pre-pulled, read-only) ────────────────
  exercise_library:    'id, *muscles, difficulty, alt_movement_id, updated_at',
  food_library:        'id, category, *allergens, cost_tier, *tags, updated_at',

  // ── Assets (metadata only; bytes live in SW cache) ──────────────────
  assets:              'id, [entity_type+entity_id], kind, status, updated_at',

  // ── Tracking / engagement (write-heavy, LWW) ────────────────────────
  meal_logs:           'id, user_id, [user_id+local_date], plan_meal_id, updated_at, _dirty, _deleted',
  workout_logs:        'id, user_id, [user_id+local_date], plan_workout_id, updated_at, _dirty, _deleted',
  checkins:            'id, user_id, [user_id+local_date], updated_at, _dirty, _deleted',
  water_logs:          'id, user_id, [user_id+local_date], updated_at, _dirty, _deleted',
  streaks:             'id, user_id, kind, updated_at, _dirty',
  progress_snapshots:  'id, user_id, period_end, updated_at, _dirty, _deleted',
  reminders:           'id, user_id, kind, updated_at, _dirty, _deleted',
  notifications:       'id, user_id, read_at, created_at, updated_at, _dirty',

  // ── CMS / flags (read-only mirror) ──────────────────────────────────
  app_content:         'id, key, locale, updated_at',
  feature_flags:       'key, updated_at',

  // ── Sync infrastructure (local-only, never on server as-is) ─────────
  outbox:              '++seq, op_id, entity, entity_id, status, created_at',
  _sync_meta:          'entity',          // per-entity pull cursor + lastPushAt
  _conflicts:          '++id, entity, entity_id, resolved, created_at',
  media_meta:          'asset_id, url, bytes, cached_at, last_access',
  _kv:                 'key',             // misc: session ptr, device_id, schemaVersion
} as const;
```

> **Subscriptions/payments** are *not* mirrored to Dexie for writing — entitlement is read from the last server response cached in `_kv` (`entitlement`) and re-validated online. Money never moves offline. **Community** tables are intentionally absent (network-required).

### 4.4 Sync-metadata columns (added to every synced domain store)

| Column | Type | Meaning |
|---|---|---|
| `id` | string (UUID v7) | PK. Server id, or client-minted id that the server adopts on create. |
| `updated_at` | string (ISO 8601, ms) | Last modification time; the LWW tiebreaker. Server stamps authoritative value on pull. |
| `version` | int | Optimistic-concurrency counter, incremented server-side on each accepted change. |
| `_dirty` | 0 \| 1 | 1 = has a local change not yet acknowledged by server. |
| `_deleted` | 0 \| 1 | Soft tombstone; row hidden from reads, kept until pull confirms server delete, then hard-deleted. |
| `_origin` | `'server'\|'local'` | Provenance, used by conflict UI + telemetry. |

Reads always filter `_deleted = 0`. Tombstones are retained until the next successful pull confirms the server applied the delete (then the repo hard-deletes locally).

### 4.5 Versioned migrations

```ts
// src/db/index.ts
export class OhonikDB extends Dexie {
  constructor() {
    super('ohonik');
    this.version(1).stores(SCHEMA_V1);

    // Example future migration: add an index without data change
    // this.version(2).stores({ checkins: 'id, user_id, [user_id+local_date], mood, updated_at, _dirty, _deleted' });

    // Example data migration (backfill _origin on legacy rows)
    // this.version(3).stores({}).upgrade(async (tx) => {
    //   await tx.table('meal_logs').toCollection().modify(r => { r._origin ??= 'server'; });
    // });
  }
}
export const db = new OhonikDB();
```

**Migration rules**

- [ ] Schema version bump is **append-only**; never delete a `.version()` block already shipped.
- [ ] Index-only changes: bump version, restate the store string. No `upgrade()` needed.
- [ ] Data-shape changes: provide an idempotent `upgrade(tx)` that tolerates partial state (a previous upgrade may have been interrupted on a crash).
- [ ] `_kv.schemaVersion` is written after a successful open so we can detect a downgrade (older bundle, newer DB) and **block** with a "please update the app" screen rather than corrupting data.
- [ ] A bumped **server** schema that adds a synced entity → add the store in the same release that ships the new endpoints, guarded by a feature flag if the server rolls out first.

---

## 5. The read path

### 5.1 Rule

UI components subscribe to **Dexie via TanStack Query**; the network is a background refresher, never on the critical render path. This gives the "instant UI" the journey demands (two-tap logging, today-at-a-glance).

### 5.2 Two patterns

**(a) Reactive (preferred for live screens)** — Dexie `liveQuery` feeding a hook, so any local write (including the optimistic one and the later pull-apply) re-renders automatically.

```ts
// src/query/hooks/useToday.ts
export function useToday(date: string) {
  // liveQuery emits on any change to the queried tables
  return useLiveQuery(() => trackingRepo.getTodayBundle(date), [date]);
  // returns { meals, mealLogs, workout, workoutLogs, water, streak }
}
```

**(b) Query-cached (for paginated/derived reads)** — TanStack Query with a `queryFn` that reads Dexie, plus a background `staleTime` that triggers a pull.

```ts
// src/query/hooks/useExerciseLibrary.ts
export function useExerciseLibrary(filter: LibFilter) {
  return useQuery({
    queryKey: qk.library.exercises(filter),
    queryFn: () => librariesRepo.queryExercises(filter), // reads Dexie only
    staleTime: 1000 * 60 * 60,        // libraries change rarely
    // network refresh handled by the sync engine, not here
  });
}
```

### 5.3 Hydration order on boot (cold start)

1. Open Dexie (cheap; render shell + skeleton immediately).
2. Render from Dexie (last-known data) → **interactive in < 1 frame after data read**.
3. Kick the sync engine (push pending, then pull) in the Web Worker — UI updates reactively as pull applies.

> TanStack Query's **persister** is wired to a small Dexie store so the in-memory query cache survives reload; but Dexie repos remain the durable source of truth. See [`./stage-00-foundations.md`](./stage-00-foundations.md) for the boot sequence.

---

## 6. The write path (optimistic + outbox)

### 6.1 Rule

Every user mutation is a **single local transaction** that (a) upserts the domain row in Dexie with `_dirty=1` and a fresh `updated_at`, and (b) appends exactly one **outbox op**. The transaction is atomic — both succeed or neither does — so the outbox can never drift from the data.

```ts
// src/db/repos/tracking.repo.ts
export async function logMeal(input: LogMealInput): Promise<MealLog> {
  const now = new Date().toISOString();
  const row: MealLog = {
    id: input.id ?? uuidv7(),          // client mints id; server adopts it
    user_id: session.userId,
    local_date: input.date,
    plan_meal_id: input.planMealId,
    items: input.items, calories: input.calories,
    updated_at: now, version: 0, _dirty: 1, _deleted: 0, _origin: 'local',
  };
  await db.transaction('rw', db.meal_logs, db.outbox, async () => {
    await db.meal_logs.put(row);
    await outboxRepo.append({
      op_id: uuidv7(),                 // idempotency key for the server
      entity: 'meal_logs',
      op: 'upsert',
      entity_id: row.id,
      base_version: 0,                 // version we believe we're updating from
      payload: serialize(row),
      created_at: now,
      status: 'pending',
      attempts: 0,
    });
  });
  // UI already updated via liveQuery. Fire-and-forget sync nudge:
  syncEngine.requestPush();
  return row;
}
```

### 6.2 Outbox op-log shape

One op = one intended change to one entity. Ops are **ordered by `seq`** (auto-increment) and drained FIFO so causally-dependent ops (create profile → set condition) apply in order.

```ts
// @ohonik/types — OutboxOp
interface OutboxOp {
  seq: number;            // local order (Dexie ++); NOT sent to server
  op_id: string;          // UUIDv7 — server idempotency key (dedup window)
  entity: EntityName;     // 'meal_logs' | 'profiles' | 'intake_sessions' | ...
  op: 'upsert' | 'delete';
  entity_id: string;      // target row id (server adopts client id on create)
  base_version: number;   // version the client mutated from (for conflict detect)
  payload: Json;          // full row for upsert; {} for delete
  created_at: string;     // ISO
  status: 'pending' | 'inflight' | 'acked' | 'conflict' | 'failed';
  attempts: number;       // retry counter
  last_error?: string;    // last server/transport error (for observability)
  client_ts: string;      // monotonic device clock at creation (LWW input)
}
```

**Coalescing.** Before append, the repo coalesces with any existing **pending** op for the same `(entity, entity_id)`:

- `upsert` then `upsert` → keep one op with the **latest** payload (don't push 5 weight edits as 5 ops).
- `upsert(create)` then `delete` → if the create was never acked, **drop both** (the row never reached the server). If the create was acked, keep the `delete`.
- A `delete` supersedes any prior pending `upsert`.

Coalescing runs only over `status='pending'` ops; `inflight` ops are never touched (a new op is appended instead).

### 6.3 What is NOT in the outbox

- Plans, safety evaluations, libraries, assets, notifications-from-server → **read-only mirrors**; the client never pushes them. Local edits to these are not allowed by repos.
- AI generation / regeneration → an **intent** (`generation_intents` in `_kv`/a tiny store), not a row op, because it produces a server-side plan + safety eval (§9.3).
- Payments → never offline.

---

## 7. The sync engine

Runs **inside the Web Worker** (`src/sync/worker.ts`, exposed via Comlink). One run = `push()` then `pull()`. Runs are **serialized** (a mutex prevents overlapping runs); a new trigger during a run sets a "rerun" flag.

### 7.1 Push — drain the outbox

```
POST /v1/sync/push
Authorization: Bearer <access token>
X-Device-Id: <device_id>
```

Request:

```ts
interface PushRequest {
  device_id: string;
  ops: PushOp[];           // a batch (≤ BATCH_SIZE, default 100)
}
interface PushOp {
  op_id: string;           // idempotency key
  entity: EntityName;
  op: 'upsert' | 'delete';
  entity_id: string;
  base_version: number;
  payload: Json;
  client_ts: string;
}
```

Response (server is authoritative; per-op result):

```ts
interface PushResponse {
  results: PushOpResult[];
  server_time: string;     // for clock-skew estimation
}
interface PushOpResult {
  op_id: string;
  status: 'applied' | 'duplicate' | 'conflict' | 'rejected';
  entity: EntityName;
  entity_id: string;
  // present when applied/duplicate/conflict — the authoritative row:
  server_row?: Json;       // includes server updated_at + version
  new_version?: number;
  // present when rejected:
  reason?: 'validation' | 'forbidden' | 'gone' | 'safety_blocked';
  message?: string;
}
```

**Push algorithm (client):**

1. Select up to `BATCH_SIZE` `status='pending'` ops ordered by `seq`; mark them `inflight` in a transaction.
2. `POST /v1/sync/push`. On transport failure → mark batch back to `pending`, schedule backoff (§7.5), stop.
3. For each `PushOpResult`, in `seq` order:
   - `applied` / `duplicate` → write `server_row` into the domain store (authoritative `updated_at`/`version`), clear `_dirty`; mark op `acked`, then delete the op.
   - `conflict` → run conflict resolution (§8) using local row + `server_row`; the resolver decides whether to overwrite local, re-queue a fresh op, or record a `_conflict` for the user. Original op → `acked`/deleted (it has been superseded by the resolution).
   - `rejected` → mark op `failed`, store `message`; **do not** silently drop the local change — surface it (§11). `safety_blocked` (e.g. an offline-edited goal that violates a rule) routes to a "needs review" notice.
4. If more pending ops remain and the batch fully succeeded, loop (next batch). Else proceed to `pull()`.

**Idempotency.** The server stores recently-seen `op_id`s (e.g. 7-day window keyed by `(user_id, op_id)`) and returns `duplicate` for replays — so a lost-ACK retry never double-applies. This is what makes "drain → crash → retry" safe.

### 7.2 Pull — apply server changes

```
GET /v1/sync/pull?since=<cursor>&entities=<csv?>&limit=<n>
Authorization: Bearer <access token>
X-Device-Id: <device_id>
```

Response:

```ts
interface PullResponse {
  changes: PullChange[];   // ordered globally by server_seq
  next_cursor: string;     // opaque; pass back as ?since= next time
  has_more: boolean;       // true → call again immediately (pagination)
  server_time: string;
}
interface PullChange {
  entity: EntityName;
  op: 'upsert' | 'delete';
  entity_id: string;
  row?: Json;              // full row for upsert (with updated_at, version)
  updated_at: string;
  version: number;
  server_seq: number;      // global monotonic; basis of the cursor
}
```

**Pull algorithm (client):**

1. Read the cursor from `_sync_meta` (a single global `next_cursor`, plus per-entity `lastPulledAt` for observability). First-ever pull uses `since=` empty → server returns a full bootstrap (paginated).
2. `GET /v1/sync/pull?since=<cursor>`.
3. Apply `changes` in a **single Dexie transaction** spanning the touched stores:
   - For each upsert: if a **local `_dirty` row** exists for the same `entity_id`, defer to conflict policy (§8) — do **not** blindly overwrite an unsynced local edit. Otherwise upsert the server row (`_dirty=0`, `_origin='server'`).
   - For each delete: if local row is `_dirty` (user edited offline while server deleted), route to conflict (§8); else hard-delete locally.
4. Persist `next_cursor` to `_sync_meta`. If `has_more`, immediately loop.
5. Notify the main thread (postMessage) → liveQuery already reflects changes; emit a `sync:applied` event for the status indicator.

**Why push before pull:** draining first means the server has the client's latest before it computes what to send back, minimizing the conflict window and avoiding "pull overwrites my just-typed value."

### 7.3 The `device_sync` server cursor model

Per the canonical schema, `device_sync` = "server pull cursor per user/device."

```sql
-- server-side (Drizzle/SQL sketch) — see ./11-data-model-and-api.md
CREATE TABLE device_sync (
  user_id        uuid    NOT NULL REFERENCES users(id),
  device_id      text    NOT NULL,           -- client-generated, stable per install
  cursor         bigint  NOT NULL DEFAULT 0, -- last server_seq delivered to this device
  last_push_at   timestamptz,
  last_pull_at   timestamptz,
  app_version    text,
  schema_version int,
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, device_id)
);
```

- The server maintains a **monotonic `server_seq`** per user (a per-user change log / outbox table, e.g. `change_log(user_id, server_seq, entity, entity_id, op, version, changed_at)`), incremented on **every** write to a syncable entity (whether from this device's push, another device, or admin/AI-side writes like a new plan or safety eval).
- `?since=<cursor>` is the opaque encoding of the last `server_seq` this device received. The server returns `change_log` rows with `server_seq > cursor`, ordered ascending, paginated by `limit`.
- After a successful client apply of a page, the **client** holds the cursor; the server also records `device_sync.cursor` on delivery for diagnostics and to support server-driven "you are N changes behind" hints. The **client cursor is authoritative for what to request**; the server row is advisory.
- `device_id` is minted on first run (UUID in `_kv.device_id`), sent as `X-Device-Id`. A user may have many devices; each has its own cursor (multi-device convergence falls out of the per-user change log).

> **Self-echo handling.** A device's own pushed change appears in the change log and will come back on pull. Because the client already holds the authoritative `server_row` from the push response (and `version` matches), the pull-apply is a no-op idempotent upsert. No special filtering needed, but the server *may* tag `change_log.source_device_id` to let the client cheaply skip its own echoes.

### 7.4 Batching & limits

| Knob | Default | Rationale |
|---|---|---|
| `PUSH_BATCH_SIZE` | 100 ops | Bounded request size; keeps a failed batch cheap to retry. |
| `PULL_LIMIT` | 500 changes/page | Bounded apply transaction; paginate with `has_more`. |
| `SYNC_INTERVAL` | 60 s (foreground) | Periodic catch-up; paused when hidden. |
| `MAX_INFLIGHT_RUNS` | 1 | Mutex; runs serialized. |
| `OP_DEDUP_WINDOW` | 7 days (server) | Idempotency key retention. |

### 7.5 Retry & backoff

```ts
// src/sync/backoff.ts — exponential w/ full jitter, capped
const SCHEDULE = [1, 2, 5, 15, 30, 60, 120, 300]; // seconds
function nextDelay(attempts: number) {
  const base = SCHEDULE[Math.min(attempts, SCHEDULE.length - 1)];
  return Math.random() * base * 1000;             // full jitter
}
```

- Transport/5xx → retry whole batch with backoff; ops stay `pending` (reset from `inflight`).
- 401 → trigger token refresh (see [`./16`](./16-auth-security-and-privacy.md)); if refresh fails (offline/expired) → pause sync, keep outbox intact, show "you're offline / signed out" state. **No data loss** — ops wait.
- 409 conflict → handled per-op (§8), not a transport retry.
- 422 validation / 403 forbidden → op `failed` + surfaced (§11); not auto-retried (would loop forever).
- A **poison op** (fails N=5 times non-transiently) is quarantined (`status='failed'`), excluded from future batches, and reported, so one bad op cannot block the whole outbox queue.

---

## 8. Conflict resolution

**Core stance:** conflicts are resolved by a **fixed per-entity policy**, never ad-hoc. Tracking logs use Last-Write-Wins; plans/safety are server-authoritative (the safety layer must win — `plan.md` §4.5); profile/intake use client-wins-unless-server-newer with field-level merge where safe. Anything ambiguous and meaningful is **surfaced to the user** rather than silently dropped.

### 8.1 Policy table (authoritative)

| Entity | Policy | Tiebreaker / detail | Surface to user? |
|---|---|---|---|
| `meal_logs`, `workout_logs`, `water_logs` | **LWW** | Greater `updated_at` wins; if equal, server wins. Logs are independent facts; loss is low-stakes. | No (silent) |
| `checkins`, `progress_snapshots` | **LWW** | Same. These are dated point-in-time entries; multi-device same-day edit is rare. | No |
| `streaks` | **Server-authoritative (recompute)** | Server recomputes streak from logs; client value is advisory. Never trust a client-edited streak. | No |
| `profiles` | **Client-wins-unless-server-newer**, field-level merge | If `server.version > base_version` AND fields overlap → field-merge: take server fields the client didn't touch, keep client fields it did; if the **same** field differs → newer `updated_at` wins, and flag a `_conflict` if health-relevant (weight, conditions). | Yes if health field |
| `intake_sessions` | **Client-wins-unless-server-newer** | `answers` jsonb merged per-step key (last writer per step). `current_step` = max(server, client). Resume must never go backwards. | No |
| `user_health_conditions`, `user_medications`, `user_allergies`, `food_preferences`, `lifestyle`, `home_setup`, `consents` | **Client-wins-unless-server-newer** | These are user-owned facts. Same-field conflict → newer wins; allergy *removals* are treated cautiously (an allergy is a HARD safety exclusion — see §8.4). | Yes for allergies/conditions |
| `goals` | **Server-authoritative** | Server may clamp to a `safe_pace`; the server's accepted goal (post-safety) wins over a client edit. | Yes if clamped |
| `plans`, `plan_meals`, `plan_workouts` | **Server-authoritative (read-only)** | Client never edits; pull always overwrites. A "swap" action is a *request* (regeneration intent), not a local plan edit. | n/a |
| `safety_evaluations` | **Server-authoritative (read-only)** | Immutable audit rows; pull-only. | n/a |
| `exercise_library`, `food_library`, `app_content`, `feature_flags`, `assets`, `notifications` | **Server-authoritative (read-only)** | Pull always overwrites. | n/a |
| `reminders` | **Client-wins-unless-server-newer** | User-set schedule; newer wins. | No |
| `subscriptions`, `payments` | **Server-only** | Never written offline; entitlement re-validated online. | Yes on change |

### 8.2 The detection mechanism

- **On push:** server compares incoming `base_version` against the row's current `version`. If `current > base_version` (someone changed it since the client read it) AND the change is not idempotent (different payload) → returns `conflict` with the authoritative `server_row`. The client then applies the entity's policy.
- **On pull:** client finds a local `_dirty` row for an incoming change → applies the entity's policy locally **before** overwriting.

### 8.3 Resolution handler shape

```ts
// src/sync/conflict.ts
type Resolution =
  | { action: 'take_server' }                       // overwrite local
  | { action: 'keep_local'; requeue: OutboxOp }     // re-push local as new op (new base_version)
  | { action: 'merge'; merged: Json; requeue?: OutboxOp }
  | { action: 'flag'; record: ConflictRecord };     // also writes _conflicts row for UI

type Resolver = (ctx: {
  entity: EntityName;
  local: Json;          // current local row (with client updated_at, base_version)
  server: Json;         // authoritative server_row
}) => Resolution;

const RESOLVERS: Record<EntityName, Resolver> = {
  meal_logs:   lww, workout_logs: lww, water_logs: lww,
  checkins:    lww, progress_snapshots: lww,
  profiles:    profileFieldMerge,
  intake_sessions: intakeAnswerMerge,
  goals:       takeServer,         // safety-clamped goal wins; flag if changed
  plans:       takeServer, plan_meals: takeServer, plan_workouts: takeServer,
  safety_evaluations: takeServer,
  // ...read-only entities → takeServer
};
```

`lww` compares `updated_at` (then `client_ts`, then server-wins). `profileFieldMerge` does the field-level merge from §8.1. After a `keep_local`/`merge` resolution, a **fresh outbox op** is appended with `base_version = server.version` so the re-push won't conflict again on the same version.

### 8.4 Safety-sensitive override

Some conflicts cannot be resolved purely by timestamps because **safety must never regress**:

- An **allergy removal** that conflicts (client removed prawn allergy offline; server still has it) → **do not auto-apply the removal**; keep the allergy, flag a `_conflict`, and require explicit re-confirmation in the UI. A false-negative allergen is a hard-exclusion failure (`plan.md` §4.5).
- A **red-flag condition** change (pregnancy, CKD, heart, etc.) that conflicts → keep the more conservative state and flag for review; the server re-runs safety on next generation regardless.
- A **goal** the client edited to something unsafe (e.g. faster pace) offline → server clamps to `safe_pace`; client takes server value and shows "we kept your pace safe" (mirrors the journey's "holds a safe line" behavior, Part 7).

These overrides are encoded as guards inside `goals`/allergy/condition resolvers, not left to generic LWW.

---

## 9. Sequence diagrams

### 9.1 First load (new install, online)

```
User        UI            Dexie         SyncWorker        Server
 │  open app  │              │               │              │
 │───────────▶│ render shell │               │              │
 │            │─ open db ───▶│ (empty)       │              │
 │            │◀ empty ──────│               │              │
 │            │ show skeleton│               │              │
 │            │─ requestSync ───────────────▶│              │
 │            │              │   push(outbox=∅) ───────────▶│  (no-op)
 │            │              │               │◀ {results:[]} │
 │            │              │   GET /v1/sync/pull?since= ─────▶│  (bootstrap)
 │            │              │               │◀ page1 (libs, plans, logs, has_more)
 │            │              │◀ bulk put ────│              │
 │  (liveQuery fires)        │               │ loop pages…  │
 │◀ today/plan/library render│               │◀ pageN done  │
 │            │              │◀ put ─────────│ cursor saved │
 │◀ fully hydrated, "synced" │               │              │
```

### 9.2 Offline edit → reconnect

```
User       UI           Dexie          Outbox        SyncWorker      Server
 │ (offline)│             │              │              │             ✗
 │ log meal │             │              │              │             │
 │─────────▶│ optimistic  │              │              │             │
 │          │── put row(_dirty=1) ─▶ meal_logs          │             │
 │          │── append op(op_id) ──────▶ outbox         │             │
 │◀ UI shows logged (instant)            │              │             │
 │ edit weight (offline)                 │              │             │
 │─────────▶│── put profile(_dirty) ─▶   │── op ───────▶│ (coalesced) │
 │   ...     │             │              │              │             │
 │ (network returns) ─ reconnect trigger ───────────────▶│            │
 │          │             │              │  drain batch │             │
 │          │             │              │── push(ops) ───────────────▶│
 │          │             │              │              │◀ results:    │
 │          │             │              │              │  meal=applied│
 │          │             │              │              │  profile=conflict(server_row)
 │          │     resolve profile (field-merge / flag)  │             │
 │          │── update rows(_dirty=0, server version) ◀─│             │
 │          │             │              │  push next? ∅ │             │
 │          │             │              │── pull(since) ─────────────▶│
 │          │             │              │              │◀ changes,cursor
 │          │◀ apply (liveQuery) ────────│              │             │
 │◀ "all changes saved" + (if flagged) conflict banner  │             │
```

### 9.3 Plan generation (online-only)

```
User      UI          Dexie        Outbox/Intent     SyncWorker    Server(AI+Safety)
 │ finish intake        │              │                 │              │
 │────────▶│ "Generate my plan" (#/today?modal=generating)
 │         │── upsert intake_session(status=complete) ─▶ outbox        │
 │         │── record generation_intent ─────────────▶ _kv            │
 │  IF OFFLINE:                                                        ✗
 │         │  show "We'll build your plan when you're back online"     │
 │         │  (intent persisted; nudge on reconnect)                   │
 │  IF ONLINE:                                                         │
 │         │── push intake first (so server has answers) ─────────────▶│ store
 │         │── POST /v1/plans/generate {intake_session_id} ──────────────▶│
 │         │                                            │   AI proposes plan
 │         │                                            │   SAFETY LAYER disposes
 │         │                                            │   (rules engine; clamps/excludes)
 │         │                                            │◀ {plan_id, status, safety_eval_id}
 │         │── poll/SSE generation status ─────────────────────────────▶│ (generating→ready)
 │         │◀ ready                                     │              │
 │         │── pull(since) ──────────────────────────────────────────▶│
 │         │◀ plans, plan_meals, plan_workouts, safety_evaluations     │
 │         │── bulk put (read-only mirror) ─▶ Dexie     │              │
 │◀ "Nusrat, here's your plan" reveal (now offline-viewable forever)   │
```

> Generation is **never** an outbox op (it yields server-side plan + safety rows we only mirror). The *intent* lets us auto-resume when connectivity returns — matching the journey's "nothing critical is lost if they pause" (Part 4). See [`./15-ai-and-asset-pipeline.md`](./15-ai-and-asset-pipeline.md).

---

## 10. Service Worker & caching (Workbox)

Built with **vite-plugin-pwa** in `injectManifest` mode (`sw.ts`). Three concerns: app-shell precache, media cache-first, and API stale-while-revalidate where safe. The SW also hosts the **Background Sync** queue that wakes the sync engine.

### 10.1 App shell — precache

```ts
// sw.ts
import { precacheAndRoute, cleanupOutdatedCaches } from 'workbox-precaching';
precacheAndRoute(self.__WB_MANIFEST);   // hashed JS/CSS/fonts/icons/index.html
cleanupOutdatedCaches();
```

- [ ] Precache the built app shell (JS/CSS chunks, fonts incl. Bangla webfonts per [`./17`](./17-i18n-and-localization.md), `index.html`, brand placeholder SVGs).
- [ ] **Navigation fallback** (hash routing → single `index.html`): `createHandlerBoundToURL('index.html')` via `NavigationRoute`. Deep hash links (`#/track?modal=...`) resolve to the shell, then the router restores state from the URL ([`./13`](./13-url-routing-and-navigation.md)).
- [ ] **Update flow:** `skipWaiting` is **gated** behind a user "Update available — reload" toast (avoid yanking state mid-log). On accept → `clients.claim()`.

### 10.2 Media — cache-first + LRU cap

Images/videos for exercises and foods (AI-generated later; placeholders now per locked decision #10). These are the only large network assets in the daily loop.

```ts
import { registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';

registerRoute(
  ({ url }) => url.pathname.startsWith('/media/') || url.hostname.endsWith('.r2.dev'),
  new CacheFirst({
    cacheName: 'ohonik-media-v1',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 300,                       // LRU cap
        maxAgeSeconds: 60 * 60 * 24 * 30,      // 30 days
        purgeOnQuotaError: true,               // evict media first under pressure
      }),
    ],
  }),
);
```

- Cache-first = a once-seen exercise GIF/video plays offline forever (Rakib's form videos).
- LRU eviction keeps the media cache bounded (~300 entries); under quota pressure media is purged **before** any structured data (Dexie). Structured data is never evicted by the SW.
- When media is missing offline, the component renders the **branded placeholder** with the asset's `alt_text` (`assets.status='placeholder'` or cache miss). See [`./12-design-system-and-ui.md`](./12-design-system-and-ui.md) and [`./15`](./15-ai-and-asset-pipeline.md).

### 10.3 API — stale-while-revalidate where safe

Most data goes through Dexie/sync, **not** the SW. SWR at the SW layer is used only for **idempotent, non-sensitive GETs** that are safe to serve stale:

```ts
import { StaleWhileRevalidate } from 'workbox-strategies';
registerRoute(
  ({ url }) => url.pathname.startsWith('/content/') ||      // CMS education snippets
               url.pathname.startsWith('/library/'),        // library bootstrap (also mirrored)
  new StaleWhileRevalidate({ cacheName: 'ohonik-api-swr-v1' }),
);
```

- [ ] **Never** SWR-cache: `/v1/auth/*`, `/v1/sync/push`, `/v1/sync/pull`, `/v1/plans/generate`, `/payments/*`, anything returning health-sensitive rows tied to a session token. Those are `NetworkOnly` (and sync owns the offline behavior). Avoids serving one user's sensitive data after logout. See [`./16`](./16-auth-security-and-privacy.md) for cache-clearing on logout.

### 10.4 Background Sync (the offline-write safety net)

```ts
// sw.ts — wake the engine even if the app/tab is closed
self.addEventListener('sync', (event) => {
  if (event.tag === 'ohonik-outbox') {
    event.waitUntil(triggerSyncViaClientOrFetch());  // postMessage to a client,
  }                                                  // or do a minimal push itself
});
```

- When a write happens offline, the main thread registers a one-off Background Sync tag `ohonik-outbox`. The browser fires `sync` when connectivity returns (even after the tab closed) → drains the outbox.
- **Capacitor note:** native WebView Background Sync support is inconsistent, so we **also** rely on `online`/focus triggers (§12). Background Sync is best-effort, not the only path. On iOS WebView especially, treat foreground triggers as the primary mechanism.

---

## 11. Conflict & sync observability (surfacing to the user)

The journey demands calm honesty (Mr. Karim, Sadia). Sync state is therefore **visible but quiet**.

### 11.1 The `_conflicts` store & UI

```ts
interface ConflictRecord {
  id: number;            // ++
  entity: EntityName;
  entity_id: string;
  local: Json;
  server: Json;
  field?: string;        // for field-level (e.g. 'weight', allergen code)
  reason: 'health_field' | 'allergy_removal' | 'goal_clamped' | 'concurrent_edit';
  resolved: 0 | 1;
  created_at: string;
}
```

- Auto-resolved conflicts (logs LWW, library overwrite) **do not** create records.
- Health-sensitive / safety conflicts (allergy, condition, goal-clamp, weight) create a record and a **non-alarming banner**: e.g. "We kept your prawn allergy to stay safe — tap to review." Reached via `#/settings?modal=sync-conflicts` ([`./13`](./13-url-routing-and-navigation.md) URL convention).
- Resolution UI lets the user pick (or confirms the safe default), then writes a fresh outbox op.

### 11.2 Sync status indicator (zustand, ephemeral UI state)

```ts
type SyncStatus =
  | 'idle' | 'syncing' | 'offline' | 'pending'      // unsynced ops queued
  | 'error' | 'conflict' | 'synced';
```

- Glassmorphic pill in the nav (design language) showing: synced ✓ / "saving…" / "offline — N changes will sync" / "needs review."
- Per-row affordance: a tracking item shows a tiny "not yet synced" dot while `_dirty=1` (reassures the user nothing was lost).
- **Never block the UI** on sync status. Offline is a first-class, non-error state.

### 11.3 Telemetry (dev/QA)

- Counts: outbox depth, conflicts/day, push failures, avg sync latency, cursor lag (changes behind). Logged via pino on the server side of `/sync/*`; client emits to `audit_log`-bound endpoints only when online. See [`./18-testing-quality-and-devops.md`](./18-testing-quality-and-devops.md).

---

## 12. Sync triggers

Wired on the **main thread** (`src/sync/triggers.ts`), all funneling into `syncEngine.requestRun()` (worker), which de-dupes via the run mutex.

| Trigger | Mechanism | Notes |
|---|---|---|
| **App focus / visibility** | `visibilitychange`, `focus` | Run on tab/app foreground (Capacitor `appStateChange`). Primary trigger on iOS WebView. |
| **Reconnect** | `window.online` event + `navigator.onLine` | Immediate drain when connectivity returns. |
| **Interval** | `setInterval(SYNC_INTERVAL)` | 60 s while foreground; **cleared when hidden** (battery/data). |
| **After local write** | `outboxRepo.append` → `requestPush()` | Debounced 500 ms to coalesce rapid edits into one batch. |
| **Service Worker Background Sync** | `sync` tag `ohonik-outbox` | Fires after the tab closed; best-effort. |
| **Manual** | pull-to-refresh / "Sync now" in settings | Forces a run; useful for support. |
| **Post-generation** | generation `ready` → pull | Pulls plan + safety rows. |
| **Auth events** | login → full bootstrap pull; token refresh success → resume paused queue | See [`./16`](./16-auth-security-and-privacy.md). |

Debounce/throttle: write-triggered pushes debounce 500 ms; reconnect/focus throttle to at most once per 3 s to avoid thundering on flaky networks.

---

## 13. Web Worker offloading

Heavy operations run off the main thread so the UI stays at 60fps on tablet/mobile (performance-first, locked decision #11).

| Work | Thread | Why |
|---|---|---|
| Sync engine (push/pull/apply) | **Web Worker** (`sync/worker.ts`, Comlink) | Bulk Dexie writes + JSON parsing block the main thread. |
| First-load bootstrap apply (libraries, plans) | Web Worker | Large transaction. |
| Progress chart aggregation (logs → series) | Web Worker | Real-data charts (Recharts/visx) over many logs; compute series in worker, post points back. |
| Outbox coalescing on append | Main thread | Tiny, must be transactional with the write. |
| liveQuery reads for UI | Main thread | Small, reactive, latency-sensitive. |

- Dexie works in both contexts against the **same IndexedDB**; the worker and main thread coordinate via the run mutex + `postMessage` notifications (no shared mutable JS state).
- Comlink exposes `{ requestRun, requestPush, getStatus, resolveConflict }` from the worker to the app.
- The worker is created once at boot and reused (`new Worker(new URL('./sync/worker.ts', import.meta.url), { type: 'module' })`).

---

## 14. Storage quota & eviction

IndexedDB and the Cache API share an origin quota that the browser/OS can evict under pressure — fatal for a health app if a user's unsynced logs vanish.

- [ ] **Request persistence:** call `navigator.storage.persist()` after the user commits (e.g. first plan generated / first paid). Persistent storage is not evicted under pressure. Show no scary UI if denied — just rely on prompt sync.
- [ ] **Monitor headroom:** `navigator.storage.estimate()` → `{usage, quota}` on boot + after big writes. At >80% usage, proactively (a) tighten media LRU (`maxEntries` down), (b) prune old, **synced**, `_deleted` tombstones and acked outbox ops, (c) drop cached media before any structured data.
- [ ] **Never evict unsynced data.** `_dirty=1` rows and `status!='acked'` outbox ops are *exempt* from any local pruning. Pruning order: media cache → SWR API cache → confirmed tombstones → old synced logs beyond a retention window (configurable, default keep all logs; only prune derived/redundant caches).
- [ ] **QuotaExceededError handling:** wrap bulk pull-apply; on quota error → purge media cache (`purgeOnQuotaError`) and retry the transaction once; if still failing, pause pull, surface "storage full — free space" with a guided clear-media action. Never lose the outbox.
- [ ] **Eviction recovery:** if Dexie opens and finds itself unexpectedly empty but a valid session + cursor exists in `_kv` (which survived) → treat as cold start, re-bootstrap via full pull. Cursor in `_kv` is mirrored to `localStorage` as a cheap survivor.

---

## 15. Security & privacy hooks (cross-ref)

Health columns are SENSITIVE; offline storage must respect that. Full treatment in [`./16-auth-security-and-privacy.md`](./16-auth-security-and-privacy.md); the offline-relevant contract:

- [ ] **Scope by user:** Dexie data is wiped/swapped on user change (§4.2); never serve one user's health rows to another after logout.
- [ ] **Logout:** clear Dexie domain stores + SW caches that hold session-scoped data; keep user-agnostic libraries only if "remember device" is on.
- [ ] **At-rest consideration:** IndexedDB is not encrypted by the browser. For the most sensitive fields (health conditions, medications) evaluate field-level encryption-at-rest in the WebView build (Capacitor secure storage for the key) — flagged here, decided in [`./16`](./16-auth-security-and-privacy.md).
- [ ] **No sensitive data in SWR/Cache API:** §10.3 forbids caching session-scoped health responses in the SW.
- [ ] **Outbox contains health data** (e.g. a weight check-in) → it inherits the same scoping/wipe rules as domain stores.

---

## 16. Definition of Done (offline-first & sync)

**Dexie & repos**
- [ ] `OhonikDB` defined with `SCHEMA_V1`; all canonical synced entities mirrored with sync-metadata columns.
- [ ] Repo layer is the sole Dexie accessor; components/hooks never import `db` directly (lint rule enforces).
- [ ] Reads filter `_deleted=0`; `liveQuery` hooks power live screens.
- [ ] Versioned migration scaffold + downgrade guard (`_kv.schemaVersion`) in place.

**Write path & outbox**
- [ ] Every mutation = atomic Dexie write + outbox append in one transaction.
- [ ] Outbox op shape matches `@ohonik/types`; client-minted UUID v7 ids; coalescing implemented (upsert/upsert, create+delete drop, delete supersedes).
- [ ] Read-only entities (plans, safety, libraries) reject local edits at the repo level.

**Sync engine**
- [ ] Push: batched, `inflight` marking, idempotent `op_id`, per-op result handling (applied/duplicate/conflict/rejected).
- [ ] Pull: cursor-based, paginated (`has_more`), single-transaction apply, defers to conflict policy on `_dirty` rows.
- [ ] `device_sync` cursor model + per-user `change_log` on the server ([`./11`](./11-data-model-and-api.md)).
- [ ] Push-before-pull ordering; runs serialized via mutex; engine runs in a Web Worker.
- [ ] Retry/backoff with jitter; 401→refresh→resume; poison-op quarantine; **no data loss** on any failure path.

**Conflicts**
- [ ] Per-entity policy table implemented exactly as §8.1; resolvers wired in `RESOLVERS`.
- [ ] Safety overrides: allergy-removal kept, red-flag conditions kept conservative, unsafe goals server-clamped.
- [ ] Health/safety conflicts produce `_conflicts` records + calm UI banner; others auto-resolve silently.

**SW / caching**
- [ ] App-shell precache + hash-routing navigation fallback + gated update toast.
- [ ] Media cache-first with LRU cap (300 entries, `purgeOnQuotaError`); placeholder fallback offline.
- [ ] API SWR only for non-sensitive GETs; auth/sync/payments/health = NetworkOnly.
- [ ] Background Sync registered; foreground triggers as primary on Capacitor.

**Triggers, worker, quota**
- [ ] Triggers: focus, reconnect, interval (foreground-only), post-write debounce, SW bg-sync, manual, post-generation, auth.
- [ ] Sync + bootstrap + chart aggregation run in the Web Worker (Comlink).
- [ ] `storage.persist()` requested; quota monitored; unsynced data exempt from pruning; eviction recovery re-bootstraps.

**Verification (see [`./18`](./18-testing-quality-and-devops.md))**
- [ ] Unit: outbox coalescing, each conflict resolver, backoff schedule, migration upgrades.
- [ ] Integration: offline-edit → reconnect → converge (matches §9.2); duplicate push is no-op; two-device convergence.
- [ ] E2E (Playwright offline mode): log a meal offline → reload (state persists) → go online → server reflects it; allergy-removal conflict is held safely.
- [ ] Quota: simulate `QuotaExceededError` → media purged, outbox intact, pull retried.
