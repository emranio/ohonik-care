# Stage 1 — Auth, Profile & App Settings

> **Purpose:** Build the account spine of Ohonik Care — phone+name+password registration, phone+password login, JWT access + rotating refresh tokens, the OTP-ready verification seam (Noop today), the URL-driven auth screens + guard/bootstrap, the editable **body-baseline profile**, and **app settings** (theme, language, account, privacy/consent, logout, export/delete) — on web (cookie+CSRF) and Capacitor (secure-storage bearer). Controller gets a role-gated admin login reusing the same auth core.
>
> **Reads with:** [`./16-auth-security-and-privacy.md`](./16-auth-security-and-privacy.md) · [`./11-data-model-and-api.md`](./11-data-model-and-api.md) · [`./13-url-routing-and-navigation.md`](./13-url-routing-and-navigation.md) · [`./12-design-system-and-ui.md`](./12-design-system-and-ui.md) · [`./17-i18n-and-localization.md`](./17-i18n-and-localization.md) · [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md) · [`./18-testing-quality-and-devops.md`](./18-testing-quality-and-devops.md) · prev [`./stage-00-foundations.md`](./stage-00-foundations.md) · next [`./stage-02-intelligent-intake.md`](./stage-02-intelligent-intake.md)

---

## 1. Objective & why it matters

Every Ohonik Care journey starts with an account, and the account is also where the product's **trust promise** begins. From [`../user-journey.md`](../user-journey.md):

- **Nusrat** (Persona 1) opens the app on a Bangla phone and must land in Bangla, sign up in seconds with just her phone + name + password (no email, no OTP friction today), and immediately see "your health details are private and used only to keep you safe."
- **Mr. Karim** (red-flag, CKD/heart, large-text need) needs a **calm, legible** sign-up, a profile he can revisit, and a privacy view that proves the app is handling his health data carefully.
- **Sadia** (busy professional) needs frictionless login across devices and the ability to log out everywhere if she loses a phone.
- All personas need an **offline-tolerant session**: a returning user who is offline must still resolve into the right screen, in their language and theme, without a network round-trip.

Stage 1 turns the security/privacy contract ([`./16`](./16-auth-security-and-privacy.md)) and the data model ([`./11`](./11-data-model-and-api.md)) into a working, testable auth + profile + settings slice. It is the precondition for intake (stage-02), which fills the health detail this stage scaffolds the shell for.

**This stage's narrow promise:** a user can register, log in, refresh transparently, change password, log out (one device or all), edit their body-baseline profile, switch theme + language, view/grant/revoke consents, and request export/deletion — identically on web and a Capacitor build — with no client trusting client-supplied identity and every PHI read audited.

---

## 2. Prerequisites / depends-on

Requires [`./stage-00-foundations.md`](./stage-00-foundations.md) to have delivered:

- Monorepo workspaces; `@ohonik/types` (Zod + enums), `@ohonik/api-client`, `@ohonik/design-system`, `@ohonik/i18n` building standalone.
- `server`: Bun.serve + Hono skeleton, Drizzle + drizzle-kit wired to Postgres, `loadEnv()` (Zod, fail-fast), pino logging w/ redaction, the global middleware stack scaffold (CORS, security headers, rate-limit, error envelope), `/v1/health`.
- `app-frontend`: Vite + React 19 + HashRouter shell, Tailwind v4 via `@ohonik/design-system/styles`, `ThemeProvider`/`useTheme`, `I18nProvider`, `QueryClientProvider`, Dexie instance + `SyncProvider` stub, `useUrlState` + `<UrlModal>/<UrlSheet>/<UrlDrawer>` primitives.
- `controller-frontend`: Next.js App Router static-export shell, shared design-system + i18n.
- `infra`: docker-compose (postgres + minio), migration + seed runners.

If any of the above is missing, build it as part of this stage's "stage-00 carry-over" tasks, but the contract docs above remain the spec.

---

## 3. Scope

### In scope
- **Auth core (server):** register, login, refresh (rotation + reuse detection), logout, logout-all, change-password, `me`, sessions list/revoke; argon2id hashing; JWT access (jose/EdDSA); opaque hashed refresh; account lockout + uniform-timing anti-enumeration.
- **OTP-ready seam:** `VerificationProvider` interface + `NoopVerificationProvider`; `/verify/request` + `/verify/confirm` no-op endpoints; `phone_verifications` table migrated dormant; reserved `#/v1/auth/verify` route.
- **Dual token delivery:** `webTransport` (httpOnly cookies + double-submit CSRF) and `nativeTransport` (secure-storage bearer) in `@ohonik/api-client`; shared 401→refresh→retry interceptor.
- **Auth UI (app-frontend):** `#/v1/auth/register`, `#/v1/auth/login`, `#/v1/auth/verify` (skipped state); error modals; guards (`requireGuest`/`requireAuth`) + `next=` round-trip; auth bootstrap from Dexie/secure-storage.
- **Profile (server + app-frontend):** `profiles` body-baseline read/edit (`GET`/`PATCH /v1/profile`, scoped to the body-baseline fields here), `#/profile`.
- **Settings (app-frontend + server):** theme toggle (persisted, not synced beyond `users.theme`/`profiles.locale`), language toggle (en active, bn scaffolded), account info, privacy/consent view + grant/revoke, logout/logout-all, data export + account deletion request hooks.
- **Controller admin login:** role-gated (`admin`) login reusing the same auth core; `requireRole('admin')` on `/v1/admin/*`.
- **PHI plumbing:** `consents` capture/revoke, `audit_log` writes for `auth.*` and `phi.*`, `phiAccess()` purpose-checked read path, `encrypted()` column type applied to the body-baseline PHI subset that this stage touches.

