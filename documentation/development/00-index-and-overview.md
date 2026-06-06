# Ohonik Care — Development Plan

> **Purpose:** the master index for the complete, build-ready technical plan of **Ohonik Care** — a safety-first, offline-first, Bangladesh-focused AI health & fitness coach (diet + home/no-equipment exercise + tracking). This file ties together the cross-cutting **reference specs** (10–18) and the sequenced **build stages** (stage-00 → stage-10). Start here, then read the doc you need.
>
> **Product context (the WHAT/WHY — authoritative, not restated here):** [`../plan.md`](../plan.md) (product & business plan) · [`../user-journey.md`](../user-journey.md) (4 personas, intake & safety flows) · [`../research-data.md`](../research-data.md) (market + health evidence).

---

## 1. What this plan is & how to use it

This is the **BUILD plan** — architecture, schema, endpoints, screens, tasks, and Definition-of-Done — not the business case. It is a **complete, no-MVP, staged build**: every feature in the product vision has a home in a stage, and every stage ends green (builds, lints, typechecks, tests, runs). The product/business/research "why" lives in the three product docs above; this plan grounds its "why it matters" notes in the user journey and otherwise stays technical.

**How to read it:**

1. **New to the repo?** Read [`./10-architecture-and-repo.md`](./10-architecture-and-repo.md) (the system map + 10-minute boot), then jump to [`./stage-00-foundations.md`](./stage-00-foundations.md) and build.
2. **Building a feature?** Open its **stage** doc (§4). Each stage cross-links the **reference specs** (§3) it depends on. Stages carry concrete task checklists + a per-stage DoD; references carry the cross-cutting contracts the stages obey.
3. **Need a contract** (a table, an endpoint, a token, a route, a sync op)? Go straight to the reference doc that owns it (§3) — references are the single source of truth; stages consume them.
4. **Cross-links** between docs use relative filenames (e.g. [`./11-data-model-and-api.md`](./11-data-model-and-api.md)); follow them freely.

> **Two layers, one rule of ownership.** A *reference* spec (10–18) defines a cross-cutting contract once. A *stage* (00–10) builds a vertical slice of the product and obeys those contracts. If a fact appears in both, the **reference doc wins**.

---

## 2. Locked decisions & canonical tech stack

### 2.1 Non-negotiable locked decisions

1. **Monorepo with shared packages** — three apps + four shared packages; **each app builds standalone** (Turborepo only orchestrates).
2. **Backend:** latest **Bun** + **TypeScript** + **PostgreSQL**.
3. **app-frontend:** **React 19** + **Vite** + **Tailwind v4** (CSS-first), statically built, served in-browser now and wrapped later for mobile via **Capacitor/Ionic** (designed for webview). **HASH ROUTING ONLY.**
4. **controller-frontend:** **Next.js** (App Router) with `output: 'export'` → **100% static**, React 19, Tailwind v4. Admin-only, desktop, no offline.
5. **OFFLINE-FIRST** for app-frontend via **Dexie (IndexedDB) + a custom outbox/pull-sync** against the Bun API. Network is required only for media, AI generation, auth, payments, community.
6. **AI provider = OpenAI**, server-side ONLY, behind a thin **`AiProvider`** adapter (swappable). The client never calls OpenAI.
7. **Auth = phone + name + password** (register), **phone + password** (login). **No OTP now**, but designed with clean hooks (a `VerificationProvider` interface + `phone_verifications` table) so SMS OTP enables later with no rework.
8. **URL-DRIVEN EVERYTHING** in app-frontend — every navigable UI state (steps, modals, drawers, tabs, sheets, filters, panels) is encoded in **hash path + query params**, so the Capacitor hardware Back button works natively.
9. **Light + dark mode** from day one. **Multilingual en + bn**; ship **English now**, scaffold Bangla (keys present, fallback to `en`).
10. **All exercise/food/illustrative imagery & video are AI-generated later.** For now render a branded **labelled placeholder**, but PERSIST a precise **prompt JSON** per asset for batch generation later. (Real progress charts are client-rendered from real data, NOT AI assets.)
11. **Performance-first**, optimized for **tablet + mobile** (app-frontend); controller is desktop.

