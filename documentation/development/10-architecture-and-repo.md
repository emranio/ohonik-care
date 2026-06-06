# 10 · Architecture & Repository Layout

> **Purpose:** the definitive, build-ready map of the Ohonik Care system — the three apps, four shared packages, the Bun/Hono/Postgres backend, object storage, and OpenAI — plus the exact monorepo tree, workspace config, dev orchestration, and the contracts every other doc depends on.
>
> **Reads with:** [`./11-data-model-and-api.md`](./11-data-model-and-api.md) · [`./12-design-system-and-ui.md`](./12-design-system-and-ui.md) · [`./13-url-routing-and-navigation.md`](./13-url-routing-and-navigation.md) · [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md) · [`./15-ai-and-asset-pipeline.md`](./15-ai-and-asset-pipeline.md) · [`./16-auth-security-and-privacy.md`](./16-auth-security-and-privacy.md) · [`./17-i18n-and-localization.md`](./17-i18n-and-localization.md) · [`./18-testing-quality-and-devops.md`](./18-testing-quality-and-devops.md) · [`./stage-00-foundations.md`](./stage-00-foundations.md)

---

## 0. TL;DR for a new engineer

```
git clone … && cd ohonik-care
cp .env.example .env                 # fill OPENAI_API_KEY later; rest works as-is
bun install                          # installs all workspaces
bun run infra:up                     # docker-compose: postgres + minio
bun run db:migrate && bun run db:seed
bun run dev                          # turbo runs server + app-frontend + controller in parallel
```

Open: `http://localhost:5173` (app), `http://localhost:3001` (controller), `http://localhost:8787` (API).
Target: a clean machine with **Bun ≥ 1.3** and **Docker** is fully running in **under 10 minutes**. See §13.

---

## 1. System context (the big picture)

Ohonik Care is a **safety-first, offline-first** health coach. The hard architectural truths that drive every decision below:

1. The **app-frontend works offline** — read-instant from a local mirror, writes queued and synced. Network is required **only** for: media (image/video), AI generation, auth, payments, community.
2. **AI proposes, the deterministic safety layer disposes.** No AI output reaches a user without passing the rules engine. The client **never** talks to OpenAI.
3. The server is the **single source of truth**. Clients are caches with an outbox.

```
                         ┌──────────────────────────────────────────────────────────┐
                         │                     CLIENTS (static)                      │
                         │                                                            │
   ┌───────────────┐     │   ┌────────────────────────┐   ┌────────────────────────┐ │
   │  Mobile (iOS/ │     │   │     app-frontend       │   │   controller-frontend  │ │
   │  Android via  │◀────┼──▶│  React19 + Vite PWA    │   │  Next.js static export │ │
   │  Capacitor)   │     │   │  HASH ROUTING ONLY     │   │  Admin only (desktop)  │ │
   └───────────────┘     │   │  Dexie (IndexedDB)     │   │  no offline            │ │
                         │   │  + outbox/pull-sync    │   └───────────┬────────────┘ │
                         │   │  Service Worker cache  │               │              │
                         │   └───────────┬────────────┘               │              │
                         └───────────────┼────────────────────────────┼──────────────┘
                                         │  HTTPS / JSON (typed)       │
                                         │  @ohonik/api-client         │
                                         ▼                             ▼
                         ┌──────────────────────────────────────────────────────────┐
                         │                  server  (Bun.serve + Hono)               │
                         │                                                            │
                         │  routes → middleware → services → { db, ai, safety, sync } │
                         │                                                            │
                         │   ┌─────────┐  ┌─────────┐  ┌──────────┐  ┌─────────────┐ │
                         │   │  auth   │  │  intake │  │  plans   │  │   sync       │ │
                         │   │ profile │  │ libs    │  │  safety  │  │  jobs/queue  │ │
                         │   └─────────┘  └─────────┘  └────┬─────┘  └─────────────┘ │
                         └─────────────┬───────────────────┬─┴───────────┬───────────┘
                                       │                   │             │
                          ┌────────────▼───┐   ┌───────────▼──┐   ┌──────▼─────────┐
                          │   PostgreSQL   │   │  OpenAI API  │   │ S3-compatible  │
                          │  (Drizzle ORM) │   │ (server-only │   │ object storage │
                          │  domain + audit│   │  via adapter)│   │ R2 / MinIO dev │
                          └────────────────┘   └──────────────┘   └────────────────┘
```

**Trust boundary:** OpenAI and object storage are reachable **only** from the server. The OpenAI key never ships to a client. Object writes are server-mediated (presigned URLs issued by the API; see [`./15-ai-and-asset-pipeline.md`](./15-ai-and-asset-pipeline.md)).

