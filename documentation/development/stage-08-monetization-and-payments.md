# Stage 8 — Monetisation & Payments

**Purpose:** Build the freemium model + Bangladesh-first payments — `subscriptions` (free / premium / premium_plus), bKash & Nagad gateways behind a swappable `PaymentProvider` adapter (card later), the dual-addressable paywall, **server-authoritative entitlement** with a cached client mirror, feature-gating, BDT monthly/annual pricing, signed webhooks + reconciliation, receipts, grace/dunning, refunds/cancellation, the human-coach add-on entitlement, and conversion analytics.

**Reads with:** [`./11-data-model-and-api.md`](./11-data-model-and-api.md) · [`./16-auth-security-and-privacy.md`](./16-auth-security-and-privacy.md) · [`./13-url-routing-and-navigation.md`](./13-url-routing-and-navigation.md) · [`./12-design-system-and-ui.md`](./12-design-system-and-ui.md) · [`./17-i18n-and-localization.md`](./17-i18n-and-localization.md) · [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md) · [`./15-ai-and-asset-pipeline.md`](./15-ai-and-asset-pipeline.md) · [`./18-testing-quality-and-devops.md`](./18-testing-quality-and-devops.md) · depends on [`./stage-04-ai-plans-and-safety-layer.md`](./stage-04-ai-plans-and-safety-layer.md)

---

## 1. Objective & why it matters

Ohonik Care is freemium. The **free tier must be genuinely useful** (one safe diet + one home workout plan, basic tracking, streaks) so trust is earned before money is asked — and the **paywall appears at the moment of demonstrated value**, never as a wall on the front door.

This maps directly to the user journey:

- **Nusrat (Stage 7→8).** Three weeks in, her workouts feel easy, weight is trending down, she has a streak she protects. The app *quietly* contrasts her free experience with premium (deeper personalisation, full video library, adaptive re-planning, **Ramadan mode**). The value is now obvious → she **upgrades to annual premium, paid in seconds via bKash**, and shares progress with friends. Stage 8 ships exactly that flow.
- **Rakib (budget student).** Stays mostly free, a loud advocate, "a candidate to convert when he starts earning." Free must keep working indefinitely; the paywall must respect a low-income, mobile-money-first market (bKash/Nagad before cards; **annual priced as a discount** to fit irregular student/earner cash flow).
- **Mr. Karim / Sadia (red-flag / conservative-mode users).** Premium **never buys a less-safe plan**. The safety layer ([`./stage-04`](./stage-04-ai-plans-and-safety-layer.md)) runs identically for every tier. The premium_plus **human-coach add-on** is the journey's "points to a human" escalation — entitlement-gated here, surface built in [`./stage-07-community-and-coaching.md`](./stage-07-community-and-coaching.md).

The product's safety guarantee is the hard constraint on monetisation: **paywalls gate breadth and convenience, never the safety floor.** Minimum-safe-calories, allergen exclusion, contraindication checks, conservative-mode and the doctor-confirm summary are free, forever.

---

## 2. Prerequisites / depends-on

| Needs | From | Why |
|---|---|---|
| AI plan generation + safety layer | [`./stage-04`](./stage-04-ai-plans-and-safety-layer.md) | Free vs premium AI quotas, adaptive re-planning, deeper personalisation are the premium value props gated here. |
| Auth, JWT, RBAC, sessions | [`./stage-01`](./stage-01-auth-and-profile.md), [`./16`](./16-auth-security-and-privacy.md) | Entitlement attaches to a `user`; checkout/cancel require `requireAuth`. |
| Sync engine + Dexie `_kv` | [`./stage-00`](./stage-00-foundations.md), [`./14`](./14-offline-first-and-sync.md) | Entitlement is cached in `_kv.entitlement`; `subscriptions`/`payments` pulled (read-only mirror). |
| Provider-adapter pattern | AI (`./15`) & `VerificationProvider` (`./16`) seams | `PaymentProvider` mirrors those exact seams — server-only, swappable, feature-flagged. |
| `feature_flags`, `audit_log`, `app_content` | [`./11`](./11-data-model-and-api.md) §2.5, §2.4 | `payments_enabled`, `bkash`/`nagad` toggles; `payment.webhook` audit; paywall CMS copy. |
| Design-system primitives | [`./12`](./12-design-system-and-ui.md) §11 | `Modal`, `BottomSheet`, `Card`, `Button`, `SegmentedControl`, `Badge`, `Toast`, `ProgressBar`. |
| `billing` i18n namespace (new) | [`./17`](./17-i18n-and-localization.md) §4 | New top-level screen `#/paywall` ⇒ new namespace (see §12). |

---

## 3. Scope

