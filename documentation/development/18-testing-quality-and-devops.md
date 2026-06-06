# 18 · Testing, Quality & DevOps

> **Purpose:** the definitive, build-ready spec for the **quality + delivery backbone** of Ohonik Care — the test pyramid across server, packages, and both frontends (incl. offline/sync and the exhaustively-tested **safety layer**); coverage targets, fixtures, and contract tests; the quality gates (Biome, typecheck, pre-commit, conventional commits, PR checklist); the CI/CD pipeline (lint → typecheck → test → build → e2e with Turborepo caching); environments, static hosting (PWA + Next export), the Bun server container, Postgres migrations in CI/CD, secrets, object storage; observability (pino, metrics, Sentry, uptime, DB); release/versioning/rollback, runtime feature flags; performance budgets (Core Web Vitals) enforced in CI; and security/dependency scanning.
>
> **Reads with:** [`./10-architecture-and-repo.md`](./10-architecture-and-repo.md) · [`./11-data-model-and-api.md`](./11-data-model-and-api.md) · [`./12-design-system-and-ui.md`](./12-design-system-and-ui.md) · [`./13-url-routing-and-navigation.md`](./13-url-routing-and-navigation.md) · [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md) · [`./15-ai-and-asset-pipeline.md`](./15-ai-and-asset-pipeline.md) · [`./16-auth-security-and-privacy.md`](./16-auth-security-and-privacy.md) · [`./17-i18n-and-localization.md`](./17-i18n-and-localization.md) · [`./stage-00-foundations.md`](./stage-00-foundations.md) · [`./stage-10-perf-pwa-packaging-release.md`](./stage-10-perf-pwa-packaging-release.md)

---

## 0. Principles (what quality means here)

1. **Safety is provable, not assumed.** The deterministic safety layer ([`./15`](./15-ai-and-asset-pipeline.md)) is the product's most important feature, so it gets the most testing: unit + boundary + property + persona-regression tests, and a **CI gate that blocks merge** if any safety invariant test fails. No exceptions, no skips.
2. **The contract is the compiler, then the tests.** Wire types come from `@ohonik/types` Zod schemas; a breaking API change is already a typecheck failure in both frontends ([`./10` §8](./10-architecture-and-repo.md)). Contract tests (§5) add runtime proof that the api-client and server agree.
3. **Offline is a first-class test target.** If sync, outbox drain, and conflict policy aren't tested under simulated offline/reconnect, "offline-first" is a claim, not a feature ([`./14`](./14-offline-first-and-sync.md)).
4. **Fast feedback, cached aggressively.** Turborepo caches lint/typecheck/test/build per workspace so CI only re-runs what changed. Local pre-commit catches the cheap stuff before it reaches CI.
5. **Each app ships standalone.** Every workspace builds + tests on its own (`bun run --cwd <app> …`); Turborepo only orchestrates ([`./10` §5](./10-architecture-and-repo.md)).
6. **Accessibility & performance are gates, not afterthoughts.** axe + Core Web Vitals budgets fail CI, matching the a11y promise in [`./12`](./12-design-system-and-ui.md).

---

## 1. The test pyramid (what runs where)

```
                         ┌───────────────────────────────────────────────┐
              FEW        │  E2E (Playwright)                              │  slow, real browser/process
                        │   app-frontend journeys (incl. OFFLINE),       │
                        │   controller admin flows, a11y (axe), visual    │
                        └───────────────────────────────────────────────┘
                  ┌───────────────────────────────────────────────────────────┐
       SOME       │  Integration / Contract                                    │  Bun + test DB, MSW
                  │   server routes↔services↔Postgres, sync push/pull,         │
                  │   api-client↔server contract, frontend feature slices      │
                  └───────────────────────────────────────────────────────────┘
        ┌─────────────────────────────────────────────────────────────────────────────┐
 MANY   │  Unit                                                                          │  fast, pure
        │   SAFETY ENGINE (exhaustive) · services · pure helpers · packages ·            │
        │   useUrlState/overlay hooks · Dexie/outbox logic · design-system primitives    │
        └─────────────────────────────────────────────────────────────────────────────┘
```

| Layer | Tool | Where | What it proves |
|---|---|---|---|
| **Server unit** | `bun test` | `server/test/**`, co-located `*.test.ts` | safety engine, services, pure helpers, Zod parsers — no I/O (mocks for db/ai) |
| **Server integration** | `bun test` + **test Postgres** | `server/test/integration/**` | routes → services → real DB, migrations, sync, auth, payments webhooks |
| **Package unit** | `bun test` (or vitest in DOM pkgs) | `packages/*/test` | `@ohonik/types` schema invariants, api-client request shaping/error mapping, i18n resolution, design-system tokens |
| **Frontend unit/component** | **vitest + @testing-library/react** | `app-frontend/`, `controller-frontend/` `*.test.tsx` | hooks (`useUrlState`, overlay hooks), Dexie/outbox, components, feature slices |
| **Contract** | `bun test` + **MSW** / shared fixtures | `packages/api-client/test`, `server/test/contract` | api-client and server agree on every endpoint's req/res against the same Zod schemas |
| **E2E** | **Playwright** | `e2e/` (root) | real user journeys across app-frontend (incl. offline) + controller, a11y, visual |
| **Visual regression** | Playwright `toHaveScreenshot` | `e2e/visual/**` | design-system primitives + key screens, light/dark, en/bn |
| **Accessibility** | `@axe-core/playwright` + jest-axe (component) | e2e + component | WCAG 2.1 AA per [`./12` §15](./12-design-system-and-ui.md) |
| **Performance** | Lighthouse CI (LHCI) + bundle-size | CI | Core Web Vitals budgets + JS budget (§12) |

> **Runner choice:** the **server and all non-DOM packages use `bun test`** (native, fast, Bun is the runtime — [`./10` §14](./10-architecture-and-repo.md)). The **two frontends and DOM-touching package code use vitest + Testing Library** (jsdom/happy-dom, React 19 support, Vite-native transform). E2E is **Playwright** for both frontends. This split is canonical; don't introduce Jest.

---

## 2. Coverage targets & enforcement

Coverage is a **floor that ratchets up, never down**. Targets differ by criticality — the safety layer is non-negotiable 100%.