### 2.2 Canonical tech stack (summary)

| Layer | Choices |
|---|---|
| **Server** | Bun.serve + **Hono** · **Drizzle ORM** + drizzle-kit migrations · **Zod** validation · **Bun.password** (argon2id) · **jose** (JWT) · **pino** logging · `bun test` |
| **app-frontend** | React 19 · Vite · Tailwind v4 · **@tanstack/react-query** (server cache) · **Dexie** (local DB) · **zustand** (ephemeral UI state only) · **react-router HashRouter** + custom `useUrlState` · **lucide-react** · **i18next/react-i18next (+ICU)** · **motion** (sparingly) · Recharts/visx (real-data charts) · vite-plugin-pwa (Workbox) · vitest + Testing Library + Playwright |
| **controller-frontend** | Next.js App Router (static export) · React 19 · Tailwind v4 · @tanstack/react-query · shared design-system · lucide · i18next · vitest + Playwright |
| **Shared packages** | `@ohonik/types` (Zod = source of truth → inferred TS types + enums/condition codes) · `@ohonik/api-client` (typed fetch, both frontends) · `@ohonik/design-system` (Tailwind preset + tokens + primitives) · `@ohonik/i18n` (i18next config + en/bn) |
| **Infra/tooling** | Bun workspaces · optional **Turborepo** caching · **Biome** (lint+format) · Postgres 16 · S3-compatible object storage (R2 prod / MinIO dev) · docker-compose (postgres + minio) |
| **Pins** | Bun ≥ 1.3 · Node 22 LTS (tooling only) · TypeScript 5.6.x · React 19 · Postgres 16 · Tailwind v4 |

> **Two cross-cutting invariants worth memorizing:** (a) **the server is the single source of truth; clients are caches with an outbox.** (b) **AI proposes, the deterministic safety layer disposes** — no AI output reaches a user without passing the rules engine, and every generation persists a `safety_evaluations` audit row.

### 2.3 Monorepo layout (canonical)

```
ohonik-care/
  server/                  Bun + Hono + Drizzle API
  app-frontend/            React 19 + Vite PWA (offline-first, hash routing)
  controller-frontend/     Next.js static-export admin
  packages/types/          @ohonik/types
  packages/api-client/     @ohonik/api-client
  packages/design-system/  @ohonik/design-system
  packages/i18n/           @ohonik/i18n
  infra/                   docker-compose (postgres + minio), migration & seed scripts
  package.json (workspaces) · tsconfig.base.json · biome.json · turbo.json · .env.example · README
```

Full tree, workspace config, env catalog and the <10-minute boot are in [`./10-architecture-and-repo.md`](./10-architecture-and-repo.md).

---

## 3. Reference specs (cross-cutting contracts)

These define the contracts every stage builds against. Read the ones your stage cross-links.

