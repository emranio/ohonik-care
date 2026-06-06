# Stage 9 — Controller (Admin) Frontend

> **Purpose:** Build the **Next.js static-export, admin-only** controller app (RBAC `admin`/`superadmin`) that operates the whole product over the `/v1/admin/*` API already shipped by stages 1–8 — user management, library + asset/prompt CRUD, the **safety-rules editor** (the product's safety floor), AI prompt-template & `ai_requests` inspection, community moderation, subscriptions/payments reconciliation, the localized `app_content` CMS, `feature_flags`, and analytics dashboards — with every admin mutation **audited**.
>
> **Reads with:** [`./10-architecture-and-repo.md`](./10-architecture-and-repo.md) · [`./11-data-model-and-api.md`](./11-data-model-and-api.md) · [`./12-design-system-and-ui.md`](./12-design-system-and-ui.md) · [`./13-url-routing-and-navigation.md`](./13-url-routing-and-navigation.md) §13 · [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md) · [`./15-ai-and-asset-pipeline.md`](./15-ai-and-asset-pipeline.md) · [`./16-auth-security-and-privacy.md`](./16-auth-security-and-privacy.md) · [`./17-i18n-and-localization.md`](./17-i18n-and-localization.md) · [`./18-testing-quality-and-devops.md`](./18-testing-quality-and-devops.md)

---

## 1. Objective & why it matters

Every per-module admin **endpoint** already exists (added in its own stage — libraries/assets in [`./stage-03`](./stage-03-libraries-and-asset-pipeline.md), safety rules in [`./stage-04`](./stage-04-ai-plans-and-safety-layer.md), users/audit in [`./stage-01`](./stage-01-auth-and-profile.md), payments in [`./stage-08-monetization-and-payments.md`](./stage-08-monetization-and-payments.md), community in [`./stage-07-community-and-coaching.md`](./stage-07-community-and-coaching.md), flags/CMS in [`./stage-00-foundations.md`](./stage-00-foundations.md)). **This stage assembles the controller UI over them** into one coherent, role-gated operations console.

Why it matters (grounded in the user journey & product promise):

- **The safety layer is the product.** "AI proposes, the deterministic safety layer disposes." A non-engineer health expert (dietitian / physician advisor) must be able to **view, version, dry-run, and edit `safety_rules`** — minimum-calorie floors, sodium limits for hypertension, carb control for diabetes, HARD allergen exclusions, movement contraindications — *without a deploy*. The journey's safety checkpoints for Mr. Karim (heart) and Sadia (pregnancy) are only as good as the rules behind them, and those rules live here.
- **Bangla content is authored, not coded.** `food_library.name_bn`, `exercise_library` instructions, and `app_content` education snippets are domain content ([`./17` §8](./17-i18n-and-localization.md)). Ops staff curate them through the CMS so the en-now / bn-later promise is fulfilled by content workflows, not migrations.
- **Trust is auditable.** The journey promises users their health data is "private and used only to keep them safe." That promise is enforced by making **every admin PHI read and every admin mutation write an `audit_log` row** ([`./16` §9](./16-auth-security-and-privacy.md)), surfaced and queryable in the controller itself.
- **Assets ship later.** All imagery/video is placeholder-now; the controller is where an operator **triggers batch generation** from persisted `AssetPrompt` JSON ([`./15`](./15-ai-and-asset-pipeline.md)) and monitors jobs.

---

## 2. Prerequisites / depends-on

| Dependency | Source |
|---|---|
| Auth core, RBAC middleware (`requireAuth` + `requireRole('admin','superadmin')`), `audit_log`, `users` search/suspend, web cookie flow | [`./stage-01-auth-and-profile.md`](./stage-01-auth-and-profile.md), [`./16` §5/§9](./16-auth-security-and-privacy.md) |
| `feature_flags`, `app_content`, controller scaffold (`next.config.mjs` `output:'export'`), `@ohonik/i18n` `controller` namespace | [`./stage-00-foundations.md`](./stage-00-foundations.md) |
| Library + asset/prompt CRUD endpoints + scaffold screens | [`./stage-03-libraries-and-asset-pipeline.md`](./stage-03-libraries-and-asset-pipeline.md) |
| `safety_rules` CRUD + `/safety-rules/test` dry-run + `safety_evaluations` | [`./stage-04-ai-plans-and-safety-layer.md`](./stage-04-ai-plans-and-safety-layer.md) |
| `ai_requests` inspection surface + AI prompt-template versioning | [`./stage-04`](./stage-04-ai-plans-and-safety-layer.md), [`./15`](./15-ai-and-asset-pipeline.md) |
| Tracking/progress data feeding ops metrics (sync-health panel) | [`./stage-05-daily-loop-and-tracking.md`](./stage-05-daily-loop-and-tracking.md), [`./stage-06-progress-adaptation-and-stages.md`](./stage-06-progress-adaptation-and-stages.md) |
| Community posts/reports moderation endpoints | [`./stage-07-community-and-coaching.md`](./stage-07-community-and-coaching.md) |
| Subscriptions/payments admin + reconciliation endpoints | [`./stage-08-monetization-and-payments.md`](./stage-08-monetization-and-payments.md) |
| Design-system primitives (`Button`, `Card`, `Modal`, `Drawer`, `Tabs`, `Input`, `Select`, `Switch`, `Badge`, `Chip`, `StatCard`, `Skeleton`, `EmptyState`, `ErrorState`, `Toast`, `SafetyBanner`, `PlaceholderAsset`) | [`./12` §11](./12-design-system-and-ui.md) |
| Typed client + types (`@ohonik/api-client`, `@ohonik/types`) | [`./10` §8](./10-architecture-and-repo.md) |

---

## 3. Scope

### In scope
- The **admin shell**: static-export Next.js App Router app, login gate (cookie web flow), persistent left nav + glass top bar, role-gated route tree, theme/locale boot, error/empty/loading states, `Toast` feedback.
- **Module UIs** over existing `/v1/admin/*` endpoints:
  1. **Users** — search/list, detail (audited PHI read), suspend/unsuspend, data-export & erasure handling (superadmin approval).
  2. **Content (libraries)** — `exercise_library`/`food_library` CRUD elevated from the stage-03 scaffold into a full editor, incl. **`AssetPrompt` JSON editor** and **trigger `asset_generation_jobs`** + job monitor.
  3. **Safety rules** — view/edit/version `safety_rules` with a mandatory **dry-run before activate** workflow; inspect `safety_evaluations`.
  4. **AI** — prompt-template version registry (read + activate) and **`ai_requests` inspection** (input hash, raw output, tokens, latency, status).
  5. **Catalogs** — `health_conditions`, `medications`, `allergens` CRUD (the codes the safety engine reasons over).
  6. **CMS** — `app_content` localized (en/bn) editor + draft → publish.
  7. **Community moderation** — reports queue, post hide/remove.
  8. **Monetization** — subscriptions + payments overview & reconciliation.
  9. **Feature flags** — toggle + rollout editor.
  10. **Analytics / dashboards** — signups, retention, AI cost, **sync-health panel**, safety-outcome distribution.
  11. **Audit** — query `audit_log` (filter by actor/action/subject/date).
- **Admin-action audit UX**: confirm-and-reason dialogs for sensitive mutations; the controller never bypasses the server audit.
- i18n (`controller` namespace, en now / bn scaffolded), light+dark, accessibility, tests, DoD.

### Out of scope (explicitly)
- **Adding/altering the `/v1/admin/*` endpoints** themselves — owned by their stages ([`./11` §21](./11-data-model-and-api.md)). This stage only *consumes* them; any gap is filed back to the owning stage, not patched here.
- **Offline support** — the controller is desktop-only, network-required, **no offline / no Dexie / no Service Worker** ([`./10` §2](./10-architecture-and-repo.md), [`./14`](./14-offline-first-and-sync.md) §"controller is excluded").
- **Hash routing / `useUrlState`** — that is the *app-frontend* contract. The controller uses standard Next path routing ([`./13` §13](./13-url-routing-and-navigation.md)).
- **Capacitor packaging** — controller is browser-only; no native wrapper.
- **Coach surface** — coaches use an in-app surface (stage-07), never the controller ([`./16` §5.3](./16-auth-security-and-privacy.md)).
- **Editing the deterministic rule *engine* code** — admins edit `safety_rules` rows/params; rule *implementations* keyed by `code` are server code ([`./stage-04`](./stage-04-ai-plans-and-safety-layer.md)).

---

## 4. Deliverables

- [ ] **Admin shell** in `controller-frontend/`: `app/layout.tsx`, login gate, `AdminShell` (left nav + top bar), route group `(admin)/`, no-flash theme/locale boot, `QueryClientProvider`, `ToastProvider`, error boundary, 403/404 pages.
- [ ] **RBAC enforcement** on the client (UX gate) backed by **server enforcement** (truth): every data call is `requireRole('admin','superadmin')`; non-admin token → empty unusable shell.
- [ ] **11 module screens** (§9) assembled over existing endpoints, each with list (table + filters/sort) + detail/edit + audited mutations.
- [ ] **Safety-rules editor** with versioned edit + mandatory `/v1/admin/safety-rules/test` dry-run gate before `active=true`.
- [ ] **`AssetPrompt` JSON editor** + **"Generate assets"** batch trigger + **job monitor** (poll `/v1/admin/assets/jobs`).
- [ ] **CMS** localized (en/bn) draft→publish editor for `app_content`.
- [ ] **Analytics dashboards** incl. the **sync-health panel** (consumes `GET /v1/admin/metrics`).
- [ ] **Audit log viewer** (`GET /v1/admin/audit`).
- [ ] **Shared `@ohonik/api-client`** `admin.*` methods complete (most exist from prior stages; this stage fills `admin.ai.*`, `admin.community.*`, `admin.payments.*`, `admin.audit.*`, `admin.metrics.*`).
- [ ] **`@ohonik/types`** request/response schemas for any admin endpoint not yet typed (flag additions; none should be *new* endpoints).
- [ ] i18n: `controller` namespace keys (en complete, bn scaffolded → fallback to en).
- [ ] Static-export host config (`trailingSlash`, SPA fallback) + a `bun run --cwd controller-frontend build` producing `out/`.
- [ ] Tests: component (vitest + Testing Library), route-level Playwright against the exported `out/`, axe a11y, visual regression (light/dark × en/bn).

---

## 5. Workstreams

### 5.1 Shared packages

**`@ohonik/types`** (Zod = source of truth; only *fill gaps*, do not invent new endpoints)
- [ ] Confirm/define request+response schemas referenced by admin screens: `SafetyRuleRequest`, `SafetyRule`, `SafetyRuleTestRequest`/`Response`, `AssetGenerateRequest`, `AssetGenerationJob`, `ExerciseLibraryRequest`, `FoodLibraryRequest`, `AppContentRequest`/`AppContent`, `FeatureFlag`/`RolloutRule`, `AdminUserListItem`, `AdminUserDetail` (PHI-bearing), `AuditLogEntry`, `AdminMetrics`.
- [ ] **New (flagged additions)** needed for §9 modules whose response shape wasn't fully typed before: `AiRequestSummary`/`AiRequestDetail`, `PromptTemplate` (version registry), `CommunityReport`, `AdminSubscription`, `AdminPayment`, `PaymentReconcileRequest`. Name them consistently; align Drizzle in the owning stage if a column is missing (do not silently add columns here).
- [ ] `AdminMetrics` shape (Zod) — see §13 for the metric set.

**`@ohonik/api-client`** (one typed client for both frontends)
- [ ] Verify existing `admin.users.*`, `admin.safetyRules.*`, `admin.library.*`, `admin.assets.*`, `admin.catalogs.*`, `admin.content.*`, `admin.featureFlags.*` from prior stages.
- [ ] Add `admin.ai.requests.{list,get}`, `admin.ai.promptTemplates.{list,activate}`, `admin.community.reports.{list,resolve}`, `admin.community.posts.{hide,remove}`, `admin.payments.{listSubscriptions,listPayments,reconcile}`, `admin.audit.list`, `admin.metrics.get`.
- [ ] Client is **web cookie transport** (`webTransport`, `X-Client-Platform: web`, double-submit CSRF) — controller never uses the native bearer path ([`./16` §4](./16-auth-security-and-privacy.md)). `X-Platform: web`, `X-App-Version` headers set.
- [ ] Shared 401→refresh→retry interceptor reused; on hard 401/403 the controller routes to `/login`.

**`@ohonik/design-system`** (framework-agnostic; works in Next)
- [ ] No new primitives required. Add (if missing) a generic **`DataTable`** composite *in `controller-frontend`* (NOT the design-system — it carries admin domain logic; mirrors the §11.6 rule that domain composites live in the app, not the package). It is built FROM `Card`/`Badge`/`Chip`/`Skeleton`/`Button`/`Menu`.
- [ ] Confirm `Badge` tone-mapping covers admin statuses: plan `draft|active|archived`, asset `placeholder|generating|ready`, content `draft|published|archived`, user `active|suspended|deleted`, payment `pending|succeeded|failed|refunded`, job `queued|running|done|failed`.

**`@ohonik/i18n`**
- [ ] Add `controller` namespace keys (the only namespace app-frontend never loads — [`./17` §4](./17-i18n-and-localization.md)). en complete; bn keys present (value = en or `__UNTRANSLATED__`-prefixed) → runtime falls back to en (§12 below).

### 5.2 Server (Bun + Hono + Drizzle)

> **No new admin endpoints are created in this stage.** The server work is limited to *plumbing the UI needs into existing routes* and guaranteeing audit coverage.

- [ ] **Audit completeness pass:** verify every `/v1/admin/*` *write* emits an `audit_log` row with the right `auditAction` (`admin.safety_rule.update`, `admin.content.update`, `admin.user.suspend`, `admin.asset.generate`, …) and **no raw PHI in `meta`** ([`./11` §2.4](./11-data-model-and-api.md), [`./16` §9](./16-auth-security-and-privacy.md)). Add a `meta.reason` field wherever the UI captures an operator reason (suspend, erasure approval, safety-rule change).
- [ ] **`GET /v1/admin/users/:id` PHI read** writes a `phi.read` audit row with `targetUserId` (already specified [`./11` §21](./11-data-model-and-api.md)); add an integration test asserting the row exists.
- [ ] **`GET /v1/admin/metrics`**: ensure it returns the §13 metric set (signups, retention cohorts, AI cost/tokens, safety-outcome distribution, sync-health gauges, payment reconciliation deltas). If a metric is missing, extend the metrics aggregator (read-only, cached) — flagged as an additive change to the stage that owns it.
- [ ] **CSP for controller origin** (`admin.ohonik.care`): `connect-src 'self' https://api.ohonik.care`; static host security headers ([`./16` §7.4](./16-auth-security-and-privacy.md)). No inline scripts; Next emits hashed bundles.
- [ ] **CORS allow-list** already includes the controller origin ([`./16` §7.2](./16-auth-security-and-privacy.md)); confirm `credentials: true` for the cookie flow.
- [ ] **Immediate-kill denylist** (§3.4 of [`./16`](./16-auth-security-and-privacy.md)) is **required before controller launch** — admin suspension and role changes revoke sessions instantly.

### 5.3 controller-frontend (Next.js App Router, `output:'export'`, admin, desktop)

**App shell & boot**
- [ ] `next.config.mjs`: `output: 'export'`, `trailingSlash: true` (so each folder gets `index.html` for deep-refresh on a static host), `images: { unoptimized: true }` (no Next image server in static export), `reactStrictMode: true`.
- [ ] `app/layout.tsx`: html lang from cookie locale; **no-flash boot** inline script reads `oc_theme`/`oc_locale` cookies and sets `data-theme`/`data-locale` before first paint ([`./12` §13](./12-design-system-and-ui.md)); imports `app/globals.css` (design-system Tailwind v4 preset import — [`./12` §10](./12-design-system-and-ui.md)).
- [ ] `app/providers.tsx`: `QueryClientProvider` (@tanstack/react-query — server cache; **no Dexie**), i18n provider (`@ohonik/i18n`, preload `common`/`errors`/`controller`), `ToastProvider`, theme/locale context.
- [ ] **Login gate** `app/login/page.tsx`: phone+password form (`PhoneInput`+`PasswordInput`), calls `api.auth.login`, on success cookies are set server-side → redirect to `next` or `/`. **Static export caveat:** auth state is hydrated client-side from `GET /v1/auth/me`; a non-admin (`role !== admin|superadmin`) gets routed to a "not authorized" view and every data call 403s → empty shell ([`./16` §5.3](./16-auth-security-and-privacy.md)).
- [ ] `AdminShell` component: glass `TopBar` (env badge, locale switch, theme switch, admin avatar/menu→logout) + persistent left nav (lucide icons, active item from `usePathname`), content max-width container, higher admin density ([`./12` §12](./12-design-system-and-ui.md)).
- [ ] Route guard hook `useRequireAdmin()`: gates the `(admin)` group; while `me` loads → `Skeleton`; non-admin → `/login?next=`; offline/error → `ErrorState` with retry (no offline cache — controller requires network).
- [ ] `app/not-found.tsx`, an in-shell `403` view, global `error.tsx` boundary.

**DataTable & forms toolkit (controller-local composites)**
- [ ] `components/DataTable.tsx`: columns config, server-driven cursor pagination ([`./11` §5.4](./11-data-model-and-api.md)), sortable headers (`?sort=`/`?sort=-field`), row actions `Menu`, loading `Skeleton` rows, `EmptyState`, `ErrorState`. **Filters/sort serialize to real query params and REPLACE** ([`./13` §13](./13-url-routing-and-navigation.md)).
- [ ] `components/AdminForm` helpers: `FormField` wrappers, optimistic-off mutations (admin writes confirm then refetch), `react-query` `useMutation` with `Toast` success/error + `audit` confirm dialogs.
- [ ] `components/ConfirmReasonDialog.tsx`: a `Modal` capturing an operator **reason** for sensitive mutations (suspend, erasure approval, safety-rule activate/deactivate) → passed to the API as `meta.reason`.

**Module screens** — assembled over existing endpoints; details in §9. Each: list (`DataTable`), detail/edit, audited mutation, `controller`-namespace strings, light/dark, axe-clean.

**Static export host config**
- [ ] SPA-style fallback: with `trailingSlash:true` each route exports `route/index.html`; the static host (nginx/CF Pages) serves the folder's `index.html` and falls back to `/404.html`. Document host rules in [`./18` §"static hosting"](./18-testing-quality-and-devops.md).

### 5.4 app-frontend

- [ ] **None.** This stage does not touch the app-frontend. (Cross-reference only: rules edited here change the *next* plan generation the app receives via the safety path — [`./stage-04`](./stage-04-ai-plans-and-safety-layer.md).)

---

## 6. Data model additions / changes

This stage is **UI over existing schema** — it adds **no new tables**. It *reads/writes* these canonical tables via the admin API ([`./11`](./11-data-model-and-api.md)):

| Table | Controller use | Sync class |
|---|---|---|
| `users` | search, detail (PHI 🔒), suspend (`status`) | identity (never synced) |
| `audit_log` | viewer + every admin write target | append-only |
| `safety_rules` | editor (CRUD, `active`, `priority`, `params`) | never synced (server-only) |
| `safety_evaluations` | inspect plan outcomes | server-authoritative |
| `exercise_library` / `food_library` | CRUD + `name_bn`/instructions | pull-only catalog |
| `health_conditions` / `medications` / `allergens` | catalog CRUD (codes the engine uses) | pull-only catalog |
| `assets` | `AssetPrompt` editor, status, preview | server-authoritative |
| `asset_generation_jobs` | batch trigger + monitor | server-side |
| `ai_requests` | inspection (input hash, raw, tokens, latency) | never synced (raw) |
| `app_content` | localized CMS, draft→publish | pull-only catalog |
| `feature_flags` | toggle + `rollout` editor | never synced |
| `communities` / `posts` / `challenges` | moderation (hide/remove) | (later) |
| `subscriptions` / `payments` | overview + reconciliation | server-authoritative |

**Additive columns (flagged, defer to owning stage if missing):**
- [ ] `app_content` — confirm `version` + `status(draft|published|archived)` + `published_at` exist (they do, [`./11` §2.5](./11-data-model-and-api.md)); CMS uses them directly.
- [ ] If AI **prompt-template versioning** isn't already a row-backed concept (currently `PROMPT_VERSION` env + `ai_requests.prompt_version`), the registry view is **read-only over `ai_requests.prompt_version` distinct values + the active env version**. A dedicated `prompt_templates` table is **out of scope** here — flag it to [`./stage-04`](./stage-04-ai-plans-and-safety-layer.md)/[`./15`](./15-ai-and-asset-pipeline.md) if write/activate is required.

> 🔒 No PHI is duplicated client-side. The controller has **no Dexie mirror**; all reads are live API calls and PHI is held only transiently in memory for the active admin view, never persisted ([`./16` §10.2](./16-auth-security-and-privacy.md), [`./14`](./14-offline-first-and-sync.md) controller exclusion).

---

## 7. API endpoints consumed

All under `/v1/admin/*`, role `admin` (some `superadmin`), web cookie auth + CSRF, every write → `audit_log`. **Defined in [`./11` §21](./11-data-model-and-api.md); this stage does not add new ones.** Consolidated for the build:

| Method | Path | Role | Req → Res | Used by screen |
|---|---|---|---|---|
| GET | `/v1/admin/users` | admin | `?q=&status=&sort=&limit=&cursor=` → `{ items: AdminUserListItem[], page }` | Users list |
| GET | `/v1/admin/users/:id` | admin | → `AdminUserDetail` (🔒 PHI; **writes `phi.read` audit** w/ `targetUserId`) | User detail |
| POST | `/v1/admin/users/:id/suspend` | admin | `{ suspend: boolean, reason }` → `200 { id, status }` | Suspend/unsuspend |
| GET | `/v1/admin/safety-rules` | admin | `?active=&ruleType=&sort=priority` → `{ items: SafetyRule[], page }` | Safety-rules list |
| POST | `/v1/admin/safety-rules` | admin | `SafetyRuleRequest { code, conditionScope, ruleType, params, severity, active, priority }` → `201 SafetyRule` | New rule |
| PATCH | `/v1/admin/safety-rules/:id` | admin | partial `SafetyRuleRequest` → `200 SafetyRule` (`updated_at` bumped) | Edit rule |
| DELETE | `/v1/admin/safety-rules/:id` | admin | → `200 { id, active:false }` (soft via `active=false`) | Retire rule |
| POST | `/v1/admin/safety-rules/test` | admin | `{ rule, samplePlan }` → `200 { violations: Violation[], adjustments: Adjustment[] }` | **Dry-run gate** |
| GET/POST/PATCH/DELETE | `/v1/admin/library/exercises` `/:id` | admin | `ExerciseLibraryRequest` → item | Exercises CRUD |
| GET/POST/PATCH/DELETE | `/v1/admin/library/foods` `/:id` | admin | `FoodLibraryRequest` → item | Foods CRUD |
| GET/POST/PATCH/DELETE | `/v1/admin/catalogs/conditions` `/:code` | admin | condition catalog | Catalogs |
| (same) | `/v1/admin/catalogs/medications` · `/allergens` | admin | catalog | Catalogs |
| GET/POST/PATCH | `/v1/admin/content` `/:id` | admin | `AppContentRequest { slug, type, titleEn, titleBn, bodyEn, bodyBn, status }` → `AppContent` | CMS |
| POST | `/v1/admin/content/:id/publish` | admin | → `200 AppContent { status:'published', publishedAt }` | CMS publish |
| GET/PATCH | `/v1/admin/feature-flags` `/:key` | admin | `{ enabled, rollout: RolloutRule }` → `FeatureFlag` | Flags |
| POST | `/v1/admin/assets/generate` | admin | `AssetGenerateRequest { entityType, entityIds?, filter?, batchId? }` → `202 { batchId, queued }` | Asset batch |
| GET | `/v1/admin/assets/jobs` | admin | `?status=&batchId=&limit=&cursor=` → `{ items: AssetGenerationJob[], page }` | Job monitor |
| GET | `/v1/admin/metrics` | admin | `?range=` → `AdminMetrics` (§13) | Dashboards |
| GET | `/v1/admin/audit` | admin | `?actorId=&action=&subjectId=&from=&to=&limit=&cursor=` → `{ items: AuditLogEntry[], page }` | Audit viewer |

**Consumed but owned by sibling stages (confirm signatures, do not redefine):**

| Method | Path | Role | Screen |
|---|---|---|---|
| GET | `/v1/admin/ai/requests` `/:id` | admin | AI inspection (`AiRequestSummary`/`Detail`: input hash, raw output, tokens, latency, status) |
| GET/POST | `/v1/admin/ai/prompt-templates` `/:id/activate` | admin | Prompt-template registry (read; activate may be read-only — see §6) |
| GET | `/v1/admin/community/reports` | admin | Moderation queue (`CommunityReport[]`) |
| POST | `/v1/admin/community/posts/:id/hide` · `/remove` | admin | Moderation actions |
| GET | `/v1/admin/subscriptions` | admin | Subscriptions overview |
| GET | `/v1/admin/payments` | admin | Payments overview |
| POST | `/v1/admin/payments/:id/reconcile` | admin | Reconcile a gateway txn (bKash/Nagad/card) |
| POST | `/v1/admin/users/:id/export` · `/erase` | superadmin | Data-export / erasure approval workflow ([`./16` §10.3](./16-auth-security-and-privacy.md)) |

> Where a "consumed but owned" endpoint does not yet exist, **file it to the owning stage** (community→07, payments→08, AI→04/15, export/erasure→16/01). This stage builds the UI against the agreed signature and stubs with `MockProvider`-style fixtures until the route lands ([`./18` §4.3](./18-testing-quality-and-devops.md)). Errors follow the [`./11` §5.2](./11-data-model-and-api.md) envelope (`forbidden` 403, `not_found` 404, `validation_error` 400, `conflict` 409, `safety_blocked` 422).

---

## 8. AuthZ & audit (the controller's security contract)

- **Server is truth.** The static bundle cannot enforce auth at build time; gating is at the API — every `/v1/admin/*` route is `requireAuth + requireRole('admin','superadmin')` ([`./16` §5.3](./16-auth-security-and-privacy.md)). A non-admin who loads the bundle sees an empty shell because every data call 403s.
- **`superadmin`-only surfaces:** role assignment, **data-export approval**, **erasure approval**, and any secrets-touching op (§9.1). The controller hides these from `admin` and the server double-checks.
- **Every mutation is audited** server-side with the correct `auditAction`; the controller adds operator `reason` via `ConfirmReasonDialog` where applicable. The Audit viewer (§9.11) is the human-facing surface of this trail.
- **PHI minimization in UI:** the user-detail screen shows decrypted PHI only on the active view, fetched per request (audited), never cached; copy reminds the operator the access is logged.
- **CSRF/CSP/headers** per [`./16` §7](./16-auth-security-and-privacy.md); cookie web flow only.

---

## 9. URL routes & UI states (controller path routing — [`./13` §13](./13-url-routing-and-navigation.md))

Standard Next path routing (NOT hash, NOT `useUrlState`). List filters/sort use **real query params and REPLACE**; modals/drawers may be local component state (no Capacitor Back to satisfy), though linkable filters are encouraged for shareable admin views.

| Path | Screen | Role | Query params (REPLACE) |
|---|---|---|---|
| `/login` | Admin login | public | `?next=` |
| `/` | **Dashboard** — KPI `StatCard`s, sync-health panel, safety-outcome chart | admin | `?range=7d\|30d\|90d` |
| `/users` | User search/list | admin | `?q=&status=&sort=&cursor=` |
| `/users/[id]` | User detail (🔒 audited), suspend, export/erase actions | admin / superadmin | `?tab=overview\|health\|plans\|payments\|sessions` |
| `/safety-rules` | Safety-rules list (the most important surface) | admin | `?active=&ruleType=&sort=priority` |
| `/safety-rules/[id]` | Rule editor + **dry-run** + version history | admin | `?mode=view\|edit` |
| `/safety-rules/new` | Create rule (dry-run required before activate) | admin | — |
| `/safety-evaluations` | Browse `safety_evaluations` (outcomes/violations) | admin | `?outcome=&from=&to=&cursor=` |
| `/libraries/exercises` · `/libraries/foods` | Library CRUD + asset panel | admin | `?q=&difficulty=&active=&sort=&cursor=` |
| `/libraries/exercises/[id]` | Exercise editor + `AssetPrompt` JSON editor + "Generate asset" | admin | — |
| `/catalogs/conditions` · `/medications` · `/allergens` | Catalog CRUD | admin | `?q=&active=&cursor=` |
| `/assets` | Asset/prompt + generation-job management | admin | `?status=&entityType=&batchId=&cursor=` |
| `/assets/jobs` | Job monitor (poll) | admin | `?status=&batchId=&cursor=` |
| `/ai/requests` | `ai_requests` inspection | admin | `?status=&model=&from=&to=&cursor=` |
| `/ai/requests/[id]` | Request detail (input hash, raw output, tokens, latency) | admin | — |
| `/ai/prompts` | Prompt-template version registry | admin | — |
| `/content` | Localized CMS list | admin | `?type=&status=&q=&cursor=` |
| `/content/[id]` | CMS editor (en/bn) + draft→publish | admin | `?lang=en\|bn` |
| `/community/reports` | Moderation queue | admin | `?status=&cursor=` |
| `/community/posts/[id]` | Post detail + hide/remove | admin | — |
| `/payments` | Subscriptions + payments overview | admin | `?provider=&status=&from=&to=&cursor=` |
| `/payments/[id]` | Payment detail + reconcile | admin | — |
| `/feature-flags` | Flags + rollout | admin | `?q=` |
| `/audit` | `audit_log` viewer | admin | `?actorId=&action=&subjectId=&from=&to=&cursor=` |
| `/settings` | Admin theme/locale (persisted to cookie, NOT URL) | admin | — |

Notes:
- **9.1 superadmin-gated rows:** the `export`/`erase` actions on `/users/[id]` and the `activate` on `/ai/prompts` are visible only to `superadmin`; server double-checks.
- **9.2 Static-export deep-refresh:** with `trailingSlash:true`, `/safety-rules/[id]` exports `safety-rules/[id]/index.html`; dynamic `[id]` routes are client-rendered (CSR) since there's no SSG list — set `dynamicParams` + a client shell that reads `params`/`searchParams` and fetches.
- **9.3 Theme/locale never in URL** ([`./12` §13](./12-design-system-and-ui.md), [`./17`](./17-i18n-and-localization.md)) — persisted to `localStorage` + cookie mirror for first-paint.

---

## 10. Offline behavior

**The controller is online-only.** ([`./10` §2](./10-architecture-and-repo.md), [`./14`](./14-offline-first-and-sync.md) "controller excluded".)

- [ ] **No Dexie, no outbox, no Service Worker, no PWA manifest.** All reads/writes are live `@ohonik/api-client` calls.
- [ ] When offline/unreachable: react-query surfaces an `ErrorState` ("Can't reach the server — check your connection") with retry; **no stale-cache pretense** — admin actions must hit the authoritative server.
- [ ] **The controller is the source of pull-able changes for the app.** Admin edits to pull-only catalogs (`exercise_library`, `food_library`, `app_content`, `health_conditions`/`medications`/`allergens`) and to `safety_rules`/`assets` become deltas the **app-frontend** picks up via `GET /v1/sync/pull?since=cursor` ([`./14`](./14-offline-first-and-sync.md)). This is the documented sync **touchpoint**: a controller write bumps `updated_at`/`version` → next app pull applies it. (Covered by the E2E "Pull catch-up" test in [`./18` §7.2](./18-testing-quality-and-devops.md): mutate via controller → app pulls delta.)
- [ ] **No client-side caching of PHI** — consistent with §6/§8.

---

## 11. AI / asset involvement

- **Asset generation is server-only, admin-triggered** ([`./15`](./15-ai-and-asset-pipeline.md), locked decisions #6/#10). The controller is the **only** UI that triggers it.
  - [ ] `/libraries/[entity]/[id]` and `/assets`: edit the persisted **`AssetPrompt` JSON** (the canonical prompt contract from [`./15`](./15-ai-and-asset-pipeline.md)) with a JSON editor (schema-validated against the `AssetPrompt` Zod schema, with a form view for common fields: `subject`, `style`, `aspect`, `palette`, `negative`).
  - [ ] **"Generate assets"** → `POST /v1/admin/assets/generate` (`{ entityType, entityIds? | filter?, batchId? }`) → `202 { batchId, queued }`. Reads the persisted prompt; **never returns bytes synchronously**.
  - [ ] **Job monitor** `/assets/jobs`: poll `GET /v1/admin/assets/jobs` (react-query `refetchInterval` while jobs `queued|running`); show `Badge` status; preview flips `placeholder → generating → ready` via `<PlaceholderAsset>` ([`./12` §11.5](./12-design-system-and-ui.md)).
- **`ai_requests` inspection** `/ai/requests`: read-only operator visibility into plan-generation calls — input **hash** (not raw PHI prompt), raw model output, tokens, latency, status, `prompt_version`. Supports the [`./15`](./15-ai-and-asset-pipeline.md) cost-control story (AI cost surfaced on the dashboard).
- **Prompt-template registry** `/ai/prompts`: list versions (from `ai_requests.prompt_version` distinct + active env `PROMPT_VERSION`); activation is `superadmin` and may be read-only pending a `prompt_templates` table (flagged §6).
- **The client never calls OpenAI.** Generation is enqueued server-side; the controller only triggers + monitors ([`./10` §1](./10-architecture-and-repo.md)).

---

## 12. i18n keys / namespaces

- **Namespace:** `controller` — the only namespace **app-frontend never loads**; the controller preloads `common` + `errors` + `controller` and lazy-loads user-app namespaces only if it ever renders shared copy ([`./17` §4](./17-i18n-and-localization.md)).
- **Ship English now; scaffold Bangla** — every `controller` key exists in `bn/controller.json` (value = en or `__UNTRANSLATED__`-prefixed) and falls back to en at runtime ([`./17` §5/§13](./17-i18n-and-localization.md)).
- **Key naming** (`<area>.<thing>.<role>`, lowercase dot-paths, namespace implicit):

```jsonc
// packages/i18n/src/resources/en/controller.json (excerpt)
{
  "nav.dashboard": "Dashboard",
  "nav.users": "Users",
  "nav.safety_rules": "Safety rules",
  "nav.libraries": "Libraries",
  "nav.catalogs": "Catalogs",
  "nav.assets": "Assets",
  "nav.ai": "AI",
  "nav.content": "Content",
  "nav.community": "Community",
  "nav.payments": "Payments",
  "nav.feature_flags": "Feature flags",
  "nav.audit": "Audit log",

  "users.search.placeholder": "Search by phone or name",
  "users.suspend.confirm.title": "Suspend this account?",
  "users.suspend.reason.label": "Reason (audited)",
  "users.phi.notice": "Viewing health data — this access is logged.",

  "safety.rule.dry_run.cta": "Dry-run before activating",
  "safety.rule.dry_run.required": "You must run a dry-run before activating a rule.",
  "safety.rule.activate.confirm": "Activating affects every new plan. Continue?",
  "safety.rule.severity.block": "Block",
  "safety.rule.severity.red_flag": "Red flag",

  "assets.prompt.editor.title": "Asset prompt (JSON)",
  "assets.generate.cta": "Generate assets",
  "assets.generate.queued": "{count, plural, one {# asset queued} other {# assets queued}}",
  "assets.job.status.running": "Generating…",

  "content.publish.cta": "Publish",
  "content.lang.bn.missing": "No Bangla yet — falls back to English",

  "flags.rollout.percentage": "Rollout %",
  "audit.filter.action": "Action",
  "table.empty": "Nothing here yet.",
  "table.error": "Couldn't load — retry.",
  "common.offline": "Can't reach the server. Check your connection."
}
```

- [ ] **Admins author bn *content*** (`food_library.name_bn`, `app_content.bodyBn`) in the CMS/library forms — that's server data, distinct from the `controller` UI-chrome bundle ([`./17` §8](./17-i18n-and-localization.md)).
- [ ] No hard-coded user-facing strings in controller components; all via `t('controller:...')`.

---

## 13. Analytics / telemetry events

Two streams (mirrors [`./stage-05` §12](./stage-05-daily-loop-and-tracking.md), [`./18` §observability](./18-testing-quality-and-devops.md)). **No PHI values, ever** — counts/booleans/enums only ([`./16` §9](./16-auth-security-and-privacy.md)).

**(A) Admin product analytics** (controller → analytics endpoint; event = `area.action`, snake_case props):

| Event | Props |
|---|---|
| `admin.login` | `{ role }` |
| `admin.user.viewed` | `{ phiAccessed: true }` (audited server-side too) |
| `admin.user.suspended` | `{ suspend, hasReason }` |
| `admin.safety_rule.dry_run` | `{ ruleType, violations, adjustments }` |
| `admin.safety_rule.saved` | `{ ruleType, active, severity }` |
| `admin.assets.generate` | `{ entityType, queued, viaFilter }` |
| `admin.content.published` | `{ type, hasBn }` |
| `admin.flag.toggled` | `{ key, enabled, hasRollout }` |
| `admin.payment.reconciled` | `{ provider, status }` |
| `admin.community.moderated` | `{ action }` (hide/remove/dismiss) |
| `admin.export.requested` / `admin.erasure.approved` | `{}` (superadmin) |

**(B) Dashboard metrics consumed from `GET /v1/admin/metrics`** (`AdminMetrics` Zod shape):

| Metric group | Fields |
|---|---|
| Growth | `signups{range}`, `activeUsers{dau,wau,mau}`, `retentionCohorts` |
| AI cost | `ai.requests`, `ai.tokens`, `ai.cost_bdt`, `ai.avg_latency_ms`, `ai.error_rate` |
| Safety | `safety.outcomeDistribution{pass,pass_adjusted,regenerate,fallback,blocked}`, `safety.redFlagRate`, `safety.doctorConfirmRate` |
| Sync-health (panel) | `sync.outbox_depth`, `sync.push_latency_ms`, `sync.op_result{applied,duplicate,conflict,rejected}`, `sync.conflicts_per_day{entity}`, `sync.cursor_lag`, `sync.poison_ops` |
| Monetization | `subs{free,premium,premium_plus}`, `payments{succeeded,failed,refunded}`, `reconciliation.delta` |

> The **sync-health panel** (§5.3 of [`./stage-05`](./stage-05-daily-loop-and-tracking.md)) lives on `/` (and is linkable). Server emits these via pino + the metrics aggregator; the controller only **renders** them with real-data charts (Recharts/visx, lazy-loaded — [`./12` §14](./12-design-system-and-ui.md)). Charts are client-rendered from real data, **not AI assets** (locked decision #10).

---

## 14. Acceptance criteria / Definition of Done

- [ ] `bun run --cwd controller-frontend build` produces a **100% static `out/`** (`output:'export'`); served from any static host, deep-refresh works via `trailingSlash` + per-folder `index.html`.
- [ ] **RBAC:** an `admin`/`superadmin` token unlocks the shell; a `user`/`coach` token (or none) yields an unusable empty shell because every data call returns `403`. `superadmin`-only actions (role change, export/erasure approval, prompt activate) are hidden for `admin` and server-rejected if forged.
- [ ] **Safety-rules editor:** an operator can list, view version history, edit `params`/`severity`/`priority`, **run a dry-run** (`/safety-rules/test`) and is **blocked from activating** a rule without a passing dry-run; activate/deactivate writes `admin.safety_rule.update` audit with reason; the change affects the *next* plan generation (E2E in [`./18` §3.1](./18-testing-quality-and-devops.md) "Rule-edit integration").
- [ ] **Libraries + assets:** create/edit an exercise & food (incl. `name_bn`, instructions, contraindications, alt-movement, allergens), edit its `AssetPrompt` JSON (schema-validated), trigger `POST /assets/generate`, and watch the **job monitor** flip status `queued→running→done` with the preview moving `placeholder→generating→ready`.
- [ ] **CMS:** author an `app_content` snippet in en (+bn optional), save draft, publish → `status='published'`, `publishedAt` set; bn-missing shows the fallback hint.
- [ ] **Users:** search, open a detail (a `phi.read` audit row with `targetUserId` is written and visible in `/audit`), suspend with reason (`status='suspended'`, sessions revoked via denylist), and (superadmin) approve export/erasure.
- [ ] **AI inspection:** `/ai/requests` lists plan-gen calls with tokens/latency/status; detail shows the input **hash** (never raw PHI) + raw output.
- [ ] **Community moderation:** reports queue lists open reports; hide/remove a post writes audit.
- [ ] **Payments:** subscriptions/payments overview filters by provider/status/date; reconcile a txn writes audit.
- [ ] **Feature flags:** toggle a flag + set a `rollout` rule; effect is observable without redeploy ([`./16` §7.1](./16-auth-security-and-privacy.md)).
- [ ] **Dashboards:** KPI cards + safety-outcome chart + **sync-health panel** render from `GET /v1/admin/metrics` with no PHI.
- [ ] **Audit viewer:** filter by actor/action/subject/date over `audit_log`.
- [ ] **i18n:** all controller chrome via `t('controller:...')`; bn keys present and fall back to en; locale switch works (persisted to cookie, not URL).
- [ ] **Theming:** light/dark, no-flash boot from cookie.
- [ ] **a11y:** axe-clean on every screen (light+dark, en+bn); keyboard-operable tables, dialogs, forms (WCAG 2.1 AA, [`./12` §15](./12-design-system-and-ui.md)).
- [ ] **No offline machinery:** no Dexie/outbox/SW/manifest in the controller bundle (lint/boundary check).
- [ ] **Coverage:** `controller-frontend/src` ≥ 75% lines / 70% functions ([`./18` §2](./18-testing-quality-and-devops.md)).

---

## 15. Test plan ([`./18`](./18-testing-quality-and-devops.md))

**Unit / component (vitest + Testing Library, jsdom)** — `controller-frontend/**/*.test.tsx`
- [ ] `DataTable`: pagination cursor, sort param serialization (REPLACE), loading/empty/error states, row-action menu.
- [ ] `ConfirmReasonDialog`: requires reason for sensitive mutations; passes `meta.reason`.
- [ ] Safety-rules editor: **activate disabled until a passing dry-run**; param/severity validation; version-history render.
- [ ] `AssetPrompt` JSON editor: schema validation, form↔JSON sync, generate CTA disabled when prompt invalid.
- [ ] CMS editor: draft→publish state machine, bn-fallback hint.
- [ ] `useRequireAdmin`: non-admin → `/login`; loading → skeleton; offline → ErrorState.
- [ ] **jest-axe** assertion per screen (component-level).

**Contract (api-client ↔ server)** ([`./18` §5](./18-testing-quality-and-devops.md))
- [ ] `admin.*` client methods shape requests/parse responses against `@ohonik/types`; error mapping to the `{ error: { code } }` envelope.

**Server integration (`bun test`, test DB)** ([`./18` §4.2](./18-testing-quality-and-devops.md))
- [ ] `requireRole('admin','superadmin')` rejects `user`/`coach` on every `/v1/admin/*` route (403).
- [ ] `GET /v1/admin/users/:id` writes a `phi.read` audit row with `targetUserId`.
- [ ] Each admin write emits the correct `auditAction` with `meta.reason` and **no raw PHI in `meta`**.
- [ ] `/v1/admin/safety-rules/test` dry-run is read-only (no `safety_rules` mutation); a `PATCH` bumps `updated_at` and is audited.
- [ ] Suspension revokes sessions (denylist) — subsequent calls with the old token 401.

**E2E (Playwright against exported `out/` + booted Bun server + test DB)** ([`./18` §6.3/§7](./18-testing-quality-and-devops.md))
- [ ] Project `controller` (Desktop Chrome, light/dark × en/bn).
- [ ] **Safety-rule edit → effect:** edit a rule in the controller → app-frontend's next plan generation reflects it ([`./18` §3.1](./18-testing-quality-and-devops.md) "Rule-edit integration").
- [ ] **Pull catch-up touchpoint:** mutate a library/`app_content` row in the controller → app-frontend `GET /v1/sync/pull?since=cursor` applies the delta ([`./18` §7.2](./18-testing-quality-and-devops.md)).
- [ ] Asset batch: trigger generate → job monitor reaches a terminal state (MockProvider for generation, [`./18` §4.3](./18-testing-quality-and-devops.md)).
- [ ] Login gate: non-admin sees empty/403 shell; admin sees full nav.
- [ ] **axe** on dashboard, safety-rules editor, user-detail, CMS, payments (light/dark, en/bn).
- [ ] **Visual regression** (`toHaveScreenshot`): dashboard + safety-rules editor in light/dark × en/bn, masked for dynamic content ([`./18` §7.5](./18-testing-quality-and-devops.md)).

**Quality gates:** Biome lint + typecheck + tests in CI; `controller-frontend/src` coverage threshold enforced; static-export build is a CI artifact ([`./18` §9](./18-testing-quality-and-devops.md)).

---

## 16. Risks & mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| **Static export can't enforce auth at build time** | A non-admin loads the bundle | Server is the only trust boundary — every `/v1/admin/*` is role-gated; bundle is inert without an admin token; superadmin actions double-checked ([`./16` §5.3](./16-auth-security-and-privacy.md)). |
| **A bad `safety_rules` edit weakens the product's core promise** | Unsafe plans reach vulnerable users (Karim/Sadia) | **Mandatory dry-run gate** before activate; version history; severity guardrails; rules are *params over engine code*, not free-form; audited with reason; covered by the safety test suite ([`./18` §3](./18-testing-quality-and-devops.md)). |
| **Insider PHI snooping via user-detail** | Trust violation, the product's biggest reputational risk | Every PHI read audited with `targetUserId`; cross-user access flagged; in-UI "this is logged" notice; PHI never cached; superadmin-gated export/erasure ([`./16` §9/§10](./16-auth-security-and-privacy.md)). |
| **Admin-triggered asset generation cost runaway** | OpenAI image/video spend | Server-only, bounded concurrency, batch-scoped, queued not synchronous; AI-cost metric on the dashboard; admin sees `queued` count before confirming ([`./15`](./15-ai-and-asset-pipeline.md)). |
| **Dynamic `[id]` routes under `output:'export'`** | Deep-refresh 404s | `trailingSlash:true` per-folder `index.html` + client-rendered detail shells reading `params`/`searchParams`; host SPA fallback documented ([`./18`](./18-testing-quality-and-devops.md)). |
| **Controller accidentally importing offline machinery** | Bundle bloat, broken "online-only" invariant | Workspace boundary + Biome lint rule: controller must not import Dexie/SW/outbox ([`./10` §15](./10-architecture-and-repo.md), [`./18` §6.2](./18-testing-quality-and-devops.md)). |
| **CMS publishes a bn typo / wrong content live** | User-facing error | Draft→publish state machine; preview; version column; publish is audited and reversible (re-edit + republish). |
| **Building UI ahead of a sibling-stage endpoint** | Blocked screen | Type the agreed signature in `@ohonik/types`, stub with fixtures, file the gap to the owning stage; CI contract test fails loudly when the real route diverges ([`./18` §5](./18-testing-quality-and-devops.md)). |
| **Feature-flag misconfig (e.g. disable a paid feature)** | Revenue/UX impact | Rollout editor shows current state + audience; change audited; flags are runtime-revertible without deploy. |
