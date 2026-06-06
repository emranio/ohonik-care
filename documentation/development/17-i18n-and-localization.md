# 17 · Internationalisation & Localisation

> **Purpose:** the definitive, build-ready spec for `@ohonik/i18n` — the shared i18next + react-i18next + ICU layer both frontends consume. It nails namespaces, key-naming, lazy-loading, the `bn → en` fallback policy, locale-aware formatting (numbers incl. optional Bangla numerals, dates/times via `Intl`, units), ICU plurals/gender, the Bangla font-loading & per-locale swap strategy, language as a **persisted user preference (synced to profile, never in the URL)**, and how server-localized content (`food_library.name_en/name_bn`, `app_content`, safety/AI copy) is modelled and returned. **Ship English now; scaffold Bangla** (every key present, falls back to `en`).
>
> **Reads with:** [`./10-architecture-and-repo.md`](./10-architecture-and-repo.md) · [`./11-data-model-and-api.md`](./11-data-model-and-api.md) · [`./12-design-system-and-ui.md`](./12-design-system-and-ui.md) · [`./13-url-routing-and-navigation.md`](./13-url-routing-and-navigation.md) · [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md) · [`./15-ai-and-asset-pipeline.md`](./15-ai-and-asset-pipeline.md) · [`./16-auth-security-and-privacy.md`](./16-auth-security-and-privacy.md) · [`./18-testing-quality-and-devops.md`](./18-testing-quality-and-devops.md) · stages [`./stage-00-foundations.md`](./stage-00-foundations.md), [`./stage-01-auth-and-profile.md`](./stage-01-auth-and-profile.md), [`./stage-02-intelligent-intake.md`](./stage-02-intelligent-intake.md), [`./stage-03-libraries-and-asset-pipeline.md`](./stage-03-libraries-and-asset-pipeline.md), [`./stage-09-controller-admin.md`](./stage-09-controller-admin.md)

---

## 0. TL;DR

- **Two locales:** `en` (default, complete now) and `bn` (Bangla — every key scaffolded, falls back to `en` per-key).
- **One shared package** `@ohonik/i18n` (i18next + react-i18next + ICU formatter) used by **both** frontends. No app hand-rolls i18n.
- **Two kinds of text, two systems:**
  1. **UI chrome** (buttons, labels, errors, education snippets) → **static resource bundles** in `@ohonik/i18n` (`en`/`bn` JSON, lazy-loaded per namespace). Works fully **offline**.
  2. **Domain content** (food names, condition labels, CMS, plan copy) → **server-localized columns / fields** (`name_en`/`name_bn`, locale-keyed JSONB), pulled via sync and mirrored into Dexie. Also offline once pulled.
- **Language is a persisted user preference**, stored on `profiles.locale`, mirrored to `localStorage` + Dexie, **synced to the server profile**, toggled in `#/settings?tab=language`. **It is _never_ encoded in the URL** (URL drives navigation only — see [`./13`](./13-url-routing-and-navigation.md)).
- **Formatting is locale-aware** via `Intl` (numbers, dates, units), with an **optional Bangla-numeral** mode for `bn`.
- **Hard rule:** no hardcoded user-facing strings, ever. A lint guard + CI key-parity check enforce it (§13–14).

```ts
// the one import feature code ever needs
import { useTranslation } from 'react-i18next';
const { t } = useTranslation('intake');
t('goal.lose_weight.title');                 // → "Lose weight" (en) / Bangla (bn) / en fallback
t('streak.days', { count: 5 });              // ICU plural
fmt.number(2400);                            // locale-aware (Latin or Bangla numerals)
```

---

## 1. Scope & principles

Ohonik Care is **Bangladesh-first**. Bangla is not an afterthought — the very first persona (Nusrat) opens the app in Bangla (see [`./user-journey.md`](../user-journey.md) §3A). But we **ship English first** and scaffold Bangla so translation can land continuously without code changes.

| Principle | What it means in practice |
|---|---|
| **Single i18n layer** | Both frontends consume `@ohonik/i18n`. Differences (lazy import vs. Next bundling) are isolated in tiny per-app adapters (§7). |
| **Scaffold-complete, content-incremental** | Every `en` key has a `bn` counterpart file **even if the value is still English** (placeholder `bn` value = the `en` value, flagged). Missing/empty `bn` values fall back to `en` per-key, never blank. |
| **Offline-first** | UI bundles are baked into the static build and cached by the Service Worker; domain content is pulled and mirrored to Dexie. Switching language **never** requires the network. |
| **Locale ≠ navigation** | Locale lives in user preference + storage, **not** in the URL. Deep links and the Capacitor Back button stay locale-agnostic. |
| **Formatting through `Intl`** | We never concatenate raw numbers/dates into sentences. Always go through the `fmt` helpers (§9) so `bn` numerals/date order are correct. |
| **Both LTR** | `en` and `bn` are both **left-to-right**. No RTL work now — but `dir` is set from a locale map (§11.4) so adding an RTL locale later is a data change, not a rewrite. |

---

## 2. Package: `@ohonik/i18n`

Lives at `packages/i18n` (canonical tree, [`./10`](./10-architecture-and-repo.md) §4). It owns the i18next config, the ICU formatter, the resource files, the `fmt` formatting helpers, the locale registry, and the font-swap helper.

### 2.1 Dependencies

```jsonc
// packages/i18n/package.json
{
  "name": "@ohonik/i18n",
  "type": "module",
  "exports": {
    ".":            "./src/index.ts",
    "./fmt":        "./src/fmt.ts",
    "./resources":  "./src/resources/index.ts",
    "./locales":    "./src/locales.ts",
    "./font":       "./src/font.ts"
  },
  "types": "./src/index.ts",
  "dependencies": {
    "i18next": "^25.0.0",
    "react-i18next": "^16.0.0",
    "i18next-icu": "^2.3.0",
    "intl-messageformat": "^10.0.0"
  },
  "peerDependencies": { "react": "^19.0.0" }
}
```

