# 13 — URL Routing & Navigation

> **Purpose:** The single source of truth for how navigation works in **app-frontend** — hash routing, the full route map, the query-param UI-state layering conventions, the `useUrlState` hook + URL-driven overlay primitives, and exactly how this makes the Capacitor hardware Back button, deep links, and offline restore behave natively. Includes a short routing note for **controller-frontend**.
>
> **Reads with:** [`./10-architecture-and-repo.md`](./10-architecture-and-repo.md) · [`./12-design-system-and-ui.md`](./12-design-system-and-ui.md) · [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md) · [`./16-auth-security-and-privacy.md`](./16-auth-security-and-privacy.md) · [`./17-i18n-and-localization.md`](./17-i18n-and-localization.md) · stages [`./stage-00-foundations.md`](./stage-00-foundations.md), [`./stage-01-auth-and-profile.md`](./stage-01-auth-and-profile.md), [`./stage-02-intelligent-intake.md`](./stage-02-intelligent-intake.md), [`./stage-09-controller-admin.md`](./stage-09-controller-admin.md), [`./stage-10-perf-pwa-packaging-release.md`](./stage-10-perf-pwa-packaging-release.md)

---

## 0. The one rule that drives everything

> **Every navigable UI state lives in the URL.** Steps/wizards, modals, drawers/sidebars, tabs, bottom-sheets, filters/sort, and detail panels are all encoded in `hash path + query params`. Nothing that the user can "go back" out of is held in React state or `zustand` alone.

Why this is non-negotiable for Ohonik Care:

1. **Capacitor / Android hardware Back must feel native.** On Android the OS back gesture/button maps onto the browser history stack. If a modal or wizard step is *not* a history entry, Back will exit the whole app instead of closing the overlay — the #1 cause of "this webview feels broken." Encoding overlays as history entries makes Back close them, one layer at a time, exactly like a native app.
2. **Offline-first deep restore.** A user can be killed by the OS mid-flow, relaunch offline, and land back on the exact step/modal they left, because the URL fully describes the screen (see [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md)).
3. **Shareable / resumable flows.** "Continue your intake" links, notification deep-links, and `?modal=paywall&plan=annual` campaign links all just work.

`zustand` is allowed **only** for ephemeral, non-navigable UI state (e.g. a transient toast queue, an in-flight drag position, a focus ring) — never for anything Back should dismiss.

---

## 1. Router setup (HashRouter only)

We use **`react-router` v7 in HashRouter mode**. Hash routing is locked because the apps are statically built and served from object storage / a webview with no server-side routing, and Capacitor loads from a `file://`-style origin where the path portion is fixed.

```tsx
// app-frontend/src/app/router.tsx
import { createHashRouter, RouterProvider } from 'react-router';
import { rootRoutes } from './routes';

export const router = createHashRouter(rootRoutes, {
  // Future flags enabled in stage-00; see ./stage-00-foundations.md
});

export function AppRouter() {
  return <RouterProvider router={router} />;
}
```

```tsx
// app-frontend/src/main.tsx (shape)
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>     {/* @tanstack/react-query */}
      <I18nProvider>                                {/* @ohonik/i18n */}
        <ThemeProvider>                             {/* light/dark, ./12 */}
          <SyncProvider>                            {/* outbox/pull, ./14 */}
            <AppRouter />
          </SyncProvider>
        </ThemeProvider>
      </I18nProvider>
    </QueryClientProvider>
  </StrictMode>,
);
```

**Anatomy of a URL** (everything after `#` is owned by us; query lives on the hash, not the document search):

```
https://app.ohonik.care/#/plan/diet?tab=day-3&sheet=meal&id=meal_8842
└────────── origin ──────────┘ └ hash path ┘└──────── hash query (UI state) ───────┘
```

> **Convention:** the query string is always parsed from `location.hash` (the part after `?` *inside* the hash), never from `window.location.search`. The `useUrlState` hook (§5) abstracts this so feature code never touches `location` directly.

---

## 2. The full route map (hash paths)

These are the canonical top-level screens. Param names in §3 layer on top of any of them.