---

## 2. The pieces & responsibilities

| Component | Tech | Build target | Talks to | Owns |
|---|---|---|---|---|
| **server** | Bun + Hono + Drizzle + Zod | long-running Bun process | Postgres, OpenAI (adapter), object storage | API, safety engine, sync, AI orchestration, auth, payments webhooks |
| **app-frontend** | React 19 + Vite + Tailwind v4 PWA | **static** (`dist/`), wrapped by Capacitor later | API (`/v1/*`), media URLs | offline UX, intake wizard, daily loop, tracking, local Dexie mirror + outbox |
| **controller-frontend** | Next.js App Router `output:'export'` | **100% static** (`out/`) | API (`/v1/admin/*`) | admin: libraries, safety rules, CMS, asset generation, users, flags |
| **@ohonik/types** | Zod | TS package (source) | — | **single source of truth** for schemas → inferred TS types, enums, condition codes |
| **@ohonik/api-client** | typed fetch | TS package | API | one typed client used by both frontends; depends on `@ohonik/types` |
| **@ohonik/design-system** | React + Tailwind preset | TS package | — | tokens, Tailwind v4 preset, framework-agnostic primitives, lucide wrappers |
| **@ohonik/i18n** | i18next + ICU | TS package | — | i18next config + `en`/`bn` resources, locale switching helpers |
| **PostgreSQL** | Postgres 16 | container (dev) / managed (prod) | — | all durable domain state, audit log, sync cursors |
| **Object storage** | R2 (prod) / MinIO (dev) | container (dev) | — | media binaries; metadata + prompt JSON live in Postgres `assets` |
| **OpenAI** | external | — | — | text generation behind `AiProvider` adapter (swappable) |

**Dependency direction (must never invert):**

```
@ohonik/types  ◀── @ohonik/api-client ◀── app-frontend
      ▲                  ▲           ◀── controller-frontend
      └────────────────  └── server (validates with the same Zod schemas)

@ohonik/design-system ◀── app-frontend, controller-frontend
@ohonik/i18n          ◀── app-frontend, controller-frontend
```

`@ohonik/types` depends on nothing internal. The server imports `@ohonik/types` for request/response validation so the wire contract is provably identical on both ends.

---

## 3. Request & data flow

### 3.1 Online read (e.g. open the exercise library)
1. Component calls a `@tanstack/react-query` query whose `queryFn` reads **Dexie first** (instant paint).
2. In parallel, `@ohonik/api-client` `GET /v1/library/exercises?since=<cursor>` returns deltas.
3. Sync engine upserts deltas into Dexie; react-query revalidates; UI updates. Media `<img>/<video>` src points at storage URLs cached by the Service Worker (cache-first).

### 3.2 Offline write (e.g. log a meal on the metro)
1. UI writes the row to Dexie **and** appends an op to the `outbox` table (idempotent `op_id`).
2. UI updates immediately from Dexie (optimistic, no spinner).
3. When connectivity returns (focus / reconnect / interval / SW Background Sync) the sync engine drains the outbox via `POST /v1/sync/push`. Server is authoritative; conflicts resolved per entity policy (LWW for logs, server-authoritative for plans, profile = client-wins-unless-server-newer). Full spec: [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md).

### 3.3 AI plan generation (the safety path — always online)
```
client → POST /v1/plans/generate {goalId}
  server: services/plans.generate()
    1. build prompt (versioned) from profile + conditions + library  → ai_requests row (status=pending)
    2. AiProvider.generate()  → OpenAI → raw output (persist tokens, latency, raw)
    3. parse + Zod-validate the model output
    4. safety.evaluate(plan, userConditions, safety_rules)  ← DETERMINISTIC, not AI
         pass        → persist plan (status=active) + safety_evaluations(pass)
         fixable     → apply adjustments, re-evaluate, persist + safety_evaluations(adjustments)
         red-flag    → conservative_mode + requires_doctor_confirm + shareable summary
         unfixable   → regenerate stricter OR fall back to safe template
    5. always persist a safety_evaluations audit row
  → 200 { plan, safetyEvaluation }   (client mirrors plan into Dexie, read-only locally)
```
Plans are **server-authoritative**: the client never mutates a plan locally; it only mirrors. See [`./15-ai-and-asset-pipeline.md`](./15-ai-and-asset-pipeline.md) and the safety contract in [`./11-data-model-and-api.md`](./11-data-model-and-api.md).

### 3.4 Media generation (deferred / batched)
At build time assets are **placeholders** (branded, labelled) but every asset row persists a precise **prompt JSON**. Later, `asset_generation_jobs` batch-render real images/videos, upload to object storage, flip `assets.status` `placeholder→generating→ready`, and set `storage_url`. Clients pull the new asset via sync; the SW caches the binary.

