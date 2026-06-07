# Stage 0 — Foundations & Tooling

> **Purpose:** stand up the entire Ohonik Care skeleton — monorepo, four shared packages, the Bun/Hono/Drizzle server, the React 19 PWA app-frontend, and the Next static-export controller — with **nothing user-facing yet but everything wired**, proven end-to-end by one trivial entity that round-trips through the offline outbox → `/v1/sync/push` → Postgres → `/v1/sync/pull` → Dexie. After this stage, every app **builds, lints, typechecks, tests, and runs locally**, and CI is green.
>
> **Reads with:** [`./10-architecture-and-repo.md`](./10-architecture-and-repo.md) · [`./18-testing-quality-and-devops.md`](./18-testing-quality-and-devops.md) · [`./12-design-system-and-ui.md`](./12-design-system-and-ui.md) · [`./17-i18n-and-localization.md`](./17-i18n-and-localization.md) · [`./13-url-routing-and-navigation.md`](./13-url-routing-and-navigation.md) · [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md) · [`./11-data-model-and-api.md`](./11-data-model-and-api.md) · [`./15-ai-and-asset-pipeline.md`](./15-ai-and-asset-pipeline.md) · [`./16-auth-security-and-privacy.md`](./16-auth-security-and-privacy.md)
>
> **Next stage:** [`./stage-01-auth-and-profile.md`](./stage-01-auth-and-profile.md)

---

## 1. Objective & why it matters

The product's promise — a **safety-first, offline-first** coach that "works on modest connections" for users like Mr. Karim (cautious, patchy signal) and Nusrat (logs dinner in two taps on flaky home wifi) — only holds if the *plumbing* is correct from day one. Stage 0 builds none of the features but **all of the rails** they ride on:

- The **offline-first contract** ([`./14`](./14-offline-first-and-sync.md)) — Dexie mirror, outbox, push/pull sync — is the hardest thing to retrofit, so we prove the full round-trip now with a throwaway entity (`device_pings`) before any real domain data exists.
- The **typed wire contract** ([`./10` §8](./10-architecture-and-repo.md)) — `@ohonik/types` Zod schemas shared by server and both frontends — must exist before the first endpoint, so a breaking change is a compile error, not a production bug.
- The **safety layer is the product's most important feature** ([`./18` §0](./18-testing-quality-and-devops.md)); its 100%-coverage CI gate and the `bun test` / vitest split must be wired now so every later stage merges against a green, enforced pipeline.
- **Light/dark + en/bn from day one** ([`./12`](./12-design-system-and-ui.md), [`./17`](./17-i18n-and-localization.md)) and **URL-driven everything** ([`./13`](./13-url-routing-and-navigation.md)) are locked decisions that shape the component tree and routing; scaffolding them now (theme provider, i18n provider, `useUrlState`, HashRouter) means features slot in without rework.

> **Definition of Done (one line):** a clean machine runs `bun install && bun run infra:up && bun run db:migrate && bun run db:seed && bun run dev` in <10 min ([`./10` §13](./10-architecture-and-repo.md)), all three apps boot, and a `device_pings` write made **offline** in app-frontend appears in Postgres after reconnect and re-pulls into a second context — with CI (lint → typecheck → test → build → e2e) green.

---

## 2. Prerequisites / depends-on

- **Depends on:** none. This is the first stage.
- **Tooling required on the machine:** Bun ≥ 1.3, Docker, Node 22 LTS (tooling only — Next CLI) ([`./10` §14](./10-architecture-and-repo.md)).
- **Unblocks:** every later stage. [`./stage-01-auth-and-profile.md`](./stage-01-auth-and-profile.md) is the first to add real domain features on top of this skeleton.

---

## 3. Scope

### In scope
- Monorepo: Bun workspaces, `tsconfig.base.json`, `biome.json`, `turbo.json`, root scripts, `.env.example`, `.gitignore`, version pins, README ([`./10` §4, §5, §9, §12, §14](./10-architecture-and-repo.md)).
- Four shared packages bootstrapped: `@ohonik/types` (Zod base + the `device_pings` schema + sync envelopes), `@ohonik/api-client` (typed client skeleton), `@ohonik/design-system` (Tailwind v4 preset + tokens + a few primitives + `PlaceholderAsset` + theme hooks), `@ohonik/i18n` (i18next config + full `en` scaffold + empty `bn` mirror).
- Server skeleton: Bun.serve + Hono, `env.ts` (Zod fail-fast), `/health` + `/ready`, Drizzle wiring, `migrate.ts` runner, first migration (`device_pings` + `device_sync` + `change_log`), idempotent seed harness, in-process job queue stub, `AiProvider`/`VerificationProvider` interfaces with noop/mock impls, `POST /v1/sync/push` + `GET /v1/sync/pull` handling `device_pings` only.
- `infra/docker-compose.yml` (postgres + minio + createbuckets) + bootstrap/reset scripts.
- app-frontend: Vite + React 19 + Tailwind v4 boot, HashRouter with a placeholder route table + guard stubs, `useUrlState` + typed overlay helpers, ThemeProvider, i18n provider, Dexie DB (`SCHEMA_V1`-shaped but starting with `device_pings` + sync infra stores), outbox repo, sync engine skeleton (Web Worker + Comlink), PWA/SW scaffold (vite-plugin-pwa injectManifest), `PlaceholderAsset` usage, a `DevHarness` screen that exercises the `device_pings` round-trip.
- controller-frontend: Next App Router static export boot, admin shell (left nav + top bar), auth-guard placeholder, i18n + theme + design-system wired.
- Quality/CI: Biome, Lefthook (pre-commit/pre-push), commitlint + Changesets, vitest + bun test config, Playwright skeleton, the safety-coverage CI check (passes vacuously now), full GitHub Actions pipeline with Postgres+MinIO service containers, the URL-state lint guardrail scaffold, PR template.

### Out of scope (deferred to later stages)
- Real auth / register / login (only guard **stubs** + `/health`; full flow in [`./stage-01`](./stage-01-auth-and-profile.md)).
- Real domain tables beyond `device_pings` + sync infra (profiles, plans, libraries, tracking… → [`./11`](./11-data-model-and-api.md) and their stages). The full `SCHEMA_V1` Dexie store map ([`./14` §4.3](./14-offline-first-and-sync.md)) and full Drizzle schema land incrementally.
- Real AI generation, the safety rules engine, real assets (only the **interfaces** + a `mock` provider + the `PlaceholderAsset` component now → [`./15`](./15-ai-and-asset-pipeline.md), [`./stage-04`](./stage-04-ai-plans-and-safety-layer.md)).
- Capacitor packaging, real conflict resolvers beyond LWW for the trivial entity, payments, community.
- Real intake wizard, Today screen, etc. (placeholder routes only).