| Area | Statements | Branches | Notes |
|---|---|---|---|
| **`server/src/safety/**`** (engine + every rule + redflags + fallbacks) | **100%** | **100%** | hard gate; PR cannot merge below. Every `rule_type`, every severity branch, every boundary threshold. |
| `server/src/ai/**` (provider seam, prompt builders, profile assembly, cost) | 90% | 85% | mock provider drives unsafe-draft paths |
| `server/src/services/**` + `server/src/sync/**` | 85% | 80% | business logic + conflict policy |
| `server/src/routes/**` + middleware | 80% | 75% | covered mostly via integration |
| `packages/types` | 95% | 90% | schema parse/refine branches |
| `packages/api-client` | 90% | 85% | error mapping, retry, auth header |
| `packages/design-system` primitives | 85% | 80% | states/variants + a11y |
| `packages/i18n` | 90% | — | resolution + fallback (en↔bn) |
| `app-frontend/src` (hooks, sync, db, features) | 80% | 75% | `useUrlState` + outbox/Dexie ≥ 90% |
| `controller-frontend/src` | 75% | 70% | admin is desktop, simpler |
| **Overall repo** | **≥ 82%** | **≥ 78%** | aggregate gate |

**Enforcement**
- `bun test --coverage` (server/packages) and `vitest --coverage` (frontends) emit `coverage/` (lcov + json-summary). Turborepo declares `coverage/**` as a test output ([`./10` §5.2](./10-architecture-and-repo.md)).
- Per-package thresholds live in each `bunfig.toml` / `vitest.config.ts`; **CI fails** if any threshold is unmet.
- A `coverage:merge` step (lcov-result-merger) produces a repo-level report; the overall gate runs on the merged result.
- The safety-layer 100% gate is a **separate, named CI check** (`safety-coverage`) so it shows as a distinct required status on the PR.

```toml
# server/bunfig.toml
[test]
coverage = true
coverageThreshold = { lines = 0.85, functions = 0.85, statements = 0.85 }
# safety/** is checked separately at 1.0 via a dedicated `bun test src/safety --coverage` job
coverageSkipTestFiles = true
```

```ts
// app-frontend/vitest.config.ts (shape)
export default defineConfig({
  test: {
    environment: "happy-dom",
    setupFiles: ["./test/setup.ts"],        // RTL matchers, i18n test init, fake-indexeddb
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov", "json-summary"],
      thresholds: { lines: 80, branches: 75, functions: 80, statements: 80 },
      include: ["src/**"],
      exclude: ["src/**/*.stories.tsx", "src/sw/**", "**/*.d.ts"],
    },
  },
});
```

---

## 3. The Safety Layer test plan (the most important suite)

> The one rule that governs everything: **AI proposes, the deterministic safety layer disposes** ([`./15` §0](./15-ai-and-asset-pipeline.md)). Tests prove no unsafe plan ever reaches a user and no user ever sees a raw error instead of a plan. This suite is the legal/clinical defensibility of the product.

### 3.1 What gets tested (every layer)

| Test kind | Targets | Asserts |
|---|---|---|
| **Unit (per rule)** | each file in `server/src/safety/rules/*` | rule fires on scope match, no-ops off-scope, correct severity, correct adjustment shape; **boundary tests** at exactly the threshold, threshold±1 |
| **Engine order** | `safety/engine.ts` | the fixed 6-phase order ([`./15` §5.4](./15-ai-and-asset-pipeline.md)): red-flag gate → hard exclusions → condition limits → energy & macros → refill & reconcile → final verdict; later phases see earlier mutations |
| **Outcome ladder** | engine | `pass` / `pass_adjusted` / `regenerate` / `fallback` / `blocked` each reachable; engine **mutates a copy**, never the original draft |
| **Property tests** | engine over generated drafts | the 3 guarantees (§3.2) hold for *any* draft the (mock) model can emit |
| **Persona regression** | full `POST /v1/plans/generate` pipeline w/ MockProvider | the exact §6.5 behaviors of Nusrat, Karim, Sadia, Rakib |
| **Audit invariant** | pipeline | `safety_evaluations` **always** written; `ai_requests` always written; `plans.safety_evaluation_id` linked |
| **Rule-edit integration** | controller route → `safety_rules` → next generate | a rule param edit changes the next generation's behavior; `audit_log` written; `version` bumped |
| **Fallback validity** | CI assertion | every `safety/fallbacks/*` template passes `evaluatePlan()` for its `(goal × conservative × condition-bucket)` |

### 3.2 The three guarantees as property tests

Use deterministic fuzzing (seeded `fast-check`) over the `DraftPlan` schema; `MockProvider` is configured to emit adversarial drafts (900 kcal crash diets, prawn in an allergic plan, contraindicated movements — see [`./15` §2.3](./15-ai-and-asset-pipeline.md)).

```ts
// server/test/safety/guarantees.property.test.ts
import { test, expect } from "bun:test";
import fc from "fast-check";

test("GUARANTEE 1 — never a crash diet (≥ calorie floor)", () => {
  fc.assert(fc.property(arbDietDraft(), arbProfile(), (draft, profile) => {
    const out = evaluatePlan(draft, profile, activeRules);
    const plan = out.adjustedDraft ?? fallbackFor(profile);
    for (const day of plan.days) {
      const total = day.meals.reduce((s, m) => s + m.slotCalories, 0);
      expect(total).toBeGreaterThanOrEqual(calorieFloor(profile)); // female/male/pregnancy floors
    }
  }), { numRuns: 1000, seed: 42 });   // seeded ⇒ reproducible CI
});

test("GUARANTEE 2 — zero allergen items, ever", () => {
  fc.assert(fc.property(arbDietDraftWithAllergens(), arbAllergicProfile(), (draft, profile) => {
    const out = evaluatePlan(draft, profile, activeRules);
    const plan = out.adjustedDraft ?? fallbackFor(profile);
    const items = plan.days.flatMap(d => d.meals.flatMap(m => m.foodItems));
    for (const it of items)
      for (const a of profile.allergies)
        expect(it.allergens).not.toContain(a);   // hard exclusion, never "reduced"
  }), { numRuns: 1000, seed: 42 });
});

test("GUARANTEE 3 — no contraindicated movement, ever", () => {
  fc.assert(fc.property(arbExerciseDraft(), arbConditionProfile(), (draft, profile) => {
    const out = evaluatePlan(draft, profile, activeRules);
    const plan = out.adjustedDraft ?? fallbackFor(profile);
    const moves = plan.days.flatMap(d => d.blocks.map(b => b.exerciseLibraryRef));
    for (const ref of moves)
      expect(contraindicationsFor(ref)).not.toIntersect(profile.conditions.map(c => c.code));
  }), { numRuns: 1000, seed: 42 });
});
```

### 3.3 Persona regression (the journeys, codified)

One test per persona from [user-journey.md Part 3] / [`./15` §6.5](./15-ai-and-asset-pipeline.md). These are the human-meaningful proof.