---

## 4. Monorepo file tree (canonical)

```
ohonik-care/
├─ package.json                  # root: Bun workspaces, scripts, devDeps (biome, turbo)
├─ bun.lock                      # single lockfile for the whole monorepo
├─ tsconfig.base.json            # shared compiler options; every package extends this
├─ tsconfig.json                 # solution file (references all packages) for editor/IDE
├─ biome.json                    # lint + format config (shared)
├─ turbo.json                    # task pipeline (build/dev/lint/test/typecheck)
├─ .env.example                  # full env catalog (see §9)
├─ .env                          # gitignored; local secrets
├─ .gitignore
├─ .nvmrc / .bun-version         # pin Node tooling / Bun version
├─ README.md
│
├─ server/                       # Bun + Hono + Drizzle API  (see §6)
│  ├─ package.json
│  ├─ tsconfig.json
│  ├─ drizzle.config.ts
│  └─ src/
│     ├─ index.ts                # Bun.serve entry, mounts Hono app
│     ├─ app.ts                  # Hono root: global middleware + route mounts
│     ├─ env.ts                  # Zod-validated process.env loader
│     ├─ config/                 # constants, feature-flag bootstrap
│     ├─ middleware/             # auth, requestId, logger, error, rateLimit, cors, audit
│     ├─ routes/                 # one module per domain (mounts under /v1/*)
│     │  ├─ auth.routes.ts
│     │  ├─ profile.routes.ts
│     │  ├─ intake.routes.ts
│     │  ├─ libraries.routes.ts
│     │  ├─ plans.routes.ts
│     │  ├─ tracking.routes.ts
│     │  ├─ progress.routes.ts
│     │  ├─ community.routes.ts
│     │  ├─ payments.routes.ts
│     │  ├─ sync.routes.ts       # POST /v1/sync/push, GET /v1/sync/pull
│     │  ├─ media.routes.ts      # presigned upload/read URL issuance
│     │  └─ admin/               # controller-only routes (/v1/admin/*)
│     │     ├─ safetyRules.routes.ts
│     │     ├─ libraries.routes.ts
│     │     ├─ content.routes.ts
│     │     ├─ assets.routes.ts
│     │     └─ users.routes.ts
│     ├─ services/               # business logic (framework-agnostic, unit-testable)
│     │  ├─ auth.service.ts
│     │  ├─ profile.service.ts
│     │  ├─ intake.service.ts
│     │  ├─ plans.service.ts
│     │  ├─ tracking.service.ts
│     │  └─ sync.service.ts
│     ├─ db/                     # Drizzle layer (see §7)
│     │  ├─ index.ts             # drizzle(client) singleton
│     │  ├─ client.ts            # postgres connection (Bun.sql / pg)
│     │  ├─ schema/              # one file per domain area; barrel in schema/index.ts
│     │  │  ├─ identity.ts       # users, sessions, phone_verifications, audit_log
│     │  │  ├─ profile.ts        # profiles, intake_sessions, conditions, meds, …
│     │  │  ├─ plans.ts          # goals, plans, plan_meals, plan_workouts
│     │  │  ├─ libraries.ts      # exercise_library, food_library
│     │  │  ├─ ai.ts             # ai_requests, assets, asset_generation_jobs
│     │  │  ├─ safety.ts         # safety_rules, safety_evaluations
│     │  │  ├─ tracking.ts       # *_logs, checkins, streaks, snapshots, reminders…
│     │  │  ├─ monetization.ts   # subscriptions, payments
│     │  │  ├─ community.ts      # communities, posts, challenges, coaches…
│     │  │  └─ platform.ts       # feature_flags, app_content, device_sync
│     │  ├─ migrations/          # drizzle-kit generated SQL + journal
│     │  └─ seeds/               # idempotent seed scripts (libraries, safety_rules, flags)
│     ├─ ai/                     # provider adapter boundary (see §6.3)
│     │  ├─ provider.ts          # AiProvider interface
│     │  ├─ openai.provider.ts   # OpenAI implementation
│     │  ├─ mock.provider.ts     # deterministic provider for tests/dev offline
│     │  └─ prompts/             # versioned prompt templates (diet, exercise)
│     ├─ safety/                 # the deterministic rules engine (NOT AI)
│     │  ├─ engine.ts            # evaluate(plan, conditions, rules) → SafetyEvaluation
│     │  ├─ rules/               # rule implementations keyed by safety_rules.code
│     │  └─ templates/           # safe fallback plan templates
│     ├─ sync/                   # push/pull engine, conflict policies, op log
│     ├─ jobs/                   # background workers (asset gen, reminders, cleanup)
│     │  ├─ queue.ts             # in-process queue now; swappable to external later
│     │  └─ workers/
│     ├─ verification/           # VerificationProvider interface (OTP hook, inactive)
│     ├─ lib/                    # pure helpers (jwt via jose, password via Bun.password…)
│     └─ test/                   # bun test specs + fixtures
│
├─ app-frontend/                 # React 19 + Vite PWA (offline-first, hash routing)
│  ├─ package.json
│  ├─ tsconfig.json
│  ├─ vite.config.ts             # + vite-plugin-pwa (Workbox)
│  ├─ index.html
│  ├─ public/                    # manifest, icons, branded placeholder assets
│  └─ src/
│     ├─ main.tsx                # React root + HashRouter + providers
│     ├─ app/                    # router config, layout shells, providers
│     │  ├─ router.tsx           # HashRouter route table (#/today, #/plan/diet…)
│     │  └─ providers.tsx        # QueryClient, i18n, theme, Dexie context
│     ├─ routes/                 # one folder per hash route (intake, today, plan…)
│     ├─ features/               # feature slices (intake, tracking, progress…)
│     ├─ components/             # app-specific composites (use @ohonik/design-system)
│     ├─ db/                     # Dexie schema mirror + outbox table
│     │  ├─ dexie.ts             # OhonikDB class, tables, versioning
│     │  └─ outbox.ts            # enqueue/drain helpers
│     ├─ sync/                   # client sync engine (push/pull, triggers, cursor)
│     ├─ lib/
│     │  └─ useUrlState.ts       # the URL-state backbone (see ./13)
│     ├─ store/                  # zustand stores (ephemeral UI state ONLY)
│     ├─ i18n.ts                 # wires @ohonik/i18n
│     ├─ sw/                     # service worker customizations (background sync, cache)
│     └─ styles/                 # tailwind entry, theme css vars (light/dark)
│
├─ controller-frontend/          # Next.js App Router, static export, admin only
│  ├─ package.json
│  ├─ tsconfig.json
│  ├─ next.config.mjs            # output: 'export'
│  ├─ app/                       # App Router (admin pages; no offline)
│  │  ├─ layout.tsx
│  │  ├─ (dashboard)/…
│  │  ├─ libraries/…
│  │  ├─ safety-rules/…
│  │  ├─ content/…
│  │  ├─ assets/…
│  │  └─ users/…
│  ├─ components/
│  └─ lib/
│
├─ packages/
│  ├─ types/                     # @ohonik/types  (Zod = source of truth)
│  │  ├─ package.json
│  │  └─ src/
│  │     ├─ index.ts             # barrel
│  │     ├─ enums.ts             # plan types, statuses, tiers, providers…
│  │     ├─ conditions.ts        # condition codes catalog (shared client+server)
│  │     ├─ schemas/             # zod schemas per domain (auth, profile, plan…)
│  │     └─ sync.ts              # outbox op + push/pull envelope schemas
│  ├─ api-client/                # @ohonik/api-client  (typed fetch)
│  │  ├─ package.json
│  │  └─ src/
│  │     ├─ index.ts
│  │     ├─ client.ts            # createApiClient({ baseUrl, getToken })
│  │     ├─ endpoints/           # one module per domain, returns typed results
│  │     └─ errors.ts            # normalized ApiError
│  ├─ design-system/             # @ohonik/design-system
│  │  ├─ package.json
│  │  └─ src/
│  │     ├─ index.ts
│  │     ├─ tailwind-preset.ts   # Greens-7 tokens, radius/shadow/glow scale
│  │     ├─ tokens.ts            # design tokens (TS) mirrored to CSS vars
│  │     ├─ primitives/          # Button, Card, Sheet, Modal, Drawer, Skeleton…
│  │     └─ icons.ts             # lucide-react re-exports / wrappers
│  └─ i18n/                      # @ohonik/i18n
│     ├─ package.json
│     └─ src/
│        ├─ index.ts             # i18next init + helpers
│        └─ resources/
│           ├─ en/               # ship now
│           └─ bn/               # scaffolded; keys present, fallback → en
│
└─ infra/                        # local dev orchestration + deploy
   ├─ docker-compose.yml         # postgres + minio (+ createbuckets init)
   ├─ postgres/initdb/           # extensions, roles
   ├─ minio/                     # bucket policy
   └─ scripts/                   # bootstrap.sh, reset-db.sh, seed.sh
```