### Out of scope (later stages)
- Full intake wizard, health-condition/medication/allergy capture UI and the `PUT /v1/profile/health/*` editors → **stage-02** (this stage ships the consent + privacy shell and the empty health summary).
- Plans, safety evaluation, tracking, progress, libraries, payments, community.
- Real SMS OTP provider (only the seam + Noop ship now).
- The full background **export job** worker and **crypto-shred erasure** worker (this stage ships the request endpoints + audit rows + enqueue hooks; the workers' detail lives in [`./16`](./16-auth-security-and-privacy.md) §10.3 and stage-09/stage-10 ops).
- Immediate-kill `sid` denylist (optional now; required before controller launch — [`./16`](./16-auth-security-and-privacy.md) §3.4). Ship the interface + logout-all wiring; Redis-backed enforcement can land in stage-09.

---

## 4. Deliverables

1. Drizzle migrations for `users`, `sessions`, `phone_verifications`, `audit_log`, `consents`, `profiles` (per [`./11`](./11-data-model-and-api.md) §2–§3) + the `encrypted()` custom column type.
2. Server auth module: hashing, JWT, refresh rotation, lockout, middleware (`requireAuth`, `requireRole`), `VerificationProvider`, all `/v1/auth/*` + `/v1/profile` (baseline subset) + `/v1/profile/consents` + `/v1/profile/export` + `DELETE /v1/profile`.
3. `@ohonik/types` auth + profile Zod schemas (source of truth).
4. `@ohonik/api-client` auth transports + interceptor + typed auth/profile methods.
5. app-frontend: auth screens, guards/bootstrap, `#/profile`, `#/settings` (with `?tab=` sub-areas + `?modal=` overlays per [`./13`](./13-url-routing-and-navigation.md)).
6. controller-frontend: `/login` gate + admin session bootstrap.
7. i18n keys for `auth`, `profile`, `settings` namespaces (en complete, bn scaffolded) + new `errors` codes.
8. Tests: unit (hashing, JWT, phone normalize, refresh rotation/reuse), integration (full auth flows, lockout, enumeration, CSRF, role gating, PHI audit), e2e (register→profile→settings→logout, offline restore), i18n parity.
9. Telemetry events wired for the auth + settings funnel.

---

## 5. Schema reconciliation note (read before coding)

[`./11`](./11-data-model-and-api.md) is the **single source of truth** for the relational schema; [`./16`](./16-auth-security-and-privacy.md) carries security-focused sketches that differ in a few field names. Where they diverge, **follow [`./11`](./11-data-model-and-api.md)** and treat [`./16`](./16-auth-security-and-privacy.md)'s extras as security behaviors layered on top:

| Topic | [`./11`](./11-data-model-and-api.md) (authoritative) | [`./16`](./16-auth-security-and-privacy.md) adds (behavior, keep) |
|---|---|---|
| `users.role` enum | `['user','admin','coach']` | `superadmin` deferred; treat as future enum value (do not add now unless needed for controller — note it). |
| `users` extra cols | `theme` enum, `locale` enum, `lastLoginAt` | lockout fields **not** in §3.1 of [`./11`](./11-data-model-and-api.md) → **add** `failed_logins int default 0`, `locked_until timestamptz` as a stage-01 column addition (see §7). |
| `sessions` | `deviceId`, `ip`, `updatedAt`, `tokenUq`, `liveIdx` | rotation lineage: **add** `family_id uuid not null`, `parent_id uuid`, `rotated_at timestamptz`, `platform` as stage-01 additions for reuse detection. Store `ip` hashed (`ip_hash`) per [`./16`](./16-auth-security-and-privacy.md) §1 rather than raw — record the deviation in [`./11`](./11-data-model-and-api.md). |
| `phone_verifications` | `verification_status` enum, `userId` nullable, `verifiedAt` | purpose-scoped flows map onto `provider` + status; `purpose` lives in app logic / a `purpose` column add if needed. |
| `audit_log` | `auditAction` pg enum incl. `auth.*`, `phi.*` | append-only, no PHI in `meta`, `targetUserId` = subject. |
| Endpoint paths | `/v1/auth/*`, `/v1/profile`, `/v1/auth/password/change`, `/v1/auth/verify/request|confirm` | [`./16`](./16-auth-security-and-privacy.md) uses `/v1/auth/...` shorthand → **use the `/v1/...` forms** from [`./11`](./11-data-model-and-api.md). |
| `me` shape | `GET /v1/auth/me` → `{ user, subscription, flags, intakeStatus }` | hydrate identity for guards. |

> **Action:** the column additions above (`users.failed_logins`, `users.locked_until`; `sessions.family_id/parent_id/rotated_at/platform/ip_hash`) are this stage's deltas to [`./11`](./11-data-model-and-api.md). Open a one-line PR to [`./11`](./11-data-model-and-api.md) §2.1/§2.2 recording them so the schema doc stays canonical (a CI test asserts Drizzle↔Zod parity — [`./18`](./18-testing-quality-and-devops.md)).

---

## 6. Workstreams (granular task checklists)

### 6.1 Shared packages

**`@ohonik/types`** (Zod = source of truth; TS via `z.infer`)
- [ ] `phone.ts`: `normalizeBdPhone(raw)` + `PhoneSchema` (E.164 `+8801[3-9]XXXXXXXX`) per [`./16`](./16-auth-security-and-privacy.md) §2.1.
- [ ] `auth.ts`: `PasswordSchema` (8–72, ≥1 letter+1 digit), `RegisterRequest`, `LoginRequest`, `RefreshRequest`, `PasswordChangeRequest`, `VerifyRequestRequest`, `VerifyConfirmRequest`, `AuthResponse`, `PublicUser`, `SessionSummary`.
- [ ] `profile.ts`: `Profile`, `ProfileUpdateRequest` (partial baseline + `version`), `Measurements`, `ProfileBundle` (full shape declared; stage-01 returns baseline + consents + empty health arrays), `Consent`, `ConsentRequest`.
- [ ] `enums.ts`: ensure `userRole`, `userLocale`, `themePref`, `sex`, `bloodGroup`, `consentKind` mirror the pg enums in [`./11`](./11-data-model-and-api.md).
- [ ] `errors.ts`: extend `ErrorCode` usage (already enumerated in [`./11`](./11-data-model-and-api.md) §5.2 — no new codes; map `account_locked`→`forbidden`/`rate_limited` per §8).
- [ ] CI: Drizzle↔Zod parity assertion for the auth/profile tables ([`./18`](./18-testing-quality-and-devops.md)).

**`@ohonik/api-client`**
- [ ] `auth-transport.ts`: `AuthTransport` interface + `webTransport` (`credentials:'include'`, double-submit CSRF from `oc_csrf`, sets `X-Client-Platform: web`) + `nativeTransport` (bearer from secure storage, sets `X-Client-Platform: capacitor`).
- [ ] Token storage shim: web = cookies (server-managed, no JS access to `oc_at`/`oc_rt`); native = `@capacitor/preferences` + secure-storage plugin.
- [ ] Shared **401 → refresh → retry** interceptor (single-flight; offline-aware: a 401 while offline queues refresh, never wipes cached UI — [`./14`](./14-offline-first-and-sync.md)).
- [ ] Standard headers on every request: `X-Request-Id`, `X-App-Version`, `X-Platform`, `Accept-Language` (from `i18n.language`), `X-Device-Id`.
- [ ] Typed methods: `auth.register/login/refresh/logout/logoutAll/changePassword/v1/me/listSessions/revokeSession/verifyRequest/verifyConfirm`; `profile.get/patch/recordConsent/requestExport/requestDelete`.

**`@ohonik/i18n`**
- [ ] `en/auth.json`, `en/profile.json`, `en/settings.json` complete (§12); `bn/*` scaffolded (`__UNTRANSLATED__`).
- [ ] Add new error message keys in `en/errors.json` keyed by `ErrorCode` + auth-specific (`invalid_credentials`, `phone_taken`, `account_locked`).
- [ ] `bun run i18n:scaffold` + `i18n:check` green.

### 6.2 Server (Bun + Hono + Drizzle)

**Schema & migrations**
- [ ] `db/schema/users.ts`, `sessions.ts`, `phone_verifications.ts`, `audit_log.ts`, `consent.ts`, `profiles.ts` (align to [`./11`](./11-data-model-and-api.md) §2–§3 + §5 deltas).
- [ ] `db/crypto-column.ts`: `encrypted()` custom Drizzle column (AES-256-GCM envelope, versioned `PHI_ENC_KEY`) per [`./16`](./16-auth-security-and-privacy.md) §8.2; apply to baseline PHI columns this stage persists with free-text/sensitivity (`profiles.measurements`, `profiles.blood_group` per the §8.2 set; numeric height/weight/dob stay cleartext-but-scoped since they're needed for BMI/age math — flag in [`./11`](./11-data-model-and-api.md)).
- [ ] `set_updated_at` trigger; partial unique index `users_phone_uq WHERE deleted_at IS NULL`.
- [ ] drizzle-kit migration generated + applied in dev; seed: one `admin` user (controller), 2 sample `user`s, `feature_flags` row `otp_enabled=false`.

**Auth core**
- [ ] `auth/password.ts`: `hashPassword`/`verifyPassword` (`Bun.password` argon2id, `memoryCost:19456, timeCost:2`); transparent re-hash on stale params.
- [ ] `auth/jwt.ts`: `signAccess`/`verifyAccess` (jose EdDSA, `kid`+JWKS, 15m TTL, claims `sub,role,tier,pf,sid,jti`).
- [ ] `auth/refresh.ts`: opaque 256-bit token, `sha256` at rest, rotation in a tx, family reuse detection → `revokeFamily` + `audit_log auth.refresh` (reuse meta).
- [ ] `auth/sessions.ts`: create/list/revoke/revoke-all; `device_sync` row touch on login.
- [ ] `auth/lockout.ts`: increment `failed_logins`; lock 15m after N=10; auto-unlock; uniform-timing verify against a constant dummy hash when user missing.
- [ ] `auth/verification/provider.ts`: `VerificationProvider` interface + `NoopVerificationProvider` (`required()→false`, `request()→verified`, `confirm()→verified`); provider selected by `feature_flags.otp_enabled` + `SMS_PROVIDER` env (Noop today).
- [ ] `auth/cookies.ts`: set/clear `oc_at`/`oc_rt`/`oc_csrf` with flags per [`./16`](./16-auth-security-and-privacy.md) §4.1 (web only).

**Middleware (extend stage-00 stack)**
- [ ] `middleware/auth.ts`: `requireAuth` (reads `oc_at` cookie OR `Authorization: Bearer` by platform; verifies via JWKS) + `requireRole(...roles)`.
- [ ] `middleware/csrf.ts`: double-submit check gated on presence of `oc_*` cookies (bearer exempt).
- [ ] Rate-limit buckets for `login` (ip+phone), `register` (ip), `refresh` (sid/ip), `verify/*` (phone) per [`./16`](./16-auth-security-and-privacy.md) §7.1 (flag-configurable).

**Routes** (all under `/v1`, Zod-validated, error envelope per [`./11`](./11-data-model-and-api.md) §5.2)
- [ ] `routes/auth.ts`: register, login, refresh, logout, logout-all, password/change, me, sessions (GET), sessions/:id (DELETE), verify/request, verify/confirm.
- [ ] `routes/profile.ts`: GET, PATCH (baseline), POST consents, POST export, DELETE.
- [ ] `services/phiAccess.ts`: `phiAccess(subjectId, purpose)` wraps every PHI read with audit (`phi.read`) + purpose check; profile GET routes through it.
- [ ] `services/consent.ts`: grant/revoke writes `consents` + `audit_log consent.*`; enforces `health_data` presence for PHI processing.
- [ ] `services/account.ts`: export enqueue (`audit_log phi.export`) + delete (re-auth current password → soft-delete `users`, revoke all sessions, enqueue crypto-shred job, `audit_log phi.delete`).

### 6.3 app-frontend (React 19 + Vite, hash routing, offline-first)

**Auth bootstrap & guards**
- [ ] `app/v1/auth/store.ts` (zustand, **ephemeral session mirror only** — source of truth is cookie/secure-storage + `GET /v1/auth/me`; identity for guards hydrated from Dexie `me` cache for offline).
- [ ] `app/v1/auth/bootstrap.ts`: on boot, read platform, attempt `me` (online) / read Dexie `me` mirror (offline) → set session state before router resolves.
- [ ] `app/guards.ts`: `requireGuest`, `requireAuth` (offline-tolerant; appends `?next=<encoded hash>`), wire into `routes.tsx` loaders ([`./13`](./13-url-routing-and-navigation.md) §8).

**Screens** (chunk `auth`, `profile`, `settings`)
- [ ] `screens/v1/auth/register.tsx`: `PhoneInput` + name `Input` + `PasswordInput` + consent `Switch`es (terms/privacy/health_data required) using `FormField`; submit → `auth.register`; on success `navigate(decodeNext() ?? '/intake', {replace:true})`.
- [ ] `screens/v1/auth/login.tsx`: `PhoneInput` + `PasswordInput`; submit → `auth.login`; success → `next` or `#/` resolver.
- [ ] `screens/v1/auth/verify.tsx`: renders a "coming soon / skipped" state (OTP off); deep-link-restorable; no PII shown.
- [ ] Auth error surfacing via `?modal=auth-error` (PUSH) + inline `FormField` errors; offline submit → `ErrorState` "needs connection" (auth requires network — §10).
- [ ] Guest-only roots: `#/v1/auth/login` is a nav-root ([`./13`](./13-url-routing-and-navigation.md) §4.2).

**Profile**
- [ ] `screens/profile/index.tsx`: header (Avatar, name, phone masked to `01XXXXXXXXX`), body-baseline `KeyValueRow`s, "Edit" → `?modal=edit-baseline`.
- [ ] `features/profile/EditBaselineSheet.tsx` (`<UrlModal name="edit-baseline">` / `<UrlSheet>` on mobile): DOB, sex `SegmentedControl`, height/weight `Input` w/ unit suffix (`cm`/`kg`), `Measurements`, blood group `Select`; offline-first save (Dexie + outbox → `PATCH /v1/profile`).
- [ ] Empty **health summary** card linking to intake (`#/intake`) — health editing is stage-02.

**Settings** (`#/settings?tab=<id>`; tabs REPLACE per [`./13`](./13-url-routing-and-navigation.md))
- [ ] `screens/settings/index.tsx` with `Tabs` → `?tab=general|language|account|privacy`.
- [ ] General: theme `SegmentedControl` (system/light/dark) via `useTheme` (persist `localStorage` + mirror `users.theme` through `PATCH /v1/profile` outbox); reduced-motion respected.
- [ ] Language (`?tab=language`): `SegmentedControl` en/bn (bn shows "Beta"); calls `changeLocale()` ([`./17`](./17-i18n-and-localization.md) §11.1 — strings+font+persist+sync). en active; bn falls back to en per-key.
- [ ] Account (`?tab=account`): name display, change password → `?modal=change-password`; sessions/devices → `?modal=sessions` (list + revoke + "log out all"); logout button.
- [ ] Privacy (`?tab=privacy`, also reachable as `?modal=privacy`): consent toggles (`health_data`, `marketing`, `doctor_share`) with `Switch` + version note; "Export my data" → `?modal=export`; "Delete account" → `?modal=delete-account` (requires password re-entry). Renders the reassurance microcopy ("used only to keep you safe").
- [ ] `features/settings/changePassword.ts`, `sessionsList.ts`, `requestExport.ts`, `requestDelete.ts` wiring the api-client.

### 6.4 controller-frontend (Next.js static export, desktop)

- [ ] `/login` page: phone + password form (reuses `@ohonik/api-client` `webTransport` — controller is desktop browser, cookie flow only) → `auth.login`; on success store cookies + bootstrap `me`.
- [ ] Admin gate: a client `AdminGuard` that calls `GET /v1/auth/me`; if `role !== 'admin'` show an empty/"not authorized" shell (true enforcement is server-side `requireRole('admin')` on `/v1/admin/*`).
- [ ] Theme/locale read from cookie at first paint (no flash) per [`./12`](./12-design-system-and-ui.md) §13 / [`./17`](./17-i18n-and-localization.md) §7.3.
- [ ] Logout in admin top bar → `auth.logout`. (Full admin surfaces are stage-09.)

---

## 7. Data model additions / changes

Authoritative tables in [`./11`](./11-data-model-and-api.md) §2.1–§2.4 (`users`, `sessions`, `phone_verifications`, `audit_log`), §3.1 (`profiles`), §3.4–§3.9 (`consents`). **Stage-01 column deltas** (also §5 above — record back into [`./11`](./11-data-model-and-api.md)):

```ts
// users — add lockout + (future) ensure theme/locale present
failedLogins:  integer('failed_logins').notNull().default(0),
lockedUntil:   timestamp('locked_until', { withTimezone: true }),

// sessions — add rotation lineage + platform + hashed ip (replace raw `ip`)
familyId:  uuid('family_id').notNull(),
parentId:  uuid('parent_id'),
rotatedAt: timestamp('rotated_at', { withTimezone: true }),
platform:  varchar('platform', { length: 20 }).notNull().default('web'), // 'web'|'capacitor'
ipHash:    varchar('ip_hash', { length: 64 }),   // sha256(ip + IP_HASH_SALT); supersedes raw `ip`
// indexes: sessions_family_idx on (family_id)

// phone_verifications — purpose for OTP-ready flows (dormant)
purpose:   varchar('purpose', { length: 20 }).notNull().default('register'), // register|login|reset|change_phone
```

**PHI encryption (this stage's subset):** apply `encrypted()` to `profiles.measurements` (free-text/sensitive) and `profiles.blood_group`. Keep `date_of_birth`, `height_cm`, `weight_kg`, `bmi` cleartext-but-scoped (needed for deterministic age/BMI math; the safety engine and BMI denorm read them) — this is the [`./16`](./16-auth-security-and-privacy.md) §8.2 "reason-over vs. merely-protect" boundary; flag the decision in [`./11`](./11-data-model-and-api.md) §3.1.

**Sync classes** (from [`./11`](./11-data-model-and-api.md) §1, unchanged): `profiles`, `consents` = **client-wins-unless-server-newer** (carry `version` + `updated_at`); `sessions`, `phone_verifications`, `audit_log` = **never synced** (network/server only).

Catalogs/other tables: none added here.

---

## 8. API endpoints added

All under `/v1`, JSON, error envelope + rate-limit headers per [`./11`](./11-data-model-and-api.md) §5. Web sets cookies; native (`X-Platform: ios|android` + `X-Client-Platform: capacitor`) gets tokens in body.

### 8.1 Auth (`/v1/auth`) — per [`./11`](./11-data-model-and-api.md) §6 + [`./16`](./16-auth-security-and-privacy.md) §6

| Method | Path | Role | Request → Response | Errors |
|---|---|---|---|---|
| POST | `/v1/auth/register` | public | `RegisterRequest { phone, name, password, locale?, consents[] }` → `201 AuthResponse { user, tokens{accessToken,expiresIn}, refreshToken? }` | `validation_error` 400 · `conflict` 409 (`phone_taken`, generic) |
| POST | `/v1/auth/login` | public | `LoginRequest { phone, password }` → `200 AuthResponse` | `unauthorized` 401 (`invalid_credentials`, generic, uniform timing) · `rate_limited` 429 · `forbidden` 403 (suspended/`account_locked`) |
| POST | `/v1/auth/refresh` | public+cookie/native | `{}` (web cookie) / `{ refreshToken }` (native) → `200 { tokens, refreshToken? }` | `unauthorized` 401 (invalid/expired/**reuse → family revoked**) |
| POST | `/v1/auth/logout` | user | `{}` → `204` (revoke current session; clear cookies/secure-storage) | `unauthorized` 401 |
| POST | `/v1/auth/logout-all` | user | `{}` → `204` (revoke all sessions) | `unauthorized` 401 |
| POST | `/v1/auth/password/change` | user | `PasswordChangeRequest { current, next }` → `204` (re-verify current; revoke **other** sessions) | `unauthorized` 401 (bad current) · `validation_error` 400 |
| GET | `/v1/auth/me` | user | → `200 { user: PublicUser, subscription{tier,status,expiresAt}, flags, intakeStatus }` | `unauthorized` 401 |
| GET | `/v1/auth/sessions` | user | → `200 SessionSummary[] { id, platform, userAgent, lastSeen, current }` | `unauthorized` 401 |
| DELETE | `/v1/auth/sessions/:id` | user | → `204` (revoke one device) | `unauthorized` 401 · `not_found` 404 |
| POST | `/v1/auth/verify/request` | user | (inactive) → `202 { verificationId, channel:'sms', maskedPhone }` or Noop `{ status:'verified' }` | — |
| POST | `/v1/auth/verify/confirm` | user | (inactive) `VerifyConfirmRequest { verificationId, code }` → `200 { phoneVerified:true }` | `unprocessable` 422 |

```ts
// @ohonik/types
type PublicUser = { id: string; phone: string; name: string; role: 'user'|'admin'|'coach';
                    locale: 'en'|'bn'; theme: 'system'|'light'|'dark'; phoneVerified: boolean };
```

### 8.2 Profile (`/v1/profile`) — per [`./11`](./11-data-model-and-api.md) §7 (baseline subset for this stage)

| Method | Path | Role | Request → Response | Errors |
|---|---|---|---|---|
| GET | `/v1/profile` | user | → `200 ProfileBundle` (stage-01: `profile` + `consents` populated; `conditions/medications/allergies` empty arrays until stage-02). **Writes `phi.read` audit.** | `unauthorized` 401 |
| PATCH | `/v1/profile` | user | `ProfileUpdateRequest` (partial baseline + `version`) → `200 Profile` (recompute `bmi`, bump `version`). **Writes `phi.write` audit.** | `validation_error` 400 · `conflict` 409 (stale `version` → server row in `details`) |
| POST | `/v1/profile/consents` | user | `ConsentRequest { kind, granted, policyVersion }` → `200 Consent`. Writes `consent.grant`/`consent.revoke` audit. | `validation_error` 400 |
| POST | `/v1/profile/export` | user | `{}` → `202 { jobId }`. Writes `phi.export` audit; enqueues export job. | `unauthorized` 401 |
| DELETE | `/v1/profile` | user | `{ password }` (re-auth) → `202 { status:'deletion_requested' }`. Soft-delete `users`, revoke all sessions, enqueue crypto-shred. Writes `phi.delete` audit. | `unauthorized` 401 (bad password) |

> `PATCH /v1/profile` is also the **locale + theme** sync path ([`./17`](./17-i18n-and-localization.md) §11.2, [`./12`](./12-design-system-and-ui.md) §13): `locale` and `theme` are patchable fields; no separate endpoint. The health editors (`PUT /v1/profile/health/*`) and other PATCH sub-resources from [`./11`](./11-data-model-and-api.md) §7 are stage-02.

---

## 9. URL routes & UI states added

Per the canonical conventions in [`./13`](./13-url-routing-and-navigation.md) (hash path + query params; PUSH for back-dismissable, REPLACE for transient).

**Hash paths (already reserved in [`./13`](./13-url-routing-and-navigation.md) §2):**

| Path | Screen | Guard | Chunk |
|---|---|---|---|
| `#/v1/auth/register` | Register | `requireGuest` | `auth` |
| `#/v1/auth/login` | Login (nav-root) | `requireGuest` | `auth` |
| `#/v1/auth/verify` | Verify (skipped/coming-soon) | `requireGuest` | `auth` |
| `#/profile` | Profile & health summary | `requireAuth` | `profile` |
| `#/settings` | Settings | `requireAuth` | `settings` |
| `#/legal/:doc` | Consent/privacy/terms viewer | public | `legal` |

**Query-param UI states added:**

| Screen | Param | Example | Policy | Purpose |
|---|---|---|---|---|
| auth | `modal=auth-error` | `#/v1/auth/login?modal=auth-error&code=invalid_credentials` | PUSH | Back closes the error modal |
| auth (guards) | `next` | `#/v1/auth/login?next=%23%2Fsettings%3Ftab%3Daccount` | — | post-login round-trip ([`./13`](./13-url-routing-and-navigation.md) §8.2) |
| profile | `modal=edit-baseline` | `#/profile?modal=edit-baseline` | PUSH | edit body baseline (sheet on mobile) |
| settings | `tab` | `#/settings?tab=language` | REPLACE | sub-area switch |
| settings | `modal=change-password` | `#/settings?tab=account&modal=change-password` | PUSH | |
| settings | `modal=sessions` | `#/settings?tab=account&modal=sessions` | PUSH | device list + logout-all |
| settings | `modal=privacy` | `#/settings?modal=privacy` | PUSH | consent view (also `?tab=privacy`) |
| settings | `modal=export` | `#/settings?tab=privacy&modal=export` | PUSH | |
| settings | `modal=delete-account` | `#/settings?tab=privacy&modal=delete-account` | PUSH | password re-entry |

Every overlay mounts purely from the URL (`<UrlModal>`/`<UrlSheet>`), so deep links + offline relaunch restore exactly; Capacitor Back closes overlays one layer at a time ([`./13`](./13-url-routing-and-navigation.md) §4). **Locale and theme are NEVER URL params** ([`./17`](./17-i18n-and-localization.md) §11.4, [`./12`](./12-design-system-and-ui.md) §13).

---

## 10. Offline behavior

Per [`./14`](./14-offline-first-and-sync.md) and the guard model in [`./13`](./13-url-routing-and-navigation.md) §9.3.

**Requires network (render an `ErrorState`/offline copy, never a hard fail):**
- `register`, `login`, `refresh`, `logout`/`logout-all`, `password/change`, sessions list/revoke, export/delete requests, OTP verify. These are explicitly network-only ([`./16`](./16-auth-security-and-privacy.md) §0). Submitting offline shows "You need to be online to sign in" via `ErrorState`.

**Works offline:**
- **Guard resolution & bootstrap:** `requireAuth` reads the session from cookie/secure-storage presence + a **Dexie `me` mirror**, so an offline relaunch resolves to the right screen in the right locale/theme (locale from `profiles.locale` Dexie mirror — [`./17`](./17-i18n-and-localization.md) §8.2; theme from `localStorage`).
- **Profile baseline edits:** write to **Dexie + outbox** (sync class = client-wins-unless-server-newer), reflected instantly; drained to `PATCH /v1/profile` on reconnect. Toast: "Saved — will sync."
- **Theme switch:** fully local (instant), mirrored to server via outbox.
- **Language switch:** strings + font + persist are synchronous/offline; the `PATCH /v1/profile { locale }` rides the outbox ([`./17`](./17-i18n-and-localization.md) §11.1).
- **Consent toggles:** recorded to Dexie + outbox; the *audit* + canonical `consents` row is written server-side on drain. (Revoking `health_data` offline reflects locally and is reconciled on sync.)

**Sync touchpoints:** `outbox` ops for `profiles` (baseline, locale, theme) and `consents`; `device_sync` cursor untouched by auth (auth is not synced). A 401 while offline does **not** wipe the Dexie cache; refresh is queued for reconnect ([`./16`](./16-auth-security-and-privacy.md) §4.3).

---

## 11. AI / asset involvement

Minimal. No AI calls in this stage. Asset usage:

- `Avatar` may render a `PlaceholderAsset` (branded, labelled) where no user photo exists ([`./12`](./12-design-system-and-ui.md) §11.5) — no avatar upload pipeline in this stage; default to initials.
- No `assets`/`ai_requests` rows are created. The `prompt`-JSON pipeline ([`./15`](./15-ai-and-asset-pipeline.md)) is untouched.

---

## 12. i18n keys / namespaces added

Per [`./17`](./17-i18n-and-localization.md): `en` complete now, `bn` scaffolded (`__UNTRANSLATED__`, per-key fallback to en). Namespaces `auth`, `profile`, `settings` (loaded by their routes), plus additions to always-loaded `errors`.

**`auth.json`** (excerpt — role-suffixed dot-paths):
```jsonc
{
  "register": { "title": "Create your account", "subtitle": "Just your phone, name, and a password.",
    "name": { "label": "Your name", "placeholder": "e.g. Nusrat" },
    "phone": { "label": "Phone number", "help": "We'll use this to sign you in." },
    "password": { "label": "Password", "help": "At least 8 characters with a letter and a number." },
    "consent": { "terms": "I agree to the Terms", "privacy": "I agree to the Privacy Policy",
      "health_data": "I agree my health details may be used to keep my plan safe" },
    "cta": "Create account", "have_account": "Already have an account? Log in" },
  "login": { "title": "Welcome back", "cta": "Log in", "no_account": "New here? Create an account" },
  "verify": { "title": "Phone verification", "coming_soon": "We'll add SMS verification soon — you're all set for now." },
  "privacy_note": "Your health details are private and used only to keep you safe."
}
```

**`profile.json`** (excerpt):
```jsonc
{ "title": "Profile",
  "baseline": { "title": "Body baseline", "dob": "Date of birth", "sex": "Sex",
    "height": "Height", "weight": "Weight", "blood_group": "Blood group", "bmi": "BMI", "edit": "Edit" },
  "health": { "title": "Your health", "empty": "Complete your intake to personalize your plan", "cta": "Start intake" } }
```

**`settings.json`** (excerpt; owns the language toggle per [`./17`](./17-i18n-and-localization.md) §4):
```jsonc
{ "title": "Settings",
  "tabs": { "general": "General", "language": "Language", "account": "Account", "privacy": "Privacy" },
  "theme": { "label": "Theme", "system": "System", "light": "Light", "dark": "Dark" },
  "language": { "label": "Language", "beta": "Beta", "bangla_numerals": "Use Bangla numerals" },
  "account": { "name": "Name", "phone": "Phone", "change_password": "Change password",
    "devices": "Devices & sessions", "logout": "Log out", "logout_all": "Log out of all devices" },
  "privacy": { "title": "Privacy & consent", "note": "Your data is yours.",
    "health_data": "Use my health details to keep me safe", "marketing": "Send me tips and offers",
    "doctor_share": "Allow a shareable doctor summary",
    "export": "Export my data", "delete": "Delete my account", "delete_confirm": "Enter your password to confirm" } }
```

**`errors.json`** additions (keyed by `ErrorCode` + auth specifics):
```jsonc
{ "invalid_credentials": "That phone or password doesn't match.",
  "phone_taken": "An account with this number already exists.",
  "account_locked": "Too many attempts. Try again in a few minutes.",
  "offline_auth": "You need to be online to do this." }
```

Rules enforced ([`./17`](./17-i18n-and-localization.md) §14): no hardcoded strings; `fmt` for any number/date; `i18n:check` parity gate green; verified in en **and** bn (bn falls back, no raw keys/blanks).

---

## 13. Analytics / telemetry events

Emitted client-side via the api-client/telemetry seam (non-PHI only; no phone/name/health values in props). Names use `auth.*` / `profile.*` / `settings.*`.

| Event | Props | When |
|---|---|---|
| `auth.register.viewed` | `{ locale }` | register screen mount |
| `auth.register.submitted` | `{}` | submit tapped |
| `auth.register.succeeded` | `{ userIdHash }` | 201 |
| `auth.register.failed` | `{ code }` | error (code only) |
| `auth.login.succeeded` / `auth.login.failed` | `{ code? }` | login result |
| `auth.lockout.triggered` | `{}` | server returns `account_locked` |
| `auth.refresh.rotated` | `{}` | successful silent refresh |
| `auth.refresh.reuse_detected` | `{}` | family revoke (security signal) |
| `auth.logout` / `auth.logout_all` | `{ sessionCount? }` | logout actions |
| `auth.password.changed` | `{}` | 204 |
| `profile.baseline.updated` | `{ fields:[...] }` | PATCH success (field names, no values) |
| `settings.theme.changed` | `{ theme }` | toggle |
| `settings.language.changed` | `{ from, to }` | toggle |
| `settings.privacy.consent_changed` | `{ kind, granted }` | consent toggle |
| `settings.export.requested` / `settings.delete.requested` | `{}` | privacy actions |

> Telemetry must respect the `marketing`/analytics consent posture and never log PHI/PII (mirrors [`./16`](./16-auth-security-and-privacy.md) §7.5 redaction). `userIdHash` = a salted hash, not the raw id, in client analytics.

---

## 14. Acceptance criteria / Definition of Done

- [ ] A user can **register** with phone+name+password (E.164 normalized, password policy enforced both ends) and is logged in immediately; re-registering a live phone → `409 phone_taken` (generic).
- [ ] A user can **log in** with phone+password; wrong creds → generic `401`, no enumeration, **uniform timing** for missing vs. wrong-password; after 10 failures the account locks 15m (`423`/`forbidden` `account_locked`), auto-unlocks.
- [ ] **Token rotation** works: every `refresh` rotates the opaque refresh token; presenting an already-rotated/revoked token revokes the whole **family** and forces re-login (verified by test).
- [ ] **Dual delivery**: web uses httpOnly `oc_at`/`oc_rt` + `oc_csrf` double-submit; a Capacitor build uses secure-storage bearer; identical server behavior; CSRF enforced for cookie flows, bearer exempt.
- [ ] `logout` revokes the current session; `logout-all` revokes every session; `password/change` revokes **other** sessions but keeps current; sessions list/revoke works.
- [ ] **OTP seam** is wired but inactive: `verify/request|confirm` return Noop "verified"; `#/v1/auth/verify` renders a skipped state; **enabling OTP later is a flag + provider class with no schema/route/UI change** (verified by a test running the full register/login flow against a fake `SmsProvider`).
- [ ] **Guards** redirect correctly: unauth deep-link → `#/v1/auth/login?next=...` and returns post-login; logged-in visiting `#/v1/auth/*` → `#/` resolver; offline relaunch resolves from Dexie/secure-storage with correct locale + theme.
- [ ] **Profile baseline** read/edit works; `GET /v1/profile` writes a `phi.read` audit row; `PATCH` recomputes `bmi`, bumps `version`, writes `phi.write`; stale `version` → `409` with server row.
- [ ] **PHI**: `profiles.measurements`/`blood_group` are encrypted at rest (`encrypted()`), recoverable only with `PHI_ENC_KEY`; every PHI read goes through `phiAccess()` and is audited; no endpoint trusts a client `user_id`.
- [ ] **Settings**: theme persists (localStorage + `users.theme`) with no-flash boot; language toggle switches strings+font (en active, bn scaffolded, fallback clean); consent grant/revoke recorded with version + audit; export returns a `jobId`; delete requires password re-auth, soft-deletes, revokes all sessions, enqueues crypto-shred.
- [ ] **Controller** `/login` works with an `admin` user; non-admin token gets `403` from `/v1/admin/*` and an unusable shell.
- [ ] **Offline**: profile/theme/language/consent edits work offline (Dexie+outbox) and sync on reconnect; auth actions show offline copy, never a hard crash; a 401 while offline never wipes the cache.
- [ ] **i18n**: `i18n:check` green; auth/profile/settings screens verified in en and bn (no raw keys/blanks); no locale in any URL.
- [ ] **Security headers, CORS allow-list, rate limits** enforced and covered by integration tests; secrets fail-fast at boot; no secret/PHI in logs (pino redaction).
- [ ] CI green: Drizzle↔Zod parity, unit/integration/e2e/security suites (§15).

---

## 15. Test plan

Per [`./18`](./18-testing-quality-and-devops.md) (tooling: `bun test` server, vitest + Testing Library app, Playwright e2e, `i18n:check`).

**Unit (`bun test` / vitest)**
- [ ] `normalizeBdPhone`: `+8801712345678`, `01712345678`, `1712345678`, `8801712345678` all → `+8801712345678`; foreign/invalid → null. `PhoneSchema` issue code `invalid_bd_phone`.
- [ ] `PasswordSchema`: min/max, letter+digit refinement.
- [ ] `hashPassword`/`verifyPassword`: round-trip; reject >72; transparent re-hash on stale params; never returns plaintext.
- [ ] `signAccess`/`verifyAccess`: claims, 15m exp, `kid`/JWKS verify, tampered token rejected.
- [ ] `refresh.rotate`: rotation issues new token, marks old `rotated_at`; **reuse** of rotated token → `revokeFamily` + `refresh_reuse`.
- [ ] lockout math; uniform-timing verify path (missing user still runs a verify).
- [ ] `useUrlState` policies for the new overlays/tabs ([`./13`](./13-url-routing-and-navigation.md) §12); `next=` encode/decode round-trip.

**Integration (server, real Postgres via docker-compose)**
- [ ] Full register → me → patch profile → logout flow (web cookie + native bearer variants).
- [ ] Enumeration: login for unknown phone vs. known-phone-wrong-password return identical body + comparable timing.
- [ ] Brute-force lockout after N failures; auto-unlock after window.
- [ ] CSRF: cookie-flow state-changing request without/with mismatched `X-CSRF-Token` → `403`; bearer flow exempt.
- [ ] Role gating: `user` token hitting `/v1/admin/*` → `403`; `admin` passes.
- [ ] Cross-user safety: user A cannot read/patch user B's profile (token `sub` scoping).
- [ ] PHI audit: `GET /v1/profile` writes `phi.read`; `PATCH` writes `phi.write`; consent writes `consent.*`; `meta` contains no PHI values.
- [ ] Encryption: a `profiles.measurements` row is unreadable in a raw SQL dump without `PHI_ENC_KEY`; tamper → decrypt throws.
- [ ] **OTP-no-rework test**: swap `NoopVerificationProvider` for a fake `SmsProvider`, flip `otp_enabled`, run register/login including challenge — **no schema/route/UI change** required.
- [ ] Optimistic concurrency: stale `version` PATCH → `409` with current row.

**E2E (Playwright, web)**
- [ ] Register → land on intake; login → `next` round-trip restores `#/settings?tab=account`.
- [ ] Back-button stack: open `?modal=sessions` then `?modal=change-password` (from account) → Back unwinds correctly; app doesn't exit until root.
- [ ] Theme toggle persists across reload (no flash); language toggle switches strings + `<html lang>`/font class and persists offline ([`./17`](./17-i18n-and-localization.md) §15).
- [ ] Offline: kill network, relaunch on `#/settings` deep link → guard resolves from cache, correct locale/theme; edit baseline offline → "will sync" toast → reconnect drains to server.
- [ ] Logout-all from one device invalidates the other device's session on next request.

**Static / i18n**
- [ ] `i18n:check` (key parity, ICU validity, placeholder parity) for `auth`/`profile`/`settings`/`errors`.

**Capacitor smoke (carried to stage-10)**
- [ ] Secure-storage token persistence across app kill; hardware Back closes auth/settings overlays one layer at a time.

---

## 16. Risks & mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| **No OTP today** means a phone typo creates an unrecoverable account (no SMS reset). | User locked out of their account. | Confirm phone on the register screen (re-display normalized E.164 → local `01...` for review); the OTP seam + `purpose:'reset'` is pre-wired so "forgot password" is a flag-flip later ([`./16`](./16-auth-security-and-privacy.md) §11). |
| **Cookies unreliable in Capacitor webview.** | Native auth breaks. | Dual transport selected by `X-Client-Platform`; native uses secure-storage bearer; CSRF gated on cookie presence not platform claim alone ([`./16`](./16-auth-security-and-privacy.md) §4). |
| **Account-lockout DoS** (attacker locks a victim). | Legitimate user blocked. | Per-account lockout is short (15m auto-unlock) + per-IP+phone rate limit; no manual unlock step needed ([`./16`](./16-auth-security-and-privacy.md) §2.5). |
| **PHI leak via logs/audit `meta`.** | Trust + compliance breach. | pino redaction allow-list; `meta` carries ids/counts only; `phiAccess()` is the single audited read path; column encryption for the sensitive subset. |
| **Schema drift** between [`./11`](./11-data-model-and-api.md) and [`./16`](./16-auth-security-and-privacy.md) (lockout/session-lineage fields). | Build confusion, migration churn. | §5 reconciliation table + a back-PR to [`./11`](./11-data-model-and-api.md); CI Drizzle↔Zod parity test. |
| **BMI/age math needs cleartext DOB/height/weight** but they're sensitive. | Encryption-vs-usability tension. | Keep numeric baseline cleartext-but-scoped (the "reason-over" set), encrypt only free-text/`measurements`/`blood_group`; document boundary in [`./11`](./11-data-model-and-api.md) §3.1 + [`./16`](./16-auth-security-and-privacy.md) §8.2. |
| **Offline 401 wiping cached UI.** | Data loss feeling, broken offline-first. | Shared interceptor never clears Dexie on offline 401; queues refresh for reconnect ([`./16`](./16-auth-security-and-privacy.md) §4.3, [`./14`](./14-offline-first-and-sync.md)). |
| **Refresh-token theft / replay.** | Session hijack. | Hashed-at-rest, single-use rotation, family revoke on reuse, 30-day TTL, `logout-all` ([`./16`](./16-auth-security-and-privacy.md) §3.2). |
| **bn UI overflow** on auth/settings (Bangla taller/wider). | Clipped controls. | Wrapping (no fixed-width labels), bn line-height bump ([`./12`](./12-design-system-and-ui.md) §8); Playwright visual check in bn ([`./17`](./17-i18n-and-localization.md) §15). |

---

*Next: [`./stage-02-intelligent-intake.md`](./stage-02-intelligent-intake.md) builds the conditional, URL-driven intake wizard on top of this account + consent shell, populating the health link tables and projecting `intake_sessions.answers` into the normalized profile.*