| Doc | Owns | One-line description |
|---|---|---|
| [`./10-architecture-and-repo.md`](./10-architecture-and-repo.md) | System & repo | The three apps, four packages, Bun/Hono/Postgres/storage/OpenAI; canonical monorepo tree, workspaces, Turborepo, env catalog, dependency direction, and the <10-min new-engineer boot. |
| [`./11-data-model-and-api.md`](./11-data-model-and-api.md) | Schema & API | The full Drizzle/Postgres schema (every canonical entity, columns, enums, JSONB, sync classes) and the complete REST contract (`/v1/*`): error envelope, pagination, idempotency, every endpoint by module. **The data/API source of truth.** |
| [`./12-design-system-and-ui.md`](./12-design-system-and-ui.md) | Design system | Greens-7 tokens, light/dark roles, gradients/glows/shadows, radius/glass/motion, Tailwind v4 preset packaging, and the full `@ohonik/design-system` primitive component library (incl. `SafetyBanner`, `PlaceholderAsset`, `DeviceFrame`). |
| [`./13-url-routing-and-navigation.md`](./13-url-routing-and-navigation.md) | Routing/nav | HashRouter setup, the full route map, the query-param UI-state conventions (`?step/modal/drawer/sheet/tab/filter/panel`), the `useUrlState` hook + URL-driven overlays, and how this makes Capacitor Back + deep links + offline restore behave natively. |
| [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md) | Offline & sync | The Dexie mirror, read/write paths, the `outbox` op-log, the push/pull sync engine, per-entity conflict policy, Service Worker caching, Web Worker offloading, and storage/quota handling. |
| [`./15-ai-and-asset-pipeline.md`](./15-ai-and-asset-pipeline.md) | AI & safety & assets | The server-side OpenAI pipeline, the **deterministic safety layer** (rules engine over `safety_rules`), and the `AssetPrompt` JSON + placeholder + batch-generation asset system. |
| [`./16-auth-security-and-privacy.md`](./16-auth-security-and-privacy.md) | Auth & security & privacy | Registration/login (phone+name+password), argon2id hashing, JWT + rotating refresh tokens, dual delivery (web cookie / native bearer), the OTP-ready `VerificationProvider` seam, RBAC, hardening, and the sensitive-health-data privacy model (consent, encryption, audit, export, erasure). |
| [`./17-i18n-and-localization.md`](./17-i18n-and-localization.md) | i18n | `@ohonik/i18n` (i18next + react-i18next + ICU): namespaces, key-naming, lazy loading, the `bn → en` per-key fallback, locale-aware formatting, Bangla font/numerals, language as a persisted (synced, never-in-URL) preference, and server-localized content. |
| [`./18-testing-quality-and-devops.md`](./18-testing-quality-and-devops.md) | Quality & delivery | The test pyramid (incl. offline/sync + the exhaustively-tested safety layer), coverage/contract tests, quality gates (Biome, typecheck, pre-commit), the CI/CD pipeline, hosting/containers/migrations, observability, release/rollback, performance budgets, and security scanning. |

---

## 4. Build stages (in build order)

Stages are sequential: each assumes the prior ones shipped. Every stage doc has an objective, prerequisites, scope, concrete task checklists, and a per-stage Definition of Done.

| Stage | Objective | Depends on |
|---|---|---|
| [`stage-00-foundations.md`](./stage-00-foundations.md) | Stand up the whole skeleton (monorepo, 4 packages, server, both frontends) with nothing user-facing but everything wired — proven by a throwaway `device_pings` entity round-tripping offline → `/v1/sync/push` → Postgres → `/v1/sync/pull` → Dexie. CI green. | — |
| [`stage-01-auth-and-profile.md`](./stage-01-auth-and-profile.md) | The account spine: phone+name+password register / phone+password login, JWT + rotating refresh, OTP-ready Noop seam, URL-driven auth screens + guard, editable body-baseline profile, and app settings (theme/language/consent/export/delete). Web + Capacitor. | stage-00 |
| [`stage-02-intelligent-intake.md`](./stage-02-intelligent-intake.md) | The conditional, URL-driven, offline-first intake wizard (goal → body → health → meds → life → food → home); branches on conditions, fires the red-flag **safety checkpoint** UI, records consent, and projects answers into the normalized `UserHealthProfile` tables. | stage-01 |
| [`stage-03-libraries-and-asset-pipeline.md`](./stage-03-libraries-and-asset-pipeline.md) | The `exercise_library` + `food_library` catalogs (condition-aware: contraindications, allergens, nutrition) with admin CRUD + offline pre-pull, plus the full asset/prompt seam (`assets`, `AssetPrompt` JSON, `<PlaceholderAsset>`, `asset_generation_jobs`). The safety layer's catalog. | stage-00 (+ stage-02 catalogs) |
| [`stage-04-ai-plans-and-safety-layer.md`](./stage-04-ai-plans-and-safety-layer.md) | **The core engine:** server-side OpenAI generation of diet + exercise plans, the deterministic **safety layer** that validates/adjusts/rejects every output, multi-stage goals, and the "made for me" plan-reveal UI (offline-readable after first sync). | stage-02, stage-03 |
| [`stage-05-daily-loop-and-tracking.md`](./stage-05-daily-loop-and-tracking.md) | The 100%-offline daily loop: `#/today`, two-tap meal logging, one-tap workout start/finish, check-ins/water, streaks, local reminders/nudges, weekly recap — and the sync engine **hardened** under real write volume. | stage-04 |
| [`stage-06-progress-adaptation-and-stages.md`](./stage-06-progress-adaptation-and-stages.md) | Make the plan grow with the user: real client-rendered progress charts, a deterministic adaptation engine (breezing vs struggling), stage advancement (Foundation→Build→Sustain) + ease-off, life-change re-planning **through the same safety layer**, and win-back. | stage-05 (+ stage-04, stage-02) |
| [`stage-07-community-and-coaching.md`](./stage-07-community-and-coaching.md) | The optional, privacy-first community + friendly challenges, and the premium **human-coach escalation** (`coaches`/`coach_sessions`) — feature-flagged, network-required, the journey's "path to a human." | stage-05, stage-06 |
| [`stage-08-monetization-and-payments.md`](./stage-08-monetization-and-payments.md) | Freemium + Bangladesh-first payments: `subscriptions` (free/premium/premium_plus), bKash & Nagad behind a swappable `PaymentProvider`, the paywall, server-authoritative entitlement + cached mirror, signed webhooks/reconciliation. Paywalls gate breadth, never the safety floor. | stage-04 |
| [`stage-09-controller-admin.md`](./stage-09-controller-admin.md) | Assemble the Next.js static-export **admin controller** over the `/v1/admin/*` API: user mgmt, library + asset/prompt CRUD, the **safety-rules editor** (no-deploy edits), AI/prompt inspection, moderation, payments reconciliation, localized CMS, flags, analytics — every mutation audited. | stages 01–08 (consumes their admin endpoints) |
| [`stage-10-perf-pwa-packaging-release.md`](./stage-10-perf-pwa-packaging-release.md) | Production hardening + ship: enforce Core Web Vitals budgets, finalize the PWA, **wrap app-frontend with Capacitor/Ionic** (hardware Back ↔ URL state, push, deep links, secure storage), finalize observability, full security review + load/soak + DR, staged release with rollback → `v1.0.0`. | stages 05, 08, 09 |