| Hash path | Screen | Guard | Code-split chunk | Notes |
|---|---|---|---|---|
| `#/` | Landing / dashboard router | public→redirect | `home` | Logged-out: welcome/value; logged-in: redirects to `#/today` (or `#/intake` if incomplete). |
| `#/v1/auth/register` | Register (phone + name + password) | guest-only | `auth` | See [`./16-auth-security-and-privacy.md`](./16-auth-security-and-privacy.md). |
| `#/v1/auth/login` | Login (phone + password) | guest-only | `auth` | |
| `#/v1/auth/verify` | Phone verification (designed, inactive) | guest-only | `auth` | Hooks for SMS OTP later; today renders a skipped/"coming soon" state. |
| `#/intake` | Intelligent intake wizard | auth + intake-incomplete | `intake` | Step is a query param (`?step=`), see §6.1. Resumable. |
| `#/today` | Daily loop home ("Today") | auth + intake-complete | `today` | Default home for active users. |
| `#/plan/diet` | Diet plan | auth + intake-complete + has-plan | `plan` | Day/slot via `?tab=` + `?sheet=`. |
| `#/plan/exercise` | Exercise plan | auth + intake-complete + has-plan | `plan` | Session/movement via `?tab=` + `?panel=`. |
| `#/track` | Tracking (log meals/workouts/water/check-in) | auth + intake-complete | `track` | Logging sheets via `?sheet=`. |
| `#/progress` | Progress (charts, snapshots, stages) | auth + intake-complete | `progress` | Real client-rendered charts (not AI assets). |
| `#/community` | Community feed / challenges (later stage) | auth + premium-gate | `community` | See [`./stage-07-community-and-coaching.md`](./stage-07-community-and-coaching.md). |
| `#/library/exercises` | Exercise library (browse/search) | auth | `library` | Pre-pulled for offline browse (§9). Filters via `?filter=`. |
| `#/library/foods` | Food library (browse/search) | auth | `library` | Filters via `?filter=`. |
| `#/profile` | Profile & health summary | auth | `profile` | Edit health → re-shapes plan. |
| `#/settings` | Settings (theme, language, account) | auth | `settings` | Sub-areas via `?tab=`. |
| `#/paywall` | Paywall / plan picker | auth | `paywall` | Also reachable as `?modal=paywall` overlay (§7.4). |
| `#/legal/:doc` | Consent / privacy / terms viewer | public | `legal` | `:doc` ∈ `privacy` `terms` `consent`. |
| `#/404` | Not found | public | `home` | Catch-all redirect target. |

Notes:
- **`#/` is a smart redirect**, not a screen with content of its own for logged-in users — the resolver in §8.3 decides `#/today` vs `#/intake`.
- **Deep equipment screens** (e.g. an exercise detail) are **panels/sheets**, not their own paths — a single movement is `#/library/exercises?panel=movement&id=ex_211`, so Back returns to the list scroll position, not the previous list page.
- Add new top-level screens here and nowhere else; cross-link the stage doc that introduces them.

```tsx
// app-frontend/src/app/routes.tsx (shape, lazy + guarded)
import { lazy } from 'react';
import { requireAuth, requireIntakeComplete, requireGuest } from './guards';

export const rootRoutes = [
  { path: '/', lazy: () => import('@/screens/home') },
  {
    path: '/auth',
    loader: requireGuest,
    children: [
      { path: 'register', lazy: () => import('@/screens/v1/auth/register') },
      { path: 'login', lazy: () => import('@/screens/v1/auth/login') },
      { path: 'verify', lazy: () => import('@/screens/v1/auth/verify') },
    ],
  },
  { path: '/intake', loader: requireAuth, lazy: () => import('@/screens/intake') },
  {
    // Authenticated app shell (persistent bottom nav + drawer outlet)
    element: <AppShell />,
    loader: requireIntakeComplete,
    children: [
      { path: '/today', lazy: () => import('@/screens/today') },
      { path: '/plan/diet', lazy: () => import('@/screens/plan/diet') },
      { path: '/plan/exercise', lazy: () => import('@/screens/plan/exercise') },
      { path: '/track', lazy: () => import('@/screens/track') },
      { path: '/progress', lazy: () => import('@/screens/progress') },
      { path: '/community', lazy: () => import('@/screens/community') },
      { path: '/library/exercises', lazy: () => import('@/screens/library/exercises') },
      { path: '/library/foods', lazy: () => import('@/screens/library/foods') },
      { path: '/profile', lazy: () => import('@/screens/profile') },
      { path: '/settings', lazy: () => import('@/screens/settings') },
      { path: '/paywall', lazy: () => import('@/screens/paywall') },
    ],
  },
  { path: '/legal/:doc', lazy: () => import('@/screens/legal') },
  { path: '*', element: <Navigate to="/404" replace /> },
];
```

