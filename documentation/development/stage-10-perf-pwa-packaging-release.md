# Stage 10 — Performance, PWA, Mobile Packaging & Release

> **Purpose:** the production-hardening + ship stage — enforce Core Web Vitals budgets, finalize the PWA (offline shell, install, update flow), wrap `app-frontend` with **Capacitor/Ionic** for Android/iOS (hardware Back ↔ hash/URL state, splash/icons, secure token storage, native push, deep links), finalize observability/ops, run a full security review + load/soak tests of `/sync` and AI endpoints, exercise backup/restore + DR, and execute the staged release with rollback. Defines the **production Definition of Done for launch**.
>
> **Reads with:** [`./18-testing-quality-and-devops.md`](./18-testing-quality-and-devops.md) · [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md) · [`./12-design-system-and-ui.md`](./12-design-system-and-ui.md) · [`./13-url-routing-and-navigation.md`](./13-url-routing-and-navigation.md) · [`./10-architecture-and-repo.md`](./10-architecture-and-repo.md) · [`./11-data-model-and-api.md`](./11-data-model-and-api.md) · [`./15-ai-and-asset-pipeline.md`](./15-ai-and-asset-pipeline.md) · [`./16-auth-security-and-privacy.md`](./16-auth-security-and-privacy.md) · [`./17-i18n-and-localization.md`](./17-i18n-and-localization.md) · stages [`./stage-05-daily-loop-and-tracking.md`](./stage-05-daily-loop-and-tracking.md) · [`./stage-08-monetization-and-payments.md`](./stage-08-monetization-and-payments.md) · [`./stage-09-controller-admin.md`](./stage-09-controller-admin.md)

---

## 1. Objective & why it matters

Everything before this stage built the product; Stage 10 makes it **survive contact with real Bangladeshi devices, networks, and the app stores** — and ships it. This is where the locked promises become measurable, gated facts:

- **"Lightweight, works on modest connections"** (`plan.md` §13, `research-data.md` connectivity risk) → enforced CWV budgets + a ≤200 KB initial JS bundle, AVIF/WebP imagery, list virtualization, and a Web-Worker-offloaded sync engine that keeps the UI at 60 fps on a mid-tier Android.
- **Mr. Karim is "cautious with technology"** (journey 3C) → a webview that exits to home when he taps Back, a spinner that never resolves offline, or a janky scroll would destroy the trust the safety layer earned. Capacitor hardware Back must unwind overlays one layer at a time (the contract from [`./13` §4](./13-url-routing-and-navigation.md)), splash/icons must feel native, and an install/update must be one calm tap.
- **Nusrat logs dinner at 9pm on patchy wifi** (journey Part 5) → the PWA offline shell + SW media cache + Background Sync (from [`./14`](./14-offline-first-and-sync.md)) must be production-final, and the evening-check-in reminder should arrive as a **native push** (FCM/APNs) wired to the reminders/notifications model.
- **Rakib follows form videos on a student data plan** (journey 3B) → media is AVIF/WebP + responsive + blur-up + cache-first, so a once-seen exercise plays offline forever and first paint never waits on a video.
- **It's a safety-first health product** → before launch we run a **full security review pass** (PHI handling, client-bundle secret-leak proof, token storage), load/soak the two highest-risk surfaces (`/sync` under offline catch-up volume, `/v1/plans/generate` under AI cost/latency), and prove **backup/restore + DR** so a user's health logs can never silently vanish.

The output of this stage is a tagged `v1.0.0` release running in production behind a staged rollout, with rollback rehearsed and the launch DoD (§14) fully green.

---

## 2. Prerequisites / depends-on

| Needs | From | Why |
|---|---|---|
| Quality backbone: CI pipeline, LHCI + bundle budgets, security-scan job, coverage gates, feature flags, release flow scaffold | [`./18-testing-quality-and-devops.md`](./18-testing-quality-and-devops.md) | Stage 10 **finalizes and enforces** these; it does not invent them |
| Offline-first engine: Dexie, outbox, push/pull, SW caching, Background Sync, quota handling | [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md) | PWA finalization + load/soak target the sync engine; SW caching is reviewed here |
| Design-system perf rules (transform/opacity only, virtualization, blur budget, `PlaceholderAsset` CLS reserve, reduced-motion) | [`./12` §14](./12-design-system-and-ui.md) | Performance audit verifies these are actually honored at scale |
| URL/Back contract + `useUrlState` + Capacitor `backButton` wiring sketch | [`./13` §4](./13-url-routing-and-navigation.md) | Capacitor packaging implements + smoke-tests the hardware-Back contract |
| Repo layout, static build targets, env catalog, server container/`/health` | [`./10` §10–11](./10-architecture-and-repo.md) | Build pipeline + deployment hardening builds on these |
| Reminders + notifications model, device-token registration, `POST /v1/notifications/devices` | [`./stage-05-daily-loop-and-tracking.md`](./stage-05-daily-loop-and-tracking.md), [`./11` §19](./11-data-model-and-api.md) | Stage 5 registered device tokens; Stage 10 **sends** native push |
| AI cost controls (cache, budgets, fallback), `ai_requests.cost_usd`, safety-outcome rows | [`./15` §"cost"](./15-ai-and-asset-pipeline.md) | Load/soak + observability of the AI endpoint |
| Auth dual-runtime (web cookie / native bearer + secure storage), PHI encryption, DR notes | [`./16`](./16-auth-security-and-privacy.md) | Secure token storage in the webview + the security review + backup encryption |
| Admin ops dashboards + `GET /v1/admin/metrics` | [`./stage-09-controller-admin.md`](./stage-09-controller-admin.md), [`./11` §21](./11-data-model-and-api.md) | Observability surfaces land in the controller |

**Feeds forward:** nothing — this is the terminal build stage. The master index ([`./00-index-and-overview.md`](./00-index-and-overview.md)) links here as "launch."

---

## 3. Scope

### In scope

- **Performance hardening (app-frontend):** CWV budget enforcement, route/code-split audit, bundle analysis + `lucide-react` tree-shaking proof, image pipeline (AVIF/WebP + responsive `srcset` + blur-up), list virtualization audit, Dexie index/Web-Worker tuning, animation-perf audit, prefetch tuning.
- **PWA finalization:** manifest, maskable icons, offline shell + fallback, install prompt (`beforeinstallprompt` + iOS A2HS guidance), gated update flow, Workbox runtime-caching review against [`./14` §10](./14-offline-first-and-sync.md).
- **Mobile packaging (Capacitor/Ionic):** Android + iOS projects wrapping the **same `dist/`**, hardware Back ↔ hash/URL unwinding, splash/icon/adaptive-icon, status bar + safe areas, **secure token storage**, **native push (FCM/APNs)** wired to reminders/notifications, deep links (App URL Open / Universal Links / App Links), store listing prep.
- **Observability/ops finalization:** Sentry (server + both frontends, PII-scrubbed, release-tagged, sourcemaps), pino log shipping, `/metrics`, uptime probes, RUM (`web-vitals` → telemetry), alerting rules, dashboards (incl. AI-cost + safety-outcome + sync health in the controller).
- **Full security review pass:** OWASP/PHI checklist, client-bundle secret-leak proof, token-storage review, CSP/headers in webview, dependency/SAST gates, log-PII scrubber proof.
- **Load / soak / capacity:** `/v1/sync/push` + `/v1/sync/pull` under offline-catch-up batch volume + multi-device; `/v1/plans/generate` under AI rate-limit/cost/latency (MockProvider for volume, opt-in live smoke); auth + read endpoints baseline; soak run for leak detection.
- **Data durability:** automated Postgres backups + **restore drill**, object-storage durability, PHI-encryption-aware backup, **DR runbook** (RTO/RPO).
- **Release:** staged rollout (server canary → full, atomic static deploy + SW update prompt, mobile staged store rollout), rollback rehearsal, runbooks, the production launch DoD.