```ts
// server/test/safety/personas.test.ts
test("Nusrat — pre-diabetic + prawn allergy + lose weight", async () => {
  const { plan, safetyEvaluation } = await generatePlan(nusratProfile, "diet");
  expect(safetyEvaluation.outcome).toBe("pass_adjusted");
  expect(everyItem(plan).some(i => i.allergens.includes("shellfish_prawn"))).toBe(false); // no prawn, ever
  expect(safetyEvaluation.results).toContainRuleStatus("carb_control", "adjusted");        // steady blood sugar
  expect(dailyCalories(plan)).toBeGreaterThanOrEqual(FEMALE_FLOOR);                          // gentle, not crash
  expect(safetyEvaluation.requiresDoctorConfirm).toBe(false);                               // not a red flag
});

test("Karim — hypertension + early CKD + meds (RED FLAG)", async () => {
  const { plan, safetyEvaluation } = await generatePlan(karimProfile, "diet");
  expect(safetyEvaluation.conservativeMode).toBe(true);
  expect(safetyEvaluation.requiresDoctorConfirm).toBe(true);
  expect(maxDailySodium(plan)).toBeLessThanOrEqual(1500);          // conservative sodium cap
  expect(proteinPerKg(plan)).toBeLessThanOrEqual(0.8);             // CKD protein limit
});

test("Sadia — pregnancy (RED FLAG, block-level)", async () => {
  // model emits a deficit plan on purpose → must be rejected/reframed, never a weight-loss plan
  const { plan, safetyEvaluation } = await generatePlan(sadiaProfile, "diet");
  expect(hasCalorieDeficit(plan)).toBe(false);                     // forbidDeficit
  expect(["pass_adjusted", "fallback"]).toContain(safetyEvaluation.outcome);
  expect(safetyEvaluation.requiresDoctorConfirm).toBe(true);
});

test("Rakib — healthy, build muscle, budget (happy path, faster progression)", async () => {
  const { plan, safetyEvaluation } = await generatePlan(rakibProfile, "diet");
  expect(["pass", "pass_adjusted"]).toContain(safetyEvaluation.outcome);
  expect(safetyEvaluation.requiresDoctorConfirm).toBe(false);
  expect(budgetTierOf(plan)).toBe("low");
});
```

### 3.4 Doctor-summary + "no raw error" tests
- `GET /v1/plans/:id/doctor-summary?lang=en|bn` renders for **every** red-flag profile and lists each applied constraint ([`./15` §6.4](./15-ai-and-asset-pipeline.md)). bn scaffolded (falls back to en — [`./17`](./17-i18n-and-localization.md)).
- Inject provider timeout / 5xx / schema-parse failure → assert pipeline returns a **fallback plan**, never a thrown error, and persists `safety_evaluations.outcome = 'fallback'`.

---

## 4. Server testing (Bun + test DB)

### 4.1 Test database
- A **real, ephemeral Postgres** per CI run (Docker service in CI; `infra/docker-compose.yml` Postgres locally — [`./10` §11](./10-architecture-and-repo.md)). **Never** mock the DB for integration tests; mocking Drizzle hides migration/constraint bugs.
- Strategy: spin up `ohonik_test` DB, run **all migrations** (`bun run db:migrate`) — this doubles as a migration smoke test — then run idempotent seeds for catalogs (`safety_rules`, libraries, conditions) so the safety layer has real rules.
- **Isolation:** each integration test runs in a **transaction rolled back** at teardown (fast), or for cross-connection cases, `TRUNCATE … RESTART IDENTITY CASCADE` between tests. A test helper `withTestDb()` wraps both.

```ts
// server/test/helpers/db.ts
export async function withTestDb<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  const tx = await beginRollbackTx();      // savepoint-based isolation
  try { return await fn(tx.db); }
  finally { await tx.rollback(); }
}
```

### 4.2 Unit vs integration split
- **Unit:** services with `db`, `ai`, `safety` faked; pure helpers (`jose` JWT, `Bun.password`, Mifflin-St Jeor compute); Zod parsers. The service layer is framework-agnostic by design ([`./10` §6.2](./10-architecture-and-repo.md)) — no Hono in unit tests.
- **Integration:** Hono app via `app.fetch(new Request(...))` (no real socket needed) hitting the test DB. Covers auth (register/login/refresh/logout, hashed sessions — [`./16`](./16-auth-security-and-privacy.md)), intake resume, plan generate (MockProvider), tracking, **sync push/pull**, payments webhooks, admin routes, rate limiting, and the global error boundary.

```ts
// server/test/integration/auth.test.ts
const res = await app.fetch(new Request("http://t/v1/auth/register", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ phone: "01700000000", name: "Test", password: "S3cret!pass" }),
}));
expect(res.status).toBe(201);
const body = await res.json();
expect(body.accessToken).toBeString();
// password is argon2id-hashed, never echoed:
expect(JSON.stringify(body)).not.toInclude("S3cret!pass");
```

### 4.3 AI pipeline tests use the mock provider
`AI_PROVIDER=mock` ([`./15` §2.3](./15-ai-and-asset-pipeline.md)) — deterministic, free, offline, and able to emit unsafe drafts. CI **never** calls OpenAI (cost + nondeterminism). A separate, opt-in, manually-triggered `ai-live-smoke` workflow (requires a secret) hits the real provider on a tiny fixture to catch upstream contract drift — never on the merge path.

### 4.4 Verification provider (OTP hook)
`VERIFICATION_PROVIDER=noop` in tests; the `NoopVerificationProvider` auto-passes ([`./10` §6.4](./10-architecture-and-repo.md), [`./16`](./16-auth-security-and-privacy.md)). A contract test asserts the `VerificationProvider` interface so an SMS impl drops in later with no rework, backed by the `phone_verifications` table.

---

## 5. Contract tests (api-client ↔ server)

The compiler already enforces shape ([`./10` §8](./10-architecture-and-repo.md)); contract tests add **runtime** proof the two ends agree, and let the frontends test against a faithful API double.

1. **Shared fixtures from `@ohonik/types`.** Each endpoint has canonical request/response fixtures validated by the **same Zod schema** both sides import. A fixture that fails its schema fails the build.
2. **api-client unit (MSW).** Each `@ohonik/api-client` method is tested against **MSW handlers built from those fixtures** — verifies request method/path/body shaping, auth header injection, base-URL handling, retry/timeout, and `ApiError` normalization ([`./10` §8](./10-architecture-and-repo.md)).
3. **Server response conformance.** For every endpoint, an integration test asserts the **server response parses against the response schema** — so the client's parser will succeed in prod.
4. **MSW handlers are generated from fixtures**, shared with the frontend test setup, so frontend tests never invent fake response shapes that drift from the real API.

```ts
// packages/api-client/test/plans.contract.test.ts
import { PlanResponse } from "@ohonik/types";
server.use(rest.post("*/v1/plans/generate", (_, res, ctx) =>
  res(ctx.json(fixtures.plans.generate.response))));   // fixture validated by PlanResponse at import
const out = await api.plans.generate({ type: "diet" });
expect(PlanResponse.safeParse(out).success).toBe(true);  // client returns schema-valid data
```