---

## 4. Deliverables

| # | Deliverable | Proof |
|---|---|---|
| D1 | Bootable monorepo (`bun install`) with workspaces + Turborepo + Biome + base tsconfig | `bun install` clean; `bun run lint`/`typecheck` green |
| D2 | `infra/docker-compose.yml` up; Postgres + MinIO + `ohonik-media` bucket | `bun run infra:up` healthy; bucket exists |
| D3 | `@ohonik/types` with `device_pings`, sync envelopes, base enums | imports + unit tests pass |
| D4 | `@ohonik/api-client` skeleton (`createApiClient`, `sync` + `health` endpoints, `ApiError`) | contract test stub passes |
| D5 | `@ohonik/design-system` preset + tokens + `Button`/`Card`/`Surface`/`Skeleton`/`PlaceholderAsset` + `useTheme`/`useReducedMotion`/`useMediaQuery` | renders in both apps, light/dark flips, axe passes |
| D6 | `@ohonik/i18n` config + `en` complete (`common`,`errors`) + `bn` mirror; `i18n:check` passes | `bun run i18n:check` green |
| D7 | Server boots: `/health`, `/ready`, env fail-fast, Drizzle, migration runner, seed harness | `bun run dev` → `:8787/health` ok; `db:migrate`/`db:seed` succeed |
| D8 | `POST /v1/sync/push` + `GET /v1/sync/pull` for `device_pings` (idempotent, cursor-based) | integration tests pass |
| D9 | app-frontend boots: HashRouter, providers, `useUrlState`, Dexie, outbox, sync worker, SW, `DevHarness` | `:5173` boots; offline ping round-trips |
| D10 | controller-frontend boots: static export, admin shell, auth-guard stub | `:3001` boots; `bun run --cwd controller-frontend build` → `out/` |
| D11 | CI pipeline green end-to-end incl. safety-coverage (vacuous) + security-scan | green PR check on `main` |
| D12 | DoD met: every app builds/lints/tests/runs; trivial entity round-trips | e2e `offline ping syncs` passes |

---

## 5. Workstreams & granular task checklists

### 5.0 Repo & tooling (root)

