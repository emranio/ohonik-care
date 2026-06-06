# 12 — Design System & UI

**Purpose:** The definitive, build-ready visual contract for Ohonik Care — tokens, themes, motion, the `@ohonik/design-system` Tailwind v4 preset, and the primitive component library every screen is assembled from.

**Reads with:** [`./10-architecture-and-repo.md`](./10-architecture-and-repo.md) · [`./13-url-routing-and-navigation.md`](./13-url-routing-and-navigation.md) · [`./15-ai-and-asset-pipeline.md`](./15-ai-and-asset-pipeline.md) (PlaceholderAsset prompt JSON) · [`./17-i18n-and-localization.md`](./17-i18n-and-localization.md) (font swapping) · [`./18-testing-quality-and-devops.md`](./18-testing-quality-and-devops.md) (visual/a11y tests) · stage docs reference these primitives by name.

> **Audience:** engineers building UI in `app-frontend` (React 19 + Vite, hash routing, offline-first, tablet/mobile) and `controller-frontend` (Next.js static export, desktop). Both consume `@ohonik/design-system`. Use the token and component names here **verbatim**.

---

## 0. Principles (the contract in one breath)

1. **Tokens are CSS variables; Tailwind v4 is CSS-first.** Every color/space/radius/shadow/motion value is a CSS custom property declared in `@theme` and `:root`/`[data-theme]`. No hard-coded hex in components.
2. **Semantic over raw.** Components reference *roles* (`--color-bg`, `--color-primary`, `--color-text`) not raw ramp steps (`--green-600`). Roles re-point per theme; raw ramp stays fixed. This is what makes light/dark a one-attribute flip.
3. **Make it live, safely.** Gradients, brand-tinted glows, shimmer skeletons, celebratory streak moments — but **transform/opacity only**, and everything degrades under `prefers-reduced-motion`.
4. **Mobile-first, tablet-adaptive, framed on desktop.** `app-frontend` is designed for a webview (Capacitor); on wide screens it renders inside a centered phone/tablet **device frame**. `controller-frontend` is a real desktop admin.
5. **Framework-agnostic primitives.** `@ohonik/design-system` ships plain React + the Tailwind preset — no router, no react-query, no Dexie imports. It works in both Vite and Next.
6. **Theme is persisted, never in the URL.** Theme + locale live in `localStorage` (and a cookie mirror for controller SSR-export hydration). The URL is for *navigable* state only (see `./13`).
7. **Accessible by default.** WCAG 2.1 AA contrast, visible focus rings, 44×44px min touch target, labelled controls, reduced-motion honored, no color-only signaling.

---

## 1. Color — the Greens-7 scale (50–900)

Five anchors are locked by the brief; intermediate steps (100/300/500/700/800) are filled by perceptual interpolation (OKLCH-aware, eyeballed to keep the ramp even). These are the **raw** brand ramp — fixed across themes.

| Step | HEX | RGB | Role hint |
|---|---|---|---|
| `green-50`  | `#EDF8E9` | `237,248,233` | **anchor** — lightest tint, light-mode page wash |
| `green-100` | `#DBF0D2` | `219,240,210` | subtle fills, hover wash |
| `green-200` | `#C7E9C0` | `199,233,192` | **anchor** — chips, borders (light) |
| `green-300` | `#9DDA94` | `157,218,148` | interpolated |
| `green-400` | `#6EC970` | `110,201,112` | **anchor** — primary accent / dark-mode primary |
| `green-500` | `#42AA5B` | `66,170,91`   | interpolated — hover for 600 |
| `green-600` | `#238B45` | `35,139,69`   | **anchor** — primary brand, buttons, glow tint |
| `green-700` | `#176B38` | `23,107,56`   | interpolated — pressed primary |
| `green-800` | `#0B4C29` | `11,76,41`    | interpolated — deep surfaces (dark) |
| `green-900` | `#002D19` | `0,45,25`     | **anchor** — deepest, dark-mode page bg base |

**Neutrals — "Slate-warm" (greenish-neutral so the UI reads as one family).** Tuned slightly toward green so cards/text don't feel foreign next to the brand ramp.

| Step | HEX (light-leaning) |
|---|---|
| `neutral-0`   | `#FFFFFF` |
| `neutral-50`  | `#F6F8F5` |
| `neutral-100` | `#ECF1EA` |
| `neutral-200` | `#DCE4D9` |
| `neutral-300` | `#C2CDBE` |
| `neutral-400` | `#97A691` |
| `neutral-500` | `#6E7E68` |
| `neutral-600` | `#52614D` |
| `neutral-700` | `#3A4736` |
| `neutral-800` | `#222C20` |
| `neutral-900` | `#121A11` |
| `neutral-950` | `#0A0F09` |

**Accent / functional ramps** (each needs 100/400/600/700 minimum for fill + text + border + hover):

| Token | Use | 100 | 400 | 600 | 700 |
|---|---|---|---|---|---|
| `accent` (fresh lime) | celebratory/streak, secondary CTAs | `#F0FBD8` | `#A9E34B` | `#74B816` | `#5C9211` |
| `info` (teal/cyan) | tips, water/hydration, neutral info | `#D7F3F0` | `#3BC9C0` | `#0CA399` | `#087F77` |
| `warning` (amber) | "confirm with doctor" caution, soft flags | `#FEF3C7` | `#FBBF24` | `#D97706` | `#B45309` |
| `danger` (warm red) | hard allergen exclusions, errors, destructive | `#FEE2E2` | `#F87171` | `#DC2626` | `#B91C1C` |
| `safety` (= `info` deep) | safety-layer badges/banners | reuse `info` ramp + `--color-safety` role | | | |

> **Safety semantics, not alarm.** Per the user journey, safety moments must "build trust, not fear." `safety`/`info` (calm teal) is the default skin for safety banners and the "confirm with your doctor" checkpoint. `danger` is reserved for true blockers (hard allergen exclusion, validation errors), never for the conservative-mode banner.

---

## 2. Semantic color roles (light **and** dark)

Components only ever use these role variables. Switching `data-theme` re-points them. Declared in `@ohonik/design-system/theme.css`.