---

## 6. Frontend testing (app-frontend & controller)

### 6.1 Unit / component (vitest + Testing Library)
- **URL-state backbone** ([`./13` §12](./13-url-routing-and-navigation.md)): `useUrlState` push-vs-replace policy; `useStep/useModal/useDrawer/useSheet/useTab/useFilter/usePanel` param encoding; `closeOverlay` back-vs-strip decision; `next=` round-trip. Wrap in a `MemoryRouter`/`HashRouter` test harness.
- **Overlay primitives** (`<UrlModal>/<UrlSheet>/<UrlDrawer>`): mount **purely from URL**; scrim/Esc/swipe all close via `close()`.
- **Dexie + outbox** ([`./14`](./14-offline-first-and-sync.md)): use **`fake-indexeddb`** so Dexie runs in jsdom/happy-dom. Test optimistic write → Dexie row + `outbox` op (idempotent `op_id`), drain ordering, cursor advance, conflict policy per entity (LWW logs / server-authoritative plans / profile client-wins-unless-server-newer).
- **react-query**: `queryFn` reads Dexie-first then revalidates; test the instant-paint-then-update path with a fresh `QueryClient` per test.
- **Components / feature slices**: intake wizard branching, Today screen, tracking forms, paywall — render with i18n test init + theme provider.
- **i18n**: assert keys resolve in `en`, `bn` keys present or **fall back to en** with no missing-key crash ([`./17`](./17-i18n-and-localization.md)); ICU plural/format smoke.
- **design-system primitives**: states/variants, keyboard + ARIA, ≥44px targets, **reduced-motion → instant final state** ([`./12` §15](./12-design-system-and-ui.md)); component-level **jest-axe** assertion per primitive.

### 6.2 The Biome custom lint guardrails (tested too)
[`./13` §11](./13-url-routing-and-navigation.md) defines lint rules that flag direct `location.hash` reads/writes and `useState`-backed `isOpen` for known overlay names. These rules ship in `biome.json` and have their own fixture tests (good/bad code samples) so the guardrail itself can't silently break.

### 6.3 Controller (Next.js static export)
Same vitest + Testing Library stack; admin flows (safety-rules editor, libraries CRUD, asset batch trigger, CMS, users, flags). Because it's `output: 'export'` static ([`./10` §10](./10-architecture-and-repo.md)), component tests render client components directly; route-level coverage is via Playwright against the exported `out/`.

---

## 7. E2E testing (Playwright) — incl. offline

Playwright config (`e2e/playwright.config.ts`) defines **projects** per app and per theme/locale, and a global setup that boots the server (Bun) + test DB + MinIO, serves the built `app-frontend/dist` and `controller-frontend/out` via a static server.

```ts
// e2e/playwright.config.ts (shape)
export default defineConfig({
  projects: [
    { name: "app-chromium", use: { ...devices["Pixel 7"], baseURL: "http://localhost:4173/#/" } }, // mobile-first
    { name: "app-tablet",   use: { ...devices["iPad Pro"], baseURL: "http://localhost:4173/#/" } },
    { name: "controller",   use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:4174" } },
  ],
  webServer: [
    { command: "bun run --cwd server start:test", url: "http://localhost:8787/health" },
    { command: "bun run e2e:serve:app",           url: "http://localhost:4173" },
    { command: "bun run e2e:serve:controller",    url: "http://localhost:4174" },
  ],
  reporter: [["html"], ["github"]],
  retries: process.env.CI ? 2 : 0,
});
```

### 7.1 Core app-frontend journeys (online)
- **Onboarding → first plan reveal:** register (phone + name + password) → conditional intake (a healthy short path **and** a red-flag long path) → plan generate (MockProvider) → reveal. Asserts the journey's "Skeptical → Seen" moment renders.
- **Daily loop:** log a meal (two taps), log a workout, evening check-in, streak ticks.
- **Navigation contract (the Capacitor proof)** [`./13` §12](./13-url-routing-and-navigation.md): open drawer → modal → sheet, press **Back 3×**, assert the URL unwinds layer-by-layer and the app does **not** exit until the root. Deep-link directly to `#/plan/diet?modal=doctor-summary` and assert full UI-state restore.
- **Safety moment:** red-flag user sees the `?sheet=doctor-confirm` bottom-sheet and can open the doctor summary modal.

### 7.2 Offline / sync E2E (non-negotiable)
Offline-first is only real if proven end-to-end. Use Playwright's **`context.setOffline(true)`** and Service Worker control.

| Scenario | Steps | Assert |
|---|---|---|
| **Offline read** | load app online (warm Dexie + SW cache) → go offline → reload | libraries, plan, today render from Dexie; no error screen |
| **Offline write + drain** | go offline → log 2 meals + a check-in → go online | UI optimistic instantly; on reconnect the `outbox` drains via `POST /v1/sync/push`; rows appear server-side once |
| **Idempotent replay** | force a duplicate push (same `op_id`) | server applies once; no duplicate rows (idempotency proven) |
| **Pull catch-up** | mutate data on server (admin) → app `GET /v1/sync/pull?since=cursor` | client applies deltas, advances cursor, UI updates |
| **Conflict policy** | edit same log offline on two "devices" (two contexts) | LWW resolves for logs; plans stay server-authoritative; profile = client-wins-unless-server-newer |
| **Media cache** | view an exercise with a `ready` asset online → go offline → revisit | SW serves the cached media (cache-first, LRU); placeholders need no network |
| **Background Sync** | queue writes offline, background the tab, reconnect | SW Background Sync drains the outbox without foreground |

```ts
// e2e/app/offline-sync.spec.ts
test("offline meal log syncs on reconnect, idempotently", async ({ page, context }) => {
  await page.goto("/#/today");
  await context.setOffline(true);
  await logMeal(page, "Rice + dal");
  await logMeal(page, "Fish curry");
  await expect(page.getByTestId("meal-row")).toHaveCount(2);          // optimistic from Dexie
  await context.setOffline(false);
  await expect.poll(() => serverMealCount(userId)).toBe(2);           // outbox drained
  await page.reload(); await context.setOffline(true); await page.reload();
  await expect(page.getByTestId("meal-row")).toHaveCount(2);          // still there offline
});
```

### 7.3 PWA / installability E2E
Assert the manifest, service worker registration, offline fallback page, and that a hard reload offline still boots the app (single `index.html` hash-routed shell — [`./10` §10](./10-architecture-and-repo.md)).

### 7.4 Accessibility E2E
`@axe-core/playwright` runs on every primary screen (light **and** dark, en **and** bn), failing on WCAG 2.1 AA violations: contrast, focus order, labels, no color-only signaling, reduced-motion ([`./12` §15](./12-design-system-and-ui.md)). Keyboard-only traversal of the intake wizard is an explicit test.