> `i18next-icu` gives us full **ICU MessageFormat** (plurals, select/gender, nested args, number/date skeletons inside messages). `intl-messageformat` is the engine it wraps. No custom plural code — ICU + `Intl.PluralRules` does it.

### 2.2 Source tree

```
packages/i18n/
└─ src/
   ├─ index.ts            # createI18n(opts) factory + re-exports (useTranslation, Trans…)
   ├─ config.ts           # shared init options (ns list, fallback, ICU, interpolation)
   ├─ locales.ts          # LOCALES registry: code, label, dir, numberingSystem, fonts
   ├─ fmt.ts              # locale-aware Intl helpers (number/date/unit/relative/list)
   ├─ font.ts             # applyLocaleFonts(locale): swap <html> font class + numerals
   ├─ detect.ts           # resolveInitialLocale(): profile → storage → device → default
   ├─ namespaces.ts       # NAMESPACES const (single source of truth) + NS type
   ├─ keys.ts             # (generated) typed key map for TS autocomplete + checks
   └─ resources/
      ├─ index.ts         # ns → { loader } registry for lazy import
      ├─ en/              # SHIP NOW — complete
      │  ├─ common.json
      │  ├─ auth.json
      │  ├─ intake.json
      │  ├─ plan.json
      │  ├─ tracking.json
      │  ├─ progress.json
      │  ├─ profile.json
      │  ├─ settings.json
      │  ├─ errors.json
      │  └─ controller.json
      └─ bn/              # SCAFFOLDED — same files, same keys, bn values (or en placeholder)
         ├─ common.json
         ├─ … (mirror of en/)
         └─ controller.json
```

---

## 3. Locale registry (`locales.ts`)

The **one** place that enumerates supported locales and everything that varies by locale. Everything else reads from here.

```ts
// packages/i18n/src/locales.ts
export type LocaleCode = 'en' | 'bn';

export interface LocaleDef {
  code: LocaleCode;
  label: string;              // shown in the language toggle, IN THAT LANGUAGE
  englishLabel: string;       // for admin/debug
  dir: 'ltr' | 'rtl';
  intlLocale: string;         // BCP-47 for Intl.* APIs
  /** Latin numerals everywhere by default; bn can opt into native numerals (§9.3). */
  numberingSystem: { latin: string; native: string };
  fontClass: string;          // <html> class toggled by font.ts (§10)
  enabled: boolean;           // bn = true (scaffolded & switchable) but content incomplete
  complete: boolean;          // en = true; bn = false until translation parity reached
}

export const LOCALES: Record<LocaleCode, LocaleDef> = {
  en: {
    code: 'en', label: 'English', englishLabel: 'English', dir: 'ltr',
    intlLocale: 'en-US',
    numberingSystem: { latin: 'latn', native: 'latn' },
    fontClass: 'font-latin', enabled: true, complete: true,
  },
  bn: {
    code: 'bn', label: 'বাংলা', englishLabel: 'Bangla', dir: 'ltr',
    intlLocale: 'bn-BD',                 // Bangladesh, not bn-IN
    numberingSystem: { latin: 'latn', native: 'beng' },
    fontClass: 'font-bangla', enabled: true, complete: false,
  },
};

export const DEFAULT_LOCALE: LocaleCode = 'en';
export const FALLBACK_LOCALE: LocaleCode = 'en';
export const SUPPORTED: LocaleCode[] = ['en', 'bn'];
export const isLocale = (x: unknown): x is LocaleCode => SUPPORTED.includes(x as LocaleCode);
```

> Adding `hi`, `ur`, or an RTL locale later = add a `LocaleDef` + a `resources/<code>/` folder + a font. Zero changes in feature code.

---

## 4. Namespaces

We split resources into **10 namespaces** so each route only downloads the strings it needs. Namespace = feature area; it maps 1:1 to the app's route/feature folders so engineers know exactly where a key lives.

| Namespace | Owns | Loaded by (route / area) |
|---|---|---|
| `common` | app shell, nav, buttons, generic actions, units, empty states, toasts | **always** (preloaded) |
| `auth` | register / login / verify, password rules, auth errors copy | `#/v1/auth/*` ([`./16`](./16-auth-security-and-privacy.md)) |
| `intake` | the whole intake wizard — questions, help text, reassurance, safety-checkpoint copy | `#/intake` ([`./stage-02`](./stage-02-intelligent-intake.md)) |
| `plan` | diet & exercise plan UI, meal/workout labels, swaps, plan-reveal copy | `#/plan/*`, `#/library/*` |
| `tracking` | meal/workout/water logging, check-in, streaks | `#/track`, `#/today` |
| `progress` | charts, snapshots, stage advancement, milestone celebrations | `#/progress` |
| `profile` | profile & health summary, conditions/allergies labels owned by client copy | `#/profile` |
| `settings` | settings UI incl. **the language toggle itself**, theme, account | `#/settings` |
| `errors` | API/validation/sync/network error messages (keyed by error code, §12) | **always** (preloaded) |
| `controller` | **controller-frontend only** admin UI strings | controller app |

Preloaded namespaces (`common`, `errors`) ship in the initial bundle. All others are **lazy-loaded** per route (§6).

```ts
// packages/i18n/src/namespaces.ts
export const NAMESPACES = [
  'common', 'auth', 'intake', 'plan', 'tracking',
  'progress', 'profile', 'settings', 'errors', 'controller',
] as const;
export type Namespace = (typeof NAMESPACES)[number];
export const PRELOAD_NS: Namespace[] = ['common', 'errors'];
```