```css
:root, [data-theme="light"] {
  /* surfaces */
  --color-bg:            var(--green-50);     /* app page wash */
  --color-bg-subtle:     var(--neutral-50);
  --color-surface:       var(--neutral-0);    /* cards, sheets */
  --color-surface-2:     var(--neutral-50);   /* nested/raised */
  --color-surface-inset: var(--neutral-100);  /* wells, inputs */
  --color-glass:         rgba(255,255,255,.62); /* glassmorphism base */
  --color-glass-border:  rgba(255,255,255,.55);
  --color-overlay:       rgba(10,15,9,.45);   /* scrim behind modal/sheet */

  /* text */
  --color-text:          var(--neutral-900);
  --color-text-muted:    var(--neutral-600);
  --color-text-subtle:   var(--neutral-500);
  --color-text-on-brand: var(--neutral-0);    /* text on green-600 */
  --color-text-on-accent: var(--neutral-900);

  /* brand */
  --color-primary:        var(--green-600);
  --color-primary-hover:  var(--green-500);
  --color-primary-press:  var(--green-700);
  --color-primary-subtle: var(--green-100);   /* tinted fills/badges */
  --color-on-primary:     var(--neutral-0);
  --color-accent:         var(--accent-600);
  --color-accent-subtle:  var(--accent-100);

  /* lines & focus */
  --color-border:        var(--neutral-200);
  --color-border-strong: var(--neutral-300);
  --color-ring:          var(--green-500);    /* focus ring */

  /* functional */
  --color-info:    var(--info-600);    --color-info-subtle:    var(--info-100);
  --color-success: var(--green-600);   --color-success-subtle: var(--green-100);
  --color-warning: var(--warning-600); --color-warning-subtle: var(--warning-100);
  --color-danger:  var(--danger-600);  --color-danger-subtle:  var(--danger-100);
  --color-safety:  var(--info-700);    --color-safety-subtle:  var(--info-100);

  color-scheme: light;
}

[data-theme="dark"] {
  --color-bg:            var(--green-900);    /* #002D19 deep base */
  --color-bg-subtle:     var(--neutral-950);
  --color-surface:       #0E2018;             /* green-tinted dark card */
  --color-surface-2:     #12281D;
  --color-surface-inset: #0A1A12;
  --color-glass:         rgba(8,24,16,.55);
  --color-glass-border:  rgba(110,201,112,.16);
  --color-overlay:       rgba(0,0,0,.6);

  --color-text:          var(--neutral-50);
  --color-text-muted:    var(--neutral-300);
  --color-text-subtle:   var(--neutral-400);
  --color-text-on-brand: var(--neutral-0);
  --color-text-on-accent: var(--neutral-900);

  --color-primary:        var(--green-400);   /* brighter so it pops on dark */
  --color-primary-hover:  var(--green-300);
  --color-primary-press:  var(--green-500);
  --color-primary-subtle: rgba(110,201,112,.16);
  --color-on-primary:     var(--green-900);   /* dark text on bright-green btn */
  --color-accent:         var(--accent-400);
  --color-accent-subtle:  rgba(169,227,75,.16);

  --color-border:        rgba(199,233,192,.14);
  --color-border-strong: rgba(199,233,192,.24);
  --color-ring:          var(--green-400);

  --color-info:    var(--info-400);    --color-info-subtle:    rgba(59,201,192,.16);
  --color-success: var(--green-400);   --color-success-subtle: rgba(110,201,112,.16);
  --color-warning: var(--warning-400); --color-warning-subtle: rgba(251,191,36,.16);
  --color-danger:  var(--danger-400);  --color-danger-subtle:  rgba(248,113,113,.16);
  --color-safety:  var(--info-400);    --color-safety-subtle:  rgba(59,201,192,.16);

  color-scheme: dark;
}
```

**Contrast guarantees (CI-checked, see `./18`):** body text on `--color-bg`/`--color-surface` ≥ 4.5:1; large text & UI affordances ≥ 3:1; `--color-on-primary` on `--color-primary` ≥ 4.5:1 in both themes (dark uses dark text on bright green to pass). A `pnpm`/`bun` script `check:contrast` snapshots the resolved variables and asserts ratios.

---

## 3. Gradients (the "live" surfaces)

Four named brand gradients + an animated variant. Declared as CSS vars; consumed via `bg-[image:var(--gradient-primary)]` or design-system utility classes `.bg-grad-primary` etc.

```css
:root {
  /* primary — the hero/brand gradient (buttons, splash, plan reveal) */
  --gradient-primary: linear-gradient(135deg, var(--green-500) 0%, var(--green-700) 100%);
  /* fresh — light, optimistic (empty states, onboarding wash, success) */
  --gradient-fresh:   linear-gradient(135deg, var(--green-300) 0%, var(--accent-400) 100%);
  /* deep — premium / dark hero (paywall, deep cards) */
  --gradient-deep:    linear-gradient(160deg, var(--green-700) 0%, var(--green-900) 100%);
  /* vibrant accent — celebratory streak / milestone burst */
  --gradient-accent:  linear-gradient(120deg, var(--accent-400) 0%, var(--green-400) 50%, var(--info-400) 100%);
  /* mesh wash — subtle multi-stop page backdrop (very low opacity) */
  --gradient-mesh:
    radial-gradient(60% 50% at 15% 10%, rgba(110,201,112,.18), transparent 60%),
    radial-gradient(50% 40% at 90% 0%,  rgba(59,201,192,.14),  transparent 60%),
    radial-gradient(70% 60% at 50% 110%, rgba(169,227,75,.12),  transparent 60%);
}
/* animated gradient — for streak/celebration only; pauses under reduced-motion */
@keyframes grad-pan { 0%{background-position:0% 50%} 50%{background-position:100% 50%} 100%{background-position:0% 50%} }
.bg-grad-accent--animated {
  background-image: var(--gradient-accent);
  background-size: 200% 200%;
  animation: grad-pan 6s ease-in-out infinite;
}
@media (prefers-reduced-motion: reduce) { .bg-grad-accent--animated { animation: none; } }
```