---

## 3. Query-param layering conventions (verbatim contract)

Layered UI state = query params **on the hash**. These param names and their history policy are **canonical** — every other doc and every component must use these exact names.

| UI concern | Param(s) | Example | History policy |
|---|---|---|---|
| **Wizard / step** | `step` (+ `section`) | `#/intake?step=health&section=kidney` | **PUSH** — each step is a back-able entry |
| **Modal** | `modal` (+ context e.g. `id`) | `#/today?modal=meal&id=meal_8842` | **PUSH** — Back closes the modal |
| **Drawer / sidebar** | `drawer` | `#/today?drawer=menu` | **PUSH** |
| **Bottom-sheet** | `sheet` (+ context) | `#/track?sheet=log-water` | **PUSH** |
| **Tabs** | `tab` | `#/plan/diet?tab=day-3` | **REPLACE** — no history spam |
| **Filters / sort** | `filter`, `sort` | `#/library/foods?filter=veg,budget&sort=protein` | **REPLACE** |
| **Detail panel** | `panel` (+ `id`) | `#/library/exercises?panel=movement&id=ex_211` | **PUSH** |

**Rule of thumb (memorize this):**
> Things the user expects **Back** to dismiss → **PUSH**. Transient view tweaks that Back should *not* treat as a navigation step → **REPLACE**.

Additional canonical rules:

- **Param values are URL-safe tokens**, never opaque blobs. Lists use comma separation (`filter=veg,budget`). IDs are the real entity ids (`id=meal_8842`).
- **One overlay class active per layer.** You can have `?tab=day-3&sheet=meal&id=...` simultaneously (a tab + a sheet), but never `?modal=a&modal=b`. Stacking *different* layers is allowed and intentional (e.g. a sheet opened from within a panel).
- **Closing an overlay = removing its param**, done via `history.back()` when it was PUSHed (so the stack stays clean), or via a `replace` that strips the param when it was REPLACEd. The `<UrlModal>`/`<UrlSheet>`/`<UrlDrawer>` primitives (§7) handle this automatically.
- **Unknown params are preserved**, not stripped, so deep-link campaign params (`?utm=...`, `?ref=...`) survive navigation.
- **Reserved param names** (do not reuse for feature data): `step`, `section`, `modal`, `drawer`, `sheet`, `tab`, `filter`, `sort`, `panel`, `id`. Feature-specific context that rides alongside `modal`/`sheet`/`panel` should use descriptive names (`?modal=meal-swap&mealId=...&dayId=...`).

---

## 4. The history-stack model (why Back is native)

This is the heart of the Capacitor integration. Treat the browser history stack as the navigation stack.

**Each PUSH adds one entry; Back pops one entry; REPLACE mutates the top entry in place.**

Worked example — Nusrat opens the menu, then taps a meal, then opens a swap sheet:

```
start:                              #/today
open drawer (PUSH):                 #/today?drawer=menu
tap "Today", close drawer (back):  #/today                 ← Android Back here closes drawer
tap a meal (PUSH modal):           #/today?modal=meal&id=meal_8842
tap "swap" (PUSH sheet):           #/today?modal=meal&id=meal_8842&sheet=swap
                                    ────────────────────────────────────────
history stack (top → bottom):
   [3] #/today?modal=meal&id=meal_8842&sheet=swap   ← current
   [2] #/today?modal=meal&id=meal_8842
   [1] #/today
   [0] (app entry)
```

Android Back / iOS swipe / browser Back now unwinds exactly as a user expects:
`swap sheet → meal modal → today`, and one more Back from `#/today` triggers the **app-exit confirmation** (§4.1), not a jarring blank.

### 4.1 Capacitor `backButton` wiring

```ts
// app-frontend/src/native/back-button.ts
import { App } from '@capacitor/app';
import { router } from '@/app/router';

export function registerHardwareBack() {
  App.addListener('backButton', ({ canGoBack }) => {
    // canGoBack reflects the webview history; our overlays ARE history entries,
    // so we simply pop. No bespoke "is a modal open?" logic needed.
    if (canGoBack && router.state.location.key !== /* root key */ rootKey) {
      window.history.back();
    } else {
      // At the navigation root: confirm exit (double-back-to-exit pattern).
      confirmExitOrMinimize();
    }
  });
}
```