> Naming rule: any new entity/route/token reuses the canonical names in the brief **verbatim**. If a doc must introduce a new one, it names it consistently and flags it as an addition.

---

## 5. Workspaces, root scripts & Turborepo

### 5.1 Root `package.json` (shape)
```jsonc
{
  "name": "ohonik-care",
  "private": true,
  "packageManager": "bun@1.3.11",
  "workspaces": [
    "server",
    "app-frontend",
    "controller-frontend",
    "packages/*"
  ],
  "scripts": {
    "dev":          "turbo run dev --parallel",
    "build":        "turbo run build",
    "typecheck":    "turbo run typecheck",
    "lint":         "biome check .",
    "format":       "biome format --write .",
    "test":         "turbo run test",
    "infra:up":     "docker compose -f infra/docker-compose.yml up -d",
    "infra:down":   "docker compose -f infra/docker-compose.yml down",
    "infra:reset":  "docker compose -f infra/docker-compose.yml down -v",
    "db:generate":  "bun run --cwd server drizzle-kit generate",
    "db:migrate":   "bun run --cwd server src/db/migrate.ts",
    "db:seed":      "bun run --cwd server src/db/seeds/index.ts",
    "db:studio":    "bun run --cwd server drizzle-kit studio",
    "clean":        "turbo run clean && rm -rf node_modules"
  },
  "devDependencies": {
    "@biomejs/biome": "^2.0.0",
    "turbo": "^2.0.0",
    "typescript": "^5.6.0"
  }
}
```