Dark theme overrides `--gradient-mesh` opacities downward (glow against dark already reads bright); `--gradient-fresh` swaps mid-stops to `green-500/accent-600` so it doesn't blow out.

---

## 4. Colorful tinted shadows / glows

The signature look: shadows **carry brand color**, not gray. Two families — neutral elevation (subtle, for everyday cards) and tinted glow (brand/accent, for emphasis & "live" feel). Scale from `xs → 2xl` plus named glows.

```css
:root {
  /* neutral elevation — soft, low-chroma green-tinted */
  --shadow-xs:  0 1px 2px rgba(11,76,41,.08);
  --shadow-sm:  0 2px 6px -1px rgba(11,76,41,.12);
  --shadow-md:  0 6px 16px -4px rgba(11,76,41,.16);
  --shadow-lg:  0 12px 30px -8px rgba(11,76,41,.20);
  --shadow-xl:  0 24px 50px -12px rgba(11,76,41,.26);
  --shadow-2xl: 0 36px 80px -16px rgba(11,76,41,.30);

  /* tinted glows — the vibrant brand signature (brief's reference value) */
  --glow-primary: 0 12px 30px -8px rgba(35,139,69,.45);
  --glow-accent:  0 12px 30px -8px rgba(169,227,75,.45);
  --glow-info:    0 12px 30px -8px rgba(12,163,153,.40);
  --glow-danger:  0 12px 30px -8px rgba(220,38,38,.38);
  /* focus glow — pairs with --color-ring */
  --glow-ring:    0 0 0 3px color-mix(in srgb, var(--color-ring) 35%, transparent);
}
[data-theme="dark"] {
  /* on dark, elevation uses black; glows go BRIGHTER + larger to read as light */
  --shadow-xs:  0 1px 2px rgba(0,0,0,.40);
  --shadow-sm:  0 2px 6px -1px rgba(0,0,0,.45);
  --shadow-md:  0 6px 16px -4px rgba(0,0,0,.50);
  --shadow-lg:  0 14px 34px -8px rgba(0,0,0,.55);
  --shadow-xl:  0 26px 56px -12px rgba(0,0,0,.6);
  --shadow-2xl: 0 40px 90px -16px rgba(0,0,0,.65);
  --glow-primary: 0 14px 36px -8px rgba(110,201,112,.42);
  --glow-accent:  0 14px 36px -8px rgba(169,227,75,.42);
  --glow-info:    0 14px 36px -8px rgba(59,201,192,.40);
}
```

**Usage rule:** everyday cards = `--shadow-md`. Primary CTA, active plan card, streak/celebration, paywall hero = a tinted `--glow-*`. Don't stack a glow + heavy elevation; pick one. Glows respect reduced-motion only for *animated* glow pulses (see motion).

---

## 5. Radius (high-radius UI)

```css
:root {
  --radius-xs:  6px;
  --radius-sm:  10px;
  --radius-md:  16px;   /* default for inputs, chips */
  --radius-lg:  22px;   /* cards */
  --radius-xl:  28px;   /* sheets, modals, large cards */
  --radius-2xl: 36px;   /* hero surfaces, plan reveal card */
  --radius-pill: 9999px; /* buttons (default), chips, segmented control */
  --radius-full: 50%;    /* avatars, progress ring container, FAB */
}
```

Defaults: **Buttons = `pill`**, **inputs/select = `md`**, **cards = `lg`**, **bottom-sheet top corners = `xl`**, **modal = `xl`**, **StatCard / hero = `2xl`**. Avatars/FAB/ProgressRing = `full`.

---

## 6. Glassmorphism / backdrop-blur tokens

Applied to nav bars, the bottom tab bar, modal/sheet/drawer chrome, and sticky StepHeader.

```css
:root {
  --blur-sm: 8px; --blur-md: 16px; --blur-lg: 28px;
  --glass-bg:     var(--color-glass);          /* role, theme-aware */
  --glass-border: 1px solid var(--color-glass-border);
  --glass-shadow: var(--shadow-lg);
}
.glass {
  background: var(--glass-bg);
  -webkit-backdrop-filter: blur(var(--blur-md)) saturate(140%);
  backdrop-filter: blur(var(--blur-md)) saturate(140%);
  border: var(--glass-border);
}
/* Fallback: browsers without backdrop-filter get an opaque surface */
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .glass { background: var(--color-surface); }
}
```

> **Capacitor/WebView note:** Android WebView `backdrop-filter` support is uneven. The `@supports` fallback is mandatory, and a build/runtime flag `VITE_DISABLE_BACKDROP_BLUR` forces opaque surfaces on low-end devices (perf — blur is expensive). Glass surfaces must stay legible without the blur.

---

## 7. Spacing, sizing, z-index, breakpoints

**Spacing scale (4px base).** Tailwind's default `0.25rem` step is kept; named semantic spaces added:
```css
--space-page-x: 16px;   /* mobile gutter */     --space-page-x-md: 24px; /* tablet */
--space-section: 24px;  --space-card-pad: 16px;  --space-stack: 12px;
--size-touch: 44px;     /* min touch target */   --size-tabbar: 64px;
--size-topbar: 56px;    --size-fab: 56px;
```

**Z-index ladder (single source of truth — never ad-hoc):**
```css
--z-base:0; --z-sticky:100; --z-tabbar:200; --z-drawer:300; --z-sheet:350;
--z-modal:400; --z-toast:500; --z-tooltip:600; --z-devframe-chrome:50;
```

**Breakpoints** (app-frontend is mobile-first; tablet is the key adaptation):
| Token | Min width | Target |
|---|---|---|
| `xs` | 0 | small phones |
| `sm` | 480px | large phones |
| `md` | 768px | **tablet** (two-pane begins) |
| `lg` | 1024px | tablet landscape / small laptop |
| `xl` | 1280px | desktop → **device-frame** for app-frontend; full layout for controller |
| `2xl` | 1536px | wide desktop (controller) |

---

## 8. Typography

**Font families** (loaded `font-display: swap`, self-hosted in `@ohonik/design-system/fonts`, subset; preconnect not needed since self-hosted):