Because overlays are real history entries, we **do not** maintain a parallel "open overlays" registry to decide what Back should close — the history stack *is* the registry. This is the single biggest reason the webview feels native.

### 4.2 Guarding against accidental app exit

`#/today`, `#/v1/auth/login`, and `#/intake` (step 1) are **navigation roots**. Pressing Back at a root shows a "Press back again to exit" toast and exits on the second press within 2s. Implemented in `confirmExitOrMinimize()`; roots are declared in `app/nav-roots.ts`.

---

## 5. `useUrlState` — the backbone hook

A single hook reads/writes hash query params with an explicit push-vs-replace policy. **All overlay/tab/filter code goes through it; no component touches `location` or `navigate` directly for UI state.**

### 5.1 Core API

```ts
// app-frontend/src/lib/url/useUrlState.ts

type WritePolicy = 'push' | 'replace';

interface UrlStateApi {
  /** Read a single param (null if absent). */
  get(key: string): string | null;
  /** Read a param as a parsed list (comma-separated). */
  getList(key: string): string[];
  /** Read all params as a plain object snapshot. */
  all(): Record<string, string>;
  /**
   * Set/merge params. Pass null to delete a key.
   * policy defaults per the convention table (see resolvePolicy()).
   */
  set(patch: Record<string, string | string[] | null>, policy?: WritePolicy): void;
  /** Remove the given keys (uses history.back if it cleanly pops the top, else replace). */
  remove(keys: string[]): void;
}

export function useUrlState(): UrlStateApi;
```

`set()` always operates on the **current hash path** — it never changes the path, only the query. Changing the path is `navigate('/plan/diet')` (react-router), which is for top-level screen changes only.

### 5.2 Typed helpers built on top

These are the ergonomic primitives features actually use. Each encodes the correct default policy from §3 so call-sites can't get it wrong.

```ts
// Wizard step — PUSH
const { step, section, goToStep, setSection } = useStep('intake');
//   step: string | null; goToStep(id) PUSHes; back() handled by router

// Modal — PUSH; isOpen derived from ?modal===name
const meal = useModal('meal');          // { isOpen, open(ctx?), close, ctx }
meal.open({ id: 'meal_8842' });         // → ?modal=meal&id=meal_8842 (PUSH)
meal.close();                           // → history.back() if top, else strip param

// Drawer — PUSH
const menu = useDrawer('menu');         // { isOpen, open, close }

// Bottom-sheet — PUSH; supports context
const swap = useSheet('swap');          // { isOpen, open(ctx?), close, ctx }

// Tabs — REPLACE
const tab = useTab('day-1');            // { value, set(id) }  set() REPLACEs

// Filters/sort — REPLACE, list-aware, debounced for text inputs
const f = useFilter();                  // { filter:string[], sort:string|null, setFilter, setSort, reset }

// Detail panel — PUSH; context id
const panel = usePanel('movement');     // { isOpen, open(ctx), close, ctx }
```

### 5.3 Reference implementations (shape)

```ts
export function useModal(name: string) {
  const url = useUrlState();
  const isOpen = url.get('modal') === name;
  const ctx = isOpen ? pickCtx(url.all()) : null;
  const open = (extra: Record<string, string> = {}) =>
    url.set({ modal: name, ...extra }, 'push');
  const close = () => closeOverlay(url, ['modal', ...ctxKeys]); // back-if-top else replace-strip
  return { isOpen, ctx, open, close };
}

export function useTab(defaultId: string) {
  const url = useUrlState();
  const value = url.get('tab') ?? defaultId;
  const set = (id: string) => url.set({ tab: id }, 'replace'); // never spams history
  return { value, set };
}

export function useFilter() {
  const url = useUrlState();
  const setFilter = (vals: string[]) =>
    url.set({ filter: vals.length ? vals : null }, 'replace');
  const setSort = (s: string | null) => url.set({ sort: s }, 'replace');
  return {
    filter: url.getList('filter'),
    sort: url.get('sort'),
    setFilter, setSort,
    reset: () => url.set({ filter: null, sort: null }, 'replace'),
  };
}
```

`closeOverlay()` is the smart-close helper: if the overlay param is on the **current top** history entry (the common case, because it was PUSHed and nothing PUSHed on top of it), it calls `history.back()` so the stack stays clean and Back-button intuition holds. If something *was* pushed on top (rare race) it falls back to a `replace` that strips the param. This keeps the history stack honest.