Internal packages are referenced by name with the **`workspace:*`** protocol, e.g. in `app-frontend/package.json`:
```jsonc
"dependencies": {
  "@ohonik/types": "workspace:*",
  "@ohonik/api-client": "workspace:*",
  "@ohonik/design-system": "workspace:*",
  "@ohonik/i18n": "workspace:*"
}
```

Packages expose source directly via `exports` (no pre-build needed in dev — Vite/Next transpile TS from workspace deps):
```jsonc
// packages/types/package.json
{
  "name": "@ohonik/types",
  "type": "module",
  "exports": { ".": "./src/index.ts" },
  "types": "./src/index.ts"
}
```

### 5.2 `turbo.json` (task pipeline)
```jsonc
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**", ".next/**", "out/**"]
    },
    "dev":       { "cache": false, "persistent": true },
    "typecheck": { "dependsOn": ["^build"] },
    "lint":      {},
    "test":      { "dependsOn": ["^build"], "outputs": ["coverage/**"] },
    "clean":     { "cache": false }
  }
}
```
Turborepo is **optional** (task caching + parallelism). Each app must still build standalone with its own scripts (`bun run --cwd app-frontend build`) so CI or a contributor can build one app without the orchestrator.

---

## 6. Server structure (Bun + Hono)

### 6.1 Entry & composition
```ts
// server/src/index.ts
import { app } from "./app";
import { env } from "./env";

Bun.serve({ port: env.PORT, fetch: app.fetch });   // app = Hono instance
console.log(`API on :${env.PORT}`);
```
```ts
// server/src/app.ts  (composition root)
import { Hono } from "hono";
const app = new Hono();

app.use("*", requestId, logger, cors, errorBoundary);   // global middleware
app.route("/v1/auth", authRoutes);
app.route("/v1/profile", profileRoutes);
app.route("/v1/intake", intakeRoutes);
app.route("/v1/library", librariesRoutes);
app.route("/v1/plans", plansRoutes);
app.route("/v1/track", trackingRoutes);
app.route("/v1/progress", progressRoutes);
app.route("/v1/community", communityRoutes);
app.route("/v1/payments", paymentsRoutes);
app.route("/v1/media", mediaRoutes);
app.route("/v1/sync", syncRoutes);                          // push/pull
app.route("/v1/admin", adminRoutes);                    // controller-only
app.get("/health", (c) => c.json({ ok: true }));
export { app };
```

### 6.2 Layering rule
`routes/` parse + validate (Zod, from `@ohonik/types`) and call `services/`. `services/` hold business logic and call `db/`, `ai/`, `safety/`, `sync/`. Services never import Hono; routes never run SQL inline. This keeps services unit-testable with `bun test` and keeps the safety engine pure.

### 6.3 AI provider boundary (swappable)
```ts
// server/src/ai/provider.ts
export interface AiProvider {
  generate(input: AiGenerateInput): Promise<AiGenerateResult>; // text/JSON only
}
// openai.provider.ts implements it; mock.provider.ts returns fixtures for tests/offline.
// Selected via env AI_PROVIDER. The rest of the server depends only on AiProvider.
```
The client has **no** OpenAI dependency, key, or knowledge. Swapping providers touches one folder.