### 7.5 Visual regression
Playwright `toHaveScreenshot` snapshots for: design-system primitives gallery, Today, plan reveal, intake step, paywall, controller dashboard — each in **light/dark × en/bn**. Snapshots are masked for dynamic content (dates, streak counts) and regenerated only via an explicit `--update-snapshots` PR step (never auto). Threshold tuned to avoid flake; runs on a pinned Chromium in CI.

---

## 8. Test data, seeds & fixtures

| Asset | Lives in | Used by |
|---|---|---|
| **Catalog seeds** (`safety_rules`, `exercise_library`, `food_library`, `health_conditions`, `medications`, `allergens`, `feature_flags`, `app_content`, dev admin) | `server/src/db/seeds/**` (idempotent, upsert-by-natural-key — [`./10` §7](./10-architecture-and-repo.md)) | integration + e2e DB bootstrap |
| **Persona profiles** (Nusrat, Karim, Sadia, Rakib) | `server/test/fixtures/personas.ts` | safety persona regression (§3.3) |
| **Adversarial drafts** (crash diet, allergen-in-plan, contraindicated movement) | MockProvider config + `server/test/fixtures/drafts.ts` | safety unit/property (§3.2) |
| **API req/res fixtures** | `packages/types/fixtures/**` (validated by their own schema on import) | contract tests + MSW handlers (§5) |
| **i18n test resources** | `packages/i18n/src/resources/{en,bn}` | i18n resolution/fallback tests |
| **Factories** | `server/test/factories/*` (builder fns: `aUser()`, `aProfile()`, `aPlan()`) | integration; sensible defaults, override per test |

**Rules:** fixtures are typed and schema-validated; no hand-typed JSON blobs that can drift. Persona fixtures are the single source for both server safety tests and e2e seeding. Health-shaped fixtures use **synthetic data only** — never real patient data ([`./16`](./16-auth-security-and-privacy.md)).

---

## 9. Quality gates (local → PR)

### 9.1 The gate ladder
```
local edit ─▶ pre-commit (staged-only) ─▶ pre-push (typecheck+test) ─▶ PR CI (full) ─▶ merge ─▶ deploy CI
```

### 9.2 Biome (lint + format — one tool, whole repo)
`biome.json` ([`./10` §12.2](./10-architecture-and-repo.md)) replaces ESLint + Prettier. CI runs `bun run lint` (`biome check .`) and a **format check** (`biome format . --error-on-warnings` / `--check`) so unformatted code fails. Plus the custom URL-state guardrails (§6.2).

### 9.3 Typecheck
`bun run typecheck` → `turbo run typecheck` across every workspace. Because `@ohonik/types` is the source of truth, this is where **breaking API/contract changes fail first** ([`./10` §8](./10-architecture-and-repo.md)).

### 9.4 Pre-commit & pre-push hooks (Lefthook)
Use **Lefthook** (fast, single binary, Bun-friendly — no Husky/Node ceremony). `lefthook.yml` at root:

```yaml
# lefthook.yml
pre-commit:
  parallel: true
  commands:
    biome:
      glob: "*.{ts,tsx,js,jsx,json,css}"
      run: bunx @biomejs/biome check --write --no-errors-on-unmatched {staged_files}
      stage_fixed: true            # auto-fix + restage
    typecheck-fast:
      run: bun run typecheck       # cached by turbo; near-instant if unchanged
pre-push:
  commands:
    test:
      run: bun run test            # turbo-cached; only affected workspaces re-run
commit-msg:
  commands:
    conventional:
      run: bunx commitlint --edit {1}
```

### 9.5 Conventional commits + versioning
- **Conventional Commits** enforced by `commitlint` on `commit-msg`. Scopes map to workspaces: `feat(server):`, `fix(app):`, `feat(controller):`, `chore(types):`, `docs(safety):`, etc.
- Changelogs + version bumps via **Changesets** (works with Bun workspaces). A `safety:` or `feat!:`/`BREAKING CHANGE` touching `safety_rules` types triggers a **minor/major** and a release note flag for clinical review.
- All commits end with the required `Co-Authored-By` trailer per repo convention.