---

## 6. URL-driven wizard: the intelligent intake

The intake (see [`./stage-02-intelligent-intake.md`](./stage-02-intelligent-intake.md)) is the flagship of the URL-state model: a **conditional, branching, resumable** wizard where **each step is a history entry** so Back walks the user backward through their own answers.

### 6.1 Route + params

```
#/intake?step=<id>            ← required; PUSH per step
#/intake?step=health&section=kidney   ← optional sub-section, PUSH
```

Canonical step ids (mirror the journey in `user-journey.md` Part 4):

```
welcome → intent → goal-detail → body-baseline → health → medications →
daily-life → food-world → home-setup → safety-checkpoint → consent → reveal
```

`health` is the branching chapter; sub-sections use `?section=` (e.g. `heart`, `blood-pressure`, `diabetes`, `kidney`, `pregnancy`, `thyroid`, `clotting`, `joints`, `digestive`, `breathing`, `dizziness`, `mental-wellbeing`). `safety-checkpoint` only appears in the stack for red-flag users (pregnancy, CKD, heart, uncontrolled diabetes, very high BP, eating-disorder history, under-18).

### 6.2 Resume from server/Dexie

The current step is **mirrored** into `intake_sessions.current_step` (server) and Dexie, but the **URL is authoritative for the rendered step**. On entering `#/intake` with no `?step=`, the resolver redirects (REPLACE) to the persisted `current_step`, so "Continue your intake" and offline relaunch both land precisely.

```ts
// On mount of /intake with no step:
const resume = intakeSession?.current_step ?? 'welcome';
url.set({ step: resume }, 'replace');   // REPLACE so we don't add a bogus history entry
```

### 6.3 Navigating steps

```ts
const { step, goToStep } = useStep('intake');

function onAnswerNext(nextId: string) {
  persistAnswer();                 // Dexie + outbox (offline-first, ./14)
  goToStep(nextId);                // PUSH → Back returns to the previous question
}
// Back is FREE: the hardware/browser Back pops to the prior step automatically.
```

> **Why PUSH per step:** the journey demands "let people skip and return" and a back button that feels like undo. Because each step is a history entry, the native Back walks the user through *their* path — including only the branches they actually saw — with zero custom back-stack code.

The wizard also writes a tiny `?section=` for follow-ups so that, e.g., Mr. Karim's kidney follow-up is its own back-able entry, and Back returns him to the condition list rather than out of the whole health chapter.

---

## 7. URL-driven overlay primitives

Three components turn URL params into rendered overlays. They share one contract: **open = param present; close = param removed; mount/unmount = pure function of the URL.** This guarantees deep-link restore and correct Back behavior with no imperative `open()/close()` state.

### 7.1 `<UrlModal>`

```tsx
// Renders children only when ?modal === name. Glassmorphic, backdrop-blur (./12).
<UrlModal name="meal" labelledBy="meal-title">
  {({ ctx }) => <MealDetail mealId={ctx.id} />}
</UrlModal>
```
- Mounts when `?modal=meal`; closing calls `closeOverlay` (history.back if top).
- Tapping the scrim or pressing Esc = `close()`.
- Focus trap + restore; `aria-modal`; respects `prefers-reduced-motion` for the open/close transition.

### 7.2 `<UrlSheet>` (bottom-sheet)

```tsx
<UrlSheet name="log-water">
  {() => <WaterLogger />}
</UrlSheet>
```
- Mounts when `?sheet=log-water`. Swipe-down-to-dismiss also calls `close()` (= history.back), so the gesture and the hardware Back agree.

### 7.3 `<UrlDrawer>` (nav menu / sidebar)

```tsx
<UrlDrawer name="menu" side="start">
  {() => <NavMenu />}
</UrlDrawer>
```
- Mounts when `?drawer=menu`. The hamburger calls `useDrawer('menu').open()` (PUSH); Back closes it.

### 7.4 The paywall — dual addressable