### In scope
- `subscriptions` lifecycle: `free` (default, auto-created at registration) → `premium` / `premium_plus`, `monthly`/`annual`, states `active|past_due|cancelled|expired|trialing`, `autoRenew`.
- `PaymentProvider` adapter interface; **bKash** + **Nagad** concrete adapters (sandbox-wired); **card** stubbed behind the same interface + a feature flag.
- The paywall: screen `#/paywall` **and** overlay `?modal=paywall` (same component, two mounts).
- **Feature-gating** as a single source of truth (`ENTITLEMENTS` map) enforced **server-side (authoritative)** and **client-side (cached, for UX only)**.
- Checkout → gateway redirect → callback → **webhook** (authoritative) + **reconciliation** sweep for missed webhooks.
- Receipts (in-app + downloadable summary), **grace period + dunning**, cancellation (cancel-at-period-end), **refunds** (admin-initiated, reflected in entitlement).
- Human-coach add-on **entitlement** (`coach_sessions` feature, premium_plus) — entitlement only; the coaching UX is stage-07.
- Conversion analytics events end-to-end (paywall view → checkout → success / churn).
- Controller surfaces for plans/prices, payment search, refunds, reconciliation, MRR/conversion dashboards.

### Out of scope (deferred / owned elsewhere)
- The coaching UX, scheduling, chat → [`./stage-07`](./stage-07-community-and-coaching.md).
- Referral / sharing mechanics (the journey's "share with friends") → tracked as a follow-up; only the analytics `referral` source param is reserved here.
- Card gateway go-live (SSLCommerz/Stripe) — interface + stub only; flip on later with no rework.
- Real SMS receipts (depends on the dormant SMS provider, [`./16`](./16-auth-security-and-privacy.md) §11) — we ship in-app + push receipts now.
- App Store / Play Store IAP (Capacitor native billing) — explicitly out; we use the **web gateway redirect inside the webview** for now (see §16 risk).

---

## 4. Deliverables

1. `server/src/payments/` module: `PaymentProvider` interface, `bkash.ts`, `nagad.ts`, `card.stub.ts`, `registry.ts`, `webhooks/`, `reconcile.ts`.
2. `server/src/entitlements/` module: canonical `ENTITLEMENTS` map, `resolveEntitlement(userId)`, `requireFeature(feature)` Hono middleware, `requireTier(min)` middleware.
3. `subscriptions` + `payments` services & routes (`/v1/subscriptions/*`, `/v1/payments/*`) per [`./11`](./11-data-model-and-api.md) §17–18.
4. Reconciliation cron + grace/dunning cron (Bun scheduled jobs).
5. app-frontend `#/paywall` screen + `?modal=paywall` overlay + checkout-return handling + entitlement store + `useEntitlement()` hook + `<FeatureGate>` component.
6. controller-frontend `#/payments`, `#/subscriptions`, refund + reconcile + pricing admin.
7. `@ohonik/types` additions: `CheckoutRequest`, `EntitlementResponse`, `Plan(price)` shapes, `PaymentWebhookEvent`, `FeatureKey` enum.
8. `@ohonik/api-client` typed methods for all new endpoints.
9. `billing` i18n namespace (en complete, bn scaffolded).
10. Test suites: provider adapters, webhook signature + idempotency, entitlement gating (server + client), reconciliation, grace/dunning, e2e checkout (sandbox mock).

---

## 5. Workstreams

### 5.1 Server (Bun + Hono + Drizzle)

**Entitlement core (the single source of truth)**
- [ ] Define `FeatureKey` enum in `@ohonik/types/enums.ts` (see §12 list) and the `ENTITLEMENTS: Record<SubTier, FeatureKey[]>` map in `server/src/entitlements/map.ts` (imported by both server and client via `@ohonik/types`).
- [ ] Implement `resolveEntitlement(userId): Promise<EntitlementResponse>` — reads `subscriptions`, applies grace logic (status `active` OR (`past_due` AND `now < expiresAt + grace`)), returns `{ tier, features, status, expiresAt, inGrace }`. `expired`/`cancelled-past-period` collapse to `free` features.
- [ ] `requireTier(min: SubTier)` Hono middleware — re-resolves from **DB** (not the JWT `tier` hint; the claim is advisory, DB is truth — [`./16`](./16-auth-security-and-privacy.md) §5.1), `403 forbidden` (code `feature_disabled` for tier shortfall) with a `details.requiredTier` hint the client uses to deep-link the paywall.
- [ ] `requireFeature(feature: FeatureKey)` middleware — convenience wrapper that resolves entitlement and checks membership.
- [ ] Wire gates onto premium routes (see §6 "gated by"): `POST /v1/plans/generate` (free quota), `POST /v1/plans/:id/regenerate` (premium), `GET /v1/library/exercises` video field (premium), `POST /v1/coaches/:id/sessions` (premium_plus), Ramadan/special-mode plan params (premium).

**`PaymentProvider` adapter seam (mirrors the AI/Verification seams)**
- [ ] `server/src/payments/provider.ts`:
  ```ts
  export interface PaymentProvider {
    readonly id: SubProvider;                  // 'bkash' | 'nagad' | 'card'
    createCheckout(input: CreateCheckoutInput): Promise<CheckoutResult>;   // → { providerRef, redirectUrl }
    queryStatus(providerRef: string): Promise<ProviderStatus>;            // for reconciliation
    verifyWebhook(req: WebhookCtx): Promise<VerifiedEvent>;               // HMAC/signature; throws on bad sig
    refund(input: RefundInput): Promise<RefundResult>;                    // admin-initiated
  }
  ```
- [ ] `registry.ts` — `getProvider(id)` returns the adapter; throws `provider_disabled` if its `feature_flags` toggle is off.
- [ ] `bkash.ts` — bKash Tokenized Checkout (Grant Token → Create → Execute; webhook/callback). Secrets `BKASH_APP_KEY/APP_SECRET/USERNAME/PASSWORD/BASE_URL` ([`./16`](./16-auth-security-and-privacy.md) §"secrets"). Sandbox base URL in dev.
- [ ] `nagad.ts` — Nagad Checkout (init → complete → callback). Secrets `NAGAD_MERCHANT_ID/PUBLIC_KEY/PRIVATE_KEY/BASE_URL`. RSA signature verify on callback.
- [ ] `card.stub.ts` — implements the interface, returns `provider_error` until enabled; keeps types honest so card go-live = swap stub for real adapter.
- [ ] All adapter HTTP calls go through the shared outbound client with timeouts, retries (idempotent reads only), and pino structured logs. **No secrets ever cross to the client.**

**Subscriptions & payments services**
- [ ] `subscriptions.service.ts`: `getMine`, `listPlans` (pricing table, §7.4), `checkout`, `cancel` (set `autoRenew=false`, keep access until `expiresAt`), internal `applyPaid(payment)` (transition tier, set `startedAt/expiresAt/period/provider`, `status='active'`), `applyRefund`, `expireSweep`.
- [ ] `payments.service.ts`: `create(pending)`, `markSucceeded`, `markFailed`, `markRefunded`, `list`, `getById`, `findByProviderRef`.
- [ ] **Idempotency** on `checkout` via `Idempotency-Key` (§5.6 of [`./11`](./11-data-model-and-api.md)); a pending `payments` row carries `idempotencyKey` (unique index) so a retried checkout returns the same `redirectUrl`.
- [ ] **Webhook handler** `POST /v1/payments/webhooks/:provider`: `verifyWebhook` → on bad sig `401`; idempotent on `payments.provider_ref` (unique index → dup webhook = no-op `200`); inside one DB transaction: update `payments` + call `subscriptions.applyPaid/applyRefund`; write `audit_log` `payment.webhook`; emit analytics + a `payment` notification; bump `subscriptions.version` so the next pull mirrors entitlement.
- [ ] **Callback (return URL) handler** `GET /v1/payments/return/:provider` — the gateway redirects the user's browser here after pay; we `queryStatus`, best-effort finalize (webhook is still authoritative), then 302 to the app deep-link `#/paywall?modal=upgrade&status=<success|failed|pending>&paymentId=<id>`.
- [ ] **Reconciliation** `reconcile.ts` (cron, every 5 min): for `payments` stuck `pending` > N min, `queryStatus` and finalize; alert on drift; metric `payments.reconciled`.
- [ ] **Grace & dunning** cron (hourly): subscriptions where `now > expiresAt` & `autoRenew` → `past_due` + start dunning (notifications day 0/3/7); after grace window (default 7 days) → `expired` (collapse to free); on successful renewal payment → back to `active`. All copy is i18n-keyed (§12), never free text.
- [ ] Rate-limit `POST /v1/subscriptions/checkout` (per-user, low) and the webhook (per-IP, generous but bounded) per [`./16`](./16-auth-security-and-privacy.md) §7.1.
- [ ] Extend `GET /v1/auth/me` and the sync `subscriptions` pull so the client always has fresh entitlement; `GET /v1/subscriptions/me` is the canonical refresh.

### 5.2 app-frontend (React 19 + Vite, hash routing, offline-first)

- [ ] **Entitlement store** (`zustand`, ephemeral UI) hydrated from `_kv.entitlement` (Dexie) on boot, refreshed from `GET /v1/subscriptions/me` (TanStack Query) on focus/reconnect; writes the latest server response back to `_kv.entitlement` so guards work offline ([`./14`](./14-offline-first-and-sync.md) §"_kv entitlement").
- [ ] `useEntitlement()` hook → `{ tier, has(feature), inGrace, expiresAt, isLoading }`.
- [ ] `<FeatureGate feature="…" fallback={<UpsellInline/>}>` component — renders children if entitled, else an upsell that opens `?modal=paywall` preserving context. **Client gating is UX-only**; the server is authoritative (a tampered client still gets `403`).
- [ ] **Paywall** (`@/screens/paywall`, lazy chunk): tier comparison cards, `SegmentedControl` for monthly/annual (annual badged "Save X%" + per-month equivalent), provider picker (bKash/Nagad with logos via `assets`; card hidden behind flag), legal/refund links from `app_content`. Hero uses `bg-grad-deep` + a tinted `--glow-*` (the "premium" surface, [`./12`](./12-design-system-and-ui.md) §3).
- [ ] Mount it **twice**: route `#/paywall` (`<PaywallScreen/>`) and overlay `<UrlModal name="paywall">` (`?modal=paywall`, PUSH) so inline upsells (Nusrat's Stage-2 nudge) don't navigate away.
- [ ] **Upgrade flow** `?modal=upgrade` (PUSH): tier+period+provider confirm → `POST /v1/subscriptions/checkout` → open `redirectUrl`. Web: full-page redirect (the SW skips network-gated chunks offline, [`./13`](./13-url-routing-and-navigation.md) §10). Capacitor: open the gateway in the in-app browser (`@capacitor/browser`), listen for the `appUrlOpen` return deep-link.
- [ ] **Checkout-return handling**: on `#/paywall?modal=upgrade&status=…&paymentId=…`, poll `GET /v1/payments/:id` until terminal (success → celebratory `Toast` + glow moment, refresh entitlement, route to `#/today`; failed/pending → retry/contact copy). All states are URL-restorable.
- [ ] **Offline behavior**: paywall renders (static copy + cached pricing from last `/subscriptions/plans`), but the upgrade CTA shows an **offline state** ("connect to upgrade"); never let the route fail ([`./13`](./13-url-routing-and-navigation.md) §9.3, [`./14`](./14-offline-first-and-sync.md) §"Payments = network-only").
- [ ] **Settings → Subscription panel** (`#/settings?panel=subscription`): current tier, renewal date, manage/cancel (`?modal=cancel-sub`), payment history (`?panel=receipts`), download receipt summary.
- [ ] Wire the **Stage-2 / progress upsell** nudge ([`./stage-06`](./stage-06-progress-adaptation-and-stages.md)) and the AI-quota-exhausted nudge ([`./stage-04`](./stage-04-ai-plans-and-safety-layer.md), `429` + paywall hint) to open `?modal=paywall` with `&source=<…>` for attribution.
- [ ] Reduced-motion: the celebratory upgrade glow degrades to a static success state ([`./12`](./12-design-system-and-ui.md) §0).

### 5.3 controller-frontend (Next.js static export, admin)

- [ ] `#/payments` — searchable/filterable `payments` table (status, provider, date, amount); detail drawer (`?panel=payment&id=`); **refund** action (`?modal=refund`, reason required → `POST /v1/admin/payments/:id/refund`).
- [ ] `#/subscriptions` — list/search subscriptions; manual grant/extend (support edge cases) → `POST /v1/admin/subscriptions/:userId/grant` (audited).
- [ ] **Pricing admin** — edit the tier price table (BDT, monthly/annual) and the "Save X%" copy; stored as `app_content` (`type:'paywall'`) so prices are CMS-managed, not redeployed.
- [ ] **Reconciliation panel** — list stuck/pending payments, "re-query" button → `POST /v1/admin/payments/:id/reconcile`.
- [ ] **Conversion dashboard** under `#/metrics` — paywall views, checkout starts, conversion %, MRR/ARR (BDT), churn, refund rate, by-provider split, by-source attribution. Reads `GET /v1/admin/metrics?scope=monetization`.
- [ ] Every controller mutation emits `audit_log` (already enforced by `/admin/*`, [`./11`](./11-data-model-and-api.md) §21).

### 5.4 Shared packages

- [ ] `@ohonik/types`: `SubTier` (exists), `SubProvider` (exists), **new** `FeatureKey` enum, `BillingPeriod = 'monthly'|'annual'`, `CheckoutRequest`, `CheckoutResponse`, `EntitlementResponse`, `SubscriptionPlanInfo` (tier+period+priceBDT+features), `PaymentWebhookEvent` discriminated union per provider, `RefundRequest`. The `ENTITLEMENTS` map lives here (shared truth).
- [ ] `@ohonik/api-client`: `subscriptions.me()`, `subscriptions.plans()`, `subscriptions.checkout(body, {idempotencyKey})`, `subscriptions.cancel()`, `payments.list()`, `payments.get(id)`; admin: `admin.payments.*`, `admin.subscriptions.*`. (Client never calls the gateway directly — only our API.)
- [ ] `@ohonik/i18n`: register `billing` in `namespaces.ts`; add en bundle + bn scaffold (§12).
- [ ] `@ohonik/design-system`: no new primitives required — `PlanCard` is composed from `Card` + `Badge` + `Button` + `SegmentedControl` in app-frontend (kept app-local since it carries pricing logic).

---

## 6. API endpoints added / touched

All shapes live in `@ohonik/types`; envelope, idempotency, pagination, rate-limit headers per [`./11`](./11-data-model-and-api.md) §5. Canonical signatures already declared in [`./11`](./11-data-model-and-api.md) §17–18; this stage implements them and adds the admin + return/reconcile helpers.

### Subscriptions (`/v1/subscriptions`)
| Method | Path | Auth | Req → Res |
|---|---|---|---|
| GET | `/v1/subscriptions/me` | user | → `200 { subscription: Subscription, entitlements: EntitlementResponse }` |
| GET | `/v1/subscriptions/plans` | public | → `200 { plans: SubscriptionPlanInfo[] }` (BDT, monthly+annual, features per tier; `ETag`) |
| POST | `/v1/subscriptions/checkout` | user | `Idempotency-Key` · `CheckoutRequest { tier:'premium'|'premium_plus', period:'monthly'|'annual', provider:'bkash'|'nagad'|'card' }` → `200 { paymentId, redirectUrl, providerRef }` · errors `validation_error`, `provider_error`(502), `conflict`(409 already on ≥tier) |
| POST | `/v1/subscriptions/cancel` | user | `{}` → `200 { subscription }` (autoRenew=false; access until `expiresAt`) |

### Payments (`/v1/payments`)
| Method | Path | Auth | Req → Res |
|---|---|---|---|
| GET | `/v1/payments` | user | `?limit&cursor` → `200 { items: Payment[], page }` |
| GET | `/v1/payments/:id` | user | → `200 Payment` (polled by checkout-return) · `404` |
| POST | `/v1/payments/webhooks/:provider` | public (signed) | provider payload → `200 { received:true }` · `401` bad sig · `422` unknown event · **idempotent on `providerRef`** |
| GET | `/v1/payments/return/:provider` | public | gateway redirect → `302 → #/paywall?modal=upgrade&status=…&paymentId=…` |

### Admin (`/v1/admin/...`, role `admin`)
| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/v1/admin/payments` | admin | Search/list payments (filter status/provider/date) |
| POST | `/v1/admin/payments/:id/refund` | admin | `RefundRequest { reason }` → refund via provider; sets `payments.status='refunded'`, downgrades entitlement at period or immediately per policy; audited |
| POST | `/v1/admin/payments/:id/reconcile` | admin | Force `queryStatus` + finalize |
| POST | `/v1/admin/subscriptions/:userId/grant` | admin | `{ tier, period, expiresAt?, reason }` manual grant/extend; audited |
| GET | `/v1/admin/metrics?scope=monetization` | admin | Conversion / MRR / churn / refund dashboards |

**Touched (gating added):** `POST /v1/plans/generate` (`requireFeature('ai_plan_quota')` + per-tier quota), `POST /v1/plans/:id/regenerate` (`requireFeature('adaptive_replan')`), `GET /v1/library/exercises` (video URLs only when `requireFeature('full_video_library')`), plan generation `mode:'ramadan'|'special'` param (`requireFeature('special_modes')`), `POST /v1/coaches/:id/sessions` (`requireTier('premium_plus')`).

---

## 7. Data model additions / changes

Reference [`./11`](./11-data-model-and-api.md) §4.7 (`subscriptions`, `payments`) — the tables already exist. This stage adds **only** non-breaking columns + the entitlement map (code, not a table). No new domain tables.

| Table | Change | Reason |
|---|---|---|
| `subscriptions` | add `graceUntil timestamptz` (null) | dunning window end; entitlement honours access until it passes |
| `subscriptions` | add `cancelledAt timestamptz` (null) | distinguishes "cancelled, still active until expiry" from "expired" |
| `subscriptions` | add `trialEndsAt timestamptz` (null) | supports `status='trialing'` (future free-trial campaigns) |
| `payments` | add `kind varchar(20)` default `'subscription'` | `'subscription'|'renewal'|'refund'` for clean ledger/analytics |
| `payments` | add `period varchar(10)` | denormalised `'monthly'|'annual'` for receipts/analytics |
| `payments` | add `refundOfPaymentId uuid` (FK → payments.id, null) | links a refund row to its original charge |

- `pay_status` already includes `refunded`; `sub_status` already includes `trialing|past_due` — no enum changes.
- All additions are nullable / defaulted ⇒ a forward-only drizzle migration with no backfill risk. Add a drift-guard test ([`./18`](./18-testing-quality-and-devops.md)) for the new columns.
- **Sync class unchanged:** `subscriptions` + `payments` remain **server-authoritative** ([`./11`](./11-data-model-and-api.md) §1, [`./14`](./14-offline-first-and-sync.md) §"server-only") — pulled to the client read-only, **never pushed**. Money never moves offline.
- **Sensitivity:** `payments` are financial records; retained per statute and **excluded from the erasure purge** ([`./16`](./16-auth-security-and-privacy.md) §10.4) — PII reduced to non-identifying references on erasure. `providerRef`/secrets never leave the server beyond `providerRef`.

---

## 8. URL routes & UI states added

Per the canonical conventions in [`./13`](./13-url-routing-and-navigation.md) (hash path + query params; PUSH = Back dismisses, REPLACE = transient).

| Route / state | Param | History | Meaning |
|---|---|---|---|
| `#/paywall` | — | screen | Plan picker (campaign deep-links, settings entry). Guard `requireAuth`. |
| `?modal=paywall` | `modal=paywall` (+ `&source=<…>`, `&plan=annual`) | PUSH | Inline upsell overlay; Back dismisses without leaving context (journey: Nusrat's nudge). |
| `?modal=upgrade` | `modal=upgrade` (+ `&tier=&period=&provider=`) | PUSH | Confirm + initiate checkout. |
| `#/paywall?modal=upgrade&status=&paymentId=` | `status`,`paymentId` | (return) | Gateway-return result screen (success/failed/pending), fully restorable. |
| `#/settings?panel=subscription` | `panel=subscription` | PUSH | Manage subscription. |
| `#/settings?panel=receipts` | `panel=receipts` | PUSH | Payment history / receipts. |
| `?modal=cancel-sub` | `modal=cancel-sub` | PUSH | Cancel-at-period-end confirm. |
| `?tab=monthly\|annual` | `tab` | REPLACE | Billing-period toggle on the paywall (transient view tweak). |

- `requirePremium` guard ([`./13`](./13-url-routing-and-navigation.md) §8.1) redirects gated routes to `?modal=paywall` (overlay, preserves context) reading the server `403 details.requiredTier`.
- Controller routes: `#/payments`, `#/subscriptions`, `#/payments?panel=payment&id=`, `?modal=refund`, `#/metrics` (monetization scope).

---

## 9. Offline behavior

Per [`./14`](./14-offline-first-and-sync.md): **payments are network-only** (locked decision #5); entitlement is the only billing data cached.

| Concern | Behavior |
|---|---|
| Read entitlement / gate features | **Works offline** — `useEntitlement()` reads `_kv.entitlement` (last server response). Guards (`requirePremium`) resolve from the cache, so a relaunch offline still gates correctly. |
| Paywall screen render | **Works offline** — static copy + last-cached `/subscriptions/plans` (pricing). Renders an **offline state** on the upgrade CTA instead of failing the route. |
| Checkout / upgrade / cancel | **Network-only.** Buttons disabled offline with "connect to continue"; no outbox op is enqueued (money never queues). |
| `subscriptions` / `payments` mirror | Pulled read-only via the normal sync pull when online; never in the outbox. A new payment bumps `subscriptions.version`, so the next pull refreshes entitlement. |
| Stale entitlement edge | If the cache says premium but the server expired it, the next online `/subscriptions/me` (focus/reconnect) corrects it; server-side gates `403` regardless — the cache can never *grant* access the server denies. |

---

## 10. AI / asset involvement

- **No AI generation in this stage.** Monetisation gates *access* to AI features ([`./stage-04`](./stage-04-ai-plans-and-safety-layer.md)) but adds no new prompts/models.
- **Assets:** provider logos (bKash, Nagad, card-network) and the paywall hero illustration are `assets` rows of `kind:'image'`, `entityType:'paywall'`, rendered as branded **placeholders** now with a persisted `prompt` JSON for later batch generation ([`./11`](./11-data-model-and-api.md) §4.4, [`./15`](./15-ai-and-asset-pipeline.md)). Note: real brand logos (bKash/Nagad) are **fixed brand assets**, not AI-generated — store them as `status:'ready'` static uploads, not placeholders.
- Charts in the controller conversion dashboard are **client-rendered from real data** (Recharts/visx), never AI assets (locked decision #10).

---

## 11. i18n keys / namespaces added

New namespace **`billing`** registered in `@ohonik/i18n/src/namespaces.ts` (new top-level screen `#/paywall` ⇒ new namespace, [`./17`](./17-i18n-and-localization.md) §14). Ship `en` complete; `bn` scaffolded (every key present, falls back to `en`). Lazy-loaded by the paywall/settings-subscription routes; preloaded warm via the route loader.

Keys (dot-path; namespace implicit per [`./17`](./17-i18n-and-localization.md) §5):

```
billing.tier.free.name / .desc
billing.tier.premium.name / .desc
billing.tier.premium_plus.name / .desc
billing.feature.deeper_personalisation
billing.feature.full_video_library
billing.feature.adaptive_replan
billing.feature.special_modes        # Ramadan/special
billing.feature.advanced_tracking
billing.feature.human_coach          # premium_plus add-on
billing.period.monthly / .annual
billing.period.annual.save           # ICU: "Save {percent, number, ::percent}"
billing.period.annual.permonth       # ICU per-month equivalent, BDT
billing.provider.bkash / .nagad / .card
billing.cta.upgrade / .choose / .confirm / .cancel
billing.checkout.redirecting / .success.title / .success.body
billing.checkout.failed.title / .failed.retry
billing.checkout.pending.title / .pending.body
billing.checkout.offline                 # "Connect to the internet to upgrade"
billing.manage.title / .renews_on / .cancel.title / .cancel.confirm / .cancelled.banner
billing.grace.banner                      # ICU: "{days, plural, ...} to renew"
billing.receipt.title / .download / .amount / .date / .status
billing.legal.refund_policy / .terms      # link out to app_content
```

- **Money/dates** rendered via `@ohonik/i18n` formatters (`Intl.NumberFormat` BDT, optional Bangla numerals) — never hard-coded ([`./17`](./17-i18n-and-localization.md) §9).
- **Server-driven copy** (refund policy, dunning notification bodies) is **template-keyed by code + params**, not free text, so it stays translatable & reviewable ([`./17`](./17-i18n-and-localization.md) §12.3). Notification bodies use `notifications` table `titleEn/bodyEn` + `…Bn` ([`./11`](./11-data-model-and-api.md)).
- `controller` namespace adds payment/refund/reconcile/metrics admin strings.

---

## 12. `FeatureKey` enum (canonical gating list)

Added to `@ohonik/types/enums.ts`; the `ENTITLEMENTS` map binds tiers → features (the single source both server middleware and client `<FeatureGate>` consume).

```ts
export const FEATURE_KEYS = [
  'ai_plan_quota',            // free: limited generations/day; premium: higher
  'deeper_personalisation',   // premium: richer intake signals → plan tuning
  'full_video_library',       // premium: exercise videos (free = images/placeholder)
  'adaptive_replan',          // premium: auto re-plan on progress/life change (stage-06)
  'special_modes',            // premium: Ramadan / fasting / special modes
  'advanced_tracking',        // premium: measurements, deeper progress analytics
  'human_coach',              // premium_plus: coach_sessions entitlement (stage-07)
] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];

export const ENTITLEMENTS: Record<SubTier, FeatureKey[]> = {
  free:         ['ai_plan_quota'],
  premium:      ['ai_plan_quota','deeper_personalisation','full_video_library','adaptive_replan','special_modes','advanced_tracking'],
  premium_plus: ['ai_plan_quota','deeper_personalisation','full_video_library','adaptive_replan','special_modes','advanced_tracking','human_coach'],
};
```

> **Safety invariant (non-negotiable):** no `FeatureKey` gates the safety layer. `ai_plan_quota` limits *frequency*, never *safety*. Minimum-safe-calories, allergen exclusion, contraindications, conservative-mode and the doctor-confirm summary run identically for `free` ([`./stage-04`](./stage-04-ai-plans-and-safety-layer.md)).

---

## 13. Analytics / telemetry events

Emitted client-side (with offline buffering) and mirrored server-side at the authoritative points (checkout/webhook). Naming `monetization.<noun>.<verb>`; all carry `{ tier?, period?, provider?, source?, paymentId? }`.

| Event | Where | Notes |
|---|---|---|
| `monetization.paywall.viewed` | client | `source` = `progress_nudge`/`ai_quota`/`settings`/`deeplink`/`feature_gate:<key>` |
| `monetization.plan.selected` | client | tier+period |
| `monetization.checkout.started` | server (`/checkout`) | authoritative; `paymentId`, `provider` |
| `monetization.checkout.redirected` | client | opened gateway |
| `monetization.payment.succeeded` | server (webhook) | authoritative; revenue (BDT), `kind` |
| `monetization.payment.failed` | server (webhook/reconcile) | failure reason bucket |
| `monetization.subscription.activated` | server | first-time conversion vs renewal (`kind`) |
| `monetization.subscription.cancelled` | server | autoRenew off |
| `monetization.subscription.expired` | server (dunning cron) | post-grace churn |
| `monetization.payment.refunded` | server (admin) | refund rate |
| `monetization.feature.blocked` | client | `<FeatureGate>` denied → which `feature` → drives funnel |

Dashboards (controller `#/metrics`): paywall→checkout→success funnel, conversion %, MRR/ARR (BDT), trial→paid, churn, refund rate, provider split, source attribution.

---

## 14. Acceptance criteria / Definition of Done

- [ ] A new registration auto-gets a `free` subscription; `GET /v1/subscriptions/me` returns `free` entitlements.
- [ ] `#/paywall` renders all tiers with BDT monthly **and** annual pricing; annual shows the correct "Save X%" + per-month equivalent; both `en` and `bn` (bn falls back to en) render without raw keys.
- [ ] Paywall works as **both** `#/paywall` and `?modal=paywall`; the overlay PUSHes so native Back closes it without leaving the underlying screen.
- [ ] Checkout via **bKash** sandbox completes: `POST /checkout` → redirect → pay → webhook → user is `premium` within seconds; client entitlement refreshes and the upgrade success state shows. Same for **Nagad**.
- [ ] **Server is authoritative:** a client with a tampered `_kv.entitlement='premium_plus'` still receives `403 feature_disabled` on `POST /coaches/:id/sessions`; the gate uses DB, not the JWT `tier` hint.
- [ ] **Webhook is idempotent:** replaying the same webhook (same `providerRef`) twice does **not** double-charge, double-activate, or duplicate analytics.
- [ ] **Bad webhook signature → `401`**, no state change, audited as a rejected attempt.
- [ ] **Reconciliation** finalizes a payment whose webhook was missed (simulate dropped webhook → cron `queryStatus` → activated).
- [ ] **Cancel** sets `autoRenew=false`, keeps premium until `expiresAt`, shows the "cancelled, active until …" banner; after `expiresAt` the user collapses to free.
- [ ] **Grace/dunning:** an expired-renewal subscription enters `past_due` with `graceUntil`, dunning notifications fire (day 0/3/7), retained access during grace, collapses to `free` after grace.
- [ ] **Refund** (admin) sets `payments.status='refunded'`, links `refundOfPaymentId`, downgrades entitlement per policy, audited.
- [ ] **Human-coach add-on:** `premium_plus` can `POST /coaches/:id/sessions`; `premium`/`free` get `403` deep-linking the paywall.
- [ ] **Feature-gating end-to-end:** `full_video_library`, `adaptive_replan`, `special_modes` are visibly gated for free in the UI **and** enforced server-side.
- [ ] **Offline:** paywall route resolves offline with cached pricing; entitlement gates resolve offline; the upgrade CTA shows the offline state; no payment op is queued.
- [ ] **Safety unaffected:** the same intake on free vs premium produces a plan with identical safety evaluation outcomes ([`./stage-04`](./stage-04-ai-plans-and-safety-layer.md)).
- [ ] Every payment webhook + admin refund/grant writes an `audit_log` row.
- [ ] Conversion analytics fire across the full funnel; controller dashboard shows MRR + conversion %.
- [ ] No secret (`BKASH_*`/`NAGAD_*`) is ever sent to or readable by either frontend; `provider_ref` is the only gateway identifier exposed.
- [ ] Drizzle drift-guard passes for the new columns; `i18n:untranslated` = 0 for `billing` (en).

---

## 15. Test plan

Per [`./18`](./18-testing-quality-and-devops.md): `bun test` (server), vitest + Testing Library (frontends), Playwright (e2e).

**Server unit / integration (`bun test`)**
- [ ] `PaymentProvider` adapter contract tests against **mock gateways** (bKash/Nagad sandbox stubs): `createCheckout`, `queryStatus`, `verifyWebhook`, `refund` happy + error paths.
- [ ] **Webhook signature verification:** valid sig → processed; tampered body / wrong key → `401`, no state change.
- [ ] **Webhook idempotency:** double-deliver same `providerRef` → single activation (assert one `payments` transition, `subscriptions.version` bumped once, one analytics emit).
- [ ] **Checkout idempotency:** same `Idempotency-Key` twice → same `paymentId`/`redirectUrl`, one pending row.
- [ ] **Entitlement resolution:** matrix over `{tier × status × expiresAt/graceUntil}` → correct `features`, `inGrace`; expired collapses to free.
- [ ] **Gating middleware:** `requireTier`/`requireFeature` allow/deny per tier; DB-truth beats a stale/forged JWT `tier` claim.
- [ ] **Reconciliation:** pending > N min + provider says paid → finalized; provider says failed → marked failed.
- [ ] **Grace/dunning cron:** time-travel clock → `active → past_due → expired`; renewal payment → back to `active`; notification scheduling asserted.
- [ ] **Refund flow:** admin refund → provider refund called, status/links/entitlement updated, audited.
- [ ] **Money math:** BDT amounts, annual discount, per-month equivalent — exact (`numeric(12,2)`, no float drift).

**Frontend (vitest + RTL)**
- [ ] `useEntitlement()` hydrates from `_kv`, refreshes from API, survives offline.
- [ ] `<FeatureGate>` renders children vs upsell correctly; opens `?modal=paywall` with `source`.
- [ ] Paywall renders pricing + annual savings; period `?tab=` toggles via REPLACE (no history spam); provider picker respects the card flag.
- [ ] Checkout-return states (success/failed/pending) restore from URL params.

**e2e (Playwright, sandbox/mock gateway)**
- [ ] Full bKash happy path: nudge → `?modal=paywall` → select annual → `?modal=upgrade` → mock gateway → return → success → `#/today` shows premium.
- [ ] Native Back from `?modal=paywall` returns to the originating screen unchanged.
- [ ] Cancel flow → banner → simulated post-expiry collapse to free → gated feature shows upsell again.
- [ ] Offline paywall: route resolves, CTA disabled with offline copy.
- [ ] Tampered-entitlement security test: localStorage/Dexie hacked to premium → server `403` on a gated call → UI recovers to the paywall.

**Non-functional**
- [ ] a11y: paywall + modals keyboard-operable, focus-trapped, `aria-modal`, ≥44px hit areas ([`./12`](./12-design-system-and-ui.md) §11).
- [ ] Webhook endpoint load/abuse: rate-limit + signature gate hold under burst.

---

## 16. Risks & mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| **Missed / out-of-order webhooks** (bKash/Nagad reliability) | User pays, stays free | Reconciliation cron (`queryStatus`) as the safety net; return-URL best-effort finalize; webhook is authoritative but never the *only* path. |
| **Double activation / double charge** | Trust + financial | Idempotency on `providerRef` (unique index) + `Idempotency-Key` on checkout; single-transaction state transitions. |
| **Webhook spoofing** | Fraudulent upgrades | Mandatory signature/HMAC verify (`verifyWebhook`), `401` on failure, audited; secrets server-only. |
| **Client trusts cached entitlement** | Privilege bypass | Client gating is **UX-only**; every premium route is server-enforced from the DB. Tampering test in CI. |
| **App Store / Play IAP policy** (Capacitor) | Store rejection for external payments of digital goods | We ship the **web gateway redirect**; flag the policy risk early. Mitigation path documented: gate the native build's paywall behind a `feature_flags` + region check, or add IAP adapter later behind the same `PaymentProvider` seam. **Decision deferred to packaging** ([`./stage-10`](./stage-10-perf-pwa-packaging-release.md)). |
| **Gateway downtime at checkout** | Lost conversion at peak (Nusrat's moment) | Graceful `provider_error` UX with retry + alternate provider (bKash↔Nagad); never lose the user's selection (URL-encoded). |
| **Pricing changes need redeploy** | Slow campaigns | Prices live in `app_content` (CMS), edited in controller, cached client-side. |
| **Paywall feels like a wall (kills trust)** | Lower retention/conversion | Free tier stays genuinely useful; paywall surfaces only at demonstrated value (progress nudge / quota); `source` attribution proves which moments convert. |
| **Refund vs entitlement timing** | User keeps access after refund / or loses it unfairly | Explicit refund policy (immediate vs end-of-period) configured per case; reflected atomically and audited. |
| **Currency / market fit** | Card-first alienates BD users | bKash + Nagad **first**; card behind a flag; BDT-native pricing with annual discount for irregular cash flow (journey: Rakib). |
| **FX / statutory retention of `payments`** | Compliance | `payments` excluded from erasure purge, retained per statute ([`./16`](./16-auth-security-and-privacy.md) §10.4). |

---

**Next:** [`./stage-09-controller-admin.md`](./stage-09-controller-admin.md) builds out the full admin surfaces this stage seeds (payments search, refunds, reconciliation, monetization dashboards). The human-coach **experience** behind the `human_coach` entitlement is [`./stage-07-community-and-coaching.md`](./stage-07-community-and-coaching.md).