### Out of scope (explicitly deferred / owned elsewhere)

- **New product features.** Stage 10 ships what exists; no new screens, endpoints, or domain entities beyond the small additions in §7–8 (a telemetry intake + a device-token send path that Stage 5 already modelled).
- **App-store account creation / legal/business** (developer accounts, store policies, privacy-policy legal text) — operational, not engineering; this doc lists the *engineering* listing prep (icons, screenshots, metadata generation).
- **Multi-region / read-replica scale-out** — single managed Postgres + ≥2 stateless server replicas at launch ([`./18` §11](./18-testing-quality-and-devops.md)); the DR plan notes the upgrade path but we do not build it now.
- **Community / coaching push** beyond reminders/notifications already modelled — gated behind flags ([`./18` §15](./18-testing-quality-and-devops.md)).
- **bn full translation** — English ships, Bangla scaffolded with `en` fallback ([`./17`](./17-i18n-and-localization.md)); we only verify the perf/packaging implications (Bangla webfont in precache, no FOIT).

---

## 4. Deliverables

1. **CWV + bundle budgets green and enforced** in CI (LHCI `error` thresholds, `size-limit`/`budget.json`), with a committed bundle-analysis report and a documented per-chunk budget table.
2. **Image pipeline**: `<ResponsiveImage>` / `PlaceholderAsset` `ready` path emitting AVIF→WebP→fallback `srcset` + blur-up LQIP, no CLS; build tooling that generates derivatives for real (later-generated) assets.
3. **Finalized PWA**: `manifest.webmanifest`, maskable + monochrome icons, offline shell + `offline.html` route, install-prompt UX, gated "update available" toast, reviewed Workbox config.
4. **Capacitor Android + iOS projects** (`app-mobile/` Capacitor config + native shells) building from `app-frontend/dist`, with: hardware Back wiring, splash/icons, secure token storage shim, native push registration + receipt → deep-link, deep-link handlers, store-listing assets.
5. **Native push send pipeline** (server `PushSender` adapter, FCM + APNs) wired to reminders/notifications, behind a `push_enabled` flag.
6. **Observability stack live**: Sentry (3 projects, release-tagged, PII-scrubbed), `/metrics` finalized, RUM telemetry endpoint + client `web-vitals` reporter, alert rules, controller dashboards.
7. **Security review report** (checklist signed off) + automated CI proofs (secret-leak, log-PII, SAST, deps) all required on `main`.
8. **Load/soak report** for `/sync/*` and `/v1/plans/generate` with pass/fail vs. capacity targets, plus tuned rate limits and DB pool sizing.
9. **Backup/restore + DR runbook** with a **completed restore-drill log** (RTO/RPO measured).
10. **Release runbook + rollback runbook** + the executed `v1.0.0` staged rollout; production launch DoD (§14) checklist all green.

---

## 5. Workstreams & granular task checklists

### 5.1 Performance hardening (app-frontend)

**Bundle analysis & code-split audit**
- [ ] Run `vite build` with `rollup-plugin-visualizer` → commit `app-frontend/perf/bundle-report.html`; record initial + per-route chunk sizes (gzip + brotli).
- [ ] Verify **route-level splitting** exactly matches the chunk names in [`./13` §2](./13-url-routing-and-navigation.md) (`home`, `auth`, `intake`, `today`, `plan`, `track`, `progress`, `community`, `library`, `profile`, `settings`, `paywall`, `legal`). Each top-level screen is its own `lazy()` chunk; nothing else creeps into the entry chunk.
- [ ] **Lazy-load heavy bits** per [`./12` §14.3](./12-design-system-and-ui.md): `motion`/framer-motion, the chart lib (Recharts/visx), confetti (canvas), the video player, the meal-swap engine, the check-in form — all dynamic `import()` behind Suspense with a `Skeleton` fallback. Assert via the bundle report that none appear in the entry chunk.
- [ ] **`lucide-react` tree-shaking proof:** import icons individually (`import { Dumbbell } from 'lucide-react'`), never `import * as Icons`; add a `size-limit` check + a grep guard in `security-scan`/lint that fails on namespace imports of lucide.
- [ ] Audit `@ohonik/design-system` and `@ohonik/types`/`@ohonik/api-client` for accidental barrel bloat reaching the entry chunk; ensure `sideEffects` is correct so dead code is dropped.
- [ ] Confirm **i18n lazy namespace loading** ([`./17` §6](./17-i18n-and-localization.md)) — only `common`+`errors` in the entry bundle; per-route namespaces load with their chunk.