The paywall is **both** a screen (`#/paywall`, for campaign deep-links and the settings entry) **and** an overlay (`?modal=paywall`, for inline upsell nudges like Nusrat's Stage-2 prompt). Same component, two mount points; the overlay form PUSHes so Back dismisses the upsell without leaving the screen the user was on.

---

## 8. Guards, resolvers, and redirects

Guards run as **react-router `loader`s** so an unauthenticated deep-link is redirected *before* the screen chunk renders. Guard state comes from the auth/session store hydrated from Dexie (works offline; see [`./16-auth-security-and-privacy.md`](./16-auth-security-and-privacy.md)).

### 8.1 Guard matrix

| Guard | Passes when | Else redirect to |
|---|---|---|
| `requireGuest` | no valid session | `#/today` (or `#/intake` if incomplete) |
| `requireAuth` | valid session (offline-tolerant via stored session) | `#/v1/auth/login?next=<encoded current hash>` |
| `requireIntakeComplete` | session **and** `intake_sessions.status === 'completed'` | `#/intake` (resumes at saved step) |
| `requireHasPlan` | an `active` plan exists for the area | `#/today` with a "generate plan" prompt |
| `requirePremium` (later) | subscription tier ≥ required | `?modal=paywall` (overlay, preserves context) |

### 8.2 `next=` round-trip

`requireAuth` appends `?next=<URL-encoded full hash>` so after login the user returns exactly where they were (including any overlay params). Login success does `navigate(decodeNext() ?? '/today', { replace: true })`.

### 8.3 The `#/` resolver

```
#/  →  no session            → render landing (logged-out value screen)
    →  session, intake done   → REPLACE to #/today
    →  session, intake todo   → REPLACE to #/intake (resumes saved step)
```
All redirects here are **REPLACE** (the entry point should not become a back-target).

---

## 9. Scroll restoration, deep-links & offline restore

### 9.1 Scroll restoration

- **Path change** (top-level screen) → scroll to top, *except* when restoring a back navigation (POP), where we **restore the saved scroll position** of that entry.
- **Overlay open/close** (param-only change on the same path) → **never** scrolls the underlying screen; the screen stays exactly where it was so closing a meal modal returns Nusrat to the same list position.
- Implemented via a `<ScrollRestoration>` that keys on the **path only** (not the full URL), plus a per-list `data-scroll-key` so virtualized library lists restore their offset. Distinguish PUSH/REPLACE/POP via `useNavigationType()`.

### 9.2 Deep-links (web + native + notifications)

- **Web:** any `#/...` URL is directly openable and fully restores its state.
- **Native (Capacitor App URL Open / Universal Links):** the `appUrlOpen` listener parses the incoming link and calls `router.navigate('#/...')`. Notification payloads carry a `deeplink` field (e.g. `#/today?sheet=log-water` for an evening check-in nudge) consumed the same way.
- Because **state = URL**, there is no extra "restore" logic: navigating to the deep-link *is* the restore.

### 9.3 Offline restore

- The webview persists the last URL; on cold relaunch the OS reloads `index.html#<lastHash>`.
- Guards read session/intake status from **Dexie** (no network), so a relaunch offline still resolves correctly and lands on the right screen + overlay.
- Library routes are **pre-pulled** (food_library / exercise_library mirrored in Dexie, see [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md)), so `#/library/foods?filter=veg` renders offline.
- Network-only destinations (community, AI generation, payments/paywall checkout, media) render an **offline state** rather than failing the route — the route itself always resolves.

---

## 10. Code-splitting & prefetch

- **Route-level splitting:** every top-level screen is a `lazy()` chunk (chunk names in §2). Overlays (`<UrlModal>` content) are split too when heavy (e.g. the meal-swap engine, the check-in form).
- **Suspense fallback:** shimmer skeletons (design-system, [`./12-design-system-and-ui.md`](./12-design-system-and-ui.md)), not spinners, respecting `prefers-reduced-motion`.
- **Prefetch policy:**
  - Prefetch the **bottom-nav neighbors** of the current screen on idle (`requestIdleCallback`).
  - Prefetch a chunk on `pointerdown`/touchstart of its nav target (warms before navigation completes).
  - Prefetch the **next likely intake step** chunk while the user answers the current step.
  - Never prefetch network-gated heavy chunks (community, paywall checkout) while offline.
- **Service Worker (vite-plugin-pwa / Workbox)** precaches the app shell + critical route chunks so the first paint of any `#/` route is instant offline (see [`./stage-10-perf-pwa-packaging-release.md`](./stage-10-perf-pwa-packaging-release.md)).

---

## 11. Linking & navigation API (do's and don'ts)

| Intent | Do | Don't |
|---|---|---|
| Go to another screen | `navigate('/plan/diet')` or `<Link to="/plan/diet">` | Mutate `location.hash` by hand |
| Open a modal/sheet/drawer/panel | `useModal('x').open()` / `useSheet`/`useDrawer`/`usePanel` | Hold `isOpen` in `useState`/`zustand` |
| Switch a tab / set a filter | `useTab().set()` / `useFilter().setFilter()` (REPLACE) | PUSH a tab change (history spam) |
| Advance a wizard | `useStep().goToStep()` (PUSH) | Render the next step without a URL change |
| Close any overlay | the primitive's `close()` (→ `history.back` if top) | `navigate(-1)` blindly, or strip the param while siblings exist |
| Read current UI state | `useUrlState()` typed helpers | Parse `window.location` in components |

Lint rule (Biome, [`./18-testing-quality-and-devops.md`](./18-testing-quality-and-devops.md)): a custom check flags direct `location.hash` reads/writes and `useState`-backed `isOpen` for known overlay names, steering everyone to `useUrlState`.

---

## 12. Testing the navigation contract

- **Unit (vitest):** `useUrlState` push/replace policy; `useModal/useTab/useFilter` param encoding; `closeOverlay` back-vs-strip decision; `next=` round-trip.
- **Component (Testing Library):** `<UrlModal>/<UrlSheet>/<UrlDrawer>` mount purely from URL; scrim/Esc/swipe all close via `close()`.
- **E2E (Playwright):**
  - Deep-link `#/today?modal=meal&id=...` cold-loads with the modal open.
  - **Back-button stack test:** open drawer → modal → sheet, press Back 3×, assert URL unwinds and the app does *not* exit until the root.
  - Intake: branch into `health?section=kidney`, press Back, assert return to condition list (not out of intake).
  - Offline restore: kill the SW network, relaunch on a deep URL, assert correct guard resolution and rendered overlay.
- **Capacitor smoke (stage-10):** real Android device — hardware Back unwinds overlays one layer at a time, then double-back-to-exit.

---

## 13. controller-frontend routing (simpler note)

The admin app is **Next.js App Router with `output: 'export'` → 100% static**, desktop-only, **no offline requirement**, and uses **standard path-based routing** (not hash). Because it's statically exported, deep refreshes need a host fallback (or `trailingSlash: true` + `index.html` per folder); configured in [`./stage-09-controller-admin.md`](./stage-09-controller-admin.md).

| Path | Screen |
|---|---|
| `/login` | Admin login |
| `/` | Dashboard |
| `/safety-rules` | Safety rules editor (`safety_rules`) — the most important admin surface |
| `/libraries/exercises`, `/libraries/foods` | Library CRUD |
| `/assets` | Asset / prompt-JSON & generation-job management |
| `/content` | Localized CMS (`app_content`) |
| `/feature-flags` | `feature_flags` |
| `/users` | User lookup (audited, scoped access — [`./16-auth-security-and-privacy.md`](./16-auth-security-and-privacy.md)) |
| `/payments` | Subscriptions & payments overview |

Controller conventions (intentionally lighter than app-frontend):
- **List filters/sort use real query params** (`?status=active&sort=updated`) and **REPLACE** — desktop Back is not a primary affordance, so no overlay-as-history modeling.
- **Modals/drawers may be local component state** here (no Capacitor Back to satisfy), though linkable filters are encouraged for shareable admin views.
- Same `@ohonik/api-client` and `@ohonik/types`; same i18n config from `@ohonik/i18n`.

---

## 14. Quick reference (pin this)

```
PATHS:   #/  #/v1/auth/{register,login,verify}  #/intake  #/today
         #/plan/{diet,exercise}  #/track  #/progress  #/community
         #/library/{exercises,foods}  #/profile  #/settings  #/paywall  #/legal/:doc

PARAMS:  step,section (PUSH) | modal+id (PUSH) | drawer (PUSH) | sheet+ctx (PUSH)
         tab (REPLACE) | filter,sort (REPLACE) | panel+id (PUSH)

RULE:    Back should dismiss it → PUSH.   Transient view tweak → REPLACE.
HOOK:    useUrlState() → useStep/useModal/useDrawer/useSheet/useTab/useFilter/usePanel
OVERLAY: <UrlModal> <UrlSheet> <UrlDrawer>  (open=param present; close=remove param)
NATIVE:  overlays ARE history entries ⇒ Android Back unwinds them natively, no custom stack.
```