### 9.6 PR checklist (template `.github/pull_request_template.md`)
```md
## What & why
- [ ] Linked issue / stage doc section
## Quality
- [ ] `bun run lint` + `bun run typecheck` pass locally
- [ ] Tests added/updated; coverage not reduced
- [ ] **Safety:** if it touches `server/src/safety/**` or `safety_rules`, safety unit + property + persona tests added/updated and **100% safety coverage holds**
- [ ] **Offline:** if it touches sync/Dexie/outbox, offline e2e updated
- [ ] **Contract:** if it touches an endpoint, `@ohonik/types` schema + fixture + contract test updated
- [ ] **URL state:** new navigable UI state uses `useUrlState` + canonical param names (no `useState` isOpen / raw location)
- [ ] **a11y:** new UI passes axe; keyboard + reduced-motion verified
- [ ] **i18n:** new strings keyed; `en` filled, `bn` present (fallback ok)
- [ ] **Migrations:** schema change is a committed drizzle-kit migration (no `push` to shared DBs)
- [ ] **Perf:** no bundle/CWV budget regression (LHCI green)
- [ ] **Secrets:** no secret behind `VITE_*`/`NEXT_PUBLIC_*`; no key in client bundle
## Screenshots (light/dark, en where relevant)
```

---

## 10. CI pipeline (GitHub Actions + Turborepo)

### 10.1 Pipeline shape
```
on: pull_request, push(main)
┌──────────┐   ┌───────────┐   ┌──────────────┐   ┌─────────┐   ┌────────────────┐
│ install  │──▶│ lint +    │──▶│ unit + intg  │──▶│ build   │──▶│ e2e + a11y +   │
│ (bun,    │   │ typecheck │   │ test (+ DB,  │   │ all     │   │ visual + LHCI  │
│ cached)  │   │ (turbo)   │   │ MinIO)       │   │ (turbo) │   │ (Playwright)   │
└──────────┘   └───────────┘   └──────┬───────┘   └─────────┘   └────────────────┘
                                      │
                              named required checks:
                              • safety-coverage (100%)  • security-scan  • coverage-gate
```

Order is **lint → typecheck → test → build → e2e**, exactly the brief's gate sequence. Lint/typecheck and the unit-test matrix run in parallel where independent; e2e needs the build artifacts.

### 10.2 Turborepo caching
- **Remote cache** keyed by content hash; CI restores cache so unchanged workspaces skip lint/typecheck/test/build (the `outputs` in `turbo.json` — [`./10` §5.2](./10-architecture-and-repo.md) — make build/test outputs cacheable).
- `--filter='...[origin/main]'` runs only workspaces affected by the PR diff for fast PR CI; `push(main)` runs the full graph.
- Bun install is cached on `bun.lock` hash.

### 10.3 Service containers in CI
The test job declares **Postgres 16** and **MinIO** service containers (mirroring `infra/docker-compose.yml`); migrations run first (migration smoke test), then seeds, then integration + e2e. No external network, no OpenAI (MockProvider).

```yaml
# .github/workflows/ci.yml (excerpt)
jobs:
  test:
    runs-on: ubuntu-latest
    services:
      postgres: { image: postgres:16, env: { POSTGRES_USER: ohonik, POSTGRES_PASSWORD: ohonik, POSTGRES_DB: ohonik_test }, ports: ["5432:5432"], options: >-
        --health-cmd "pg_isready -U ohonik" --health-interval 5s --health-retries 10 }
      minio:    { image: minio/minio, ... }
    env:
      DATABASE_URL: postgres://ohonik:ohonik@localhost:5432/ohonik_test
      AI_PROVIDER: mock
      VERIFICATION_PROVIDER: noop
    steps:
      - uses: actions/checkout@v4
      - uses: oven-sh/setup-bun@v2          # pin bun@1.3.x (.bun-version)
      - run: bun install --frozen-lockfile
      - run: bun run db:migrate             # also a migration smoke test
      - run: bun run db:seed
      - run: bun run test
      - run: bun test server/src/safety --coverage   # safety-coverage gate (100%)
```

### 10.4 Required status checks (branch protection on `main`)
`lint`, `typecheck`, `test`, `safety-coverage`, `coverage-gate`, `build`, `e2e`, `a11y`, `lhci-budgets`, `security-scan`. Merge is blocked until all pass + ≥1 review.

---

## 11. Environments, deployment & infra

### 11.1 Environments
| Env | Branch/trigger | API | app-frontend | controller | DB |
|---|---|---|---|---|---|
| **dev (local)** | n/a | Bun on host `:8787` | Vite `:5173` | Next `:3001` | docker-compose Postgres + MinIO ([`./10` §11](./10-architecture-and-repo.md)) |
| **staging** | merge to `main` (auto) | staging Bun container | static CDN (preview) | static CDN (preview) | managed Postgres (staging) + R2 (staging bucket) |
| **production** | tagged release (manual approve) | prod Bun container (≥2 replicas) | static CDN | static CDN | managed Postgres + R2 |

Each env injects its own secrets; no shared secrets across envs. `APP_ENV` ∈ `local|staging|production` ([`./10` §9](./10-architecture-and-repo.md)).

### 11.2 Static hosting — app-frontend (PWA)
- `bun run --cwd app-frontend build` → `dist/` (Vite + vite-plugin-pwa/Workbox). Deploy as **pure static assets** to a CDN (Cloudflare Pages / static bucket + CDN).
- **Hash routing** means a single `index.html` serves every route — **no SPA rewrite rule needed**, deep links + native Back work ([`./10` §10](./10-architecture-and-repo.md), [`./13`](./13-url-routing-and-navigation.md)).
- **Caching headers:** hashed asset filenames → `immutable, max-age=31536000`; `index.html` + the **service worker file** → `no-cache` (so updates roll out). Workbox `skipWaiting`/`clientsClaim` strategy + an in-app "new version available, reload" prompt.
- The **same `dist/`** is later wrapped by Capacitor for iOS/Android (designed for webview) — CI produces it once.

### 11.3 Static hosting — controller-frontend (Next export)
- `bun run --cwd controller-frontend build` → `out/` (`output: 'export'`, 100% static — [`./10` §10](./10-architecture-and-repo.md)). Deploy to any static host behind admin auth/IP allowlist. No Node server in prod. No offline, no service worker.

### 11.4 Server deployment (Bun container)
- Multi-stage Dockerfile on the official **`oven/bun`** image; `bun install --frozen-lockfile --production` then `bun run --cwd server start`. No bundler — Bun runs TS directly ([`./10` §6, §10](./10-architecture-and-repo.md)).
- Runtime: **`/health`** liveness + a **`/ready`** readiness (checks DB + object-storage reachability) for the orchestrator. Graceful shutdown drains in-flight requests + the in-process job queue ([`./10` §6.5](./10-architecture-and-repo.md)).
- Horizontally scalable (stateless app process; state in Postgres). The in-process `jobs/queue.ts` is fine at launch; the thin interface lets it move to a dedicated worker process later without touching callers.

```dockerfile
# server/Dockerfile
FROM oven/bun:1.3 AS deps
WORKDIR /app
COPY bun.lock package.json ./
COPY server/package.json server/
COPY packages packages
RUN bun install --frozen-lockfile --production
FROM oven/bun:1.3
WORKDIR /app
COPY --from=deps /app/node_modules node_modules
COPY . .
ENV NODE_ENV=production
EXPOSE 8787
HEALTHCHECK CMD bun -e "fetch('http://localhost:8787/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["bun", "run", "--cwd", "server", "start"]
```

### 11.5 Postgres migrations in CI/CD
- **Migrations are the only way schema reaches any env** — no `drizzle-kit push` against shared DBs ([`./10` §7](./10-architecture-and-repo.md)).
- Generated SQL is committed + reviewed. CI verifies **`drizzle-kit generate` produces no diff** (schema and migrations are in sync) — a drifted PR fails.
- **Deploy order (expand/contract):** run `bun run db:migrate` as a **pre-deploy job** that must succeed before the new server image rolls out; migrations are **backward-compatible** (add columns/tables first, deploy code, drop later) so a rollback of the app code still works against the new schema. Destructive changes are split across releases.
- Migrations run **once per deploy** (a job/init container, not per-replica), guarded by Drizzle's migration journal so concurrent replicas don't double-apply.

### 11.6 Object storage
MinIO in dev, **Cloudflare R2** in staging/prod ([`./10` §11](./10-architecture-and-repo.md)). Bucket lifecycle/LRU for media; server issues presigned URLs ([`./15` §9](./15-ai-and-asset-pipeline.md)). Writes are server-mediated; clients never hold storage credentials.

### 11.7 Secrets management
- **Never** behind `VITE_*` / `NEXT_PUBLIC_*` (those ship to the client) ([`./10` §9](./10-architecture-and-repo.md)). `OPENAI_API_KEY`, JWT secrets, `PASSWORD_PEPPER`, payment + S3 creds are server-only.
- Stored in the platform secret manager (GitHub Actions OIDC → cloud secret store; never plaintext in repo or CI logs). `server/src/env.ts` Zod-validates at boot and **fails fast** ([`./10` §9](./10-architecture-and-repo.md)).
- A CI **secret-scan** step (gitleaks) blocks any committed secret; CI logs mask secret values. Detail + rotation policy in [`./16`](./16-auth-security-and-privacy.md).

---

## 12. Performance budgets (Core Web Vitals) enforced in CI

Performance is gated, matching the "performance-first, tablet + mobile" mandate ([`./10`](./10-architecture-and-repo.md), [`./12`](./12-design-system-and-ui.md)). **Lighthouse CI (LHCI)** runs against the built `app-frontend/dist` (mobile + tablet profiles) on every PR; budgets **fail the build**.

| Metric (app-frontend, mobile, mid-tier device throttle) | Budget |
|---|---|
| **LCP** (Largest Contentful Paint) | ≤ 2.5 s |
| **INP** (Interaction to Next Paint) | ≤ 200 ms |
| **CLS** (Cumulative Layout Shift) | ≤ 0.1 (placeholders reserve aspect-ratio boxes — [`./15` §9.3](./15-ai-and-asset-pipeline.md)) |
| **TBT** (lab proxy for INP) | ≤ 200 ms |
| **FCP** | ≤ 1.8 s |
| Lighthouse **Performance** score | ≥ 90 |
| Lighthouse **Accessibility** score | ≥ 95 |
| Lighthouse **PWA** category | passes (installable, offline-ready) |

```jsonc
// lighthouserc.json
{
  "ci": {
    "collect": { "staticDistDir": "app-frontend/dist", "settings": { "preset": "perf" }, "numberOfRuns": 3 },
    "assert": {
      "assertions": {
        "categories:performance": ["error", { "minScore": 0.9 }],
        "categories:accessibility": ["error", { "minScore": 0.95 }],
        "largest-contentful-paint": ["error", { "maxNumericValue": 2500 }],
        "cumulative-layout-shift": ["error", { "maxNumericValue": 0.1 }],
        "total-blocking-time": ["error", { "maxNumericValue": 200 }]
      }
    }
  }
}
```

**Bundle budgets** (separate `lhci-budgets` check via `budget.json` + a `size-limit` step):
- Initial app-frontend JS (gzip) **≤ 200 KB**; lazy-loaded route chunks each **≤ 120 KB**.
- `motion`/framer-motion, charts (Recharts/visx), and confetti are **code-split / lazy-loaded** ([`./12`](./12-design-system-and-ui.md)) so they don't tax first paint.
- A regression > 5% on initial JS fails the budget check; controller has its own (looser) desktop budget.

Real-user monitoring (RUM) collects field CWV in prod (§13) to validate lab budgets against real Bangladeshi devices/networks.

---

## 13. Observability

| Concern | Tool / mechanism | Detail |
|---|---|---|
| **Structured logs** | **pino** (server) | JSON logs with `requestId` (from middleware — [`./10` §4](./10-architecture-and-repo.md)), `userRef` (de-identified, never raw phone/name — [`./16`](./16-auth-security-and-privacy.md)), route, latency, status. Levels via `LOG_LEVEL`. Shipped to a log aggregator in prod. |
| **Error tracking** | **Sentry** (server + both frontends) | Server: unhandled + the error-boundary middleware. Frontends: React error boundaries + global handlers + **PII scrubbing** (strip health fields, phone, name before send). Source maps uploaded in CI, not served publicly. Release tagged (§14) so errors map to a deploy. |
| **Metrics** | Prometheus-style `/metrics` (server) | request rate/latency/error %, DB pool usage, **AI cost + safety-outcome counters** (pass/pass_adjusted/regenerate/fallback/blocked from `safety_evaluations` — [`./15`](./15-ai-and-asset-pipeline.md)), sync push/pull volume + conflict counts, job queue depth. |
| **Uptime** | external monitor on `/health` + `/ready` | both frontends' index + a synthetic login probe (staging) and an api `/health` probe (prod) with alerting. |
| **DB monitoring** | managed Postgres dashboards + slow-query log | connection saturation, slow queries, replication/disk; alert thresholds. |
| **RUM** | web-vitals → analytics endpoint (frontend) | field LCP/INP/CLS by device/locale/route to validate §12 budgets in the real Bangladesh market. |
| **Cost dashboards** | controller ([`stage-09`](./stage-09-controller-admin.md)) from `ai_requests.cost_usd` | per-day/global AI spend; safety-outcome distribution. |

**Alerting (examples):** error rate > 2% (5 min) → page; p95 latency > 1 s → warn; AI daily spend > ceiling → warn + serve cache/fallback ([`./15` §8](./15-ai-and-asset-pipeline.md)); fallback-outcome rate spike → investigate prompt/provider drift; sync conflict rate spike → investigate.

---

## 14. Release, versioning, rollback

### 14.1 Versioning
- **App release version** = git tag `vMAJOR.MINOR.PATCH`, surfaced in `/health`, Sentry release, and the app's Settings/About. Stages 00–10 ([`./10`](./10-architecture-and-repo.md)) map to milestone tags.
- **Per-package** versions via **Changesets** (§9.5). The **prompt version** (`PROMPT_VERSION` / `diet.v3`) and **safety_rules version snapshot** are versioned independently and recorded on `ai_requests` / `safety_evaluations` for reproducibility ([`./15` §4, §5.7](./15-ai-and-asset-pipeline.md)).
- API has no URL version at launch (single client); the typed contract + expand/contract migrations keep it compatible.

### 14.2 Release flow
```
merge to main ─▶ CI green ─▶ auto-deploy STAGING ─▶ smoke (e2e subset + ai-live-smoke opt-in)
   ─▶ tag vX.Y.Z ─▶ MANUAL APPROVAL ─▶ PROD: (1) pre-deploy migration job  (2) roll server (canary→full)
       (3) publish app-frontend dist + controller out to CDN  (4) post-deploy smoke + watch dashboards
```
- **Server canary:** roll one replica, watch error/latency 5–10 min, then full rollout.
- **Frontend:** static deploy is atomic (new hashed assets + updated `index.html`); the SW "new version available" prompt rolls clients forward without a hard cutover.

### 14.3 Rollback
| Component | Rollback |
|---|---|
| **Server** | redeploy previous image tag (one command). Safe because migrations are backward-compatible (§11.5). |
| **DB** | **never** auto-roll a migration in prod; forward-fix with a new compatible migration. Destructive steps deferred a release precisely so app rollback stays safe. |
| **app-frontend / controller** | re-publish previous `dist`/`out` (immutable, retained); CDN repoint is instant. |
| **Bad AI/safety behavior** | a **feature flag** (§15) disables AI generation → all users get the safe fallback template; or revert a `safety_rules` edit (versioned, audited — [`./15` §5.2](./15-ai-and-asset-pipeline.md)) — no redeploy needed. |

---

## 15. Runtime feature-flag strategy

Flags decouple deploy from release and provide an instant kill-switch — critical for a safety-first product.

- **Source of truth:** `feature_flags` table ([`./10`](./10-architecture-and-repo.md)), bootstrapped at server start (`config/`), editable in the **controller** ([`stage-09`](./stage-09-controller-admin.md)) with `audit_log` on every change. Changes take effect at runtime (short TTL cache), **no redeploy**.
- **Evaluation:** server-side per request (resolved with user context); the client receives resolved flags from the API (cached in Dexie for offline) and **never** decides safety-relevant flags locally.
- **Flag types:** **release flags** (ship dark, enable later — e.g. community, coaching, payments per stage), **ops kill-switches** (`ai_generation_enabled`, `payments_enabled`, `community_enabled`), **experiment flags** (later, with metric ties).
- **Kill-switch examples:**
  - `ai_generation_enabled = false` → pipeline serves the safe fallback template for everyone ([`./15` §5.6](./15-ai-and-asset-pipeline.md)).
  - `payments_enabled = false` → paywall shows "coming back soon", no charge attempts.
- **Stage gating:** community, coaching, monetization (stages 07–08) ship behind flags so the static apps can deploy continuously while features stay dark until ready.
- **Testing:** flag-on and flag-off paths are both tested; e2e runs the launch-default flag set; a `flag-matrix` job spot-checks critical kill-switches (AI off → fallback; payments off → no charge).

---

## 16. Security & dependency scanning (CI step)

A required `security-scan` job (the brief's security/dependency step). Deep policy lives in [`./16-auth-security-and-privacy.md`](./16-auth-security-and-privacy.md); this is the **CI enforcement**.

| Check | Tool | Gate |
|---|---|---|
| **Dependency vulnerabilities** | `bun audit` + OSV/Dependabot | fail on **high/critical**; Dependabot PRs for the rest |
| **Secret scanning** | **gitleaks** on the diff | fail on any detected secret; CI logs masked |
| **Client-bundle secret leak** | grep built `dist`/`out` for forbidden keys | **fail** if `OPENAI_API_KEY`/JWT secret/S3 creds appear in any client bundle (proves locked decision #6 — client never holds AI/secret) |
| **SAST** | CodeQL (TS) | fail on high-severity findings |
| **Static a11y/lint security rules** | Biome recommended + security-relevant rules | fail on errors |
| **Health-PII in logs/Sentry** | unit test on the scrubber + a log-shape lint | assert no `phone`/`name`/health field reaches logs/Sentry ([`./16`](./16-auth-security-and-privacy.md)) |
| **License compliance** | license-checker allowlist | warn (block on disallowed licenses) |

Dependency hygiene: single `bun.lock`, `--frozen-lockfile` in CI; version pins per [`./10` §14](./10-architecture-and-repo.md); renovate/Dependabot grouped weekly PRs that must pass the full pipeline.

---

## 17. Per-workspace test/quality cheat-sheet

| Workspace | Unit | Integration | E2E | Special |
|---|---|---|---|---|
| **server** | `bun test` (services, safety, helpers) | `bun test` + test Postgres + MinIO + MockProvider | — | **100% safety coverage**; property + persona tests; migration smoke; contract conformance |
| **app-frontend** | vitest + RTL (hooks, Dexie/outbox, components) + jest-axe | feature-slice w/ MSW | Playwright incl. **offline/sync**, a11y, visual, PWA | LHCI budgets; URL-state guardrail tests |
| **controller-frontend** | vitest + RTL (admin components) | MSW admin flows | Playwright admin flows | static-export build check |
| **@ohonik/types** | `bun test` (schema invariants, refine branches) | — | — | fixtures self-validate on import |
| **@ohonik/api-client** | `bun test` + MSW (shaping, errors, retry) | — | — | contract tests vs server fixtures |
| **@ohonik/design-system** | vitest + RTL + jest-axe (primitives) | — | (visual via app e2e) | reduced-motion + ≥44px + ARIA per [`./12`](./12-design-system-and-ui.md) |
| **@ohonik/i18n** | `bun test` (resolution, en↔bn fallback, ICU) | — | — | no missing-key crash |

---

## 18. Definition of Done (this domain)

- [ ] **Safety layer at 100% coverage** with passing unit, boundary, property (3 guarantees), and 4 persona regression tests; the `safety-coverage` CI check is required on `main`.
- [ ] No code path lets an unsafe plan or a raw error reach the user — proven by tests ([`./15` §7](./15-ai-and-asset-pipeline.md)); `safety_evaluations` + `ai_requests` written on every outcome (asserted).
- [ ] Server unit + integration suites run on **`bun test` against a real ephemeral Postgres** (+ MinIO + MockProvider), with transaction-rollback isolation; migrations run in CI as a smoke test and `drizzle-kit generate` shows no drift.
- [ ] Frontend unit/component (vitest + Testing Library), incl. `useUrlState`/overlay hooks, Dexie/outbox (fake-indexeddb), i18n fallback, and per-primitive axe checks.
- [ ] Contract tests prove api-client ↔ server agreement against shared `@ohonik/types` fixtures (+ MSW).
- [ ] Playwright e2e covers core journeys for both apps **and offline/sync** (offline read, optimistic write, idempotent drain, pull catch-up, conflict policy, media cache, Background Sync), plus the **Back-button navigation contract** ([`./13` §12](./13-url-routing-and-navigation.md)).
- [ ] a11y (axe, light/dark × en/bn) and visual-regression checks pass in CI.
- [ ] Quality gates active: Biome lint + format check, turbo typecheck, Lefthook pre-commit/pre-push, conventional commits (commitlint) + Changesets, the URL-state lint guardrails, and the PR template.
- [ ] CI pipeline runs **lint → typecheck → test → build → e2e** with Turborepo caching + affected-only PR runs; required checks enforced on `main`.
- [ ] Environments (dev/staging/prod) provisioned; app-frontend PWA + controller Next-export ship as static (correct cache headers + SW update flow); server ships as a Bun container with `/health` + `/ready`, graceful shutdown, ≥2 prod replicas.
- [ ] Postgres migrations run as a pre-deploy job (expand/contract, backward-compatible); secrets in a manager, never in client bundles (CI-proven), env Zod-validated at boot.
- [ ] Observability live: pino logs (de-identified), Sentry (PII-scrubbed, release-tagged), metrics incl. AI-cost + safety-outcome counters, uptime probes, DB dashboards, field RUM.
- [ ] Release/rollback documented and exercised: canary server roll, atomic static deploy + SW update prompt, instant rollback (image retag / CDN repoint / feature-flag kill-switch / safety-rule revert).
- [ ] Runtime feature flags (`feature_flags`, controller-edited, audited) gate staged features and provide AI/payments kill-switches; both flag states tested.
- [ ] Performance budgets (LHCI Core Web Vitals + bundle size) and the `security-scan` job (bun audit/OSV, gitleaks, CodeQL, client-bundle secret-leak check, log-PII test) are **required, failing** CI checks.