**Core Web Vitals budgets (enforced)**
- [ ] Finalize `lighthouserc.json` thresholds from [`./18` §12](./18-testing-quality-and-devops.md) as **`error`-level** (build-failing): LCP ≤ 2.5 s, INP/TBT ≤ 200 ms, CLS ≤ 0.1, FCP ≤ 1.8 s, perf ≥ 90, a11y ≥ 95, PWA category passes.
- [ ] Run LHCI on **mobile + tablet** profiles against built `app-frontend/dist`, mid-tier device throttle (matches the Bangladesh market), `numberOfRuns: 3`.
- [ ] `budget.json` + `size-limit`: initial JS (gzip) ≤ 200 KB; each lazy route chunk ≤ 120 KB; >5% initial-JS regression fails the `lhci-budgets` check.
- [ ] Measure & fix the **plan-reveal** and **`#/today`** LCP element (the journey's "Skeptical → Seen" moment + the daily home must paint fast); ensure the LCP element is not a network-gated media asset (use placeholder/text hero so LCP never waits on media).

**Images / media**
- [ ] Build an `<OptimizedImage>` primitive (or extend `PlaceholderAsset` `ready` path, [`./12` §11.5](./12-design-system-and-ui.md)) emitting `<picture>` with **AVIF → WebP → JPEG/PNG fallback** `source`s + responsive `srcset`/`sizes`.
- [ ] **Blur-up:** persist a tiny LQIP (base64 blur or dominant color) per asset; render it under the real image, cross-fade on load (transform/opacity only). LQIP travels in the `assets` row (see §7).
- [ ] Every image reserves aspect-ratio space (CLS ≈ 0) — `PlaceholderAsset` already does this; verify the `ready` path keeps the same box.
- [ ] `loading="lazy"` + `decoding="async"` on all non-LCP media; real assets are SW-cached cache-first ([`./14` §10.2](./14-offline-first-and-sync.md)).
- [ ] Asset-derivative generation: when real assets are batch-generated ([`./15`](./15-ai-and-asset-pipeline.md)), the pipeline produces AVIF/WebP/fallback + LQIP variants and stores variant URLs on the `assets` row.

**Lists, Dexie & Web Worker tuning**
- [ ] **Virtualize** any list > ~50 rows ([`./12` §14.2](./12-design-system-and-ui.md)): exercise/food libraries, log history, notifications inbox — use a lightweight virtualizer (`@tanstack/react-virtual`); preserve `data-scroll-key` restore ([`./13` §9.1](./13-url-routing-and-navigation.md)).
- [ ] Audit Dexie indexes against actual query shapes in `db/repos/*` ([`./14` §4.3](./14-offline-first-and-sync.md)); add/confirm compound indexes (`[user_id+local_date]`, `[plan_id+day_of_week]`, `[entity_type+entity_id]`) so daily-loop reads and library filters hit indexes, not table scans.
- [ ] Confirm **sync drain, bulk pull-apply, and chart aggregation run in the Web Worker** ([`./14` §13](./14-offline-first-and-sync.md)); profile a worst-case bootstrap pull (full library + a month of logs) and assert the main thread stays interactive (no long tasks > 50 ms on the hot path).
- [ ] Tune `PULL_LIMIT` / `PUSH_BATCH_SIZE` if the bootstrap apply transaction is too large for low-end devices; document chosen values.

**Animation & blur perf**
- [ ] Lint/grep guard (already specified [`./12` §14.8](./12-design-system-and-ui.md)) proves only `transform`/`opacity` animate on hot paths; verify no `box-shadow`/`width`/`top` transitions slipped in.
- [ ] Verify `prefers-reduced-motion` → instant final state everywhere (axe/e2e from [`./18` §7.4](./18-testing-quality-and-devops.md)).
- [ ] **Blur budget:** glass only on fixed chrome (AppBar/TabBar/overlays), never on scrolling lists ([`./12` §14.4](./12-design-system-and-ui.md)); confirm `VITE_DISABLE_BACKDROP_BLUR` kill-switch forces opaque surfaces and ship it **on** for detected low-end devices.
- [ ] `content-visibility: auto` on safe off-screen large sections.

**Prefetch**
- [ ] Implement the prefetch policy from [`./13` §10](./13-url-routing-and-navigation.md): idle-prefetch bottom-nav neighbors (`requestIdleCallback`), `pointerdown`/touchstart warm of nav targets, prefetch the next likely intake step chunk; **never** prefetch network-gated heavy chunks (community, paywall checkout) while offline.

### 5.2 PWA finalization (app-frontend)

- [ ] Finalize `app-frontend/public/manifest.webmanifest`: `name`, `short_name` ("Ohonik"), `start_url: "/#/today"`, `scope: "/"`, `display: "standalone"`, `theme_color`/`background_color` from `--green-600`/`--green-50` (light) with `prefers-color-scheme` handling, `lang: "en"`, `dir: "ltr"`, `orientation: "portrait"`, `categories: ["health","fitness","lifestyle"]`.
- [ ] **Icons:** 192/256/384/512 PNG + **maskable** (safe-zone) variants + a monochrome icon; generated from one source SVG via a build script (`scripts/gen-icons.ts`), output to `public/icons/`.
- [ ] **Offline shell:** Workbox `injectManifest` (`src/sw.ts`) precaches the app shell + Bangla + Latin webfonts ([`./17`](./17-i18n-and-localization.md)) + brand placeholder SVGs; navigation fallback to `index.html` via `createHandlerBoundToURL` ([`./14` §10.1](./14-offline-first-and-sync.md)) so any `#/` deep link cold-boots offline.
- [ ] `offline.html` fallback for the rare case the shell itself is unavailable (first-ever load offline); branded, "you're offline" copy.
- [ ] **Install prompt UX:** capture `beforeinstallprompt`, store it, show a tasteful, dismissible "Add Ohonik to your home screen" affordance (not on first second; after the first meaningful action). iOS Safari A2HS guidance card (no programmatic prompt on iOS web). Suppress entirely inside the Capacitor native shell (`isNativeShell`).
- [ ] **Update flow:** `skipWaiting` gated behind a user "Update available — reload" `Toast` ([`./12` §11.4](./12-design-system-and-ui.md), [`./14` §10.1](./14-offline-first-and-sync.md)); on accept → `clients.claim()` + reload. Never yank state mid-log.
- [ ] **Workbox runtime-caching review** against [`./14` §10](./14-offline-first-and-sync.md): media `CacheFirst` + LRU (300 entries, `purgeOnQuotaError`); API SWR only for `/content/*` + `/library/*`; **`NetworkOnly`** for `/v1/auth/*`, `/sync/*`, `/v1/plans/generate`, `/v1/payments/*`, and any session-scoped PHI response (proves no PHI cached after logout, [`./16`](./16-auth-security-and-privacy.md)).
- [ ] **Cache headers** (static host, [`./18` §11.2](./18-testing-quality-and-devops.md)): hashed assets `immutable, max-age=31536000`; `index.html` + the SW file `no-cache`.
- [ ] Verify `storage.persist()` request + quota monitoring + eviction-recovery re-bootstrap ([`./14` §14](./14-offline-first-and-sync.md)) work in the production build.

### 5.3 Mobile packaging — Capacitor/Ionic

> The Capacitor project wraps the **same built `dist/`** ([`./18` §11.2](./18-testing-quality-and-devops.md)); the web app is designed for the webview ([`./12` §4](./12-design-system-and-ui.md)). New top-level dir: **`app-mobile/`** (Capacitor config + generated `android/` and `ios/` native projects). The web bundle stays the single source.

**Project & config**
- [ ] Add `app-mobile/capacitor.config.ts`: `appId: "care.ohonik.app"`, `appName: "Ohonik"`, `webDir: "../app-frontend/dist"`, `server.androidScheme: "https"`, CSP matching [`./16` §CSP](./16-auth-security-and-privacy.md) (no provider domains in `connect-src`; media only from R2/MinIO origin; `frame-ancestors 'none'`).
- [ ] Root script `mobile:sync` = `bun run --cwd app-frontend build && cap sync` so the native shell always ships the latest web build.
- [ ] Capacitor plugins: `@capacitor/app` (Back + appUrlOpen + appStateChange), `@capacitor/splash-screen`, `@capacitor/status-bar`, `@capacitor/keyboard`, `@capacitor/preferences` + `capacitor-secure-storage-plugin` (token storage), `@capacitor/push-notifications`, `@capacitor/local-notifications` (reminders, from Stage 5), `@capacitor/network` (online/offline triggers).

**Hardware Back ↔ hash/URL state (the headline contract)**
- [ ] Implement `app-frontend/src/native/back-button.ts` exactly per [`./13` §4.1](./13-url-routing-and-navigation.md): on `backButton`, if `canGoBack` and not at a nav root → `history.back()`; else `confirmExitOrMinimize()` (double-back-to-exit toast within 2 s).
- [ ] Because overlays **are** history entries ([`./13` §4](./13-url-routing-and-navigation.md)), no parallel "open overlays" registry — verify the unwind: drawer → modal → sheet, Back 3×, then root → exit-confirm.
- [ ] Wire `App.appUrlOpen` → `router.navigate('#/...')` for deep links (§5.3 routing).
- [ ] Wire `App.appStateChange`/`@capacitor/network` to the sync triggers ([`./14` §12](./14-offline-first-and-sync.md)) — foreground + reconnect are the **primary** sync triggers on iOS WebView (Background Sync is best-effort there).

**Splash, icons, status bar, safe areas**
- [ ] Generate adaptive Android icons + iOS app icons + splash from one source (`@capacitor/assets`); brand gradient/glow per [`./12`](./12-design-system-and-ui.md).
- [ ] `SplashScreen.hide()` after first paint/hydration; status-bar style follows theme (`useTheme`, [`./12` §13](./12-design-system-and-ui.md)).
- [ ] Confirm `env(safe-area-inset-*)` insets (AppBar/TabBar/sheets, [`./12` §12,15](./12-design-system-and-ui.md)) render correctly on notch/home-indicator devices; `DeviceFrame` is **off** in native (`isNativeShell`).
- [ ] Keyboard: `@capacitor/keyboard` resize mode so logging sheets/inputs aren't covered.

**Secure token storage**
- [ ] Implement the native token-delivery shim from [`./16` §4.2](./16-auth-security-and-privacy.md): access token in memory + secure storage, refresh token in secure storage **only** (Android Keystore / iOS Keychain via the secure-storage plugin). Web build keeps the cookie+CSRF flow ([`./16` §4.1](./16-auth-security-and-privacy.md)).
- [ ] On logout (native) wipe secure storage + Dexie domain stores + SW session-scoped caches ([`./14` §15](./14-offline-first-and-sync.md), [`./16`](./16-auth-security-and-privacy.md)).
- [ ] Evaluate field-level encryption-at-rest for the most sensitive Dexie fields using a Capacitor-secure-storage-held key ([`./14` §15](./14-offline-first-and-sync.md), decision owned by [`./16`](./16-auth-security-and-privacy.md)); ship the hook even if value-encryption is deferred.

**Native push (FCM/APNs)**
- [ ] `@capacitor/push-notifications`: request permission post-onboarding (not on first launch), register, obtain the token, `POST /v1/notifications/devices { token, platform }` ([`./11` §19](./11-data-model-and-api.md)) — Stage 5 modelled this; Stage 10 sends.
- [ ] Notification tap → read `deeplink` payload field → `router.navigate('#/...')` ([`./13` §9.2](./13-url-routing-and-navigation.md)) (e.g. `#/today?sheet=checkin` for the evening nudge).
- [ ] Reconcile **local** notifications (offline reminders, Stage 5) with **remote** push so a reminder isn't double-fired (server suppresses a remote push if the client local notification covers it; document the de-dupe rule).
- [ ] All push behind the `push_enabled` feature flag ([`./18` §15](./18-testing-quality-and-devops.md)) for an instant kill-switch.

**Deep links**
- [ ] Android App Links + iOS Universal Links config (`assetlinks.json` / `apple-app-site-association` hosted on the web origin); fallback custom scheme. Map `https://app.ohonik.care/#/...` and notification deeplinks through the same `appUrlOpen` handler.

**Store listing prep (engineering artifacts only)**
- [ ] Generate store screenshots (Playwright device profiles, light/dark, en) for required sizes; app-icon + feature-graphic export; version/build-number wiring tied to the git tag (§5.10); privacy-data-safety form inputs derived from the PHI inventory in [`./16`](./16-auth-security-and-privacy.md).
- [ ] Build signing config (Android keystore in secret manager, iOS signing via the platform) — referenced, not stored in repo.

### 5.4 Server hardening & ops

- [ ] **`/ready` readiness endpoint** ([`./18` §11.4](./18-testing-quality-and-devops.md)): checks DB + object-storage reachability (distinct from `/health` liveness); graceful shutdown drains in-flight requests + the in-process job queue ([`./10` §6.5](./10-architecture-and-repo.md)).
- [ ] **`/metrics`** finalized ([`./18` §13](./18-testing-quality-and-devops.md)): request rate/latency/error%, DB pool usage, AI cost + safety-outcome counters (from `safety_evaluations`/`ai_requests`, [`./15`](./15-ai-and-asset-pipeline.md)), sync push/pull volume + conflict counts, job-queue depth, **push send success/failure**.
- [ ] **Sentry (server):** unhandled + error-boundary middleware; **PII scrubber** strips phone/name/health fields before send ([`./16`](./16-auth-security-and-privacy.md)); release-tagged to the git tag; sourcemaps uploaded in CI, not served.
- [ ] **pino** structured logs shipped to the aggregator with `requestId` + de-identified `userRef` ([`./18` §13](./18-testing-quality-and-devops.md)); a unit test + log-shape lint prove **no PHI** reaches logs.
- [ ] **`PushSender` adapter** (`server/src/notifications/push.ts`): `FcmPushSender` + `ApnsPushSender` behind a thin interface (mirrors the `AiProvider`/`VerificationProvider` seam, [`./10` §6.3–6.4](./10-architecture-and-repo.md)); a `NoopPushSender` for tests/dev. Reminder dispatch worker ([`./10` §6.5](./10-architecture-and-repo.md)) sends via it.
- [ ] **Telemetry intake endpoint** `POST /v1/telemetry/web-vitals` (§8) for RUM; rate-limited, no PHI, fire-and-forget.
- [ ] **Rate limits** tuned from load testing (§5.7): confirm `/v1/sync/push` 120/min/user ([`./16` §rate-limit](./16-auth-security-and-privacy.md)), `/v1/plans/generate` strict per-user AI cap ([`./15`](./15-ai-and-asset-pipeline.md), [`./11`](./11-data-model-and-api.md)); document final numbers + DB pool size.
- [ ] **Uptime probes** on `/health` + `/ready` (prod) and the static `index.html` of both frontends, with alerting ([`./18` §13](./18-testing-quality-and-devops.md)).
- [ ] **Feature-flag kill-switches** verified live ([`./18` §15](./18-testing-quality-and-devops.md)): `ai_generation_enabled` → safe fallback for all, `payments_enabled` → no charge, `push_enabled`, `community_enabled`.

### 5.5 Controller-frontend

- [ ] **Ops dashboard finalization** ([`./stage-09`](./stage-09-controller-admin.md), `GET /v1/admin/metrics`): signups/retention, **AI daily spend + safety-outcome distribution** (pass/pass_adjusted/regenerate/fallback/blocked), **sync health** (outbox depth, conflicts/day, push failures, sync latency, cursor lag, [`./14` §11.3](./14-offline-first-and-sync.md)), push-send success rate, error-rate/latency tiles.
- [ ] **Release/flag panel:** the `feature_flags` editor ([`./stage-09`](./stage-09-controller-admin.md)) is the launch kill-switch surface — verify edits take effect at runtime (short TTL cache, no redeploy) and are `audit_log`-written.
- [ ] Controller's own (looser, desktop) Lighthouse + bundle budget runs in CI; static-export build check green.
- [ ] Sentry (controller frontend) + RUM optional; PII scrubbing identical policy.

### 5.6 Shared packages

- [ ] `@ohonik/types`: add `WebVitalsReport` schema (§8) + `PushDeviceRegister` already exists ([`./11` §19](./11-data-model-and-api.md)); add `NotificationDeepLink` token type if not present. Fixtures self-validate ([`./18` §8](./18-testing-quality-and-devops.md)).
- [ ] `@ohonik/api-client`: add `telemetry.reportWebVitals()` + `notifications.registerDevice()` typed methods; contract tests ([`./18` §5](./18-testing-quality-and-devops.md)).
- [ ] `@ohonik/design-system`: confirm `useReducedMotion`, `VITE_DISABLE_BACKDROP_BLUR`, `DeviceFrame`-off-in-native, and the `OptimizedImage`/`PlaceholderAsset` `ready` path are production-final; visual-regression + axe pass ([`./18` §7.4–7.5](./18-testing-quality-and-devops.md)).
- [ ] `@ohonik/i18n`: confirm both-locale `common`/`errors` + active-locale namespaces precache at install ([`./17` §6](./17-i18n-and-localization.md)); Bangla webfont in the SW precache; no FOIT (font-display swap).

### 5.7 Load, soak & capacity testing

> Target the two highest-risk surfaces; CI never calls OpenAI ([`./18` §4.3](./18-testing-quality-and-devops.md)) — load tests use **MockProvider** for volume and an opt-in `ai-live-smoke` for contract drift only. Tool: `k6` (or `bombardier`) against a staging server + a dedicated load Postgres; never against prod.

- [ ] **`/v1/sync/push` offline-catch-up profile:** simulate N users each draining a large outbox batch (a full offline day: ~50–100 ops) at reconnect; assert idempotent apply (duplicate `op_id` → no double rows, [`./14` §7.1](./14-offline-first-and-sync.md)), p95 latency target, no DB pool exhaustion, no lost ops.
- [ ] **`/v1/sync/pull` bootstrap profile:** new-device full pull (libraries + a month of logs) paginated; assert cursor monotonicity, `has_more` pagination correctness, apply transaction bounded.
- [ ] **Multi-device convergence under load:** two devices mutate the same entities concurrently; assert per-entity conflict policy holds at volume ([`./14` §8](./14-offline-first-and-sync.md)) with no data loss.
- [ ] **`/v1/plans/generate` profile (MockProvider):** drive the full AI→safety→persist pipeline at concurrency; assert the per-user AI rate limit returns `429` cleanly, the global daily-spend ceiling triggers cache/fallback (never a user error, [`./15` §cost](./15-ai-and-asset-pipeline.md)), and `safety_evaluations` + `ai_requests` are written on every outcome.
- [ ] **Baseline read/auth profile:** `/v1/auth/login`, `/v1/plans/active`, `/v1/library/*`, `/v1/track/day/:date` under expected launch concurrency.
- [ ] **Soak run:** sustained moderate load for ≥2 h to catch memory/connection leaks; watch server RSS, DB connections, job-queue depth; assert flat.
- [ ] Produce a **capacity report**: chosen replica count (≥2, [`./18` §11.4](./18-testing-quality-and-devops.md)), DB pool size, rate-limit values, and the headroom margin; tune and re-run until targets met.

### 5.8 Security review pass

> CI enforcement already exists ([`./18` §16](./18-testing-quality-and-devops.md)); this is the **manual sign-off pass** + final proofs before launch. Deep policy in [`./16`](./16-auth-security-and-privacy.md).

- [ ] **Client-bundle secret-leak proof:** grep built `dist/` + `out/` for `OPENAI_API_KEY`, JWT secrets, `PASSWORD_PEPPER`, S3 creds, payment secrets → must be **absent** (proves locked decision #6; CI-gated, [`./18` §16](./18-testing-quality-and-devops.md)).
- [ ] **Token storage review:** web = httpOnly cookies + CSRF double-submit; native = secure storage (Keystore/Keychain); access/refresh handling + rotation + reuse-detection ([`./16` §3–4](./16-auth-security-and-privacy.md)).
- [ ] **PHI handling:** column-level envelope encryption on sensitive columns ([`./16` §8.2](./16-auth-security-and-privacy.md)); `phi.read`/`phi.export` audit rows on profile reads/exports ([`./11` §7](./11-data-model-and-api.md)); Dexie wipe/scope on user switch + logout ([`./14` §4.2,15](./14-offline-first-and-sync.md)); no PHI in logs/Sentry/SWR cache (scrubber + log-shape lint).
- [ ] **Sync authZ:** every `/sync/*` op scoped to `auth.userId`; client-supplied `user_id` ignored, server stamps ownership ([`./16` §sync authZ](./16-auth-security-and-privacy.md)).
- [ ] **Transport/headers:** HTTPS only, security-headers middleware + static-host headers + CSP for app/controller/**Capacitor webview** ([`./16` §7](./16-auth-security-and-privacy.md)); `connect-src` excludes provider domains.
- [ ] **Dependency + SAST gates green:** `bun audit`/OSV (fail high/critical), gitleaks, CodeQL ([`./18` §16](./18-testing-quality-and-devops.md)).
- [ ] **Rate limit / abuse:** auth strict limits + generic errors (no user enumeration, [`./11` §6](./11-data-model-and-api.md)); AI per-user cap.
- [ ] **Payments** (if enabled at launch): webhook signature verification, no card data stored, provider-ref only ([`./stage-08`](./stage-08-monetization-and-payments.md)).
- [ ] Sign off the security review report; file the residual-risk register.

### 5.9 Backup, restore & DR

- [ ] **Automated Postgres backups:** managed daily snapshot + **PITR (WAL)**; define **RPO ≤ 5 min** (PITR) and **RTO ≤ 1 h** targets; backups encrypted (and PHI columns are already envelope-encrypted, so a backup leak doesn't expose cleartext, [`./16` §8.2](./16-auth-security-and-privacy.md)).
- [ ] **Object storage durability:** R2 versioning/lifecycle for media ([`./18` §11.6](./18-testing-quality-and-devops.md)); media is regenerable from prompt JSON ([`./15`](./15-ai-and-asset-pipeline.md)) so it's a softer durability tier than Postgres.
- [ ] **Restore drill:** restore the latest backup into an isolated environment, run migrations smoke ([`./18` §10.3](./18-testing-quality-and-devops.md)), verify row counts + a sample user's logs/plan/safety rows decrypt correctly; **record measured RTO/RPO** in the drill log.
- [ ] **DR runbook:** failure scenarios (DB loss, region outage, bad migration, object-storage loss) → recovery steps, owner, comms; note the multi-region upgrade path (out of scope to build now, §3).
- [ ] Backup-restore is a **scheduled, periodic drill** (not one-time); add a calendar/runbook entry.

### 5.10 Release engineering & rollout

- [ ] **Versioning:** git tag `v1.0.0`; surface in `/health`, Sentry release, app Settings/About, Capacitor build number ([`./18` §14.1](./18-testing-quality-and-devops.md)); per-package Changesets; `PROMPT_VERSION` + `safety_rules` version snapshot recorded on `ai_requests`/`safety_evaluations` ([`./15`](./15-ai-and-asset-pipeline.md)).
- [ ] **Release runbook** implementing [`./18` §14.2](./18-testing-quality-and-devops.md): merge→CI green→auto-deploy staging→smoke (e2e subset + opt-in `ai-live-smoke`)→tag→**manual approval**→prod: (1) pre-deploy migration job (expand/contract, backward-compatible, [`./18` §11.5](./18-testing-quality-and-devops.md)) (2) server canary→full (3) publish app `dist` + controller `out` to CDN (atomic) (4) post-deploy smoke + watch dashboards.
- [ ] **Static deploy + SW update:** atomic hashed-asset publish + `index.html` swap; clients roll forward via the gated "update available" toast (§5.2).
- [ ] **Mobile staged store rollout:** Android phased rollout (e.g. 10%→50%→100%) + iOS phased release; tie build to the same tag; the JS bundle inside the wrapper is the same `dist/`.
- [ ] **Rollback runbook** implementing [`./18` §14.3](./18-testing-quality-and-devops.md): server = redeploy previous image tag; DB = forward-fix only (never auto-roll a migration; destructive steps deferred a release); static = re-publish previous immutable `dist`/`out` (instant CDN repoint); **bad AI/safety = flip `ai_generation_enabled=false`** (safe fallback for all) or revert a versioned `safety_rules` edit — no redeploy.
- [ ] **Rehearse rollback** in staging (image retag + CDN repoint + flag flip) and record timings.
- [ ] **Branch protection** required checks on `main` all green ([`./18` §10.4](./18-testing-quality-and-devops.md)): `lint`, `typecheck`, `test`, `safety-coverage`, `coverage-gate`, `build`, `e2e`, `a11y`, `lhci-budgets`, `security-scan`.

---

## 6. Data model additions / changes

Minimal — Stage 10 is hardening, not feature work. All canonical entities already exist ([`./11`](./11-data-model-and-api.md)). Additions:

| Change | Table | Detail |
|---|---|---|
| **Device-token storage** (if Stage 5 deferred the column) | `notifications` adjunct / `device_tokens` | `POST /v1/notifications/devices` ([`./11` §19](./11-data-model-and-api.md)) persists `{ user_id, token, platform[android\|ios\|web], last_seen, created_at }`. If a dedicated `device_tokens` table doesn't exist yet, add it here (server-only; **not** synced to Dexie). Flag as an addition to [`./11`](./11-data-model-and-api.md). |
| **Asset image variants + LQIP** | `assets` | Add `variants jsonb` (`{ avif, webp, fallback }` URLs) + `lqip text` (base64 blur / dominant color) to support AVIF/WebP responsive + blur-up (§5.1). Populated by the asset-generation pipeline ([`./15`](./15-ai-and-asset-pipeline.md)); `placeholder` rows leave them null. Read-only mirror in Dexie `assets` ([`./14` §4.3](./14-offline-first-and-sync.md)). |
| **No web-vitals persistence by default** | (none) | RUM (§8) is aggregated to the metrics/analytics sink, **not** a durable PHI-bearing table. If sampled persistence is wanted later, add a non-PHI `web_vitals_samples` table — out of scope now. |

All schema changes are **drizzle-kit generated, committed migrations** ([`./10` §7](./10-architecture-and-repo.md)), backward-compatible (expand/contract, [`./18` §11.5](./18-testing-quality-and-devops.md)).

---

## 7. API endpoints added

Consistent with [`./11`](./11-data-model-and-api.md) (`/v1/...` prefix, Zod-validated from `@ohonik/types`, `ApiError` shape).

| Method | Path | Auth | Req | Res |
|---|---|---|---|---|
| `GET` | `/ready` | none (orchestrator) | — | `200 { ok, db, storage }` / `503` if a dependency is down ([`./18` §11.4](./18-testing-quality-and-devops.md)) |
| `GET` | `/metrics` | internal (network-scoped, not public) | — | Prometheus-style text exposition ([`./18` §13](./18-testing-quality-and-devops.md)) |
| `POST` | `/v1/telemetry/web-vitals` | user (or anon-allowed, rate-limited) | `WebVitalsReport { metric: 'LCP'\|'INP'\|'CLS'\|'FCP'\|'TTFB', value, route, deviceClass?, locale, appVersion }` | `202 { ok: true }` — fire-and-forget; **no PHI**; aggregated to RUM sink |
| `POST` | `/v1/notifications/devices` | user | `PushDeviceRegister { token, platform }` ([`./11` §19](./11-data-model-and-api.md)) | `201 { id }` — register FCM/APNs token (Stage 5 modelled; Stage 10 sends) |

**Already specified, exercised here (no new endpoints):** `/health` ([`./10`](./10-architecture-and-repo.md)), `/v1/sync/push` + `/v1/sync/pull` (load/soak target, [`./14`](./14-offline-first-and-sync.md)), `/v1/plans/generate` (load/soak + flag kill-switch, [`./15`](./15-ai-and-asset-pipeline.md)), `/v1/admin/metrics` + `/v1/admin/feature-flags` (controller dashboards + kill-switches, [`./11` §21](./11-data-model-and-api.md)), `/v1/notifications/*` (push tap → deeplink).

---

## 8. URL routes & UI states added

No new top-level hash routes — Stage 10 hardens existing ones. Small **overlay** additions, all using canonical conventions from [`./13` §3](./13-url-routing-and-navigation.md):

| UI state | URL | Policy | Notes |
|---|---|---|---|
| Install prompt sheet | `#/today?sheet=install-app` | PUSH | Triggered from `beforeinstallprompt` capture; Back dismisses (web only; suppressed in native shell) |
| Update-available toast | (no URL) | — | Transient `Toast`, **not** URL-driven ([`./12` §11.4](./12-design-system-and-ui.md), [`./13` §0](./13-url-routing-and-navigation.md)) |
| Offline route fallback | any `#/...` network-gated dest | — | Route always resolves; renders an **offline state** (`ErrorState` offline variant) rather than failing ([`./13` §9.3](./13-url-routing-and-navigation.md)) — verified, not new |
| Sync-conflict review (existing) | `#/settings?modal=sync-conflicts` | PUSH | Confirm production-final ([`./14` §11.1](./14-offline-first-and-sync.md)) |
| Notification deep-link targets | e.g. `#/today?sheet=checkin`, `#/track?sheet=log-water` | per param | Native push tap → `appUrlOpen` → `router.navigate` ([`./13` §9.2](./13-url-routing-and-navigation.md)) |

The **Capacitor hardware-Back contract** (overlays as history entries; `#/today`, `#/v1/auth/login`, `#/intake` step 1 are nav roots; double-back-to-exit) is implemented and smoke-tested here per [`./13` §4](./13-url-routing-and-navigation.md).

---

## 9. Offline behavior

Stage 10 makes the offline-first contract from [`./14`](./14-offline-first-and-sync.md) **production-final and load-proven** (no new offline semantics):

- **Offline shell + media cache** finalized (§5.2): any `#/` deep link cold-boots offline; once-seen media plays offline (cache-first + LRU); placeholders render with no network ([`./14` §10](./14-offline-first-and-sync.md)).
- **Sync engine** load/soaked (§5.7): idempotent push, paginated pull, per-entity conflict policy, poison-op quarantine, **no data loss** under reconnect/multi-device volume ([`./14` §7–8,16](./14-offline-first-and-sync.md)).
- **Background Sync** registered; on Capacitor (esp. iOS WebView) **foreground + reconnect triggers are primary** ([`./14` §10.4,12](./14-offline-first-and-sync.md)) — wired via `appStateChange`/`@capacitor/network` (§5.3).
- **Quota & persistence**: `storage.persist()` + headroom monitoring + eviction recovery verified in the prod build; unsynced data exempt from pruning ([`./14` §14](./14-offline-first-and-sync.md)).
- **Telemetry & push are network-only** by design: `/v1/telemetry/web-vitals` is fire-and-forget (dropped offline, no queue); push registration retries on reconnect; neither blocks the offline daily loop.
- **No PHI in any SW/SWR cache** (proved in the security review, §5.8) so logout/user-switch can't leak cached health data ([`./14` §10.3,15](./14-offline-first-and-sync.md)).

---

## 10. AI / asset involvement

No new AI generation in this stage; involvement is **operational + the image-derivative tail of the asset pipeline**:

- **Load/soak the generation pipeline** (§5.7) via MockProvider; verify cost ceiling → cache/fallback (never a user error), rate-limit `429`s, and the always-written `ai_requests` + `safety_evaluations` audit rows ([`./15` §cost](./15-ai-and-asset-pipeline.md), [`./18` §3](./18-testing-quality-and-devops.md)).
- **AI kill-switch** (`ai_generation_enabled=false`) verified to serve the **safe fallback template** for everyone — the launch-day blast-radius control ([`./15` §5.6](./15-ai-and-asset-pipeline.md), [`./18` §15](./18-testing-quality-and-devops.md)).
- **Asset image pipeline tail:** when real assets are batch-generated later, derivatives (AVIF/WebP/fallback) + LQIP are produced and written to `assets.variants`/`assets.lqip` (§6); `PlaceholderAsset` `ready` path consumes them for blur-up + responsive `srcset` (§5.1). Until then, branded labelled placeholders render (locked decision #10) with zero CLS — no AI on the client.
- **AI-cost + safety-outcome dashboards** surfaced in the controller ([`./stage-09`](./stage-09-controller-admin.md), §5.5) and alerted on (daily-spend ceiling, fallback-rate spike, [`./18` §13](./18-testing-quality-and-devops.md)).

---

## 11. i18n keys / namespaces added

Small additions to existing namespaces ([`./17` §4](./17-i18n-and-localization.md)); English filled, Bangla key present with `en` fallback.

| Namespace | Keys (illustrative) |
|---|---|
| `common` | `common.pwa.install.title`, `common.pwa.install.body`, `common.pwa.install.cta`, `common.pwa.install.ios_hint`, `common.pwa.update.title`, `common.pwa.update.cta`, `common.offline.banner`, `common.exit.confirm` (double-back-to-exit toast) |
| `errors` | `errors.offline.network_required` (for network-gated routes), `errors.update.failed` |
| `settings` | `settings.notifications.enable`, `settings.notifications.permission_denied`, `settings.about.version` |
| `tracking` | (reuse) reminder/notification copy already lands here ([`./stage-05`](./stage-05-daily-loop-and-tracking.md)) — push notification titles/bodies are localized server-side per the user's `profiles.locale` ([`./17` §server-localized](./17-i18n-and-localization.md)) |

> **Push copy is localized server-side** (the device may receive it while the app is closed) using the user's stored locale ([`./17`](./17-i18n-and-localization.md)); in-app strings use the client bundles. Both-locale `common`/`errors` precache at install so an offline language switch keeps these working ([`./17` §6](./17-i18n-and-localization.md)).

---

## 12. Analytics / telemetry events

Two streams ([`./18` §13](./18-testing-quality-and-devops.md), [`./14` §11.3](./14-offline-first-and-sync.md)) — all **de-identified, no PHI**:

**RUM (field Core Web Vitals)** → `POST /v1/telemetry/web-vitals`, dimensioned by `route`, `deviceClass`, `locale`, `appVersion`:
- `web_vitals.lcp`, `web_vitals.inp`, `web_vitals.cls`, `web_vitals.fcp`, `web_vitals.ttfb` — validates the §5.1 lab budgets against real Bangladesh devices/networks.

**Product / ops events** (client → analytics when online; server-side counters on `/metrics`):
| Event | Source | Why |
|---|---|---|
| `pwa.install.prompted` / `pwa.install.accepted` / `pwa.install.dismissed` | client | install funnel |
| `pwa.update.shown` / `pwa.update.accepted` | client | update-flow adoption |
| `app.launch` `{ shell: 'web'\|'pwa'\|'native', appVersion }` | client | install/wrapper mix |
| `push.permission.granted` / `push.permission.denied` / `push.device.registered` | client | push opt-in funnel |
| `push.delivered` / `push.opened` `{ deeplink }` | client/server | push effectiveness + deep-link routing |
| `nav.back.root_exit` | client | how often users hit the exit-confirm (Back-contract health) |
| `sync.push_latency_ms` / `sync.outbox_depth` / `sync.conflict` / `sync.poison_op` | server (`/sync/*`) + client | sync health at launch ([`./14` §11.3](./14-offline-first-and-sync.md)) |
| `ai.generate.outcome` `{ pass\|pass_adjusted\|regenerate\|fallback\|blocked }`, `ai.cost_usd` | server | safety-outcome + cost dashboards ([`./15`](./15-ai-and-asset-pipeline.md)) |
| `release.deploy` / `release.rollback` | CI/ops | release tracking, Sentry release correlation |

---

## 13. (covered above — telemetry events in §12)

---

## 14. Acceptance criteria / Definition of Done (production launch DoD)

**Performance**
- [ ] LHCI CWV budgets pass at `error` level on mobile + tablet (LCP ≤ 2.5 s, INP/TBT ≤ 200 ms, CLS ≤ 0.1, FCP ≤ 1.8 s, perf ≥ 90, a11y ≥ 95, PWA passes) — `lhci-budgets` is a required `main` check.
- [ ] Initial app-frontend JS (gzip) ≤ 200 KB; every lazy route chunk ≤ 120 KB; `motion`/charts/confetti/video are code-split (proven by the committed bundle report); `lucide-react` namespace imports rejected by lint.
- [ ] Lists > 50 rows virtualized; Dexie reads hit indexes; sync/bootstrap/chart-aggregation off the main thread (no hot-path long task > 50 ms).
- [ ] Real assets render AVIF/WebP responsive + blur-up with CLS ≈ 0; placeholders render with zero network and zero CLS.

**PWA**
- [ ] Installable (manifest + maskable icons + SW); offline shell cold-boots any `#/` deep link; `offline.html` fallback present; gated update toast rolls clients forward without losing in-progress state.
- [ ] Workbox runtime caching matches [`./14` §10](./14-offline-first-and-sync.md): media cache-first + LRU; SWR only for non-sensitive GETs; auth/sync/generate/payments/PHI = NetworkOnly (no PHI cached after logout — proven).

**Mobile (Capacitor)**
- [ ] Android + iOS builds wrap the same `dist/`; hardware Back unwinds overlays one layer at a time then double-back-to-exit at root (real-device smoke, [`./13` §12](./13-url-routing-and-navigation.md)).
- [ ] Splash/icons/status-bar/safe-areas native-correct; `DeviceFrame` off in native; keyboard doesn't cover inputs.
- [ ] Tokens in secure storage (refresh never in JS-readable storage); logout wipes secure storage + Dexie + session caches.
- [ ] Native push registers, sends (behind `push_enabled`), tap deep-links via `appUrlOpen`; reminder local/remote de-dupe documented + working; deep links (App/Universal Links) resolve.

**Server / ops / observability**
- [ ] `/health` + `/ready` live; graceful shutdown drains; ≥2 prod replicas; rate limits + DB pool tuned from load tests.
- [ ] Sentry (server + both frontends) release-tagged, PII-scrubbed, sourcemaps uploaded-not-served; pino logs de-identified (PHI-in-logs test passes); `/metrics` exposes request/AI-cost/safety-outcome/v1/sync/push counters; uptime probes + alert rules active; controller dashboards live.

**Security & privacy**
- [ ] Security review report signed off; `security-scan` (bun audit/OSV, gitleaks, CodeQL, **client-bundle secret-leak**, log-PII) all required + green; PHI envelope-encrypted; sync authZ proven (token-stamped ownership); CSP/headers incl. Capacitor webview.

**Load / soak / capacity**
- [ ] `/v1/sync/push` + `/v1/sync/pull` meet latency/throughput targets under offline-catch-up + multi-device volume with zero data loss + idempotent apply; `/v1/plans/generate` degrades to cache/fallback at the cost ceiling and rate-limits cleanly; soak run flat (no leaks); capacity report committed.

**Data durability / DR**
- [ ] Automated encrypted Postgres backups + PITR; **restore drill completed** with measured RTO ≤ 1 h / RPO ≤ 5 min logged; object-storage durability configured; DR runbook filed.

**Release**
- [ ] `v1.0.0` tagged + surfaced (`/health`, Sentry, Settings/About, build number); staged rollout executed (server canary→full, atomic static deploy + SW prompt, mobile phased store rollout); **rollback rehearsed** (image retag + CDN repoint + flag kill-switch + safety-rule revert); release + rollback runbooks committed; all `main` required checks green.
- [ ] Feature-flag kill-switches verified live (`ai_generation_enabled`, `payments_enabled`, `push_enabled`, `community_enabled`).

---

## 15. Test plan

Per [`./18`](./18-testing-quality-and-devops.md). Stage 10 adds **production-readiness** tests on top of the existing pyramid (the safety 100% gate, contract, offline e2e, a11y, visual all remain required).

**Unit / component (vitest + Testing Library)**
- [ ] PWA install-prompt hook: captures `beforeinstallprompt`, shows/dismisses sheet, suppressed in native shell.
- [ ] Update-flow handler: SW `waiting` → toast → accept → `skipWaiting`+`claim`+reload (mocked SW).
- [ ] `OptimizedImage`/`PlaceholderAsset` `ready`: emits `<picture>` AVIF/WebP/fallback `srcset`, blur-up cross-fade, reserves aspect-ratio (no CLS).
- [ ] Native shims (mocked Capacitor): back-button → `history.back` vs exit-confirm; `appUrlOpen` → `router.navigate`; push tap → deeplink nav; secure-storage token read/write/wipe.
- [ ] `WebVitalsReport` / `PushDeviceRegister` schema parse + api-client method shaping (contract tests, [`./18` §5](./18-testing-quality-and-devops.md)).

**Integration (bun test + test DB)**
- [ ] `POST /v1/telemetry/web-vitals` accepts valid report, rejects PHI-shaped payloads, rate-limited, fire-and-forget `202`.
- [ ] `POST /v1/notifications/devices` registers a token; `PushSender` (Noop in tests) invoked by the reminder dispatch worker; `push_enabled=false` → no send.
- [ ] `/ready` returns `503` when DB/storage stub is down; `200` when up.
- [ ] Migration smoke for the `assets.variants/lqip` + `device_tokens` additions; `drizzle-kit generate` shows no drift ([`./18` §11.5](./18-testing-quality-and-devops.md)).

**E2E (Playwright)**
- [ ] **PWA/installability** ([`./18` §7.3](./18-testing-quality-and-devops.md)): manifest + SW registration; hard reload offline still boots the hash-routed shell; `offline.html` fallback.
- [ ] **Update flow:** new SW → toast appears → accept → app reloads on new version.
- [ ] **Navigation/Back contract** ([`./13` §12](./13-url-routing-and-navigation.md)): drawer→modal→sheet, Back 3×, URL unwinds, no exit until root; deep-link `#/plan/diet?modal=doctor-summary` cold-restores.
- [ ] **Offline/sync** (re-run the [`./14` §16](./14-offline-first-and-sync.md) suite against the production build): offline read, optimistic write, idempotent drain, pull catch-up, conflict policy, media cache, Background Sync.
- [ ] **Perf budgets** (LHCI in CI, §5.1) — required check.

**Capacitor smoke (real devices, manual + automated where possible)**
- [ ] Android + iOS: hardware Back unwinds overlays then double-back-to-exit; splash/icon/safe-area correct; secure-storage login persists across cold start; push received + tap deep-links; deep link from a browser opens the right screen; offline daily loop works in the webview.

**Load / soak (k6, staging)**
- [ ] The §5.7 profiles run as a (non-merge-path) scheduled/manual workflow; results compared to capacity targets; regressions block the release (manual gate).

**DR**
- [ ] Restore-drill executed and logged (§5.9) before launch sign-off.

---

## 16. Risks & mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| **iOS WebView Background Sync unreliable** → offline writes don't drain until next foreground | High | Med | Foreground + reconnect are the **primary** triggers ([`./14` §12](./14-offline-first-and-sync.md)); Background Sync is best-effort; outbox is durable + idempotent so nothing is lost, only delayed; sync-status pill reassures the user ([`./14` §11.2](./14-offline-first-and-sync.md)). |
| **`backdrop-filter` janky / unsupported on low-end Android** | High | Med | `@supports` opaque fallback (mandatory) + `VITE_DISABLE_BACKDROP_BLUR` kill-switch shipped **on** for detected low-end devices ([`./12` §6,14.4](./12-design-system-and-ui.md)); blur only on fixed chrome. |
| **CWV budget regressions creep in over time** | Med | Med | LHCI + `size-limit` are **required, failing** `main` checks ([`./18` §12](./18-testing-quality-and-devops.md)); RUM validates lab budgets against real devices; >5% initial-JS regression fails. |
| **A bad AI/safety change ships at launch** | Low | **High** | `ai_generation_enabled=false` flips everyone to the safe fallback template instantly (no redeploy); versioned `safety_rules` revert; the safety suite is a 100%-coverage required gate ([`./18` §3,15](./18-testing-quality-and-devops.md), [`./15`](./15-ai-and-asset-pipeline.md)). |
| **AI cost spike / provider outage under launch traffic** | Med | High | Response cache + per-user/day cap + global daily-spend ceiling → cache/fallback (never a user error); alert on spend + fallback-rate ([`./15` §cost](./15-ai-and-asset-pipeline.md)); load-tested with MockProvider (§5.7). |
| **Secret leaks into a client bundle** (violates locked decision #6) | Low | **High** | CI client-bundle secret-leak grep is a required gate ([`./18` §16](./18-testing-quality-and-devops.md)); only `VITE_*`/`NEXT_PUBLIC_*` reach clients; manual security review confirms. |
| **PHI exposure** (logs, Sentry, SW cache, DB backup) | Low | **High** | PII scrubber + log-shape lint + PHI-in-logs test; SW NetworkOnly for PHI; column-level envelope encryption so even a backup leak is ciphertext ([`./16`](./16-auth-security-and-privacy.md), §5.8). |
| **Data loss on device eviction / quota pressure** | Med | High | `storage.persist()`, unsynced data exempt from pruning, eviction-recovery re-bootstrap ([`./14` §14](./14-offline-first-and-sync.md)); server is source of truth; restore drill proves server-side durability. |
| **Hardware Back exits the app instead of closing an overlay** (the #1 "broken webview" feeling) | Med | High | Overlays **are** history entries ([`./13` §4](./13-url-routing-and-navigation.md)) — no parallel registry; real-device smoke test in the DoD; lint guard against `useState`-backed `isOpen`. |
| **Static-export deep-refresh 404 on the controller** | Low | Med | `trailingSlash: true` + per-folder `index.html` or host fallback ([`./13` §13](./13-url-routing-and-navigation.md), [`./stage-09`](./stage-09-controller-admin.md)); app-frontend is hash-routed so it's immune. |
| **Bad migration during rollout** | Low | High | Expand/contract, backward-compatible, pre-deploy migration job; never auto-roll in prod (forward-fix); destructive steps deferred a release so app rollback stays safe ([`./18` §11.5,14.3](./18-testing-quality-and-devops.md)); restore drill as last resort. |
| **App-store review rejection / signing issues delaying launch** | Med | Med | Engineering listing artifacts + data-safety form prepared early (§5.3); phased store rollout; web PWA is a fully functional fallback channel that ships independently of store timelines. |
| **Push permission denial → users miss reminders** | High | Low | **Local** notifications (Stage 5) cover reminders without remote push; remote push is additive; permission requested post-onboarding (higher opt-in); de-dupe avoids double-firing. |

---

*This is the terminal build stage. On a green launch DoD (§14), tag `v1.0.0` and execute the staged rollout (§5.10). The master index — [`./00-index-and-overview.md`](./00-index-and-overview.md) — links here as the launch milestone.*