| Token | Latin | Bangla |
|---|---|---|
| `--font-sans` | **Plus Jakarta Sans** (fallback Inter, system-ui) | **Hind Siliguri** (fallback Noto Sans Bengali) |
| `--font-display` | Plus Jakarta Sans (700/800) | Hind Siliguri (600/700) |
| `--font-mono` | ui-monospace, "SF Mono", monospace | — |

Locale swaps the family via `data-locale="bn"` on `<html>` (driven by i18n, see `./17`):
```css
:root,[data-locale="en"] { --font-sans:"Plus Jakarta Sans",Inter,system-ui,sans-serif;
                            --font-display:"Plus Jakarta Sans",Inter,system-ui,sans-serif; }
[data-locale="bn"]       { --font-sans:"Hind Siliguri","Noto Sans Bengali",system-ui,sans-serif;
                            --font-display:"Hind Siliguri","Noto Sans Bengali",system-ui,sans-serif; }
```
Bangla glyphs run taller → `[data-locale="bn"]` bumps base `line-height` to `1.7` and slightly larger small-text sizes (legibility for Mr. Karim's large-text need). **Both scripts are LTR — no RTL work required.**

**Type scale** (fluid-ish, rem; mobile values, `md:` bumps display sizes):
| Token | size / line-height | weight | use |
|---|---|---|---|
| `display-xl` | 34/40px | 800 | plan reveal, splash |
| `display-lg` | 28/34px | 800 | screen hero titles |
| `heading-lg` | 22/28px | 700 | section titles |
| `heading-md` | 18/24px | 700 | card titles, StepHeader |
| `heading-sm` | 16/22px | 600 | sub-titles |
| `body-lg` | 16/24px | 400 | primary reading |
| `body-md` | 14/21px | 400 | default UI text |
| `body-sm` | 13/18px | 400 | secondary |
| `label`    | 13/16px | 600 | buttons, form labels (slight tracking) |
| `caption`  | 11/14px | 500 | meta, timestamps |
| `numeric`  | tabular-nums | 700 | stats, ProgressRing %, calories/macros |

`numeric` always uses `font-variant-numeric: tabular-nums` so counters don't jitter.

---

## 9. Motion tokens & principles

```css
:root {
  --dur-instant:80ms; --dur-fast:140ms; --dur-base:220ms; --dur-slow:360ms; --dur-celebrate:700ms;
  --ease-standard:cubic-bezier(.2,0,0,1);     /* enter/move */
  --ease-emphasized:cubic-bezier(.2,0,0,1.2); /* playful overshoot — sheets, success */
  --ease-exit:cubic-bezier(.4,0,1,1);
  --spring-soft: { stiffness:300, damping:30 } /* documented for motion/framer presets */
}
@media (prefers-reduced-motion: reduce) {
  :root { --dur-instant:0ms;--dur-fast:0ms;--dur-base:0ms;--dur-slow:0ms;--dur-celebrate:0ms; }
}
```

**Principles**
- **transform + opacity ONLY** for anything animated continuously or on interaction (no animating width/height/top/left/box-shadow on the hot path). Layout-affecting transitions use FLIP or are avoided.
- **Sheets/modals**: slide+fade in `--dur-base`/`--ease-emphasized`, exit `--dur-fast`/`--ease-exit`.
- **Page/route transitions**: subtle cross-fade + 8px slide, `--dur-fast`; respect history direction (forward vs back) from router.
- **Shimmer skeletons**: a single translating gradient overlay (transform), paused under reduced-motion (show static dim placeholder instead).
- **Celebratory streak**: `--dur-celebrate`, animated `--gradient-accent`, ProgressRing fill, optional confetti (canvas, lazy-loaded, **disabled under reduced-motion** and on low-power). One-shot, never looping in the background.
- **Micro-interactions**: button press scale to `.97` (`--dur-instant`), chip select pop, tab indicator slide.
- **`useReducedMotion()`** hook (from `@ohonik/design-system`) wraps `motion` (framer) usage so JS-driven animations also no-op. Reduced motion = *instant state change*, never a broken/empty result.

---

## 10. Tailwind v4 preset & `@ohonik/design-system` packaging

Tailwind v4 is **CSS-first** — tokens live in `@theme`, not a JS config. The package exports a single CSS entry both apps import.

### Package shape
```
/packages/design-system
  package.json            (name: @ohonik/design-system, exports below, "sideEffects": ["*.css"])
  src/
    theme.css             # @theme tokens + :root/[data-theme]/[data-locale] role layers
    preset.css            # @import "tailwindcss"; @import "./theme.css"; utilities/components @layer
    base.css              # resets, font-face, base element styles, focus-visible, reduced-motion
    fonts/                # self-hosted woff2 (subset Latin + Bangla)
    tokens.ts             # tokens also exported as TS object (for JS that needs raw values, e.g. charts)
    hooks/
      useTheme.ts         # get/set/toggle theme, persisted, system-aware
      useReducedMotion.ts
      useMediaQuery.ts    # breakpoint helpers (isTablet, isDesktop)
    components/           # primitives (section 11) — plain React, no app deps
      index.ts
  README.md
```
`package.json` exports:
```jsonc
{
  "exports": {
    ".":         { "types": "./dist/index.d.ts", "import": "./dist/index.js" },
    "./styles":  "./src/preset.css",
    "./theme":   "./src/theme.css",
    "./tokens":  { "types":"./dist/tokens.d.ts", "import":"./dist/tokens.js" }
  }
}
```

### `@theme` (CSS-first tokens — abbreviated)
```css
/* preset.css */
@import "tailwindcss";
@import "./base.css";
@import "./theme.css";   /* role layers (sections 2,3,4,6) */

@theme {
  /* raw ramp → also generates utilities like bg-green-600, text-neutral-700 */
  --color-green-50:#EDF8E9;  --color-green-100:#DBF0D2; --color-green-200:#C7E9C0;
  --color-green-300:#9DDA94; --color-green-400:#6EC970; --color-green-500:#42AA5B;
  --color-green-600:#238B45; --color-green-700:#176B38; --color-green-800:#0B4C29;
  --color-green-900:#002D19;
  --color-neutral-0:#FFFFFF; /* …50–950 per section 1 … */
  --color-accent-100:#F0FBD8; --color-accent-400:#A9E34B; --color-accent-600:#74B816; --color-accent-700:#5C9211;
  --color-info-100:#D7F3F0;   --color-info-400:#3BC9C0;   --color-info-600:#0CA399;   --color-info-700:#087F77;
  --color-warning-100:#FEF3C7;--color-warning-400:#FBBF24;--color-warning-600:#D97706;--color-warning-700:#B45309;
  --color-danger-100:#FEE2E2; --color-danger-400:#F87171; --color-danger-600:#DC2626; --color-danger-700:#B91C1C;

  /* semantic roles are referenced by utilities, e.g. --color-bg, --color-primary (defined in theme.css) */
  --radius-xs:6px; --radius-sm:10px; --radius-md:16px; --radius-lg:22px;
  --radius-xl:28px; --radius-2xl:36px; --radius-pill:9999px;

  --shadow-md:0 6px 16px -4px rgba(11,76,41,.16); /* …full scale… */

  --font-sans:"Plus Jakarta Sans",Inter,system-ui,sans-serif;
  --font-display:"Plus Jakarta Sans",Inter,system-ui,sans-serif;

  --breakpoint-sm:480px; --breakpoint-md:768px; --breakpoint-lg:1024px;
  --breakpoint-xl:1280px; --breakpoint-2xl:1536px;

  --ease-standard:cubic-bezier(.2,0,0,1);
  --animate-duration:220ms;
}
```
This makes utilities like `rounded-2xl`, `shadow-md`, `bg-green-600`, `md:` available, **and** custom role utilities below.

### Custom utilities / component classes (`@layer`)
Defined once so both apps and primitives share them:
```css
@layer utilities {
  .bg-grad-primary { background-image:var(--gradient-primary); }
  .bg-grad-fresh   { background-image:var(--gradient-fresh); }
  .bg-grad-deep    { background-image:var(--gradient-deep); }
  .bg-grad-accent  { background-image:var(--gradient-accent); }
  .glow-primary { box-shadow:var(--glow-primary); }
  .glow-accent  { box-shadow:var(--glow-accent); }
  .glass        { /* section 6 */ }
  .text-display { font-family:var(--font-display); }
  .tnum         { font-variant-numeric:tabular-nums; }
  /* role-aware color utilities (since roles aren't in @theme color map) */
  .bg-surface{background:var(--color-surface)} .bg-app{background:var(--color-bg)}
  .text-default{color:var(--color-text)} .text-muted{color:var(--color-text-muted)}
  .border-default{border-color:var(--color-border)}
}
```

### Consuming it
- **app-frontend** `main.tsx` / `index.css`: `@import "@ohonik/design-system/styles";`
- **controller-frontend** `app/globals.css`: same import; Next static export bundles it. No PostCSS plugin gymnastics — Tailwind v4 Vite/Next plugins handle it.
- Raw values in JS (e.g. Recharts colors, canvas confetti): `import { tokens } from "@ohonik/design-system/tokens"`. Charts should prefer reading **resolved CSS variables** at runtime (`getComputedStyle`) so they follow the active theme; `tokens.ts` is the static fallback.

---

## 11. Primitive component library

All primitives live in `@ohonik/design-system/components`, are **controlled where it matters**, expose `className` for composition, forward refs, and are theme-/locale-aware automatically (they only use role tokens). Variants are implemented with a tiny `cva`-style helper (or `tailwind-variants`). Every interactive primitive: keyboard-operable, `focus-visible` ring (`--glow-ring`), `aria-*` correct, ≥44px hit area.

> **i18n note for all primitives:** no hard-coded user-facing strings — labels/aria come via props. Text length varies en↔bn; components must not assume fixed widths (no truncation of labels by default; use wrapping or explicit `truncate` prop). Numbers/units pass through i18n formatters (see `./17`).

### 11.1 Foundational

**`Button`**
- Props: `variant`, `size`, `tone`, `loading`, `disabled`, `iconStart`, `iconEnd`, `fullWidth`, `asChild`, `aria-label`.
- `variant`: `primary` (grad-primary + glow on hover) · `secondary` (surface + border) · `soft` (primary-subtle fill) · `ghost` · `outline` · `danger` · `accent` (celebratory).
- `size`: `sm` (36) · `md` (44, default) · `lg` (52, full-width CTAs).
- States: hover (lift + brighten), active (scale .97), focus-visible (ring), `loading` (spinner replaces label, width preserved, `aria-busy`), `disabled` (reduced opacity, no glow). Default radius `pill`.
- a11y: real `<button>`; icon-only requires `aria-label`.

**`IconButton`** — square 44px, `pill`/`full` radius, `aria-label` required, tones mirror Button.

**`Card`**
- Props: `variant` (`flat`|`elevated`|`glass`|`gradient`), `interactive` (adds hover lift + pointer + role/tab handling when actionable), `padding`, `as`.
- `elevated` = `--shadow-md`; `gradient` = `bg-grad-*` via `gradient` prop; `glass` = `.glass`. Radius `lg` default, `2xl` for hero.
- Slots: `Card.Header`, `Card.Body`, `Card.Footer`, `Card.Media` (clips to radius, hosts `PlaceholderAsset`).

**`Surface`** — low-level themed panel (bg/border/radius/shadow props) that other primitives build on.

### 11.2 Forms (intake-critical — see `./13` step routing, stage-02)

**`Input`** — label, hint, `error`, `iconStart/End`, `suffix` (units: "kg", "cm"), `type`, `inputMode` (numeric keypad on mobile), `clearable`. Radius `md`, inset surface. Error state swaps border→`danger`, shows `role="alert"` message; label always present (no placeholder-as-label). 44px min height.

**`Textarea`**, **`NumberStepper`** (− value + with tabular-nums, for portions/reps), **`PasswordInput`** (show/hide toggle, used in auth — see `./16`).

**`PhoneInput`** — BD `+880` prefix affix, numeric `inputMode`, formats/validates locally; pairs with the phone+name+password auth (`./16`). Designed so a future OTP step slots in beside it without layout change.

**`Select`** — custom listbox (not native, for styled options + search), keyboard nav, `aria-activedescendant`, opens as **bottom-sheet on mobile** (`md:` → popover on tablet/desktop). Multi-select variant for conditions/allergies.

**`RadioGroup` / `CheckboxGroup` / `OptionCard`** — `OptionCard` is the big tappable card used for intake choices ("lose weight", "build muscle") with icon + title + description; selectable, keyboard-operable, single/multi. This is the workhorse of the intake.

**`Switch`** (toggle — privacy/consent, settings), **`Slider`** (intensity comfort, target ranges; transform-only thumb), **`SegmentedControl`** (pill, 2–4 options, e.g. units kg/lb, veg/non-veg) backed by `?tab=` or local state.

**`FormField`** — wrapper standardizing label + hint + error + spacing + required marker + "why we ask this" affordance (an info `Tooltip`/`Popover` carrying the journey's "we ask this to keep your plan safe" microcopy).

### 11.3 Navigation & overlays (URL-driven — see `./13`)

> These primitives are **presentational/controlled**: open state, active value, etc. come via props. `app-frontend` wires their `open`/`onOpenChange` to `useUrlState` (`?modal=`, `?sheet=`, `?drawer=`, `?tab=`, `?panel=`) so the native Back button works. The design-system never imports the router.

**`Modal`** — controlled `open`/`onOpenChange`, scrim (`--color-overlay`), glass chrome, radius `xl`, focus-trap, `Esc` closes, restores focus, scroll-lock, `aria-modal`/labelled. Slide+fade. Wired to `?modal=<name>` (PUSH).

**`BottomSheet`** — mobile-primary overlay; drag-to-dismiss (transform-only), snap points, glass top bar, radius-xl top corners, safe-area inset padding. Wired to `?sheet=<name>` (PUSH). On `md:` many sheets promote to `Modal`/`Popover`.

**`Drawer`** — side panel (left=menu, right=filters/detail on tablet), glass, focus-trap. Wired to `?drawer=<name>` (PUSH).

**`Tabs`** — `Tabs.List`/`Tabs.Tab`/`Tabs.Panel`, sliding indicator (transform), roving tabindex, `aria-selected`. Wired to `?tab=<id>` (REPLACE). Scrollable on overflow.

**`Popover` / `Tooltip` / `Menu`** — Popover (anchored, focus-managed), Tooltip (hover/focus, `aria-describedby`, never the only source of info), Menu (actions, keyboard). Tooltips become tap-to-open Popovers on touch.

**`AppBar` / `TopBar`** — sticky glass, height `--size-topbar`, slots: leading (back/menu), title, trailing actions. Honors safe-area top inset.

**`TabBar` (bottom nav)** — glass, height `--size-tabbar`, 4–5 destinations with `lucide` icons + label, active item tinted `--color-primary` + small glow, safe-area bottom inset. Maps to top-level hash routes (`#/today`, `#/plan/...`, `#/track`, `#/progress`, `#/community` or `#/profile`). **Active state derived from route, not internal state.**

**`StepHeader`** — intake/wizard header: back affordance, step title, **progress segments** (e.g. 4/10), "skip & return later" action (journey: "let people skip and return"). Reads `?step=`/`&section=` (see `./13`). Sticky + glass.

### 11.4 Data display & feedback

**`ProgressRing`** — SVG circle, animated stroke (transform/`stroke-dashoffset` is allowed as it's GPU-cheap here, but capped + reduced-motion → instant), center slot (tabular-num %, calories ring, workout completion). Sizes sm/md/lg, tone from role colors. Used on Today screen + streak celebration.

**`ProgressBar`** — linear, determinate/indeterminate; gradient fill option; for plan-generation "building your plan…" and goal progress.

**`StatCard`** — big number (tabular-nums) + label + trend delta (▲/▼ with `success`/`danger`, **plus icon, never color-only**) + optional sparkline slot. Radius `2xl`, optional glow. Backbone of `#/progress`.

**`Chip` / `Badge` / `Tag`** — `Chip` (selectable filter/preference: foods loved, conditions; tones, removable `×`, pill), `Badge` (status: `draft`/`active`/`archived` plan states, `placeholder`/`generating`/`ready` asset states — tone-mapped), small `Tag`. Used for filters (`?filter=`) on libraries.

**`SafetyBanner`** — first-class component for the safety layer (the product's most important feature). Variants: `info` (default calm teal — "we'll be careful"), `conservative` (conservative-mode + "confirm with your doctor" + **share summary** action), `blocker` (`danger` — hard exclusion / cannot proceed). Icon + title + body + actions. Calm by default; never alarmist for caution. Renders the shareable doctor summary trigger. (Drives the journey's safety checkpoints for Mr. Karim & Sadia.)

**`AllergenPill`** — specialized `danger`-tone chip marking HARD exclusions ("No prawn, ever") so the user *sees* the system listening (journey principle "show it's listening").

**`Toast` / `ToastProvider`** — transient feedback, top or above tab bar, `role="status"`/`alert`, auto-dismiss + manual, queue, swipe-dismiss, tones. Offline-aware copy ("saved — will sync"). Lives at `--z-toast`. **Not URL-driven** (transient).

**`Avatar`**, **`Spinner`** (transform rotation; reduced-motion → opacity pulse), **`Divider`**, **`KeyValueRow`** (label/value rows for plan/profile detail), **`MetricInline`** (inline value+unit, tabular-nums).

### 11.5 Loading, empty, placeholder, error

**`Skeleton` / `SkeletonText` / `SkeletonCard`** — shimmer overlay (transform), shaped to the real content to avoid layout shift; reduced-motion → static dim block. Used everywhere offline-first data is loading from Dexie/network (see `./14`).

**`EmptyState`** — `bg-grad-fresh` illustration slot + title + body + primary action. Warm, encouraging tone per journey (never a dead end). Used for empty logs, no community posts, first-run.

**`ErrorState`** — friendly recoverable error with retry; offline variant ("You're offline — showing your saved data") that reflects the offline-first model rather than failing hard.

**`PlaceholderAsset` (critical — see `./15`)**
- Renders the branded, **labelled** stand-in for every not-yet-generated image/video asset. ALL exercise/food/illustrative imagery is AI-generated *later*; until then this shows.
- Props: `asset` (the `assets` row: `kind`, `entity_type`, `entity_id`, `status`, `prompt` JSON, `alt_text`, `width`, `height`), `aspectRatio`, `rounded`, `showLabel`.
- Behavior by `status`:
  - `placeholder` → branded surface: `bg-grad-fresh`/mesh, a `lucide` icon by `entity_type` (dumbbell/utensils/etc.), and a small **label chip** showing a human summary derived from `prompt.subject`/`prompt.style` (e.g. "Bodyweight squat • illustration"). Honors aspect ratio to **reserve layout space (no CLS)**.
  - `generating` → same surface + shimmer + "Generating…" badge.
  - `ready` → renders `<img>`/`<video>` from `storage_url` with `alt={alt_text}`, lazy-loaded, Service-Worker-cached (see `./14`), blur-up from a tiny placeholder.
- The `prompt` JSON is the contract authored in `./15`; this component only *reads* it for the label. It never calls AI. `kind:"video"` placeholder shows a play affordance and poster behavior.
- Accessibility: placeholder gets `role="img"` + `aria-label` from `alt_text` or a synthesized "Illustration coming soon: <subject>".

### 11.6 Composite (app-level, built FROM primitives — documented in stage docs, listed here for naming)
`PlanDayCard`, `MealCard`, `WorkoutBlock`, `ExerciseRow`, `StreakBadge`, `CheckinSheet`, `WaterTracker`, `IntakeStep` shell, `PaywallCard`. These are **not** in `@ohonik/design-system` (they carry app domain logic); they live in `app-frontend` and consume the primitives above. Named here so stage docs cross-reference consistently.

---

## 12. Responsive strategy & the device frame

**Mobile-first.** Author at `xs`; everything works in a single column with bottom `TabBar` and sticky glass `AppBar`. Touch targets ≥44px, safe-area insets respected (`env(safe-area-inset-*)`) for Capacitor.

**Tablet adaptation (`md:`+).** Where it adds value, switch to **two-pane**:
- Libraries (`#/library/*`): master list (left) + detail `?panel=` (right) instead of full-screen navigation.
- `#/plan/diet` & `#/plan/exercise`: day selector rail + day detail.
- `#/progress`: multi-`StatCard` grid + chart.
- Bottom-sheets (`?sheet=`) promote to side `Drawer` or centered `Modal`; `Select` opens as popover.
- Two-pane is a layout concern only — **URL params stay identical** (`?panel=`, `?tab=`), so the same deep link restores correctly on phone (stacked) and tablet (side-by-side). See `./13`.

**Desktop / large screens — the device frame.** `app-frontend` is a mobile/tablet product (it will be wrapped by Capacitor). On `xl:`+ in a desktop browser it renders inside a centered **`DeviceFrame`**:
- Constrains the app to a phone (≈420px) or tablet (≈834px) width with `--radius-2xl` rounded "device" chrome, a soft `--shadow-2xl`, and `--gradient-mesh` desktop backdrop behind it.
- A small toggle (phone ↔ tablet preview) for QA; default phone. `DeviceFrame` is purely presentational and **off inside Capacitor** (native fills the screen) via a `isNativeShell` check (Capacitor platform detection).
- The controller is exempt — it's a true desktop admin (no frame).

**`controller-frontend`** is desktop-first: persistent left nav + top bar, content max-width, data tables, full breakpoint range up to `2xl`. Reuses the same primitives/tokens; admin density is higher (smaller `Card` padding, table rows). Static export means no SSR; theme/locale read from cookie at first paint to avoid flash.

---

## 13. Theming runtime (persisted, not URL)

`useTheme()` from `@ohonik/design-system`:
- States: `"light" | "dark" | "system"`. Resolves `system` via `matchMedia('(prefers-color-scheme: dark)')` with a live listener.
- Applies `data-theme` to `<html>`; persists choice to `localStorage["ohonik.theme"]`.
- **No-flash boot:** a tiny inline script in `index.html` (app) / `app/layout` head (controller) reads the stored value and sets `data-theme` + `data-locale` **before** first paint. (Controller export also mirrors to a cookie so the static HTML can be themed if needed.)
- Locale (`data-locale`, from i18n in `./17`) and theme are the only two attributes on `<html>`; both swap CSS-var layers, zero re-render of component trees beyond a context update.
- Theme switch UI lives in `#/settings` (app) and admin settings (controller) — **never encoded in the URL** (URL is for navigable state only).

`useReducedMotion()` returns the live `prefers-reduced-motion` value; primitives and `motion` presets consult it. `useMediaQuery()/useIsTablet()/useIsDesktop()` for responsive logic that can't be pure CSS (e.g. choosing Sheet vs Popover).

---

## 14. Performance-aware UI rules (hard requirements)

1. **Animate only `transform` & `opacity`** on interaction/scroll paths. Never animate `box-shadow`, `width`, `height`, `top/left`, `background-position` *except* the explicitly whitelisted one-shot celebration gradient.
2. **No layout thrash:** reserve space for async content (Skeleton/PlaceholderAsset honor aspect ratio) → CLS ≈ 0. Lists virtualize beyond ~50 rows (libraries, logs).
3. **Lazy-load heavy bits:** chart lib (Recharts/visx), confetti, video player, controller data grids → dynamic `import()` / `React.lazy` behind Suspense with a Skeleton.
4. **Blur budget:** glassmorphism only on a small number of fixed-position chrome surfaces (AppBar, TabBar, overlays). Never blur long scrolling lists. `VITE_DISABLE_BACKDROP_BLUR` kill-switch for low-end devices.
5. **Images:** PlaceholderAsset reserves space; real assets are lazy + blur-up + SW-cached (`./14`). No layout-affecting image loads.
6. **`content-visibility: auto`** on off-screen large sections where safe.
7. **Reduced-motion = correctness, not nicety:** every animated affordance must reach its final state instantly with no broken intermediate.
8. **Token-only styling:** keeps CSS small and themeable; no per-component color literals (lint rule, see `./18`).

---

## 15. Accessibility checklist (every primitive ships passing)

- [ ] Contrast AA in **both** themes (automated `check:contrast`).
- [ ] Visible `:focus-visible` ring (`--glow-ring`) on all interactive elements; logical tab order.
- [ ] Keyboard operable: Modal/Sheet/Drawer focus-trap + `Esc`; Tabs roving tabindex; Select/Menu arrow-key nav; OptionCard space/enter.
- [ ] Correct roles/ARIA: `aria-modal`, `role="status"/"alert"` (Toast/errors), `aria-busy` (loading), `aria-selected`, `aria-activedescendant`, `role="img"` (PlaceholderAsset).
- [ ] Touch targets ≥44px; spacing prevents mis-taps.
- [ ] No color-only meaning (trends carry icons; danger carries icon + text).
- [ ] `prefers-reduced-motion` honored everywhere.
- [ ] Labels not placeholders; errors announced; `FormField` ties label↔control↔error via `id`/`aria-describedby`.
- [ ] Bangla & English both render without clipping; large-text mode (Mr. Karim) doesn't break layouts.
- [ ] Safe-area insets honored (Capacitor notch/home-indicator).
- a11y is gated in CI via axe + Playwright (see `./18`).

---

## 16. Naming & token quick-reference (use verbatim)

| Category | Tokens (CSS var prefix) |
|---|---|
| Raw ramp | `--green-50…900`, `--neutral-0…950`, `--accent/info/warning/danger-100/400/600/700` |
| Role: surface | `--color-bg`, `--color-bg-subtle`, `--color-surface`, `--color-surface-2`, `--color-surface-inset`, `--color-glass`, `--color-overlay` |
| Role: text | `--color-text`, `--color-text-muted`, `--color-text-subtle`, `--color-on-primary`, `--color-text-on-accent` |
| Role: brand | `--color-primary`, `--color-primary-hover/press/subtle`, `--color-accent`, `--color-accent-subtle` |
| Role: line/focus | `--color-border`, `--color-border-strong`, `--color-ring` |
| Role: functional | `--color-info/success/warning/danger/safety` (+ `-subtle`) |
| Gradients | `--gradient-primary/fresh/deep/accent/mesh` (utils `.bg-grad-*`) |
| Shadows | `--shadow-xs…2xl` |
| Glows | `--glow-primary/accent/info/danger/ring` |
| Radius | `--radius-xs/sm/md/lg/xl/2xl/pill/full` |
| Blur/glass | `--blur-sm/md/lg`, `.glass` |
| Spacing/size | `--space-*`, `--size-touch/tabbar/topbar/fab` |
| Z-index | `--z-base/sticky/tabbar/drawer/sheet/modal/toast/tooltip/devframe-chrome` |
| Type | `--font-sans/display/mono`; scale classes `display-xl…caption`, `.tnum` |
| Motion | `--dur-*`, `--ease-standard/emphasized/exit` |

**Primitive components (verbatim names):** `Button`, `IconButton`, `Card`, `Surface`, `Input`, `Textarea`, `NumberStepper`, `PasswordInput`, `PhoneInput`, `Select`, `RadioGroup`, `CheckboxGroup`, `OptionCard`, `Switch`, `Slider`, `SegmentedControl`, `FormField`, `Modal`, `BottomSheet`, `Drawer`, `Tabs`, `Popover`, `Tooltip`, `Menu`, `AppBar`, `TabBar`, `StepHeader`, `ProgressRing`, `ProgressBar`, `StatCard`, `Chip`, `Badge`, `Tag`, `SafetyBanner`, `AllergenPill`, `Toast`/`ToastProvider`, `Avatar`, `Spinner`, `Divider`, `KeyValueRow`, `MetricInline`, `Skeleton`/`SkeletonText`/`SkeletonCard`, `EmptyState`, `ErrorState`, `PlaceholderAsset`, `DeviceFrame`.

---

## 17. Definition of Done (this design system)

- [ ] `@ohonik/design-system` builds standalone; exports `./styles`, `./theme`, `./tokens`, `.` (components); `sideEffects` set for CSS.
- [ ] Full Greens-7 50–900 + neutral + accent/info/warning/danger ramps in `@theme`; all 5 anchors exact.
- [ ] Semantic roles defined for **light + dark**; `data-theme` flip verified; contrast AA passes in both (`check:contrast` green).
- [ ] Gradients, glows, shadows, radius, blur/glass, spacing, z-index, type, motion tokens all present as CSS vars + utilities.
- [ ] Self-hosted Latin + Bangla fonts; `data-locale` swaps family; bn line-height/sizing adjustments applied; no FOIT (swap).
- [ ] Every primitive in §11 implemented with documented props/variants/states, keyboard + ARIA, ≥44px targets, reduced-motion safe, theme/locale-aware, `className` + ref forwarding.
- [ ] `PlaceholderAsset` renders all three `status` states from a real `assets` row + `prompt` JSON, reserves aspect-ratio space (CLS≈0), `role="img"`. Aligns with `./15`.
- [ ] `useTheme` (system-aware, persisted, no-flash boot script), `useReducedMotion`, `useMediaQuery` hooks shipped.
- [ ] `DeviceFrame` works on desktop and disables under Capacitor native shell.
- [ ] Responsive: mobile single-column + two-pane tablet variants for libraries/plan/progress; identical URL params across breakpoints.
- [ ] Both apps import the preset and render correctly (Vite app-frontend; Next static-export controller, no theme flash on static HTML).
- [ ] Storybook/stories (or a primitives playground route) + visual-regression + axe a11y tests wired (see `./18`).
- [ ] Lint rule rejects hard-coded color hex / non-transform animations in components.

---

*Next: design tokens are referenced throughout the stage docs; navigation wiring of overlays/tabs/steps lives in [`./13-url-routing-and-navigation.md`](./13-url-routing-and-navigation.md); the `PlaceholderAsset` prompt-JSON contract is specified in [`./15-ai-and-asset-pipeline.md`](./15-ai-and-asset-pipeline.md); font/locale switching detail in [`./17-i18n-and-localization.md`](./17-i18n-and-localization.md).*