> **Rule:** `controller` is the only namespace the **app-frontend never loads**, and the eight user-app namespaces are the only ones the **controller** preloads lazily as needed. Both still pull `common`/`errors`.

---

## 5. Key-naming convention

Keys are **lowercase dot-paths**: `<area>.<thing>.<variant?>.<role>`. The **namespace is the first segment implicitly** (it's the file), so a key never repeats its namespace.

| Rule | Example | Notes |
|---|---|---|
| `snake_case` segments, `.` separators | `goal.lose_weight.title` | matches enum/condition codes from `@ohonik/types` |
| Reuse **domain codes** as key segments | `condition.hypertension.label` | code = the enum value in [`./11`](./11-data-model-and-api.md), so plumbing is mechanical |
| Roles are a small closed set | `.title` `.subtitle` `.label` `.help` `.placeholder` `.cta` `.error` `.empty` `.aria` | predictable, greppable |
| ICU vars are named, never positional | `"streak.days": "{count, plural, one {# day} other {# days}}"` | self-documenting |
| No sentence-in-key | ✅ `paywall.annual.cta` ✗ `paywall.upgrade_now_button` | keys describe *role*, not the words |

**Worked example (`intake.json`):**

```jsonc
{
  "title": "Tell us about you",
  "subtitle": "We'll build a plan that fits your food, your home, and your health — safely.",
  "cta": { "start": "Let's start", "next": "Continue", "back": "Back", "skip": "Skip for now" },
  "goal": {
    "question": "What would you love to achieve?",
    "lose_weight":  { "title": "Lose weight",   "help": "We'll set a safe, realistic pace." },
    "build_muscle": { "title": "Build muscle",   "help": "Progressive home strength." },
    "manage_condition": { "title": "Manage a condition", "help": "Careful, doctor-aware coaching." }
  },
  "health": {
    "intro": "Now, the important part — your health.",
    "reassure": "Thanks for telling us — this helps us keep your plan safe and steady.",
    "allergy": { "label": "Any food allergies?", "help": "We'll exclude these completely, always." }
  },
  "safety_checkpoint": {
    "title": "We'll build a careful plan",
    "doctor": "We strongly recommend confirming it with your doctor.",
    "summary_cta": "Get a summary to share"
  }
}
```

> `bn/intake.json` is the **same shape, same keys**. Where Bangla isn't ready, the value is the English string prefixed with the `__UNTRANSLATED__` marker (§13) so tooling can find it and runtime fallback still reads cleanly.

---

## 6. Lazy-loading & resource registry

UI bundles are static JSON. We **don't** bake all locales × all namespaces into the entry chunk — that bloats first paint. Instead a registry maps `(locale, namespace) → dynamic import()`, and i18next pulls a bundle on demand the first time a namespace is used (driven by `useTranslation(ns)` / route loaders).

```ts
// packages/i18n/src/resources/index.ts
import type { LocaleCode } from '../locales';
import type { Namespace } from '../namespaces';

// Vite & Next both code-split these dynamic imports into per-(locale,ns) chunks.
const loaders: Record<LocaleCode, Record<Namespace, () => Promise<{ default: object }>>> = {
  en: {
    common:     () => import('./en/common.json'),
    auth:       () => import('./en/auth.json'),
    intake:     () => import('./en/intake.json'),
    plan:       () => import('./en/plan.json'),
    tracking:   () => import('./en/tracking.json'),
    progress:   () => import('./en/progress.json'),
    profile:    () => import('./en/profile.json'),
    settings:   () => import('./en/settings.json'),
    errors:     () => import('./en/errors.json'),
    controller: () => import('./en/controller.json'),
  },
  bn: { /* …mirror… */ } as never,
};

export const loadResource = (locale: LocaleCode, ns: Namespace) => loaders[locale][ns]();
```

i18next consumes this through a tiny custom backend so it lazy-loads on `loadNamespaces`:

```ts
// packages/i18n/src/config.ts (backend shape)
const lazyBackend = {
  type: 'backend' as const,
  init() {},
  read(locale: LocaleCode, ns: Namespace, cb: (e: unknown, d?: object) => void) {
    loadResource(locale, ns)
      .then((m) => cb(null, m.default))
      .catch((e) => cb(e));
  },
};
```

**Route integration (app-frontend).** Each route's `lazy()` loader also warms its namespace, so the strings and the screen arrive together (no flash of keys):

```tsx
// app-frontend/src/screens/intake/route.ts
export async function loader() {
  await i18n.loadNamespaces(['intake']);   // resolves from cache when offline (already cached)
  return null;
}
```

> Once a bundle is fetched it's cached in memory and, via the Service Worker (cache-first, [`./14`](./14-offline-first-and-sync.md) §media), on disk — so a locale switch or an offline revisit is instant. The **active locale's** namespaces and `common`/`errors` for **both** locales are precached at install so an offline language switch always works.

---

## 7. How both frontends consume it

### 7.1 The factory

```ts
// packages/i18n/src/index.ts
import i18next, { type i18n as I18n } from 'i18next';
import { initReactI18next } from 'react-i18next';
import ICU from 'i18next-icu';
import { sharedConfig } from './config';
import type { LocaleCode } from './locales';

export function createI18n(opts: { locale: LocaleCode }): I18n {
  const instance = i18next.createInstance();
  instance
    .use(ICU)                 // ICU MessageFormat
    .use(initReactI18next)    // React bindings
    .use(lazyBackend)         // §6
    .init({ ...sharedConfig, lng: opts.locale });
  return instance;
}

export { useTranslation, Trans } from 'react-i18next';
export * from './locales';
export * from './namespaces';
export { fmt, makeFmt } from './fmt';
export { applyLocaleFonts } from './font';
export { resolveInitialLocale, persistLocale } from './detect';
```

```ts
// packages/i18n/src/config.ts
export const sharedConfig = {
  ns: NAMESPACES,
  defaultNS: 'common',
  fallbackNS: 'common',
  fallbackLng: FALLBACK_LOCALE,            // bn → en (§8)
  supportedLngs: SUPPORTED,
  load: 'currentOnly',                     // don't auto-load region variants
  partialBundledLanguages: true,           // backend fills the rest lazily
  preload: PRELOAD_NS as unknown as string[],
  returnEmptyString: false,                // empty bn value → fall back, never blank
  interpolation: { escapeValue: false },   // React escapes; ICU handles formatting
  react: { useSuspense: true },            // pairs with route loaders + shimmer skeletons (./12)
} as const;
```

### 7.2 app-frontend adapter

```tsx
// app-frontend/src/i18n.ts
import { createI18n, resolveInitialLocale, applyLocaleFonts } from '@ohonik/i18n';

const locale = resolveInitialLocale();     // profile → localStorage → device → 'en' (§8.2)
export const i18n = createI18n({ locale });
applyLocaleFonts(locale);                   // set <html class> + dir + numerals (§10–11)
```

```tsx
// app-frontend/src/main.tsx (provider, mirrors ./13 §1)
<I18nextProvider i18n={i18n}>{/* …rest of tree… */}</I18nextProvider>
```

### 7.3 controller-frontend adapter

Same `createI18n`, but the controller is **static-export Next.js** and **desktop/admin-only with no offline requirement**. It preloads the `controller` namespace and uses a thin client component provider (no SSR locale negotiation — admin language is a local preference + the admin user's `profiles.locale`).

```tsx
// controller-frontend/components/I18nProvider.tsx ('use client')
const i18n = createI18n({ locale: resolveInitialLocale() });   // controller defaults to 'en'
```

> The controller ships **English-first** too; `bn` is available for admins but optional. Crucially the controller is where admins **edit `bn` domain content** (`food_library.name_bn`, `app_content`, safety/AI copy) — see §8.3 of [`./stage-09-controller-admin.md`](./stage-09-controller-admin.md).

---

## 8. Fallback policy (`bn → en`)

The product rule from the brief: **ship English now, scaffold Bangla, fall back to `en`.** Concretely:

### 8.1 UI strings (resource bundles)

- `fallbackLng: 'en'` + `fallbackNS: 'common'` → a missing/empty `bn` key resolves to the `en` value (never a raw key, never blank).
- `returnEmptyString: false` → an **empty** `bn` value is treated as missing and falls back (lets translators leave a value empty to mean "use English for now").
- A `__UNTRANSLATED__`-prefixed `bn` value is **valid** (renders the English text after stripping the marker via a post-processor) and is what the parity tooling counts as "not yet translated" (§13).
- Dev builds attach a `missingKeyHandler` that `console.warn`s and (in CI) **fails** if an `en` key is missing entirely — `en` must always be complete.

### 8.2 Choosing the initial locale (`detect.ts`)

Resolution order (first hit wins), evaluated once at boot **before** React renders:

```ts
// packages/i18n/src/detect.ts
export function resolveInitialLocale(): LocaleCode {
  // 1. Authenticated profile preference (hydrated from Dexie mirror of profiles.locale)
  const fromProfile = readProfileLocaleFromDexieCache();
  if (fromProfile && isLocale(fromProfile)) return fromProfile;

  // 2. Explicit prior choice persisted locally (survives logout / first run)
  const stored = localStorage.getItem('ohonik.locale');
  if (stored && isLocale(stored)) return stored;

  // 3. Device language (navigator.languages) — bn-* ⇒ 'bn'
  const device = navigator.languages?.find((l) => l.startsWith('bn')) ? 'bn'
               : navigator.languages?.find((l) => l.startsWith('en')) ? 'en' : null;
  if (device) return device;

  // 4. Build default (VITE_DEFAULT_LOCALE / NEXT_PUBLIC_DEFAULT_LOCALE, ./10 §9)
  return DEFAULT_LOCALE;
}
```

> Step 1 means a returning user always lands in **their** language even before the network is back, because `profiles.locale` is mirrored in Dexie. Step 3 is why Nusrat opens straight into Bangla on a Bangla phone (journey §3A) — without ever touching a setting.

---

## 9. Locale-aware formatting (`fmt.ts`)

**Never** build a number/date/measurement into a sentence by hand. Use `fmt`, which is bound to the active locale and routes through `Intl`. ICU messages also format inline (§9.4) using the same locale.

```ts
// packages/i18n/src/fmt.ts
import { LOCALES, type LocaleCode } from './locales';

export interface Fmt {
  number(n: number, opts?: Intl.NumberFormatOptions): string;
  integer(n: number): string;
  decimal(n: number, digits?: number): string;
  percent(ratio: number): string;
  currencyBDT(amount: number): string;                       // ৳ / BDT
  date(d: Date | string, style?: 'short' | 'medium' | 'long'): string;
  time(d: Date | string): string;
  relative(d: Date | string): string;                        // "3 days ago"
  weekday(d: Date | string): string;
  list(items: string[], type?: 'conjunction' | 'disjunction'): string;
  unit(value: number, unit: AppUnit): string;                // §9.2
  digits(s: string): string;                                 // map ASCII→Bangla numerals if enabled
}

export function makeFmt(locale: LocaleCode, useNativeNumerals: boolean): Fmt { /* … */ }
```

### 9.1 Numbers, dates, currency

| Helper | `en` (en-US) | `bn` Latin numerals | `bn` native numerals |
|---|---|---|---|
| `number(2400)` | `2,400` | `2,400` | `২,৪০০` |
| `decimal(72.5, 1)` | `72.5` | `72.5` | `৭২.৫` |
| `currencyBDT(199)` | `BDT 199` / `৳199` | `৳199` | `৳১৯৯` |
| `date(d,'medium')` | `7 Jun 2026` | `7 Jun 2026` | `৭ জুন ২০২৬` |
| `relative(d)` | `3 days ago` | `3 days ago` | `৩ দিন আগে` (when bn copy ready) |

All produced via `new Intl.NumberFormat(LOCALES[locale].intlLocale, { numberingSystem, … })` and `Intl.DateTimeFormat` / `Intl.RelativeTimeFormat`. The `numberingSystem` is `latn` or `beng` per §9.3.

### 9.2 Units (`AppUnit`)

A closed enum of the units the product shows. Display uses `Intl.NumberFormat` `style: 'unit'` where supported, else a `common` namespace label. Bangladesh is metric — **kg / cm** are the canonical body-metric units (matches body-baseline intake in journey §3).

```ts
export type AppUnit =
  | 'kg' | 'cm' | 'kcal' | 'g' | 'mg' | 'ml' | 'l'      // body / nutrition
  | 'min' | 'reps' | 'sets' | 'days' | 'glass';         // training / tracking
// kcal/reps/sets/glass have no Intl unit → labelled via common.unit.<unit> with ICU plural.
```

```jsonc
// en/common.json (excerpt)
"unit": {
  "kcal": "{count, number} kcal",
  "reps": "{count, plural, one {# rep} other {# reps}}",
  "sets": "{count, plural, one {# set} other {# sets}}",
  "glass": "{count, plural, one {# glass} other {# glasses}}",
  "kg": "{count, number} kg",
  "min": "{count, plural, one {# min} other {# min}}"
}
```

### 9.3 Bangla numerals (optional, per-locale toggle)

- Default for `bn` is **Latin numerals** (`২,৪০০` confuses some users in mixed UI; safest default is `2,400`).
- A settings switch `settings.language.bangla_numerals` flips `numberingSystem` to `beng` (`bn` only; hidden for `en`).
- Stored alongside locale as `profiles.locale_prefs.numerals: 'latn' | 'beng'` (JSONB sub-pref; see §8 of [`./11`](./11-data-model-and-api.md) profile prefs). Mirrored to Dexie + `localStorage`, synced like locale (§11.2).
- `fmt.digits(s)` exists for the rare case of mapping an already-formatted ASCII string (e.g. a server-sent numeric label) — but **prefer feeding raw numbers to `fmt.number`**, which numerals them natively.

### 9.4 Inline ICU formatting

ICU lets us format numbers/dates **inside** a message in the right place for the language — never via concatenation:

```jsonc
// en/progress.json
"weight.change": "You're down {kg, number, ::.0} kg in {weeks, plural, one {# week} other {# weeks}} 🎉",
"streak.title":  "{count, plural, one {# day streak} other {# day streak}}"
```

```ts
t('weight.change', { kg: 2.4, weeks: 3 });   // "You're down 2.4 kg in 3 weeks 🎉"
```

---

## 10. Bangla font loading & per-locale font swap

Latin and Bangla need different fonts (design language, [`./12`](./12-design-system-and-ui.md)): **Latin = Inter / Plus Jakarta Sans**, **Bangla = Hind Siliguri / Noto Sans Bengali**. We load the Bangla font **only when needed** and swap a single `<html>` class.

### 10.1 Font registration (self-hosted, subset, `font-display: swap`)

```css
/* packages/design-system → app styles entry (Tailwind v4 @theme + @font-face) */
@font-face {
  font-family: 'Plus Jakarta Sans';
  src: url('/fonts/PlusJakartaSans-var.woff2') format('woff2');
  font-weight: 200 800; font-display: swap; font-style: normal;
}
@font-face {
  font-family: 'Hind Siliguri';
  src: url('/fonts/HindSiliguri-Regular.woff2') format('woff2'),
       url('/fonts/HindSiliguri-SemiBold.woff2') format('woff2');
  unicode-range: U+0980-09FF, U+0964-0965, U+200C-200D;   /* Bengali block + ZWJ/ZWNJ */
  font-display: swap;
}
```

```css
/* font stacks applied by class — Bangla glyphs fall through to Hind Siliguri */
.font-latin  { font-family: 'Plus Jakarta Sans', 'Hind Siliguri', system-ui, sans-serif; }
.font-bangla { font-family: 'Hind Siliguri', 'Plus Jakarta Sans', system-ui, sans-serif; }
```

> The `unicode-range` on the Bangla face means **the browser only downloads `HindSiliguri-*.woff2` when a Bengali codepoint is actually rendered.** So an English-only session never pays for the Bangla font; a Bangla session fetches it on first Bangla glyph. Self-hosted + `font-display: swap` keeps it offline-cacheable (SW precache for the active locale's font; see [`./14`](./14-offline-first-and-sync.md)) and avoids FOIT.

### 10.2 The swap helper

```ts
// packages/i18n/src/font.ts
import { LOCALES, type LocaleCode } from './locales';

export function applyLocaleFonts(locale: LocaleCode) {
  const def = LOCALES[locale];
  const html = document.documentElement;
  html.classList.remove('font-latin', 'font-bangla');
  html.classList.add(def.fontClass);           // §10.1
  html.lang = def.code;                         // a11y + Intl + spellcheck
  html.dir = def.dir;                           // ltr now; data-driven for future RTL
  // Bangla numerals attribute (consumed by fmt via active prefs)
}
```

Called at boot (§7.2) and again on every language switch (§11.1). Because it's one class toggle, the swap is instant and CSS-only — no React re-mount needed for fonts (i18next's language change re-renders the strings; the class toggle restyles them).

---

## 11. Language as a persisted user preference (NOT in the URL)

> **Locked rule:** the URL drives **navigation only** (steps, modals, drawers, sheets, tabs, panels, filters — see [`./13`](./13-url-routing-and-navigation.md)). **Locale is never a URL param.** Two users on the same deep link see it in their own language; the Capacitor Back button never "backs out of" a language.

### 11.1 The switch flow

The toggle lives in **`#/settings?tab=language`** (a `?tab=` REPLACE, per [`./13`](./13-url-routing-and-navigation.md) §3). Choosing a language does **four** things, in order:

```ts
// app-frontend/src/features/settings/changeLocale.ts
export async function changeLocale(next: LocaleCode) {
  await i18n.changeLanguage(next);             // 1. swap UI strings (lazy-loads bn ns as needed)
  applyLocaleFonts(next);                      // 2. swap <html> font class + lang/dir + numerals
  persistLocale(next);                         // 3. localStorage + Dexie profile mirror (instant, offline)
  enqueueProfilePatch({ locale: next });       // 4. outbox op → PATCH /v1/profile (sync, ./14)
}
```

- Steps 1–3 are **synchronous & offline**: the language changes instantly with no network.
- Step 4 is the **sync** path: a profile patch op is appended to the outbox and drained to the server when online; the server is authoritative for `profiles.locale` (conflict policy = profile = client-wins-unless-server-newer, [`./14`](./14-offline-first-and-sync.md)).
- The **active locale is exposed to feature code via i18next** (`i18n.language`) and a tiny `useLocale()` hook — **never** read from the URL.

### 11.2 Storage & sync model

| Layer | What it stores | When written | Source of truth |
|---|---|---|---|
| `localStorage['ohonik.locale']` | last chosen `LocaleCode` | on switch + on profile pull | bootstrap hint (survives logout) |
| Dexie `profiles` mirror (`locale`, `locale_prefs`) | per-user locale + numerals pref | on switch + on pull-sync | offline read source |
| Server `profiles.locale` / `profiles.locale_prefs` (JSONB) | canonical preference | via `PATCH /v1/profile` (outbox) | **authoritative** |

```sql
-- profiles (excerpt — full table in ./11-data-model-and-api.md)
locale          text     not null default 'en'      check (locale in ('en','bn')),
locale_prefs    jsonb    not null default '{"numerals":"latn"}'::jsonb,
-- updated_at + version drive the profile conflict policy (./14)
```

The `PATCH /v1/profile` endpoint already exists for profile edits ([`./11`](./11-data-model-and-api.md), [`./stage-01`](./stage-01-auth-and-profile.md)); locale is just another patchable field. **No new endpoint** is introduced for language.

### 11.3 Server awareness of locale (for localized responses)

So the server can return localized **domain content** (§12) without a round-trip to the profile, every request carries the active locale:

- Header **`Accept-Language: bn-BD`** (or `en-US`) set by `@ohonik/api-client` from `i18n.language` ([`./10`](./10-architecture-and-repo.md) §8 — the client centralizes headers).
- The server resolves an effective locale = `header ⊕ profiles.locale`, defaulting to `en`, and uses it to pick `name_en`/`name_bn`, CMS variants, etc.
- The locale is **not** a query param and **not** in the URL — it's a transport header, so caching/deep-links stay clean.

### 11.4 Why not the URL? (rationale, for the record)

1. **Capacitor Back integrity** — language is not a navigation state; making it a URL param would either pollute history or break deep links (every link would need a locale).
2. **Offline restore** — the URL must fully restore the *screen* ([`./13`](./13-url-routing-and-navigation.md)); locale is restored from preference, independently, so a shared link works for everyone in their own language.
3. **One source of truth** — locale belongs to the *user*, not the *page*.

---

## 12. Server-localized content

UI chrome is static bundles (§2–6). But a lot of user-facing text is **data**, owned by the server and pulled via sync. These are localized in the database, not in i18next.

### 12.1 The three patterns

| Content | Model | Localization | Returned as |
|---|---|---|---|
| **`food_library`** | parallel columns | `name_en text not null`, `name_bn text` (nullable → fall back to `name_en`) | resolved by server per effective locale (§11.3); mirrored to Dexie for offline browse |
| **`exercise_library`** | parallel columns | `name_en`/`name_bn`, plus `instructions`/`safety_notes` as locale-keyed JSONB | same |
| **`app_content` (CMS)** | locale-keyed JSONB | `body jsonb` = `{ "en": {...}, "bn": {...} }` per content key | controller-edited ([`./stage-09`](./stage-09-controller-admin.md)); pulled & cached |
| **`health_conditions` / `allergens` / `medications` catalogs** | parallel columns | `label_en`/`label_bn` (+ code) | the **code** is also a key in `intake`/`profile` ns, so client can localize without server too |
| **Safety / AI plan copy** | generated, then localized | see §12.3 | embedded in plan payload |

> **Rule of thumb:** short, finite catalogs (conditions, allergens, units) are localized **client-side via resource keys** using their stable codes (mechanical, offline, instant). Large/editable content (food/exercise names, CMS, generated plan prose) is localized **server-side via DB columns/JSONB** because it changes without a code deploy and is controller-managed.

### 12.2 Column / JSONB sketch

```sql
-- food_library (excerpt — canonical table, ./11)
name_en      text not null,
name_bn      text,                         -- null ⇒ client/server falls back to name_en
category     text not null,                -- code → localized via plan/common ns client-side
tags         text[] default '{}',          -- tag codes → localized client-side

-- app_content (controller-managed localized CMS, ./11 platform)
key          text primary key,             -- e.g. 'education.steady_blood_sugar'
body         jsonb not null,               -- { "en": { "title":…, "md":… }, "bn": {…} }
updated_at   timestamptz not null default now()
```

Server resolver (single helper, used by every localized read):

```ts
// server/src/lib/locale.ts
export function pickLocalized<T extends Record<string, unknown>>(
  row: T, base: string, locale: 'en' | 'bn',
): string {
  const v = row[`${base}_${locale}`];           // e.g. name_bn
  return (typeof v === 'string' && v.length) ? v : (row[`${base}_en`] as string); // fallback
}
// JSONB: pickLocalizedJson(row.body, locale) → body[locale] ?? body.en
```

The wire shape stays **single-string** (already resolved) so clients render directly and Dexie mirrors the *resolved* string for the current locale; on a locale switch the next pull-sync re-resolves (or, for offline-prepulled libraries, both `name_en` and `name_bn` are stored in Dexie so the switch is instant without a network call — see [`./14`](./14-offline-first-and-sync.md) library pre-pull).

> **Offline locale switch for libraries:** because libraries are **pre-pulled for offline browse** ([`./14`](./14-offline-first-and-sync.md)), Dexie stores **both** `name_en` and `name_bn`; the client picks per active locale with the same fallback. Server resolution is the online/first-pull path; client resolution is the offline/switch path. Identical fallback logic lives in one shared helper exported from `@ohonik/i18n`.

### 12.3 Safety & AI-generated copy

AI **proposes**; the deterministic **safety layer disposes** ([`./15`](./15-ai-and-asset-pipeline.md), [`./11`](./11-data-model-and-api.md)). Localization rules:

- **Safety messages are template-keyed, not free-text.** `safety_rules` carry a stable `code`; the *user-facing* explanation (e.g. "low salt for your blood pressure") is rendered from the `plan`/`errors` namespace by code + params — so safety copy is **deterministic, reviewable, and translatable** like any UI string. The DB stores the **code + params**; the client localizes. This keeps safety copy out of the AI's mouth.
- **`requires_doctor_confirm` + the shareable doctor summary** ([`./user-journey.md`](../user-journey.md) §3C/§3D) are template-rendered from keys (`plan.safety.doctor_confirm.*`) so the summary is correct in both languages and never depends on model output.
- **AI-generated plan prose** (the friendly "here's your plan" narration): the model is prompted to produce copy in the **user's locale** ([`./15`](./15-ai-and-asset-pipeline.md) prompt builder reads effective locale), but the **structural** labels (slot names, "warm-up", "cool-down", macro labels, swap CTA) come from `plan` resource keys — so even if the model returns English, the scaffolding is always localized. `bn` prose lands when the `bn` prompt variant is enabled; until then prose falls back to `en` with the localized scaffolding around it.

> **Safety never silently degrades across locales:** a `bn` user with an incomplete `bn` safety string still sees the **correct, complete English safety message** (per-key fallback), never a blank or a key. Safety copy parity is a **release gate** for enabling `bn` as "complete" (§14).

---

## 13. Translation workflow

The goal: translators work **without touching code**, engineers **never** ship a hardcoded string, and `en`/`bn` stay provably in sync.

### 13.1 Roles & flow

```
Engineer adds en/<ns>.json key  ──►  bun run i18n:scaffold
        │                                  │  copies new keys into bn/<ns>.json
        │                                  │  as "__UNTRANSLATED__<en value>"
        ▼                                  ▼
   feature uses t('…')              translator edits bn/<ns>.json (text only)
        │                                  │  (later: export to a TMS; for now, edit JSON in PR)
        ▼                                  ▼
   CI: i18n:check (parity + ICU)   ──►  reviewer approves  ──►  merge
```

### 13.2 Tooling (scripts in `@ohonik/i18n`)

| Script | Does | When |
|---|---|---|
| `bun run i18n:scaffold` | for each `en/<ns>` key missing in `bn/<ns>`, insert `"__UNTRANSLATED__" + enValue`; remove `bn` keys not in `en` (with a report) | after adding/removing keys |
| `bun run i18n:check` | (1) **key parity** en↔bn per ns; (2) **ICU validity** (parse every message with `intl-messageformat`); (3) **placeholder parity** (same `{vars}` in en & bn); (4) **no orphan keys** (keys never referenced — best-effort grep) | **CI gate** |
| `bun run i18n:untranslated` | count/list keys still `__UNTRANSLATED__` per ns → translation progress %/namespace | dashboards, release gate |
| `bun run i18n:extract` (later) | extract `t('…')` usages to verify every used key exists | optional CI |

`__UNTRANSLATED__` is stripped at runtime by an i18next **post-processor** so users never see the marker — they see the (English) fallback text, and tooling still counts the key as pending.

### 13.3 Server / DB content workflow

- **Catalogs** (`food_library`, `exercise_library`, conditions, allergens) are **seeded with `*_en` now**; `*_bn` filled later via the **controller** ([`./stage-09`](./stage-09-controller-admin.md)) or a seed update. A controller "Localization" view lists rows where `name_bn IS NULL` so admins can prioritize.
- **`app_content`** is authored in the controller with side-by-side `en`/`bn` editors; saving writes the locale-keyed JSONB.
- A nightly/admin report surfaces **DB localization coverage** (`% rows with name_bn`, `% app_content keys with bn`) mirroring the UI `i18n:untranslated` metric.

---

## 14. The "every feature ships keys" rules + checklists

### 14.1 Hard rules (enforced)

1. **No hardcoded user-facing strings.** Every visible string goes through `t()` / `<Trans>` / a localized DB field. Enforced by a Biome lint rule + a CI grep for JSX text literals outside an allowlist (icons, test ids, `data-*`).
2. **`en` is always complete.** A missing `en` key fails CI (`missingKeyHandler` in dev warns; `i18n:check` in CI fails).
3. **Key parity en↔bn.** Every `en` key has a `bn` entry (real or `__UNTRANSLATED__`). Enforced by `i18n:check`.
4. **ICU + placeholder parity.** Same variables, valid ICU on both sides. Enforced by `i18n:check`.
5. **Format through `fmt`/ICU.** No manual number/date/`+ ' ' +` concatenation of values into sentences (lint: discourage string-concat of `t()` results).
6. **New top-level screen ⇒ new/owned namespace** declared in `namespaces.ts` and wired to a route loader (§6).
7. **New domain catalog/content ⇒ localized columns/JSONB** (`*_en` required, `*_bn` nullable) per §12, **not** baked into resource files.
8. **Locale stays out of the URL** (§11.4). Reviewers reject any locale URL param.

### 14.2 PR checklist — "Definition of Done" for i18n

Copy into the PR template (a "Localization" section):

- [ ] All new user-facing strings use `t()` / `<Trans>` / a localized DB field — **zero literals**.
- [ ] New keys added to the correct **`en/<ns>.json`** with role-suffixed dot-paths (§5).
- [ ] `bun run i18n:scaffold` run → matching **`bn/<ns>.json`** keys exist (translated or `__UNTRANSLATED__`).
- [ ] Numbers/dates/units/currency rendered via **`fmt`** or **ICU** (no manual formatting/concat).
- [ ] Plurals/gender use **ICU** (`{count, plural, …}` / `{gender, select, …}`), not `if`/ternary in JSX.
- [ ] Any new **domain content** added as `*_en` (required) + `*_bn` (nullable) columns / locale-keyed JSONB, with the shared fallback helper.
- [ ] New screen registered a **namespace** in `namespaces.ts` + warmed in its route loader.
- [ ] Verified the UI in **both `en` and `bn`** (use the dev locale switch); checked **Bangla wrapping/overflow** (Bangla can be wider/taller).
- [ ] No locale anywhere in the **URL**; language read via i18next/`useLocale()` only.
- [ ] `bun run i18n:check` passes locally.

### 14.3 Release gate to mark `bn` "complete"

`LOCALES.bn.complete` flips to `true` (and the language toggle drops the "Beta" tag) only when:

- [ ] `i18n:untranslated` = **0** across all eight user-app namespaces (`controller` may lag).
- [ ] **Safety/doctor-summary keys** (§12.3) are 100% translated **and reviewed by a clinician-aware reviewer** — safety copy parity is non-negotiable.
- [ ] `food_library.name_bn` + `exercise_library.name_bn` coverage ≥ agreed threshold; conditions/allergens/medications catalogs 100% `*_bn`.
- [ ] `app_content` `bn` coverage = 100% for shipped education snippets.
- [ ] Manual QA of intake, plan reveal, daily loop, and every safety pathway (journey §3C/§3D) in `bn`.

---

## 15. Testing (pairs with [`./18`](./18-testing-quality-and-devops.md))

| Level | Tool | Checks |
|---|---|---|
| Static | `i18n:check` (CI) | key parity, ICU validity, placeholder parity, no orphans |
| Unit | `bun test` / vitest | `fmt` outputs per locale (incl. Bangla numerals), `pickLocalized`/`pickLocalizedJson` fallback, `resolveInitialLocale` order, `__UNTRANSLATED__` post-processor |
| Component | vitest + Testing Library | a screen renders in `en`, in `bn`, and a missing-`bn`-key screen falls back to `en` (no raw keys, no blanks) |
| E2E | Playwright | switch language in `#/settings?tab=language` → strings + `<html lang>`/font class change, **persist across reload** (localStorage/Dexie), and **offline** switch works; deep link opens in the user's locale regardless of who shared it |
| Visual | Playwright screenshots | Bangla text doesn't overflow key components (buttons, nav, cards) in light **and** dark mode ([`./12`](./12-design-system-and-ui.md)) |

---

## 16. Quick reference

```ts
// strings
const { t } = useTranslation('plan');
t('diet.title');
t('streak.days', { count: 5 });                 // ICU plural
<Trans i18nKey="health.reassure" ns="intake" /> // rich text / embedded elements

// formatting
import { fmt } from '@ohonik/i18n/fmt';
fmt.number(2400); fmt.currencyBDT(199); fmt.date(d, 'medium'); fmt.unit(20, 'min');

// locale (read — NEVER from the URL)
import { useLocale } from '@/lib/useLocale';     // wraps i18n.language
const { locale } = useLocale();

// switch
import { changeLocale } from '@/features/settings/changeLocale';
await changeLocale('bn');                         // strings + font + persist + sync

// server-localized content
pickLocalized(foodRow, 'name', effectiveLocale);  // name_bn ?? name_en
```

**Invariants this doc owns (other docs build on these):**

1. **One shared i18n layer** (`@ohonik/i18n`), 10 namespaces, ICU, lazy per-namespace, both frontends.
2. **`bn → en` per-key fallback**; `en` always complete; users never see a raw key or blank.
3. **Locale is a persisted user preference** on `profiles.locale` (+ `locale_prefs`), mirrored to Dexie/`localStorage`, synced via `PATCH /v1/profile` — **never in the URL**.
4. **Formatting via `Intl`/ICU** through `fmt`; optional Bangla numerals.
5. **Bangla font is unicode-range-gated** (downloaded only when Bengali renders) and swapped via one `<html>` class.
6. **Domain content localized in the DB** (`*_en`/`*_bn`, locale-keyed JSONB) with one shared fallback helper; **safety copy is template-keyed**, deterministic, parity-gated.
7. **Every feature ships keys** (no hardcoded strings) — lint + `i18n:check` enforce it.