---

## 5. Stage dependency graph

```
stage-00 (foundations)
   │
   ▼
stage-01 (auth & profile)
   │
   ▼
stage-02 (intake) ───────────────┐
   │                             │
   ▼                             │
stage-03 (libraries & assets)    │   stage-00
   │                             │       │
   └──────────┬──────────────────┘       │ (admin endpoints: flags/CMS)
              ▼                           │
        stage-04 (AI plans & SAFETY LAYER) ◀── consumes intake + libraries
              │
   ┌──────────┼───────────────────────────┐
   ▼          ▼                            ▼
stage-05   stage-08                     (safety rules editor →)
(daily     (monetization & payments)     stage-09
 loop &        │
 tracking)     │
   │           │
   ▼           │
stage-06       │
(progress &    │
 adaptation)   │
   │           │
   ▼           │
stage-07 ──────┘   community + coaching (feature-flagged; coach add-on gated by stage-08)
   │
   ▼
stage-09 (controller admin) ── assembles UI over endpoints shipped by stages 01–08
   │
   ▼
stage-10 (perf · PWA · Capacitor packaging · release → v1.0.0)
```

Reference specs (10–18) are **cross-cutting**: they are not in the build sequence but are read alongside every stage they constrain (each stage's header lists its "Reads with" set).

---

## 6. Cross-cutting conventions (quick reference)

### 6.1 URL conventions (app-frontend) — full spec in [`./13`](./13-url-routing-and-navigation.md)

Primary nav = **hash path**: `#/`, `#/intake`, `#/today`, `#/plan/diet`, `#/plan/exercise`, `#/track`, `#/progress`, `#/community`, `#/profile`, `#/settings`, `#/library/exercises`, `#/library/foods`, `#/paywall`.

Layered UI state = **query params on the hash** (history policy in the last column):

| Param | UI element | Example | History |
|---|---|---|---|
| `?step=` (+ `&section=`) | Wizard/step | `#/intake?step=health&section=conditions` | **PUSH** |
| `?modal=` (+ context, e.g. `&id=`) | Modal | `#/today?modal=logMeal&id=...` | **PUSH** |
| `?drawer=` | Drawer/sidebar | `#/today?drawer=menu` | **PUSH** |
| `?sheet=` | Bottom-sheet | `#/track?sheet=checkin` | **PUSH** |
| `?tab=` | Tabs | `#/progress?tab=weight` | **REPLACE** |
| `?filter=…&sort=…` | Filters/sort | `#/library/exercises?filter=...&sort=name` | **REPLACE** |
| `?panel=` (+ `&id=`) | Detail panel | `#/library/foods?panel=detail&id=...` | **PUSH** |

Rule of thumb: things the user expects **Back** to dismiss → PUSH; transient view tweaks → REPLACE. **Theme and locale are never in the URL** (persisted preferences). A single `useUrlState` hook is the backbone.

### 6.2 Domain entities pointer

The canonical Postgres tables (exact names), columns, enums, JSONB shapes, sync classes, and the full `/v1/*` API contract live in [`./11-data-model-and-api.md`](./11-data-model-and-api.md). Entity families: identity/auth (`users`, `sessions`, `phone_verifications`, `audit_log`) · profile/intake (`profiles`, `intake_sessions`, health/meds/allergen catalogs + `user_*` link tables, `consents`, etc.) · goals/plans (`goals`, `plans`, `plan_meals`, `plan_workouts`) · libraries (`exercise_library`, `food_library`) · AI/assets/safety (`ai_requests`, `assets`, `asset_generation_jobs`, `safety_rules`, `safety_evaluations`) · tracking/engagement (`meal_logs`, `workout_logs`, `checkins`, `water_logs`, `streaks`, `progress_snapshots`, `stage_advancements`, `reminders`, `notifications`) · monetization (`subscriptions`, `payments`) · community/coaching · platform (`feature_flags`, `app_content`, `device_sync`). **Zod schemas in `@ohonik/types` are the source of truth; Drizzle tables are aligned to them and a CI test guards drift.**

### 6.3 Design tokens pointer

All design tokens (Greens-7 ramp, neutral/accent/info/warning/danger ramps, semantic light/dark roles, gradients, brand-tinted glows, shadows, radius, glass/blur, spacing, z-index ladder, type scale, motion) and the full primitive component list (`Button`, `Card`, `OptionCard`, `Modal`, `BottomSheet`, `TabBar`, `StepHeader`, `SafetyBanner`, `AllergenPill`, `PlaceholderAsset`, `DeviceFrame`, …) live in [`./12-design-system-and-ui.md`](./12-design-system-and-ui.md) §16 (token quick-reference). Components use **role tokens only** (e.g. `--color-primary`), never raw ramp steps; `data-theme` flips light↔dark and `data-locale` swaps the Latin/Bangla font.

### 6.4 API conventions pointer

Base `https://api.ohonik.care` (dev `:8787`), path-versioned `/v1/*`, JSON bodies, bearer JWT auth, a single `ErrorEnvelope` + `ErrorCode` enum, cursor pagination, `Idempotency-Key` on money/AI/plan/sync POSTs, rate-limit headers on every response. Full contract: [`./11`](./11-data-model-and-api.md) §5. Sync wire contract (`SyncOp`, push/pull): [`./11`](./11-data-model-and-api.md) §13 + engine in [`./14`](./14-offline-first-and-sync.md).

---

## 7. Glossary

| Term | Meaning |
|---|---|
| **Safety layer** | The deterministic rules engine (plain, testable TypeScript over `safety_rules` rows — **not AI**) that validates/adjusts/rejects every AI-proposed plan before any user sees it. The product's most important feature. "AI proposes, the safety layer disposes." Spec: [`./15`](./15-ai-and-asset-pipeline.md). |
| **`safety_evaluations`** | The audit row persisted on **every** generation (even on pass), recording passed rules, violations, adjustments, outcome, and conservative/doctor-confirm flags. |
| **Conservative mode** | The stricter, extra-cautious plan-shaping path triggered for red-flag users; pairs with a calm "confirm with your doctor" banner and a shareable doctor summary. Never alarmist; calm teal `safety`/`info` styling, never `danger`. |
| **Red-flag conditions** | Pregnancy, CKD, heart disease, uncontrolled/severe diabetes, very high blood pressure, eating-disorder history, under-18 → conservative mode + doctor-confirm + shareable summary. |
| **HARD allergen exclusion** | Allergies are absolute exclusions the safety layer can never override (e.g. "no prawn, ever"). Stored in `user_allergies`; surfaced via `AllergenPill`. |
| **Outbox** | The client-side op-log: every offline write is appended as an idempotent op and later drained to `POST /v1/sync/push`. Spec: [`./14`](./14-offline-first-and-sync.md). |
| **Pull cursor** | The per-`(user, device)` watermark (`device_sync.pullCursor`) used by `GET /v1/sync/pull?since=` to fetch only server changes since the last sync. |
| **Conflict policy** | The fixed per-entity rule for sync conflicts: **LWW** (tracking logs), **server-authoritative** (plans/safety), **client-wins-unless-server-newer** (profile), **pull-only** (catalogs). |
| **Server-authoritative** | Entities the client only mirrors read-only and never mutates locally (plans, safety evaluations, subscriptions). The server always wins. |
| **Multi-stage goals** | A goal progresses through `foundation → build → sustain` stages (`goals.current_stage`, `plans.stage`); the adaptation engine advances or eases stages from real tracking data. |
| **`AssetPrompt`** | The precise prompt JSON persisted per `assets` row so all imagery/video can be batch-generated later; until then `<PlaceholderAsset>` renders a branded labelled stand-in. Spec: [`./15`](./15-ai-and-asset-pipeline.md). |
| **PlaceholderAsset** | The branded, labelled component shown for every not-yet-generated image/video (status `placeholder`/`generating`/`ready`), reserving aspect-ratio space to avoid layout shift. |
| **`AiProvider`** | The server-side adapter interface wrapping OpenAI (with a deterministic `mock` for tests/offline). The client never calls OpenAI; swapping providers touches one folder. |
| **`VerificationProvider`** | The OTP-ready seam (default `NoopVerificationProvider`, auto-passes) backed by `phone_verifications`; enabling SMS OTP later is a config + provider swap, no schema migration. |
| **`useUrlState`** | The app-frontend hook that reads/writes hash query params with a push-vs-replace policy — the backbone of URL-driven UI. Spec: [`./13`](./13-url-routing-and-navigation.md). |
| **Device frame** | On wide desktop screens, `app-frontend` renders inside a centered phone/tablet `DeviceFrame` (it's a mobile/tablet product); disabled inside the Capacitor native shell. |
| **PHI** | Protected health information — the `health_conditions`/`medications`/`allergens` family + `user_*` join tables + weight/measurements: scoped access, column-level encryption candidates, mandatory `audit_log` on read/export/delete. Spec: [`./16`](./16-auth-security-and-privacy.md). |
| **Controller** | The Next.js static-export admin app (`controller-frontend`), role-gated to `admin`/`superadmin`, operating the product over `/v1/admin/*`. |

---

## 8. Getting started

Build from the bottom up. Begin with **[`./stage-00-foundations.md`](./stage-00-foundations.md)** — it stands up the monorepo, the four packages, the server, both frontends, and proves the offline sync round-trip end to end. The one-line bring-up (from [`./10`](./10-architecture-and-repo.md) §13, target: clean machine, <10 min):

```bash
git clone … && cd ohonik-care
cp .env.example .env          # works as-is; OpenAI optional → mock provider
bun install                   # all workspaces
bun run infra:up              # docker-compose: postgres + minio
bun run db:migrate && bun run db:seed
bun run dev                   # turbo: server + app-frontend + controller in parallel
```

Open `http://localhost:5173` (app), `http://localhost:3001` (controller), `http://localhost:8787/health` (API). Then proceed stage by stage; consult the **reference specs** (§3) each stage cross-links as you go.

---

*This index is the entry point; the reference specs (10–18) and stage docs (00–10) carry the build-ready detail. When a fact appears in both layers, the reference doc is authoritative.*