### 6.4 Verification provider (OTP hook, inactive now)
```ts
// server/src/verification/provider.ts
export interface VerificationProvider {
  start(phone: string): Promise<{ verificationId: string }>;
  check(verificationId: string, code: string): Promise<boolean>;
}
// NoopVerificationProvider is wired now (auto-passes); an SMS impl drops in later
// with no rework. Backed by the phone_verifications table. Detail in ./16.
```

### 6.5 Jobs
An in-process queue (`jobs/queue.ts`) runs background workers (asset generation batches, reminder dispatch, cleanup). The interface is deliberately thin so it can be swapped for an external queue (e.g. a separate Bun worker process) at scale without touching callers.

---

## 7. Database, migrations & seeds (Drizzle)

- **ORM:** Drizzle. Schema lives in `server/src/db/schema/*` (one file per domain area, barrel-exported). Table names are the canonical ones from the brief — see [`./11-data-model-and-api.md`](./11-data-model-and-api.md) for full column specs.
- **Migrations:** `drizzle-kit generate` produces SQL into `server/src/db/migrations/` (committed + reviewed; never edited by hand after generation). Applied by `server/src/db/migrate.ts` (a script using Drizzle's migrator) via `bun run db:migrate`. **Migrations are the only way schema changes reach any environment** — no `push` against shared DBs.
- **Connection:** single Drizzle instance over a pooled Postgres client (`db/client.ts`), created once and imported everywhere.
- **Seeds:** `server/src/db/seeds/index.ts` runs **idempotent** seeders (upsert by natural key) for: `exercise_library`, `food_library`, `health_conditions`, `medications`, `allergens`, `safety_rules`, `feature_flags`, `app_content`, and a dev admin user. Safe to re-run.
- **Drizzle config:** `server/drizzle.config.ts` points at the schema dir + `DATABASE_URL` and the migrations out dir.

```ts
// server/drizzle.config.ts (shape)
export default defineConfig({
  schema: "./src/db/schema/index.ts",
  out: "./src/db/migrations",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL! }
});
```

Sensitive health columns are scoped, audited, and candidates for column-level encryption — owned by [`./16-auth-security-and-privacy.md`](./16-auth-security-and-privacy.md).

---

## 8. The typed contract: `@ohonik/types` → `@ohonik/api-client`

**Source of truth = Zod schemas in `@ohonik/types`.** TS types are *inferred* (`z.infer`), never hand-written. The contract flows in one direction:

```
@ohonik/types (Zod)
   ├─ server: validates request bodies + serializes responses against the SAME schemas
   └─ @ohonik/api-client: imports schemas to type params + parse responses
        └─ app-frontend & controller-frontend: call typed methods, get typed results
```

```ts
// @ohonik/api-client usage (both frontends)
const api = createApiClient({
  baseUrl: import.meta.env.VITE_API_BASE_URL,   // Next: process.env.NEXT_PUBLIC_API_BASE_URL
  getToken: () => authStore.getAccessToken(),
});
const { plan } = await api.plans.generate({ goalId });   // params + result fully typed
```

Because both ends share the schema, a breaking API change is a **type error at build time in the frontends** — the contract is enforced by the compiler, not by convention. The api-client also centralizes auth headers, base URL, retry/timeout, and `ApiError` normalization so the frontends never hand-roll fetch.

---

## 9. Environment variable catalog (`.env.example`)

One root `.env` drives local dev (loaded by Bun for the server; Vite/Next read their prefixed subset). Production injects env per service.

```dotenv
# ── Shared ────────────────────────────────────────────────────────────────
NODE_ENV=development
APP_ENV=local                          # local | staging | production

# ── server ────────────────────────────────────────────────────────────────
PORT=8787
DATABASE_URL=postgres://ohonik:ohonik@localhost:5432/ohonik
LOG_LEVEL=debug                        # pino level

# Auth / JWT (jose) — see ./16
JWT_ACCESS_SECRET=dev-access-secret-change-me
JWT_REFRESH_SECRET=dev-refresh-secret-change-me
JWT_ACCESS_TTL=900                     # seconds (15m)
JWT_REFRESH_TTL=2592000                # seconds (30d)
PASSWORD_PEPPER=dev-pepper-change-me   # combined with Bun.password (argon2id)

# Verification (OTP hook — inactive now)
VERIFICATION_PROVIDER=noop             # noop | sms (later)

# AI (server-only)
AI_PROVIDER=openai                     # openai | mock
OPENAI_API_KEY=                        # leave blank locally to use mock provider
OPENAI_MODEL=gpt-4o-mini               # pinned per prompt version; see ./15
PROMPT_VERSION=2026-06-01

# Object storage (S3-compatible: MinIO dev / R2 prod) — server-only
S3_ENDPOINT=http://localhost:9000
S3_REGION=auto
S3_BUCKET=ohonik-media
S3_ACCESS_KEY_ID=ohonikminio
S3_SECRET_ACCESS_KEY=ohonikminio
S3_PUBLIC_BASE_URL=http://localhost:9000/ohonik-media   # what clients fetch media from

# Payments (later; bKash/Nagad/card) — server-only
BKASH_BASE_URL=
BKASH_APP_KEY=
BKASH_APP_SECRET=
NAGAD_BASE_URL=

# CORS
CORS_ORIGINS=http://localhost:5173,http://localhost:3001

# ── app-frontend (Vite — must be VITE_ prefixed to reach the client) ───────
VITE_API_BASE_URL=http://localhost:8787
VITE_MEDIA_BASE_URL=http://localhost:9000/ohonik-media
VITE_DEFAULT_LOCALE=en                 # en | bn (bn scaffolded, falls back to en)

# ── controller-frontend (Next — NEXT_PUBLIC_ prefix to reach the client) ──
NEXT_PUBLIC_API_BASE_URL=http://localhost:8787
NEXT_PUBLIC_DEFAULT_LOCALE=en
```

**Rules:** only `VITE_*` / `NEXT_PUBLIC_*` vars are exposed to client bundles — never put a secret behind those prefixes. `OPENAI_API_KEY`, JWT secrets, payment secrets, and S3 credentials are **server-only**. `server/src/env.ts` validates the server's env with a Zod schema at boot and **fails fast** with a clear message if anything required is missing or malformed.

---

## 10. Build & output targets

| App | Command | Output | Served as | Notes |
|---|---|---|---|---|
| server | `bun run --cwd server start` (prod) / `dev` | — (process) | Bun.serve listener | single binary-style process; no bundler needed |
| app-frontend | `bun run --cwd app-frontend build` | `app-frontend/dist/` | static (CDN / nginx) + Capacitor webview | Vite + vite-plugin-pwa; **hash routing** so a single `index.html` serves all routes (deep links + native back work). No server-side routing required. |
| controller-frontend | `bun run --cwd controller-frontend build` | `controller-frontend/out/` | static (any static host) | `output: 'export'` → 100% static; no Node server in prod |
| packages/* | (no build in dev) | source via `exports` | consumed by apps | optional `tsc` emit for publishing later |

Both frontends ship as **static assets**, which is why hash routing (app) and static export (controller) are locked: no SSR/runtime is required to host them, and the app can be wrapped by Capacitor unchanged.

---

## 11. Local dev orchestration (docker-compose)

`infra/docker-compose.yml` provides the only two stateful dependencies a contributor needs:

```yaml
services:
  postgres:
    image: postgres:16
    environment:
      POSTGRES_USER: ohonik
      POSTGRES_PASSWORD: ohonik
      POSTGRES_DB: ohonik
    ports: ["5432:5432"]
    volumes: ["pgdata:/var/lib/postgresql/data", "./postgres/initdb:/docker-entrypoint-initdb.d"]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ohonik"]
      interval: 5s
      retries: 10

  minio:
    image: minio/minio
    command: server /data --console-address ":9001"
    environment:
      MINIO_ROOT_USER: ohonikminio
      MINIO_ROOT_PASSWORD: ohonikminio
    ports: ["9000:9000", "9001:9001"]   # API + console
    volumes: ["miniodata:/data"]

  createbuckets:                          # one-shot: create + make media bucket public-read
    image: minio/mc
    depends_on: [minio]
    entrypoint: >
      /bin/sh -c "
      mc alias set local http://minio:9000 ohonikminio ohonikminio &&
      mc mb -p local/ohonik-media &&
      mc anonymous set download local/ohonik-media || true"

volumes: { pgdata: {}, miniodata: {} }
```

The server, both frontends, and the packages **run on the host with Bun** (fast HMR, native debugging); only Postgres + MinIO live in Docker. This is the minimal infra that mirrors prod (managed Postgres + R2) while staying instant locally.

---

## 12. Shared TypeScript & Biome config

### 12.1 `tsconfig.base.json` (every package extends it)
```jsonc
{
  "compilerOptions": {
    "target": "ES2023",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2023", "DOM", "DOM.Iterable"],
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "verbatimModuleSyntax": true,
    "isolatedModules": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "types": ["bun-types"],              // server overrides; frontends use vite/next types
    "paths": {
      "@ohonik/types": ["./packages/types/src"],
      "@ohonik/api-client": ["./packages/api-client/src"],
      "@ohonik/design-system": ["./packages/design-system/src"],
      "@ohonik/i18n": ["./packages/i18n/src"]
    }
  }
}
```
Each app's `tsconfig.json` extends the base and adds its environment (`jsx`, `lib`, `types` for `vite/client` or Next). A root `tsconfig.json` references all packages so the IDE resolves cross-package imports instantly.

### 12.2 `biome.json` (lint + format, replaces ESLint + Prettier)
```jsonc
{
  "$schema": "https://biomejs.dev/schemas/2.0.0/schema.json",
  "formatter": { "enabled": true, "indentStyle": "space", "indentWidth": 2, "lineWidth": 100 },
  "linter": {
    "enabled": true,
    "rules": { "recommended": true }
  },
  "organizeImports": { "enabled": true },
  "files": { "ignore": ["**/dist", "**/out", "**/.next", "**/migrations"] }
}
```
One config governs the whole monorepo. CI runs `bun run lint` + `bun run typecheck` + `bun run test`; details in [`./18-testing-quality-and-devops.md`](./18-testing-quality-and-devops.md).

---

## 13. New-engineer boot (<10 minutes)

| Step | Command | Time |
|---|---|---|
| 1. Clone & enter | `git clone … && cd ohonik-care` | ~1m |
| 2. Env | `cp .env.example .env` (works as-is; OpenAI optional → `mock` provider) | ~10s |
| 3. Install | `bun install` (one lockfile, all workspaces) | ~1–2m |
| 4. Infra | `bun run infra:up` (postgres + minio + bucket) | ~1m (image pull first time) |
| 5. Schema | `bun run db:migrate && bun run db:seed` | ~30s |
| 6. Run all | `bun run dev` (turbo: server + app + controller in parallel) | ~30s |
| 7. Verify | open `:5173` (app), `:3001` (controller), `:8787/health` | — |

If `OPENAI_API_KEY` is blank, `AI_PROVIDER=mock` returns deterministic fixtures so AI plan generation works end-to-end offline from a real OpenAI account — the **whole product runs without an OpenAI key on a fresh machine**. A `infra/scripts/bootstrap.sh` wraps steps 2–6 into one command for convenience.

---

## 14. Version & runtime pins

| Thing | Pin | Where enforced |
|---|---|---|
| Bun | **≥ 1.3** (`packageManager: bun@1.3.11`) | root `package.json`, `.bun-version` |
| Node (tooling only — Next CLI, some tools) | **22 LTS** | `.nvmrc` |
| TypeScript | **5.6.x** | root devDep |
| PostgreSQL | **16** | docker-compose / managed prod |
| React | **19** | both frontends |
| Vite | latest 6.x | app-frontend |
| Next.js | latest (App Router, `output:'export'`) | controller-frontend |
| Tailwind | **v4 (CSS-first)** | design-system preset + both frontends |
| Drizzle ORM + drizzle-kit | latest | server |
| Hono | latest | server |
| Biome | **2.x** | root |
| Turborepo | **2.x** (optional) | root |

The server and tests run on **Bun** (`bun test`); Node is needed only because some frontend tooling (notably the Next CLI) still expects a Node runtime for its build step. Everything else — install, server, scripts, server tests — is Bun-native.

---

## 15. Cross-cutting invariants (the contract other docs build on)

1. **Server is source of truth; clients are caches with an outbox.** ([`./14`](./14-offline-first-and-sync.md))
2. **Wire types come from `@ohonik/types` Zod schemas**, validated on both ends. ([`./11`](./11-data-model-and-api.md))
3. **OpenAI is server-only, behind `AiProvider`.** The client has no AI dependency. ([`./15`](./15-ai-and-asset-pipeline.md))
4. **AI output passes the deterministic safety engine before any user sees it**, always producing a `safety_evaluations` audit row. ([`./11`](./11-data-model-and-api.md), [`./15`](./15-ai-and-asset-pipeline.md))
5. **app-frontend is static + hash-routed + URL-driven**; every navigable UI state is in the URL. ([`./13`](./13-url-routing-and-navigation.md))
6. **controller-frontend is 100% static export**, admin-only, no offline.
7. **Auth = phone + password**, OTP-ready via `VerificationProvider` + `phone_verifications`. ([`./16`](./16-auth-security-and-privacy.md))
8. **Media is placeholder-now / prompt-JSON-persisted**; real assets batch-generated later and synced. ([`./15`](./15-ai-and-asset-pipeline.md))
9. **Light/dark + en/bn (bn scaffolded, falls back to en)** from day one. ([`./12`](./12-design-system-and-ui.md), [`./17`](./17-i18n-and-localization.md))
10. **Each app builds standalone**; Turborepo only orchestrates.
```