- [ ] Create the canonical tree from [`./10` §4](./10-architecture-and-repo.md): `server/`, `app-frontend/`, `controller-frontend/`, `packages/{types,api-client,design-system,i18n}`, `infra/`, `e2e/`.
- [ ] Root `package.json`: `"private": true`, `"packageManager": "bun@1.3.11"`, `workspaces: ["server","app-frontend","controller-frontend","packages/*"]`, and the script set from [`./10` §5.1](./10-architecture-and-repo.md) (`dev`,`build`,`typecheck`,`lint`,`format`,`test`,`infra:up/down/reset`,`db:generate/migrate/seed/studio`,`clean`).
- [ ] Add `i18n:scaffold`, `i18n:check`, `i18n:untranslated`, `check:contrast` scripts (delegate to package scripts).
- [ ] `tsconfig.base.json` exactly per [`./10` §12.1](./10-architecture-and-repo.md) (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`, `moduleResolution: Bundler`, `paths` for the four packages). Root solution `tsconfig.json` references all workspaces.
- [ ] `biome.json` per [`./10` §12.2](./10-architecture-and-repo.md) (formatter 2-space/100-col, recommended lint, organizeImports, ignore `dist`/`out`/`.next`/`migrations`).
- [ ] `turbo.json` task pipeline per [`./10` §5.2](./10-architecture-and-repo.md) (`build` deps `^build` + outputs; `dev` persistent/no-cache; `typecheck`/`test` deps `^build`; `test` outputs `coverage/**`).
- [ ] `.env.example` = the full catalog in [`./10` §9](./10-architecture-and-repo.md) (shared, server, `VITE_*`, `NEXT_PUBLIC_*`). `.env` gitignored. **No secret behind `VITE_*`/`NEXT_PUBLIC_*`.**
- [ ] `.gitignore`, `.nvmrc` (22), `.bun-version` (1.3.11), `README.md` with the [`./10` §0](./10-architecture-and-repo.md) quickstart.
- [ ] **workspace:* protocol** wired for internal deps; each package `exports` source TS directly (no dev build) per [`./10` §5.1](./10-architecture-and-repo.md).
- [ ] Lefthook (`lefthook.yml`) + commitlint + Changesets per [`./18` §9.4–9.5](./18-testing-quality-and-devops.md); pre-commit Biome+typecheck, pre-push test, commit-msg conventional. Commit trailer `Co-Authored-By` documented.
- [ ] `.github/pull_request_template.md` from [`./18` §9.6](./18-testing-quality-and-devops.md) (incl. the Localization section from [`./17` §14.2](./17-i18n-and-localization.md)).

### 5.1 Infra (docker-compose)

- [ ] `infra/docker-compose.yml` per [`./10` §11](./10-architecture-and-repo.md): `postgres:16` (local placeholder user/pw/db, healthcheck `pg_isready`, `pgdata` volume, `initdb` mount), `minio` (placeholder root user/pw, ports 9000/9001, `miniodata`), `createbuckets` one-shot (`mc mb ohonik-media` + `anonymous set download`).
- [ ] `infra/postgres/initdb/` — enable extensions used by the schema (e.g. `pgcrypto`/`uuid-ossp` for UUIDs; `citext` if needed by later phone/email handling per [`./16`](./16-auth-security-and-privacy.md)).
- [ ] `infra/scripts/bootstrap.sh` (wraps env copy → install → infra up → migrate → seed), `reset-db.sh` (`infra:reset` + migrate + seed), `seed.sh`.
- [ ] Verify `bun run infra:up` → both containers healthy; MinIO console at `:9001`; bucket present.

### 5.2 Shared packages

#### `@ohonik/types`
- [ ] `package.json` (name, `type: module`, `exports: { ".": "./src/index.ts" }`, `types`), depends on `zod` only.
- [ ] `src/enums.ts` — seed the closed enums needed early (`PlanType`, `PlanStatus`, `AssetKind`, `AssetStatus`, `SubscriptionTier`, sync `EntityName` union, `OutboxOp.op`/`status`). Full set grows per [`./11`](./11-data-model-and-api.md).
- [ ] `src/conditions.ts` — condition-code catalog stub (codes only; labels live in i18n) — placeholder, fleshed out in [`./stage-02`](./stage-02-intelligent-intake.md).
- [ ] `src/sync.ts` — Zod schemas for `OutboxOp`, `PushRequest`/`PushResponse`/`PushOpResult`, `PullRequest`/`PullResponse`/`PullChange` **verbatim per [`./14` §6.2, §7.1, §7.2](./14-offline-first-and-sync.md)** (source of truth for both ends).
- [ ] `src/schemas/device-ping.ts` — `DevicePing` Zod schema (the trivial synced entity): `{ id, device_id, note, updated_at, version, _deleted }` + the sync-meta columns the wire needs.
- [ ] `src/schemas/health.ts` — `HealthResponse` (`{ ok: boolean, version: string }`), `ReadyResponse`.
- [ ] `src/index.ts` barrel; infer TS types via `z.infer` (never hand-write types).
- [ ] `bun test` unit: each schema parses a fixture + rejects a bad one ([`./18` §17](./18-testing-quality-and-devops.md) types target 95%).

#### `@ohonik/api-client`
- [ ] `package.json` (`workspace:*` dep on `@ohonik/types`), `exports`, `types`.
- [ ] `src/client.ts` — `createApiClient({ baseUrl, getToken })` centralizing: base URL, `Authorization: Bearer`, `Accept-Language` from `i18n.language` ([`./17` §11.3](./17-i18n-and-localization.md)), `X-Device-Id`, timeout, retry, JSON parse + Zod-validate response.
- [ ] `src/errors.ts` — normalized `ApiError` (status, code, message, fieldErrors?).
- [ ] `src/endpoints/health.ts` — `health()`, `ready()`.
- [ ] `src/endpoints/sync.ts` — `sync.push(PushRequest) → PushResponse`, `sync.pull(PullRequest) → PullResponse`, parsed via `@ohonik/types`.
- [ ] `src/index.ts` barrel.
- [ ] `bun test` + MSW: request shaping (method/path/body/headers), auth header injection, `ApiError` mapping, response schema parse ([`./18` §5](./18-testing-quality-and-devops.md)).

#### `@ohonik/design-system`
- [ ] `package.json`: `exports` `.`/`./styles`/`./theme`/`./tokens`, `"sideEffects": ["*.css"]` ([`./12` §10](./12-design-system-and-ui.md)).
- [ ] `src/theme.css` — full Greens-7 raw ramp (50–900, the 5 anchors exact + interpolated 100/300/500/700/800), neutral + accent/info/warning/danger ramps; **semantic role layers** for `[data-theme="light"]` and `[data-theme="dark"]` ([`./12` §1–2](./12-design-system-and-ui.md)).
- [ ] Gradients, tinted glows/shadows, radius, blur/glass, spacing/size, z-index, motion tokens as CSS vars ([`./12` §3–9](./12-design-system-and-ui.md)); `prefers-reduced-motion` zeroes durations.
- [ ] `src/base.css` — resets, `@font-face` (self-hosted Plus Jakarta Sans + Hind Siliguri, `font-display: swap`, Bangla `unicode-range`-gated per [`./17` §10.1](./17-i18n-and-localization.md)), `.font-latin`/`.font-bangla` classes, focus-visible, reduced-motion base.
- [ ] `src/preset.css` — `@import "tailwindcss"; @import "./base.css"; @import "./theme.css";` + `@theme` raw token map + `@layer utilities` role utilities/gradients/glass ([`./12` §10](./12-design-system-and-ui.md)).
- [ ] `src/tokens.ts` — tokens as a TS object (static fallback for charts/canvas).
- [ ] `src/hooks/`: `useTheme` (`light|dark|system`, persisted to `localStorage["ohonik.theme"]`, `data-theme` on `<html>`, system listener, **no-flash boot** inline script helper), `useReducedMotion`, `useMediaQuery`/`useIsTablet`/`useIsDesktop` ([`./12` §13](./12-design-system-and-ui.md)).
- [ ] `src/components/` primitives (subset for Stage 0; rest land in [`./stage-01+`]): **`Button`, `IconButton`, `Card`, `Surface`, `Skeleton`/`SkeletonCard`, `Spinner`, `Badge`, `Toast`/`ToastProvider`, `EmptyState`, `ErrorState`, `PlaceholderAsset`** — each keyboard/ARIA correct, ≥44px, reduced-motion safe, role-token-only, `className` + ref forwarding ([`./12` §11](./12-design-system-and-ui.md)).
- [ ] `PlaceholderAsset` renders all three `status` states (`placeholder`/`generating`/`ready`) from an `assets`-row shape + `prompt` JSON, reserves aspect-ratio box (CLS≈0), `role="img"` ([`./12` §11.5](./12-design-system-and-ui.md), [`./15` §9](./15-ai-and-asset-pipeline.md)). It only **reads** `prompt`; never calls AI.
- [ ] `check:contrast` script: snapshot resolved role vars, assert AA in both themes ([`./12` §2](./12-design-system-and-ui.md)).
- [ ] vitest + RTL + jest-axe per primitive ([`./18` §6.1](./18-testing-quality-and-devops.md)); lint rule scaffold rejecting hard-coded hex / non-transform animations ([`./12` §17](./12-design-system-and-ui.md)).

#### `@ohonik/i18n`
- [ ] `package.json` with `i18next`, `react-i18next`, `i18next-icu`, `intl-messageformat`, exports per [`./17` §2.1](./17-i18n-and-localization.md).
- [ ] `src/locales.ts` (`LOCALES` registry `en`/`bn`, `DEFAULT_LOCALE`,`FALLBACK_LOCALE`,`SUPPORTED`,`isLocale`), `src/namespaces.ts` (10 namespaces + `PRELOAD_NS = ['common','errors']`) ([`./17` §3–4](./17-i18n-and-localization.md)).
- [ ] `src/config.ts` (sharedConfig: ICU, `fallbackLng: 'en'`, `returnEmptyString:false`, `partialBundledLanguages`, `react.useSuspense`), `src/index.ts` (`createI18n` factory + re-exports), lazy backend.
- [ ] `src/fmt.ts` (`makeFmt(locale, useNativeNumerals)` → number/integer/decimal/percent/currencyBDT/date/time/relative/list/unit/digits), `src/font.ts` (`applyLocaleFonts`), `src/detect.ts` (`resolveInitialLocale` order: profile→storage→device→default; `persistLocale`) ([`./17` §7–10](./17-i18n-and-localization.md)).
- [ ] `src/resources/en/` — **complete** for the namespaces needed now: `common.json` (nav, actions, units, sync status, theme, "device frame" labels), `errors.json` (error codes), and empty-but-present `auth/intake/plan/tracking/progress/profile/settings/controller.json` shells. `src/resources/bn/` — mirror with `__UNTRANSLATED__` placeholders.
- [ ] `i18n:scaffold` / `i18n:check` / `i18n:untranslated` scripts ([`./17` §13.2](./17-i18n-and-localization.md)); CI runs `i18n:check`.
- [ ] `bun test`: `fmt` per-locale (incl. Bangla numerals), `resolveInitialLocale` order, `__UNTRANSLATED__` post-processor strip, en↔bn fallback ([`./17` §15](./17-i18n-and-localization.md)).

### 5.3 Server (Bun + Hono + Drizzle)

- [ ] `package.json` (`workspace:*` deps on `@ohonik/types`; `hono`, `drizzle-orm`, `drizzle-kit`, `zod`, `jose`, `pino`; `bun-types`), `start`/`dev`/`start:test`/`typecheck`/`test` scripts.
- [ ] `src/env.ts` — Zod-validate `process.env`, **fail-fast** with a clear message ([`./10` §9](./10-architecture-and-repo.md)); export typed `env`.
- [ ] `src/index.ts` — `Bun.serve({ port: env.PORT, fetch: app.fetch })`.
- [ ] `src/app.ts` — Hono root; global middleware `requestId → logger(pino) → cors(env.CORS_ORIGINS) → errorBoundary`; mount `/v1/sync` routes; `GET /health` → `{ ok, version }`; `GET /ready` → checks DB + object storage reachability ([`./18` §11.4](./18-testing-quality-and-devops.md)). (Other `/v1/*` route modules stubbed/empty for later stages.)
- [ ] `src/middleware/` — `requestId`, `logger` (pino, `requestId`, de-identified `userRef`), `errorBoundary` (never leak stack; map to `ApiError` shape), `cors`, `auth` **stub** (parses Bearer if present, no enforcement yet — full in [`./stage-01`](./stage-01-auth-and-profile.md)), `rateLimit` stub, `audit` stub.
- [ ] `src/db/client.ts` (pooled Postgres client), `src/db/index.ts` (`drizzle(client)` singleton).
- [ ] `src/db/schema/platform.ts` — Drizzle tables for **`device_sync`** ([`./11` §2.5](./11-data-model-and-api.md), [`./14` §7.3](./14-offline-first-and-sync.md)), **`change_log`** (per-user `server_seq` log, [`./14` §7.3](./14-offline-first-and-sync.md)), and **`device_pings`** (trivial entity). Add `feature_flags` table stub. Barrel `schema/index.ts`.
- [ ] `drizzle.config.ts` ([`./10` §7](./10-architecture-and-repo.md)) pointing at `schema/index.ts`, `out: ./src/db/migrations`, `DATABASE_URL`.
- [ ] `src/db/migrate.ts` — Drizzle migrator script (`bun run db:migrate`). Generate the **first migration** via `drizzle-kit generate` (committed, never hand-edited).
- [ ] `src/db/seeds/index.ts` — idempotent seed harness (upsert-by-natural-key); seed one `feature_flags` row + a dev marker `device_ping`. Catalog seeds (libraries, safety_rules…) added in later stages.
- [ ] `src/sync/` — server push/pull for **`device_pings` only**: `POST /v1/sync/push` (per-op idempotency via `op_id` dedup table/window, `applied|duplicate|conflict|rejected`, bump `version`, append to `change_log`); `GET /v1/sync/pull?since=&entities=&limit=` (cursor over `change_log`, `has_more` pagination, advance `device_sync.cursor`) — shapes from [`./14` §7](./14-offline-first-and-sync.md) / [`./11` §13](./11-data-model-and-api.md).
- [ ] `src/services/sync.service.ts` — framework-agnostic push/pull logic (no Hono); routes only parse+validate with `@ohonik/types`.
- [ ] `src/ai/provider.ts` (`AiProvider` interface), `src/ai/mock.provider.ts` (deterministic), `src/ai/openai.provider.ts` (stub guarded by `AI_PROVIDER`), selected via env ([`./10` §6.3](./10-architecture-and-repo.md), [`./15` §2](./15-ai-and-asset-pipeline.md)). No client AI dependency.
- [ ] `src/verification/provider.ts` (`VerificationProvider` interface) + `NoopVerificationProvider` (auto-pass), selected via `VERIFICATION_PROVIDER` ([`./10` §6.4](./10-architecture-and-repo.md), [`./16`](./16-auth-security-and-privacy.md)).
- [ ] `src/safety/engine.ts` — empty `evaluatePlan()` shell + folder + `bunfig.toml` safety-coverage gate wired (vacuously 100% now) so the named CI check exists from day one ([`./18` §2, §3](./18-testing-quality-and-devops.md)).
- [ ] `src/jobs/queue.ts` — in-process queue stub (thin interface, swappable) ([`./10` §6.5](./10-architecture-and-repo.md)).
- [ ] `src/lib/` — `jwt.ts` (jose helpers, used in [`./stage-01`](./stage-01-auth-and-profile.md)), `password.ts` (`Bun.password` argon2id + `PASSWORD_PEPPER`), `locale.ts` (`pickLocalized`/`pickLocalizedJson` per [`./17` §12.2](./17-i18n-and-localization.md)).
- [ ] `Dockerfile` (multi-stage `oven/bun:1.3`, `--frozen-lockfile`, `/health` healthcheck) per [`./18` §11.4](./18-testing-quality-and-devops.md) — built but not deployed yet.
- [ ] `bun test`: unit (env parse, sync.service, password/jwt helpers) + integration (`app.fetch` against test Postgres via `withTestDb`, transaction-rollback isolation) covering `/health`, `/ready`, `/v1/sync/push`, `/v1/sync/pull`, idempotent replay ([`./18` §4](./18-testing-quality-and-devops.md)).

### 5.4 app-frontend (React 19 + Vite + PWA)

- [ ] `package.json` (`workspace:*` deps on all four packages; `react@19`, `react-dom@19`, `react-router@7`, `@tanstack/react-query`, `dexie`, `dexie-react-hooks`, `zustand`, `lucide-react`, `comlink`, `motion`, `vite`, `vite-plugin-pwa`, `uuid` for v7).
- [ ] `vite.config.ts` — React plugin, Tailwind v4 Vite plugin, `vite-plugin-pwa` (injectManifest, `sw.ts`), path alias `@` → `src`.
- [ ] `tsconfig.json` extends base + `vite/client` types, `jsx: react-jsx`.
- [ ] `index.html` — root div, **no-flash theme/locale inline script** ([`./12` §13](./12-design-system-and-ui.md)), manifest link.
- [ ] `public/` — PWA manifest, icons, branded placeholder SVGs (for `PlaceholderAsset`).
- [ ] `src/styles/` — `@import "@ohonik/design-system/styles";` entry.
- [ ] `src/i18n.ts` — wires `@ohonik/i18n` `createI18n({ locale: resolveInitialLocale() })` + `applyLocaleFonts` ([`./17` §7.2](./17-i18n-and-localization.md)).
- [ ] `src/app/providers.tsx` — `QueryClientProvider` (+ Dexie persister), `I18nextProvider`, `ThemeProvider`, `SyncProvider`, `ToastProvider` ([`./13` §1](./13-url-routing-and-navigation.md)).
- [ ] `src/app/router.tsx` — `createHashRouter` with **future flags enabled** ([`./13` §1](./13-url-routing-and-navigation.md)); `src/app/routes.tsx` placeholder route table for the canonical paths (`#/`, `#/v1/auth/*`, `#/intake`, `#/today`, `#/plan/*`, `#/track`, `#/progress`, `#/community`, `#/library/*`, `#/profile`, `#/settings`, `#/paywall`, `#/legal/:doc`, `#/404`) — each a lazy stub screen ([`./13` §2](./13-url-routing-and-navigation.md)).
- [ ] `src/app/guards.ts` — `requireAuth`/`requireGuest`/`requireIntakeComplete`/`requireHasPlan` **stubs** that read from a Dexie/`_kv` session pointer (offline-tolerant), all passing now; `next=` round-trip helper scaffolded ([`./13` §8](./13-url-routing-and-navigation.md)).
- [ ] `src/app/nav-roots.ts` + `confirmExitOrMinimize()` scaffold for the double-back-to-exit pattern ([`./13` §4.2](./13-url-routing-and-navigation.md)) (Capacitor wiring deferred to [`./stage-10`](./stage-10-perf-pwa-packaging-release.md)).
- [ ] `src/lib/url/useUrlState.ts` — the backbone hook (`get`/`getList`/`all`/`set(patch, policy)`/`remove`) parsing the **query on the hash**, with `resolvePolicy()` defaulting per the [`./13` §3](./13-url-routing-and-navigation.md) table + `closeOverlay` smart-close.
- [ ] `src/lib/url/` typed helpers: `useStep`,`useModal`,`useDrawer`,`useSheet`,`useTab`,`useFilter`,`usePanel` with correct PUSH/REPLACE defaults ([`./13` §5.2–5.3](./13-url-routing-and-navigation.md)).
- [ ] `src/components/url/` overlay primitives: `<UrlModal>`,`<UrlSheet>`,`<UrlDrawer>` (mount = param present; close = `closeOverlay`) wrapping the design-system `Modal`/`BottomSheet`/`Drawer` ([`./13` §7](./13-url-routing-and-navigation.md)).
- [ ] `src/lib/useLocale.ts` (wraps `i18n.language`; **never reads URL**) ([`./17` §11.1](./17-i18n-and-localization.md)).
- [ ] `src/db/index.ts` — `OhonikDB extends Dexie`, `.version(1).stores(SCHEMA_V1)` but Stage 0 ships the **sync-infra stores + `device_pings`**: `device_pings`, `outbox`, `_sync_meta`, `_conflicts`, `media_meta`, `_kv` ([`./14` §4.3, §4.5](./14-offline-first-and-sync.md)). Domain stores added per their stages.
- [ ] `src/db/schema.ts` (store index strings), `src/db/migrations.ts` (version scaffold + `_kv.schemaVersion` downgrade guard).
- [ ] `src/db/repos/` — `devicePings.repo.ts` (typed CRUD + liveQuery), `outbox.repo.ts` (append + coalesce + drain helpers), `syncMeta.repo.ts`, `conflicts.repo.ts`. **Repos are the only Dexie accessors** (lint rule) ([`./14` §4.1, §6](./14-offline-first-and-sync.md)).
- [ ] `src/sync/` — `worker.ts` (Comlink entry), `engine.ts` (push-then-pull, mutex), `push.ts` (drain → `api.sync.push`), `pull.ts` (cursor → apply), `conflict.ts` (LWW + `RESOLVERS` table — only `device_pings`=LWW now), `triggers.ts` (focus/reconnect/interval/post-write debounce), `backoff.ts` (jittered schedule) ([`./14` §7, §12, §13](./14-offline-first-and-sync.md)).
- [ ] `src/sw.ts` — vite-plugin-pwa injectManifest: `precacheAndRoute(self.__WB_MANIFEST)`, navigation fallback to `index.html` (hash routing), media `CacheFirst` + LRU, Background Sync `ohonik-outbox` tag, **NetworkOnly for `/v1/auth/*`,`/v1/sync/*`,`/v1/plans/generate`,`/v1/payments/*`** ([`./14` §10](./14-offline-first-and-sync.md)).
- [ ] `src/store/` — zustand stores **for ephemeral UI only** (sync-status pill, toast queue) ([`./13` §0](./13-url-routing-and-navigation.md), [`./14` §11.2](./14-offline-first-and-sync.md)).
- [ ] `src/components/DevHarness.tsx` (a hidden/dev route `#/__dev`) — write a `device_pings` row (Dexie + outbox), show outbox depth + sync status, and a "go offline/online" toggle for manual QA; renders a `PlaceholderAsset` to prove the design-system import.
- [ ] `src/main.tsx` — `createRoot` → `StrictMode` → providers → `AppRouter`; init i18n + theme + sync worker at boot ([`./13` §1](./13-url-routing-and-navigation.md)).
- [ ] `navigator.storage.persist()` request scaffold + `storage.estimate()` headroom check on boot ([`./14` §14](./14-offline-first-and-sync.md)).
- [ ] vitest config (`happy-dom`, `fake-indexeddb`, RTL matchers, i18n test init) + coverage thresholds ([`./18` §2, §6.1](./18-testing-quality-and-devops.md)).
- [ ] Tests: `useUrlState` push/replace + `useModal`/`useTab`/`useFilter` encoding + `closeOverlay`; outbox coalescing; `device_pings` optimistic write → Dexie row + outbox op; LWW resolver; i18n fallback render.

### 5.5 controller-frontend (Next.js static export)

- [ ] `package.json` (`workspace:*` deps; `next` latest, `react@19`, `@tanstack/react-query`; Node 22 for the build).
- [ ] `next.config.mjs` — `output: 'export'`, `trailingSlash: true`, `images.unoptimized: true` (static), so deep refreshes resolve per-folder `index.html` ([`./10` §10](./10-architecture-and-repo.md), [`./13` §13](./13-url-routing-and-navigation.md)).
- [ ] `tsconfig.json` extends base + Next types.
- [ ] `app/globals.css` — `@import "@ohonik/design-system/styles";`; head no-flash theme/locale script ([`./12` §12](./12-design-system-and-ui.md)).
- [ ] `app/layout.tsx` — `<html>` with `data-theme`/`data-locale` cookie-mirrored; mount `I18nProvider` ('use client') + `ThemeProvider` + react-query.
- [ ] `components/I18nProvider.tsx` ('use client') using `createI18n` (defaults `en`, preloads `controller` ns) ([`./17` §7.3](./17-i18n-and-localization.md)).
- [ ] `components/AdminShell.tsx` — persistent left nav + top bar (desktop, no device frame), reusing design-system primitives; nav links to the path-based admin routes ([`./13` §13](./13-url-routing-and-navigation.md)): `/`, `/login`, `/safety-rules`, `/libraries/{exercises,foods}`, `/assets`, `/content`, `/feature-flags`, `/users`, `/payments` — each a placeholder page now.
- [ ] `lib/auth-guard.tsx` — **auth-guard placeholder** (client component that would redirect to `/login` when unauthenticated; currently pass-through) — real admin auth in [`./stage-09`](./stage-09-controller-admin.md).
- [ ] `lib/api.ts` — `createApiClient({ baseUrl: NEXT_PUBLIC_API_BASE_URL, getToken })`.
- [ ] Verify `bun run --cwd controller-frontend build` → `out/`; `:3001` dev boots; theme/locale no flash on static HTML.
- [ ] vitest + RTL for `AdminShell` render + theme flip; static-export build check in CI ([`./18` §6.3](./18-testing-quality-and-devops.md)).

### 5.6 Quality & CI

- [ ] `.github/workflows/ci.yml` — pipeline **lint → typecheck → test → build → e2e** with Turborepo caching + `--filter='...[origin/main]'` affected-only on PRs ([`./18` §10](./18-testing-quality-and-devops.md)).
- [ ] Test job: Postgres 16 + MinIO **service containers**; `bun install --frozen-lockfile`; `db:migrate` (migration smoke) → `db:seed` → `bun run test` → `bun test server/src/safety --coverage` (safety-coverage gate) ([`./18` §10.3](./18-testing-quality-and-devops.md)). `AI_PROVIDER=mock`, `VERIFICATION_PROVIDER=noop`.
- [ ] Named required checks scaffolded: `lint`, `typecheck`, `test`, `safety-coverage`, `coverage-gate`, `build`, `e2e`, `a11y`, `lhci-budgets`, `security-scan` (branch protection on `main`) ([`./18` §10.4](./18-testing-quality-and-devops.md)).
- [ ] `security-scan` job: `bun audit`/OSV, gitleaks on diff, **client-bundle secret-leak grep** of `app-frontend/dist` + `controller-frontend/out` (fail if `OPENAI_API_KEY`/JWT/S3 creds appear), CodeQL ([`./18` §16](./18-testing-quality-and-devops.md)).
- [ ] `lighthouserc.json` + `budget.json` scaffold (vacuous-pass on the shell now) ([`./18` §12](./18-testing-quality-and-devops.md)).
- [ ] Biome **custom URL-state guardrail** scaffold (flag direct `location.hash` read/write + `useState`-backed `isOpen`) with good/bad fixture tests ([`./13` §11](./13-url-routing-and-navigation.md), [`./18` §6.2](./18-testing-quality-and-devops.md)).
- [ ] `e2e/playwright.config.ts` projects (app-chromium / app-tablet / controller) + webServer for built artifacts ([`./18` §7](./18-testing-quality-and-devops.md)); the **one** Stage 0 e2e: the offline `device_pings` round-trip + a Back-button stack smoke.
- [ ] `coverage:merge` step (lcov-result-merger) for the repo-level `coverage-gate`.

---

## 6. Data model additions/changes

Only the **sync infrastructure + the trivial entity** land now. Full domain schema is owned by [`./11-data-model-and-api.md`](./11-data-model-and-api.md) and arrives per later stages.

| Table | Source | Columns (sketch) | Notes |
|---|---|---|---|
| `device_sync` | [`./11` §2.5](./11-data-model-and-api.md), [`./14` §7.3](./14-offline-first-and-sync.md) | `user_id`, `device_id`, `cursor bigint`, `last_push_at`, `last_pull_at`, `app_version`, `schema_version`, `created_at`; PK `(user_id, device_id)` | server pull cursor per device |
| `change_log` | [`./14` §7.3](./14-offline-first-and-sync.md) | `user_id`, `server_seq bigserial`, `entity`, `entity_id`, `op`, `version`, `changed_at`, `source_device_id?` | per-user monotonic change feed driving pull |
| `device_pings` (**trivial, Stage-0 only**) | this stage | `id uuid pk`, `user_id uuid null` (null until auth), `device_id text`, `note text`, `version int`, `updated_at timestamptz`, `_deleted bool` | the throwaway entity proving the sync round-trip; may be dropped or repurposed later |
| `feature_flags` (stub) | [`./11`](./11-data-model-and-api.md) | `key pk`, `value jsonb`, `updated_at` | seeded; full use in [`./stage-09`](./stage-09-controller-admin.md) |
| `op_dedup` (idempotency) | [`./14` §7.1](./14-offline-first-and-sync.md) | `user_id`, `op_id`, `seen_at`; window 7d | makes push replay-safe |

Drizzle schema in `server/src/db/schema/platform.ts`; **first committed migration** generated by `drizzle-kit generate` (CI asserts no drift, [`./18` §11.5](./18-testing-quality-and-devops.md)).

**Dexie (app-frontend) stores added now** (subset of `SCHEMA_V1`, [`./14` §4.3](./14-offline-first-and-sync.md)): `device_pings`, `outbox` (`++seq, op_id, entity, entity_id, status, created_at`), `_sync_meta` (`entity`), `_conflicts` (`++id, entity, entity_id, resolved, created_at`), `media_meta` (`asset_id, …`), `_kv` (`key` — session ptr, `device_id`, `schemaVersion`).

---

## 7. API endpoints added

Consistent with [`./11` §13](./11-data-model-and-api.md) (note the canonical **`/v1/`** prefix from that doc) and the request/response shapes in [`./14` §7](./14-offline-first-and-sync.md). All bodies validated with `@ohonik/types` on both ends.

| Method | Path | Auth | Request | Response |
|---|---|---|---|---|
| GET | `/health` | none | — | `{ ok: true, version }` (liveness) |
| GET | `/ready` | none | — | `{ ok, db: bool, storage: bool }` (readiness — DB + object storage) |
| POST | `/v1/sync/push` | user (stubbed now) | `PushRequest { device_id, ops: PushOp[] }` | `PushResponse { results: PushOpResult[], server_time }` — per-op `applied|duplicate|conflict|rejected` |
| GET | `/v1/sync/pull?since=&entities=&limit=` | user (stubbed now) | query cursor | `PullResponse { changes: PullChange[], next_cursor, has_more, server_time }` |

Headers (set by `@ohonik/api-client`): `Authorization: Bearer` (optional now), `X-Device-Id`, `Accept-Language` ([`./17` §11.3](./17-i18n-and-localization.md)). Push idempotency keyed on `op_id` via `op_dedup` ([`./14` §7.1](./14-offline-first-and-sync.md)). Stage 0 push/pull operate on **`device_pings` only**; later stages extend the `EntityName` union and server handlers.

---

## 8. URL routes & UI states added

Per [`./13`](./13-url-routing-and-navigation.md). Stage 0 adds the **route table shells** and the **URL-state machinery**, not real screen content.

- **Hash paths (placeholder screens):** all canonical paths from [`./13` §2](./13-url-routing-and-navigation.md) registered as lazy stubs (`#/`, `#/v1/auth/{register,login,verify}`, `#/intake`, `#/today`, `#/plan/{diet,exercise}`, `#/track`, `#/progress`, `#/community`, `#/library/{exercises,foods}`, `#/profile`, `#/settings`, `#/paywall`, `#/legal/:doc`, `#/404`).
- **Dev-only:** `#/__dev` — the `DevHarness` for the sync round-trip (excluded from prod build).
- **Query-param conventions wired (proven by `DevHarness` + tests):** `?modal=` (PUSH), `?sheet=` (PUSH), `?drawer=` (PUSH), `?tab=` (REPLACE), `?filter=&sort=` (REPLACE), `?panel=&id=` (PUSH), `?step=&section=` (PUSH) — all through `useUrlState` + the typed helpers + `<UrlModal>/<UrlSheet>/<UrlDrawer>`.
- **`#/` resolver** + `requireAuth` `next=` round-trip scaffolded (stubs pass now) ([`./13` §8](./13-url-routing-and-navigation.md)).
- **Back-button contract** provable by e2e: open drawer → modal → sheet, Back 3× unwinds layer-by-layer ([`./13` §12](./13-url-routing-and-navigation.md)). Capacitor hardware-back wiring deferred to [`./stage-10`](./stage-10-perf-pwa-packaging-release.md).

---

## 9. Offline behavior

The whole point of Stage 0 is to prove the offline rails ([`./14`](./14-offline-first-and-sync.md)):

- **Boot offline:** Dexie opens, app shell + skeleton render from SW precache; guards read the session pointer from `_kv` (no network) ([`./13` §9.3](./13-url-routing-and-navigation.md), [`./14` §5.3](./14-offline-first-and-sync.md)).
- **Offline write:** `DevHarness` "add ping" → atomic Dexie `device_pings.put(_dirty=1)` + `outbox.append(op_id)` in one transaction; UI updates instantly via `liveQuery` ([`./14` §6.1](./14-offline-first-and-sync.md)).
- **Reconnect:** trigger (online/focus) → sync worker `push()` drains outbox to `/v1/sync/push` (idempotent), then `pull()` re-applies from `/v1/sync/pull`, advancing the cursor in `_sync_meta` ([`./14` §7](./14-offline-first-and-sync.md)).
- **Conflict policy:** `device_pings` = **LWW** (the generic resolver), proving the `RESOLVERS` table mechanism ([`./14` §8.1](./14-offline-first-and-sync.md)).
- **SW:** app-shell precache + navigation fallback to `index.html` (hash routing) + media cache-first + Background Sync `ohonik-outbox`; NetworkOnly for auth/sync/generate/payments ([`./14` §10](./14-offline-first-and-sync.md)).
- **Network-required** (unchanged from the contract): auth, AI, payments, community, media — none implemented yet, but the SW routing already classifies them.

---

## 10. AI / asset involvement

No AI generation in Stage 0 — but the **seams** ship now:

- `AiProvider` interface + `mock`/`openai` impls (server-only, client has no AI dep) ([`./10` §6.3](./10-architecture-and-repo.md), [`./15` §2](./15-ai-and-asset-pipeline.md)). With `OPENAI_API_KEY` blank, `AI_PROVIDER=mock` keeps the whole stack runnable offline ([`./10` §13](./10-architecture-and-repo.md)).
- `AssetPrompt` Zod schema (`asset.v1`) defined in `@ohonik/types` ([`./15` §9.1](./15-ai-and-asset-pipeline.md)); the **`PlaceholderAsset`** component renders branded labelled stand-ins from an `assets`-row shape + `prompt` JSON, reserving aspect-ratio space (CLS≈0), across `placeholder|generating|ready` ([`./12` §11.5](./12-design-system-and-ui.md)). It is exercised in `DevHarness`. Real `assets` rows + batch generation arrive in [`./stage-03`](./stage-03-libraries-and-asset-pipeline.md).
- Progress charts remain **client-rendered from real data**, never AI assets ([`./15` §9](./15-ai-and-asset-pipeline.md)) — no chart work this stage.

---

## 11. i18n keys / namespaces added

Per [`./17`](./17-i18n-and-localization.md). `en` complete for what's used now; `bn` mirror with `__UNTRANSLATED__`.

- **Namespaces present (all 10 declared in `namespaces.ts`):** `common` + `errors` filled & preloaded; `auth/intake/plan/tracking/progress/profile/settings/controller` shells present (filled in their stages).
- **`common` keys added now:** `nav.*` (the canonical destinations), `action.{save,cancel,retry,back,next,close}`, `unit.*` (kcal/reps/sets/glass/kg/min ICU per [`./17` §9.2](./17-i18n-and-localization.md)), `sync.{synced,saving,offline,pending,needs_review}`, `theme.{light,dark,system}`, `placeholder.coming_soon` (for `PlaceholderAsset` alt text), `dev.*` (DevHarness labels).
- **`errors` keys added now:** error-code map for `network`, `validation`, `sync_conflict`, `unauthorized`, `server` ([`./17` §12](./17-i18n-and-localization.md)).
- **Enforcement:** `i18n:check` (key parity + ICU validity + placeholder parity) is a CI gate; `en` must be complete or CI fails ([`./17` §14](./17-i18n-and-localization.md)).

---

## 12. Analytics / telemetry events

Foundational telemetry only ([`./18` §13](./18-testing-quality-and-devops.md)); de-identified, no health/PII.

| Event | Source | Fields |
|---|---|---|
| `app_boot` | app-frontend | cold/warm, locale, theme, online, dexie_open_ms |
| `sync_run` | sync worker | trigger, pushed, pulled, conflicts, duration_ms, outcome |
| `sync_outbox_depth` | sync worker | depth (gauge, on change) |
| `device_ping_created` | DevHarness | offline (bool) — Stage-0 dev marker only |
| `web_vitals` | app-frontend | LCP/INP/CLS (RUM scaffold, [`./18` §12](./18-testing-quality-and-devops.md)) |
| `request` (server) | pino middleware | requestId, route, status, latency_ms, userRef (de-identified) |
| `safety_outcome` (counter) | server | wired but emits nothing until [`./stage-04`](./stage-04-ai-plans-and-safety-layer.md) |

Server `/metrics` (Prometheus-style) exposes request/latency/error + sync push/pull counters; AI-cost + safety-outcome counters wired-but-zero ([`./18` §13](./18-testing-quality-and-devops.md)).

---

## 13. Acceptance criteria / Definition of Done

- [ ] `bun install` on a clean machine succeeds with a single `bun.lock`; `bun run lint` + `bun run typecheck` pass across all workspaces.
- [ ] `bun run infra:up` → Postgres + MinIO healthy; `ohonik-media` bucket present.
- [ ] `bun run db:migrate` applies the first migration; `drizzle-kit generate` shows **no drift**; `bun run db:seed` is idempotent (re-runnable).
- [ ] `bun run dev` (turbo) starts all three apps in parallel; `:8787/health` → `{ ok:true }`, `:8787/ready` → DB+storage ok; `:5173` (app) and `:3001` (controller) boot.
- [ ] **Each app builds standalone:** `bun run --cwd server start`, `bun run --cwd app-frontend build` → `dist/`, `bun run --cwd controller-frontend build` → `out/`.
- [ ] **Light/dark** flips via `useTheme` with no flash; **en/bn** switch works (bn falls back to en, no raw keys/blanks); fonts swap per locale.
- [ ] **URL-driven:** opening a modal/sheet/drawer via the typed helpers pushes history; Back closes them one layer at a time; a tab/filter change REPLACEs (no history spam); a deep link restores its overlay.
- [ ] **The trivial round-trip (the headline DoD):** in `DevHarness`, go offline → add a `device_ping` → it appears instantly (optimistic, `_dirty` dot) → go online → it reaches Postgres exactly once (idempotent) → a second browser context pulls it down. Proven by the `offline ping syncs` Playwright spec.
- [ ] `PlaceholderAsset` renders all three statuses, reserving aspect-ratio (no CLS), `role="img"`.
- [ ] CI is **green end-to-end**: lint → typecheck → test → build → e2e, with the named required checks (incl. `safety-coverage` passing vacuously and `security-scan` confirming **no secret in any client bundle**).
- [ ] No secret behind `VITE_*`/`NEXT_PUBLIC_*`; `server/src/env.ts` fails fast on missing required env.
- [ ] Lefthook pre-commit/pre-push active; conventional-commit + Changesets configured; PR template (incl. Localization section) in place.

---

## 14. Test plan

Per [`./18`](./18-testing-quality-and-devops.md). Stage 0 establishes the runners and proves the rails.

| Layer | Tool | Stage-0 coverage |
|---|---|---|
| **Server unit** | `bun test` | `env.ts` parse/fail-fast; `sync.service` (apply op, idempotent dedup, cursor advance); `password`/`jwt` helpers; `pickLocalized` fallback |
| **Server integration** | `bun test` + test Postgres (`withTestDb`, rollback isolation) | `app.fetch` → `/health`, `/ready`, `/v1/sync/push` (applied/duplicate/conflict), `/v1/sync/pull` (cursor, has_more); migration smoke (runs in CI) |
| **Package unit** | `bun test` | `@ohonik/types` schema parse/reject (device-ping, sync envelopes); `@ohonik/api-client` shaping + `ApiError` (MSW); `@ohonik/i18n` `fmt`/fallback/`resolveInitialLocale` |
| **Contract** | `bun test` + MSW + shared fixtures | api-client `sync.push`/`sync.pull` agree with server response schema ([`./18` §5](./18-testing-quality-and-devops.md)) |
| **Frontend unit/component** | vitest + RTL + `fake-indexeddb` + jest-axe | `useUrlState` push/replace + overlay helpers + `closeOverlay`; outbox coalescing; `device_pings` optimistic write; LWW resolver; design-system primitives (states, axe, reduced-motion); i18n fallback render |
| **E2E** | Playwright | **`offline ping syncs` (idempotent, persists offline, re-pulls)**; Back-button stack smoke (drawer→modal→sheet, Back 3×); PWA installable + offline shell boot; a11y axe on the dev/shell screen (light/dark × en/bn) |
| **Static gates** | Biome / `i18n:check` / `check:contrast` / drizzle drift / secret-leak grep | all green in CI |

Safety-layer suite is the empty engine at **100% (vacuous)** so the `safety-coverage` named check exists and ratchets from day one ([`./18` §2–3](./18-testing-quality-and-devops.md)).

---

## 15. Risks & mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| **Tailwind v4 CSS-first + React 19 + Vite/Next bleeding-edge churn** | Build breakage, lost time | Pin versions ([`./10` §14](./10-architecture-and-repo.md)); isolate Tailwind in `@ohonik/design-system` preset so an upgrade touches one package; CI build gate catches regressions early. |
| **Dexie + Web Worker + Comlink + SW interplay is the hardest rail** | Offline-first silently broken later | Prove the **full** round-trip now with `device_pings` (not a stub); e2e `offline ping syncs` is a required check from day one; repo-only Dexie access (lint) keeps invariants. |
| **Hash-query parsing edge cases** (query lives on the hash, not `location.search`) | Overlays/Back misbehave on Capacitor | Single `useUrlState` backbone; Biome guardrail forbids raw `location.hash`; unit + e2e Back-stack tests ([`./13` §11–12](./13-url-routing-and-navigation.md)). |
| **Next static export `output:'export'` quirks** (no SSR, deep-refresh, theme flash) | Controller broken on static host | `trailingSlash:true` + per-folder `index.html`; cookie-mirrored no-flash theme script; static-export build check in CI ([`./13` §13](./13-url-routing-and-navigation.md), [`./12` §12](./12-design-system-and-ui.md)). |
| **Secret leaking into a client bundle** (locked decision #6) | Security/compliance failure | `security-scan` greps `dist`/`out` for forbidden keys and **fails** CI; only `VITE_*`/`NEXT_PUBLIC_*` reach clients; OpenAI/payment/JWT/S3 server-only ([`./18` §16](./18-testing-quality-and-devops.md)). |
| **Schema drift between Drizzle source and committed migrations** | Broken deploys | CI asserts `drizzle-kit generate` produces no diff; migrations are the only path to schema; never hand-edit generated SQL ([`./18` §11.5](./18-testing-quality-and-devops.md)). |
| **Sharing types/zod across Bun server + Vite + Next** (module resolution) | Cross-package import failures | `workspace:*` + source `exports` + base `tsconfig` `paths`; typecheck across all workspaces in CI ([`./10` §5, §12](./10-architecture-and-repo.md)). |
| **Scope creep** — building real features in the foundation stage | Late, unfocused stage | Strict in/out-of-scope (§3); only `device_pings` + sync infra in the DB; everything else is a stub linking forward to its stage. |

---

*Next: [`./stage-01-auth-and-profile.md`](./stage-01-auth-and-profile.md) replaces the auth guard stubs with real phone+password register/login ([`./16`](./16-auth-security-and-privacy.md)) and lands the first real domain tables on top of these rails.*
