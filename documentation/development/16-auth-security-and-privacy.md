# 16 — Auth, Security & Privacy

> **Purpose:** The definitive, build-ready contract for **authentication**, **authorization (RBAC)**, **transport/runtime security**, and **health-data privacy** across the whole monorepo. Defines registration & login (phone+name+password / phone+password), `Bun.password` argon2id hashing, JWT access + rotating refresh tokens (hashed in `sessions`), dual token delivery for **web (httpOnly cookie)** and **Capacitor native (secure storage + bearer)**, the **OTP-ready** `VerificationProvider` seam, roles & controller gating, validation/rate-limiting/CSRF/CORS/secrets/headers hardening, per-user **sync authZ**, and the **sensitive-health-data** privacy model (consent, minimisation, column-level encryption, access auditing, export, erasure, retention) — with the "used only to keep plans safe" guarantee made concrete.
>
> **Reads with:** [`./10-architecture-and-repo.md`](./10-architecture-and-repo.md) · [`./11-data-model-and-api.md`](./11-data-model-and-api.md) · [`./13-url-routing-and-navigation.md`](./13-url-routing-and-navigation.md) · [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md) · [`./15-ai-and-asset-pipeline.md`](./15-ai-and-asset-pipeline.md) · [`./18-testing-quality-and-devops.md`](./18-testing-quality-and-devops.md) · stages [`./stage-00-foundations.md`](./stage-00-foundations.md), [`./stage-01-auth-and-profile.md`](./stage-01-auth-and-profile.md), [`./stage-08-monetization-and-payments.md`](./stage-08-monetization-and-payments.md), [`./stage-09-controller-admin.md`](./stage-09-controller-admin.md)

---

## 0. Principles (the security posture in one screen)

1. **Health data is sensitive by default.** Everything in the `health_conditions`/`medications`/`allergens` family and their `user_*` join tables is treated as PHI-grade: scoped access, column-level encryption, mandatory audit. This is the product's trust promise (`research-data.md` risk: *"We hold sensitive health information"*), made technical.
2. **Server is the only trust boundary.** The two frontends are static (`output: 'export'` / Vite build). They hold *no* secrets. All authority — auth, AI calls ([`./15`](./15-ai-and-asset-pipeline.md)), payments, safety evaluation — lives behind the Bun + Hono API.
3. **Validate at the edge, authorize at the row.** Every request body is parsed with **Zod** (`@ohonik/types`); every data access is scoped to the authenticated `user_id` (or an admin RBAC grant). No endpoint trusts a client-supplied `user_id`.
4. **OTP-ready, OTP-off.** No SMS today, but the `VerificationProvider` interface + `phone_verifications` table + verification status columns exist now, so enabling OTP is a config + provider swap, **never** a schema migration or a flow rewrite.
5. **Design for two runtimes.** The same API serves a **browser PWA** (cookie-based, CSRF-protected) and a **Capacitor webview** (bearer-token, secure-storage-based) with one auth core and a per-runtime token-delivery shim.
6. **Least privilege, defense in depth.** Rate limits, CORS allow-list, security headers, short-lived access tokens, rotating refresh tokens, encrypted columns, audited reads — no single failure exposes the system.

---

## 1. Identity model & tables

Canonical tables (from the shared brief): `users`, `sessions`, `phone_verifications`, `audit_log`, plus `consents` (intake family). Drizzle sketches below are the **source-of-truth schema** for the auth domain; full DDL conventions in [`./11`](./11-data-model-and-api.md).

```ts
// server/src/db/schema/auth.ts  (Drizzle / PostgreSQL)
import { pgTable, uuid, text, timestamp, boolean, integer, jsonb, pgEnum, index, uniqueIndex } from 'drizzle-orm/pg-core';

export const userRole = pgEnum('user_role', ['user', 'coach', 'admin', 'superadmin']);
export const userStatus = pgEnum('user_status', ['active', 'suspended', 'deleted']);

export const users = pgTable('users', {
  id:            uuid('id').defaultRandom().primaryKey(),
  phone:         text('phone').notNull(),               // E.164, normalized (+8801XXXXXXXXX)
  phoneVerified: boolean('phone_verified').notNull().default(false), // OTP-ready; false today
  name:          text('name').notNull(),
  passwordHash:  text('password_hash').notNull(),       // Bun.password argon2id
  role:          userRole('role').notNull().default('user'),
  status:        userStatus('status').notNull().default('active'),
  locale:        text('locale').notNull().default('en'),// 'en' | 'bn' (see ./17)
  failedLogins:  integer('failed_logins').notNull().default(0),
  lockedUntil:   timestamp('locked_until', { withTimezone: true }),
  lastLoginAt:   timestamp('last_login_at', { withTimezone: true }),
  createdAt:     timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:     timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt:     timestamp('deleted_at', { withTimezone: true }), // soft-delete; see §10.3
}, (t) => ({
  phoneUniq: uniqueIndex('users_phone_uniq').on(t.phone).where(sql`deleted_at is null`),
}));

export const sessions = pgTable('sessions', {
  id:               uuid('id').defaultRandom().primaryKey(),
  userId:           uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  refreshTokenHash: text('refresh_token_hash').notNull(), // SHA-256 of opaque refresh token; never the raw token
  familyId:         uuid('family_id').notNull(),          // rotation lineage for reuse detection
  parentId:         uuid('parent_id'),                    // previous rotated session in the family
  userAgent:        text('user_agent'),
  ipHash:           text('ip_hash'),                      // SHA-256(ip + IP_HASH_SALT) — never raw IP
  platform:         text('platform').notNull().default('web'), // 'web' | 'capacitor'
  expiresAt:        timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt:        timestamp('revoked_at', { withTimezone: true }),
  rotatedAt:        timestamp('rotated_at', { withTimezone: true }),
  createdAt:        timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  userIdx:   index('sessions_user_idx').on(t.userId),
  hashIdx:   index('sessions_hash_idx').on(t.refreshTokenHash),
  familyIdx: index('sessions_family_idx').on(t.familyId),
}));

// OTP-READY: present + indexed now, written/read only when a real SmsProvider is enabled.
export const verificationPurpose = pgEnum('verification_purpose', ['register', 'login', 'reset', 'change_phone']);
export const phoneVerifications = pgTable('phone_verifications', {
  id:         uuid('id').defaultRandom().primaryKey(),
  phone:      text('phone').notNull(),                    // E.164
  purpose:    verificationPurpose('purpose').notNull(),
  codeHash:   text('code_hash').notNull(),                // hash of the OTP, never plaintext
  provider:   text('provider').notNull().default('noop'), // 'noop' | 'twilio' | 'ssl_wireless' | ...
  attempts:   integer('attempts').notNull().default(0),
  maxAttempts:integer('max_attempts').notNull().default(5),
  expiresAt:  timestamp('expires_at', { withTimezone: true }).notNull(),
  consumedAt: timestamp('consumed_at', { withTimezone: true }),
  createdAt:  timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ phonePurposeIdx: index('phone_verif_phone_purpose_idx').on(t.phone, t.purpose) }));
```

> `audit_log` is defined in §9; `consents` in §10.1. `users.phone` is `UNIQUE` on the *normalized* value (§2.1) so `+880171...`, `0171...`, and `171...` cannot create duplicate accounts.

---

## 2. Registration & login

### 2.1 Phone normalization (E.164 / Bangladesh)

A single shared helper is the **only** place phone numbers are parsed; both frontends and the server import it from `@ohonik/types` so the value stored, the value validated, and the value displayed never disagree.

```ts
// packages/types/src/phone.ts
// Bangladesh MSISDN: 11 digits local (01XXXXXXXXX), operator prefixes 013–019.
export function normalizeBdPhone(raw: string): string | null {
  const d = raw.replace(/[\s\-()]/g, '');
  let m: RegExpMatchArray | null;
  if ((m = d.match(/^\+8801([3-9]\d{8})$/))) return `+8801${m[1]}`;
  if ((m = d.match(/^8801([3-9]\d{8})$/)))   return `+8801${m[1]}`;
  if ((m = d.match(/^01([3-9]\d{8})$/)))     return `+8801${m[1]}`;
  if ((m = d.match(/^1([3-9]\d{8})$/)))      return `+8801${m[1]}`;
  return null; // reject anything else; do NOT silently coerce foreign numbers
}
export const PhoneSchema = z.string().transform((v, ctx) => {
  const n = normalizeBdPhone(v);
  if (!n) { ctx.addIssue({ code: 'custom', message: 'invalid_bd_phone' }); return z.NEVER; }
  return n;
});
```

> **Why E.164 stored, not local.** Future SMS OTP (Twilio / SSL Wireless) requires E.164; storing it now means OTP enablement touches no rows. Display can re-localize to `01XXXXXXXXX` in the UI.

### 2.2 Password policy

Validated by Zod on **both** ends; the server is authoritative.

```ts
// packages/types/src/auth.ts
export const PasswordSchema = z.string()
  .min(8, 'password_min_8')
  .max(72, 'password_max_72')               // argon2id input cap; reject longer to avoid silent truncation
  .refine(v => /[a-zA-Z]/.test(v) && /\d/.test(v), 'password_needs_letter_and_digit');

export const RegisterSchema = z.object({
  phone:    PhoneSchema,
  name:     z.string().trim().min(2).max(80),
  password: PasswordSchema,
  locale:   z.enum(['en', 'bn']).default('en'),
  consents: z.array(z.object({ type: z.string(), version: z.string(), granted: z.literal(true) })).min(1),
});
export const LoginSchema = z.object({ phone: PhoneSchema, password: z.string().min(1).max(72) });
```

Policy decisions (deliberately humane for the BD market — short, low-friction, no forced rotation, no arbitrary symbol rules per current NIST guidance): **8–72 chars, ≥1 letter + ≥1 digit, no composition gymnastics, no expiry.** A small client-side strength meter (zxcvbn-lite) is advisory only.

### 2.3 Hashing — `Bun.password` (argon2id)

```ts
// server/src/v1/auth/password.ts
const ARGON = { algorithm: 'argon2id', memoryCost: 19_456 /* 19 MiB */, timeCost: 2 } as const;

export const hashPassword   = (pw: string) => Bun.password.hash(pw, ARGON);
export const verifyPassword = (pw: string, hash: string) => Bun.password.verify(pw, hash); // algo+params read from hash string
```

- Parameters follow OWASP argon2id minimums and are tuned per host in [`./18`](./18-testing-quality-and-devops.md) (target ~250–500 ms on prod hardware).
- `verify` reads cost params **from the stored hash**, so we can raise `memoryCost`/`timeCost` over time. On a successful login with an out-of-policy hash, **re-hash transparently** and update `password_hash` (§2.5).
- **Never** log, return, or store the plaintext password or the hash anywhere but `users.password_hash`.

### 2.4 Register flow

`POST /v1/auth/register` (full signatures in §6 / [`./11`](./11-data-model-and-api.md)):

1. Parse with `RegisterSchema` (normalizes phone, enforces password policy, requires ≥1 granted consent).
2. **Rate limit** by IP + phone (§7.1).
3. Reject if a non-deleted `users` row already has this normalized phone → `409 phone_taken` (generic message; do not confirm account existence beyond the registration context).
4. `hashPassword(password)`; insert `users` (`phone_verified=false`, `role='user'`).
5. Persist `consents` rows (§10.1) with `version` + `granted_at` + `ip_hash`.
6. **OTP seam:** call `verification.start({ phone, purpose: 'register' })`. With `NoopProvider` this is a no-op returning `{ required: false }`. With a real provider it writes `phone_verifications` and returns `{ required: true, challengeId }` → client shows the OTP step (`#/intake?step=verify` is reserved; today skipped).
7. Issue tokens (§3) bound to the runtime (§4). Write `audit_log` `auth.register`.
8. Return `{ user: PublicUser, accessToken? }` (token in body only for native; web gets cookies).

```ts
type PublicUser = { id: string; phone: string; name: string; role: UserRole; locale: 'en'|'bn'; phoneVerified: boolean };
```

### 2.5 Login flow

`POST /v1/auth/login`:

1. Parse `LoginSchema`.
2. **Rate limit** by IP + phone; if `users.lockedUntil > now()` → `423 account_locked` (generic).
3. Look up by normalized phone. **Always run `verifyPassword`** even when the user is missing (verify against a constant dummy hash) to keep timing uniform and prevent user enumeration.
4. On mismatch: increment `failed_logins`; after **N=10** within the window set `lockedUntil = now()+15m`; return generic `401 invalid_credentials`. **Never** reveal whether phone or password was wrong.
5. On success: reset `failed_logins`/`lockedUntil`, set `last_login_at`; if hash params are stale, re-hash (§2.3).
6. (OTP-ready) if `LOGIN_OTP_REQUIRED` flag on and `verification.required('login')`, branch to challenge before issuing tokens. Off today.
7. Issue tokens (§3); write `audit_log` `auth.login`. Return `PublicUser`.

> **Account lockout vs. lockout DoS.** Lockout is *per account*; combined with the per-IP limiter (§7) it blunts credential stuffing without letting an attacker lock a victim out indefinitely (auto-unlock after 15 min, no email/SMS step required today).

---

## 3. Tokens — JWT access + rotating refresh

### 3.1 Access token (short-lived JWT, `jose`)

```ts
// server/src/v1/auth/jwt.ts
import { SignJWT, jwtVerify } from 'jose';
const ALG = 'EdDSA';                  // Ed25519 keypair; HS256 acceptable for single-node dev only
export type AccessClaims = { sub: string; role: UserRole; pf: 'web'|'capacitor'; sid: string /* session id */ };

export async function signAccess(c: AccessClaims) {
  return new SignJWT(c)
    .setProtectedHeader({ alg: ALG, kid: CURRENT_KID })
    .setIssuer('ohonik').setAudience('ohonik-app')
    .setIssuedAt().setExpirationTime('15m')
    .sign(PRIVATE_KEY);
}
```

- **TTL = 15 min.** Stateless verify on every request via the `requireAuth` middleware (§5). Carries `sub` (user id), `role` (RBAC, §5), `pf` (runtime), `sid` (links to the issuing `sessions` row for targeted revoke).
- **Key rotation:** signing keys carry a `kid`; verification uses a small JWKS keyed by `kid` so old access tokens stay valid through one rotation window. Keys come from secrets (§8), never the repo.
- Access tokens are **not** stored server-side; revocation of a *single device* is achieved by revoking its `sessions` row (the refresh token) and letting the 15-min access token expire. For immediate kill, see §3.4 denylist.

### 3.2 Refresh token (opaque, rotating, hashed at rest)

- A **256-bit random opaque string** (`crypto.getRandomValues`), **not** a JWT. The server stores only `sha256(token)` in `sessions.refresh_token_hash`. TTL **30 days** (`expiresAt`).
- **Rotation on every use:** `POST /v1/auth/refresh` validates → marks the old `sessions` row `rotatedAt`, inserts a new row in the **same `familyId`** with a fresh token, returns the new pair.
- **Reuse detection:** if a refresh token that is already `rotatedAt`/`revokedAt` is presented, the whole `familyId` is revoked (a stolen-token replay signal) and `audit_log` `auth.refresh_reuse` is written → forces re-login on all that device's sessions.

```ts
// server/src/v1/auth/refresh.ts (shape)
async function rotate(presented: string, ctx) {
  const hash = sha256(presented);
  const row = await db.query.sessions.findFirst({ where: eq(sessions.refreshTokenHash, hash) });
  if (!row || row.revokedAt || row.expiresAt < now())          throw Unauthorized('refresh_invalid');
  if (row.rotatedAt) { await revokeFamily(row.familyId); throw Unauthorized('refresh_reuse'); } // theft
  const next = randomToken256();
  await db.transaction(async tx => {
    await tx.update(sessions).set({ rotatedAt: now() }).where(eq(sessions.id, row.id));
    await tx.insert(sessions).values({ userId: row.userId, familyId: row.familyId, parentId: row.id,
      refreshTokenHash: sha256(next), platform: row.platform, userAgent: ctx.ua, ipHash: ctx.ipHash,
      expiresAt: addDays(now(), 30) });
  });
  return { refresh: next, access: await signAccess({ sub: row.userId, role: ctx.role, pf: row.platform, sid: row.id }) };
}
```

### 3.3 Logout & revoke

| Endpoint | Effect |
|---|---|
| `POST /v1/auth/logout` | Revoke the **current** session (`revokedAt=now()`), clear cookies (web) / instruct client to wipe secure storage (native). `audit_log auth.logout`. |
| `POST /v1/auth/logout-all` | Revoke **every** non-revoked `sessions` row for `sub` (sign out all devices). Surfaced in `#/settings?modal=sessions`. |
| `GET /v1/auth/sessions` | List the user's active sessions (device, platform, last-seen, current flag) for self-service revoke. |
| `DELETE /v1/auth/sessions/:id` | Revoke one named session. |

### 3.4 Optional immediate-kill denylist

For high-stakes cases (admin compromise, account deletion), a short-TTL in-memory/Redis `sid` denylist (TTL = access TTL = 15 min) lets `requireAuth` reject not-yet-expired access tokens whose session was just revoked. Used by `logout-all`, account deletion (§10.3), and admin suspension. Optional in stage-01; required before §9 controller launch.

---

## 4. Dual token delivery — web cookie vs. Capacitor bearer

One auth core, two delivery shims selected by the `X-Client-Platform: web|capacitor` request header (set by `@ohonik/api-client`) and confirmed in the `pf` claim.

### 4.1 Web (browser PWA) — httpOnly cookies

| Cookie | Contents | Flags |
|---|---|---|
| `oc_at` | access JWT | `HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=900` |
| `oc_rt` | opaque refresh | `HttpOnly; Secure; SameSite=Strict; Path=/auth; Max-Age=2592000` |
| `oc_csrf` | random CSRF token | `Secure; SameSite=Lax; Path=/` (**readable by JS** — double-submit, §7.3) |

- JS never touches `oc_at`/`oc_rt` → immune to token theft via XSS exfiltration.
- `SameSite=Strict` on the refresh cookie scoped to `Path=/auth` minimizes cross-site exposure of the most sensitive credential.
- The app-frontend is served over HTTPS from a known origin (CORS allow-list, §7.2).

### 4.2 Capacitor native — secure storage + bearer

- Cookies are unreliable inside the `capacitor://localhost` / `https://localhost` webview origin and across the native HTTP bridge. Native therefore uses **bearer tokens**.
- Tokens are persisted with **`@capacitor/preferences` backed by the platform keystore** (`capacitor-secure-storage-plugin` → Android Keystore / iOS Keychain). Access token in memory + secure storage; refresh token in secure storage only.
- `@ohonik/api-client` attaches `Authorization: Bearer <oc_at>` and refreshes via `POST /v1/auth/refresh` with the refresh token in the **body** (not a cookie) when `pf=capacitor`.
- **No CSRF token needed for bearer flows** (CSRF is a cookie-ambient-credential problem); the bearer scheme is opt-in per request, so §7.3 applies to web only.

### 4.3 The shared client seam

```ts
// packages/api-client/src/auth-transport.ts
export interface AuthTransport {
  attach(req: Request): Request;          // cookie: no-op; bearer: add Authorization + CSRF header
  onTokens(t: { access?: string; refresh?: string }): Promise<void>; // cookie: ignore; native: persist
  clear(): Promise<void>;                 // native: wipe keystore; web: server clears cookies
}
export const webTransport: AuthTransport;       // credentials:'include' + double-submit CSRF
export const nativeTransport: AuthTransport;     // secure-storage bearer
```

The 401→refresh→retry interceptor lives once in `@ohonik/api-client` and is shared by both frontends (offline behavior in [`./14`](./14-offline-first-and-sync.md): a 401 while offline never wipes the cached UI; refresh is queued for reconnect).

---

## 5. RBAC — roles & controller gating

### 5.1 Roles

| Role | Granted to | Capabilities |
|---|---|---|
| `user` | every registered account | own profile/intake/v1/plans/tracking/community; nothing else |
| `coach` | premium-plus human coaches (stage-07) | read assigned clients' shared data, run `coach_sessions`; **no** admin surfaces |
| `admin` | Ohonik staff | controller-frontend: manage `safety_rules`, `app_content`, `feature_flags`, libraries, `asset_generation_jobs`, view (not export raw PHI) operational dashboards |
| `superadmin` | a tiny ops set | everything admin + role assignment, data-export/erasure approvals, secrets-touching ops |

Role lives in `users.role`, is mirrored into the access JWT `role` claim, and is re-checked server-side on every privileged route (the claim is a hint, the DB is truth for sensitive mutations).

### 5.2 Middleware

```ts
// server/src/middleware/auth.ts (Hono)
export const requireAuth: MiddlewareHandler = async (c, next) => {
  const token = readAccessToken(c);              // cookie oc_at OR Bearer per platform
  const { payload } = await jwtVerify(token, JWKS, { issuer: 'ohonik', audience: 'ohonik-app' })
                        .catch(() => { throw new HTTPException(401, { message: 'unauthenticated' }); });
  if (denylist.has(payload.sid)) throw new HTTPException(401, { message: 'session_revoked' });
  c.set('auth', { userId: payload.sub, role: payload.role, sid: payload.sid, platform: payload.pf });
  await next();
};
export const requireRole = (...roles: UserRole[]): MiddlewareHandler => async (c, next) => {
  const a = c.get('auth');
  if (!a || !roles.includes(a.role)) throw new HTTPException(403, { message: 'forbidden' });
  await next();
};
```

### 5.3 Controller-frontend gating

- **controller-frontend requires `admin` or `superadmin`.** Because it is a **static export** with no server, it cannot enforce auth at build time — gating is enforced **at the API**: every `/admin/*` route is `requireAuth + requireRole('admin','superadmin')`.
- The static admin shell renders a login gate; on auth it stores tokens (web cookie flow, since the controller is desktop-only browser — no Capacitor) and any non-admin token receives `403` from every data call, so a non-admin who reaches the bundle sees an empty, unusable shell. Detail in [`./stage-09-controller-admin.md`](./stage-09-controller-admin.md).
- `coach` never reaches the controller. Coaches use a coach surface inside app-frontend (stage-07) gated by `requireRole('coach','admin','superadmin')` on `/coach/*`.

---

## 6. Auth endpoints (canonical signatures → 11)

All under `/auth` (and `/admin/*`, `/coach/*` for RBAC). Bodies validated by the Zod schemas above; responses follow the `{ data }` / `{ error: { code, message } }` envelope from [`./11`](./11-data-model-and-api.md).

| Method | Path | Auth | Body → Response | Notes |
|---|---|---|---|---|
| `POST` | `/v1/auth/register` | none | `RegisterSchema` → `{ user, accessToken? }` | sets cookies (web); OTP seam §2.4 |
| `POST` | `/v1/auth/login` | none | `LoginSchema` → `{ user, accessToken? }` | generic errors, lockout §2.5 |
| `POST` | `/v1/auth/refresh` | refresh token | `{ refreshToken? }`(native) → `{ accessToken?, refreshToken? }` | rotation + reuse detection §3.2 |
| `POST` | `/v1/auth/logout` | access | `{}` → `204` | revoke current session |
| `POST` | `/v1/auth/logout-all` | access | `{}` → `204` | revoke all sessions §3.3 |
| `GET`  | `/v1/auth/sessions` | access | → `Session[]` | self-service device list |
| `DELETE` | `/v1/auth/sessions/:id` | access | → `204` | revoke one device |
| `GET`  | `/v1/auth/me` | access | → `PublicUser` | hydrate client identity |
| `POST` | `/v1/auth/password` | access | `{ current, next: PasswordSchema }` → `204` | re-verify current; revoke other sessions |
| `POST` | `/v1/auth/verify/start` | contextual | `{ phone, purpose }` → `{ required, challengeId? }` | **OTP seam** (no-op today) |
| `POST` | `/v1/auth/verify/confirm` | contextual | `{ challengeId, code }` → `{ verified }` | **OTP seam** (no-op today) |

> `/v1/auth/password` requires the current password, rotates the hash, and revokes all **other** sessions (keeps the current one) — a standard "change password signs out other devices" guarantee. No "forgot password" flow ships now (no OTP/email); it is the **first** consumer of the OTP seam when SMS lands (§11), via `purpose:'reset'`.

---

## 7. Runtime security

### 7.1 Rate limiting

A Hono middleware backed by a token-bucket (Redis in prod, in-memory in dev). Keyed and tuned per surface:

| Surface | Key | Limit (default) | On exceed |
|---|---|---|---|
| `POST /v1/auth/login` | `ip` + `phone` | 5 / 5 min / phone, 20 / 5 min / ip | `429`, `Retry-After` |
| `POST /v1/auth/register` | `ip` | 5 / hour / ip | `429` |
| `POST /v1/auth/refresh` | `sid`/`ip` | 60 / hour | `429` |
| `POST /v1/auth/verify/*` | `phone` | 5 / hour / phone | `429` (pre-tuned for OTP go-live) |
| `POST /v1/sync/push` | `userId` | 120 / min | `429` (offline catch-up batches are large but bounded — see [`./14`](./14-offline-first-and-sync.md)) |
| `GET /v1/sync/pull` | `userId` | 120 / min | `429` |
| AI-triggering routes (plan gen) | `userId` | per-tier quota (free/premium) | `429` + paywall hint; ties to [`./15`](./15-ai-and-asset-pipeline.md) cost control |
| global default | `ip` | 600 / min | `429` |

Limits are `feature_flags`-configurable (controller, §9) without redeploy.

### 7.2 CORS

```ts
// server/src/middleware/cors.ts
cors({
  origin: (o) => ALLOWLIST.includes(o) ? o : '',   // app + controller prod origins + localhost dev; capacitor origins
  credentials: true,                                // required for cookie flow
  allowMethods: ['GET','POST','PUT','PATCH','DELETE'],
  allowHeaders: ['Content-Type','Authorization','X-CSRF-Token','X-Client-Platform','Idempotency-Key'],
  exposeHeaders: ['Retry-After'],
  maxAge: 600,
});
```

- Allow-list is explicit (`https://app.ohonik.care`, `https://admin.ohonik.care`, `capacitor://localhost`, `https://localhost`, dev `http://localhost:5173/3000`). **No wildcard with credentials.**

### 7.3 CSRF (cookie flows only)

- Web uses **double-submit**: the readable `oc_csrf` cookie value must be echoed in the `X-CSRF-Token` header on every state-changing request (`POST/PUT/PATCH/DELETE`). The server compares header vs. cookie; mismatch → `403 csrf`. `@ohonik/api-client`'s `webTransport` injects it automatically.
- `SameSite=Lax`/`Strict` cookies are the first line; double-submit is defense in depth for embedded/legacy contexts.
- **Bearer (native) requests are exempt** — they carry no ambient cookie credential, so CSRF does not apply. Enforced by gating CSRF checks on the presence of `oc_*` cookies, not on platform claims alone.

### 7.4 Security headers

Set globally by a Hono middleware (and statically in the controller/app hosting config):

```
Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
Content-Security-Policy: default-src 'self'; img-src 'self' https://media.ohonik.care data: blob:;
  media-src 'self' https://media.ohonik.care blob:; connect-src 'self' https://api.ohonik.care;
  script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; frame-ancestors 'none';
  base-uri 'self'; form-action 'self'
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: geolocation=(), camera=(self), microphone=()
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Resource-Policy: same-site
```

> CSP notes: the API never serves OpenAI directly to clients (§0/[`./15`](./15-ai-and-asset-pipeline.md)), so `connect-src` excludes provider domains. Media comes only from our R2/MinIO origin. `frame-ancestors 'none'` blocks clickjacking. `'unsafe-inline'` for styles is the Tailwind-v4 minimum; **no** inline scripts — Vite/Next emit hashed bundles. Capacitor webview CSP is set in `capacitor.config` to match.

### 7.5 Secrets & env handling

- All secrets via env, never committed. `.env.example` lists keys with dummy values only. Real values in the platform secret store (Fly/Render/Cloudflare secrets or Vault); injected at runtime.
- Canonical secret keys: `JWT_PRIVATE_KEY` / `JWT_PUBLIC_KEYS` (JWKS, with `kid`), `IP_HASH_SALT`, `PHI_ENC_KEY` (§8 / §10.2), `OPENAI_API_KEY` (server-only, [`./15`](./15-ai-and-asset-pipeline.md)), `BKASH_*`/`NAGAD_*` (stage-08), `R2_*`, `DATABASE_URL`, `REDIS_URL`, `SMS_PROVIDER_KEY` (dormant until §11).
- A typed `loadEnv()` (Zod) validates presence/shape at boot and **fails fast** if a required secret is missing or malformed; secrets never appear in logs or error bodies (pino redaction config: `password`, `passwordHash`, `authorization`, `cookie`, `refreshToken`, `oc_*`, `*_KEY`).
- **Key rotation runbook** lives in [`./18`](./18-testing-quality-and-devops.md): JWT (overlap window via `kid`), PHI encryption key (versioned, §8.2).

### 7.6 Dependency & supply-chain hardening

- **Biome** lint + typecheck gate CI; `bun audit` (or `osv-scanner`) on every PR; Dependabot/Renovate for upgrades. Lockfile committed; CI installs with `--frozen-lockfile`.
- No client bundle imports server-only packages (enforced by workspace boundaries + lint rule in [`./10`](./10-architecture-and-repo.md)). `@ohonik/api-client` is the **only** network seam the frontends use.

---

## 8. Encryption at rest & in transit

### 8.1 In transit

TLS 1.2+ everywhere (HSTS, §7.4). DB connections use TLS (`sslmode=require`). Object storage over HTTPS only; media served via signed/short-TTL URLs where private (asset privacy in [`./15`](./15-ai-and-asset-pipeline.md)).

### 8.2 Column-level encryption for PHI (the sensitive set)

Postgres disk encryption is assumed at the infra layer, but the **sensitive health columns get application-level envelope encryption** so a leaked DB dump or a misconfigured backup does not expose conditions/medications in cleartext.

- **What is encrypted (the PHI set):** the *detail* payloads on `user_health_conditions` (notes, severity/stage free-text), `user_medications` (name/dose/notes), `user_allergies` notes, and any free-text in `intake_sessions.answers` flagged sensitive, plus `profiles` columns deemed sensitive (e.g., blood group, measurements free-text). Catalog tables (`health_conditions`, `medications`, `allergens`) are **not** encrypted — they are non-personal reference data.
- **Scheme:** AES-256-GCM envelope encryption. A per-row data key is wrapped by a versioned master key `PHI_ENC_KEY` (KMS/Vault in prod). Store `{ keyVersion, iv, ciphertext, tag }` in a `bytea`/`jsonb` column. A Drizzle custom column type centralizes encode/decode so call sites stay clean:

```ts
// server/src/db/crypto-column.ts
export const encrypted = (name: string) => customType<{ data: string; driverData: Buffer }>({
  dataType: () => 'bytea',
  toDriver:  (plain) => sealPHI(plain),     // AES-256-GCM, prefixes keyVersion+iv+tag
  fromDriver:(buf)   => openPHI(buf),       // verifies tag; throws on tamper
})(name);
```

- **Key versioning & rotation:** `keyVersion` per row lets us rotate `PHI_ENC_KEY` and lazily re-encrypt on next write (or via a background re-wrap job). Old versions stay decryptable until fully migrated.
- **Searchability tradeoff:** encrypted PHI columns are **not** queryable by value. The safety engine ([`./04`](./stage-04-ai-plans-and-safety-layer.md)) works off **`condition codes`** (non-PHI foreign keys to the catalog, stored cleartext) for its deterministic rules; the encrypted columns hold only human notes/detail. This keeps the safety rules fast and indexable while keeping personal detail sealed.

> **Decision flagged for [`./11`](./11-data-model-and-api.md):** join-table *codes* (e.g., `user_health_conditions.condition_id`) are cleartext (needed by the rules engine and indexes); only *free-text/sensitive detail* columns are encrypted. This is the deliberate boundary between "data we reason over" and "data we merely protect."

---

## 9. Access auditing — `audit_log`

Every read or mutation of PHI, every auth event, and every admin action writes an immutable audit row.

```ts
// server/src/db/schema/audit.ts
export const auditLog = pgTable('audit_log', {
  id:         uuid('id').defaultRandom().primaryKey(),
  actorId:    uuid('actor_id'),                 // null for anonymous/system
  actorRole:  userRole('actor_role'),
  action:     text('action').notNull(),         // 'auth.login' | 'phi.read' | 'admin.safety_rule.update' | ...
  entityType: text('entity_type'),              // 'user_health_conditions' | 'plan' | ...
  entityId:   uuid('entity_id'),
  subjectId:  uuid('subject_id'),               // whose data was touched (== actor for self-access)
  meta:       jsonb('meta'),                     // non-PHI context only (ids, counts, rule codes)
  ipHash:     text('ip_hash'),
  createdAt:  timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ subjIdx: index('audit_subject_idx').on(t.subjectId, t.createdAt), actionIdx: index('audit_action_idx').on(t.action) }));
```

Rules:

- **Append-only.** No `UPDATE`/`DELETE` grants on `audit_log` for the app role; retention pruning (§10.4) runs as a privileged job.
- **PHI never enters `meta`.** Audit records *that* a condition was read, never *which* condition's detail. (`meta` may carry non-personal `condition_code` only where required for safety traceability.)
- **What is audited:** `auth.*` (register/login/logout/refresh/refresh_reuse/password), `phi.read` / `phi.write` (any access to the §8.2 sensitive set), `consent.grant` / `consent.revoke`, `admin.*` (every controller mutation — `safety_rules`, `feature_flags`, `app_content`, role changes), `export.request` / `erasure.request` (§10.3), `payment.*` (stage-08).
- Admin access to *any* user's PHI (rare, support-only, superadmin-gated) is always `subjectId != actorId` and is flaggable for review.

---

## 10. Privacy — sensitive health data

This section makes the journey promise — *"a small, reassuring note reminds her that her health details are private and used only to keep her safe"* (`user-journey.md`, Nusrat) — into enforceable mechanics.

### 10.1 Consent records (`consents`)

```ts
// server/src/db/schema/consent.ts
export const consentType = pgEnum('consent_type', [
  'terms', 'privacy', 'health_data_processing', 'doctor_share', 'marketing'
]);
export const consents = pgTable('consents', {
  id:        uuid('id').defaultRandom().primaryKey(),
  userId:    uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  type:      consentType('type').notNull(),
  version:   text('version').notNull(),         // policy version string the user agreed to
  granted:   boolean('granted').notNull(),
  grantedAt: timestamp('granted_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  ipHash:    text('ip_hash'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ userTypeIdx: index('consents_user_type_idx').on(t.userId, t.type) }));
```

- **`health_data_processing` is required** to process the §8.2 sensitive set; it is captured at registration (`RegisterSchema.consents`) and re-prompted on policy `version` bumps. Revoking it stops new health-based personalization and triggers a data-handling review (the plan falls back to a safe non-condition-aware template, [`./04`](./stage-04-ai-plans-and-safety-layer.md)).
- `doctor_share` gates the shareable doctor summary (`user-journey.md` Karim/Sadia red-flag path).
- `marketing` is opt-in, default off, independently revocable; never bundled with health consent.
- Consent UI: `#/intake?step=consent` and `#/settings?modal=privacy` (URL conventions, [`./13`](./13-url-routing-and-navigation.md)).

### 10.2 Data minimisation & purpose limitation

- **Collect only what a plan needs.** The intake ([`./stage-02`](./stage-02-intelligent-intake.md)) is *conditional* — a healthy 22-year-old never answers kidney questions. Each field maps to a concrete plan/safety use; fields with no downstream consumer are not collected.
- **Purpose-bound use.** Health data feeds exactly two consumers: the **safety rules engine** and the **personalization prompt builder** ([`./15`](./15-ai-and-asset-pipeline.md)). It is never used for ads, never sold, never shared without `doctor_share`. This is the literal "used only to keep your plan safe" guarantee, enforced by routing all PHI reads through one `phiAccess(subjectId, purpose)` service that audits (§9) and rejects out-of-purpose reads.
- **AI exposure minimisation:** the prompt builder sends the **minimum** PHI necessary (condition codes + derived constraints, not raw notes) to OpenAI, server-side only ([`./15`](./15-ai-and-asset-pipeline.md)); raw free-text PHI is not forwarded.

### 10.3 Data export & right to erasure

| Endpoint | Auth | Behavior |
|---|---|---|
| `POST /v1/me/export` | access | Enqueues an export job; assembles a full machine-readable (JSON) + human-readable bundle of the user's data (profile, intake answers decrypted, plans, logs, consents). Delivered via a short-TTL signed download. `audit_log export.request`. |
| `GET /v1/me/export/:jobId` | access | Poll/download status. |
| `POST /v1/me/delete` | access (re-auth: current password) | Initiates **right to erasure**. |

Erasure semantics:

1. Re-verify identity (current password) → soft-delete `users` (`status='deleted'`, `deletedAt`), revoke **all** sessions + denylist (§3.4), free the phone uniqueness (the `UNIQUE WHERE deleted_at IS NULL` index lets the number be reused).
2. A privileged background job **hard-deletes or crypto-shreds** PHI: drop the per-row encryption keys for the user (rendering encrypted columns unrecoverable) and purge `intake_sessions`, `user_health_conditions`, `user_medications`, `user_allergies`, tracking logs, AI inputs/outputs tied to the user ([`./15`](./15-ai-and-asset-pipeline.md)).
3. **Retained (legal/financial minimum):** `payments` records and the corresponding `audit_log` rows are kept (with PII reduced to non-identifying references) for the statutory retention window (§10.4); the erasure itself is audited (`audit_log erasure.request` / `erasure.complete`).
4. Self-service is user-initiated; bulk/edge cases go through a `superadmin`-approved workflow in the controller ([`./stage-09`](./stage-09-controller-admin.md)).

### 10.4 Retention

| Data | Retention | Mechanism |
|---|---|---|
| Sensitive PHI (§8.2) | life of account; crypto-shred on erasure | per-row key drop |
| Tracking logs, plans | life of account or until erasure | cascade / purge job |
| `sessions` | hard-pruned 30 days after `expiresAt`/`revokedAt` | nightly job |
| `phone_verifications` | purged 24 h after `expiresAt` | nightly job |
| `ai_requests` raw outputs | 90 days then anonymized aggregate ([`./15`](./15-ai-and-asset-pipeline.md)) | rollup job |
| `audit_log` | 2 years (security/compliance) | append-only + dated pruning |
| `payments` | per financial-record statute (e.g., 5–7 yrs) | excluded from erasure purge |

> No fixed PHI/PII regulator exists yet for Bangladesh consumer health apps; we adopt GDPR-style defaults (consent, minimisation, export, erasure) as the floor so cross-border and future-law readiness is free.

### 10.5 The "kept safe" guarantee, end to end

1. User grants `health_data_processing` consent (§10.1) → recorded with version.
2. PHI is stored encrypted (§8.2), reads go through `phiAccess()` and are audited (§9).
3. Only the safety engine + prompt builder consume it, purpose-bound (§10.2).
4. The user can see, export, and delete it all (§10.3).
5. Revoking consent or deleting the account stops/erases processing.

Every one of these is a testable assertion (see [`./18`](./18-testing-quality-and-devops.md) security test matrix).

---

## 11. OTP-ready seam (turning SMS on later, zero rework)

The single interface every verification flow goes through. Today `NoopProvider` is wired; enabling OTP is `SMS_PROVIDER=ssl_wireless` + a provider class — **no schema, no flow, no UI route changes.**

```ts
// server/src/v1/auth/verification/provider.ts
export interface VerificationProvider {
  readonly name: string;                         // 'noop' | 'ssl_wireless' | 'twilio'
  required(purpose: VerificationPurpose): boolean;            // policy gate (flag-driven)
  start(input: { phone: string; purpose: VerificationPurpose }): Promise<{ required: boolean; challengeId?: string }>;
  confirm(input: { challengeId: string; code: string }): Promise<{ verified: boolean }>;
}

export class NoopProvider implements VerificationProvider {        // TODAY
  name = 'noop';
  required() { return false; }
  async start() { return { required: false }; }                    // never writes phone_verifications
  async confirm() { return { verified: true }; }                   // auto-pass
}

export class SmsProvider implements VerificationProvider {         // LATER (sketch)
  name = 'ssl_wireless';
  required(p) { return OTP_PURPOSES.has(p); }                      // feature_flags-driven
  async start({ phone, purpose }) {
    const code = randomDigits(6);
    await db.insert(phoneVerifications).values({ phone, purpose, codeHash: sha256(code),
      provider: this.name, expiresAt: addMinutes(now(), 5) });
    await this.gateway.send(phone, otpTemplate(code, purpose));    // SSL Wireless / Twilio
    return { required: true, challengeId: /* row id */ };
  }
  async confirm({ challengeId, code }) { /* check attempts/expiry/hash, set consumedAt, set users.phoneVerified */ }
}
```

The pre-wired seams that make this a no-rework change:

- [x] `phone_verifications` table exists and is migrated **now** (dormant).
- [x] `users.phone_verified` column exists **now** (always `false` today).
- [x] `/v1/auth/verify/start` + `/v1/auth/verify/confirm` endpoints exist **now** (call the provider; no-op today).
- [x] Register/login flows already branch on `verification.required(...)` and `phone_verifications`.
- [x] `#/intake?step=verify` route id is **reserved** in [`./13`](./13-url-routing-and-navigation.md) (skipped today).
- [x] Rate-limit bucket for `/v1/auth/verify/*` is **pre-tuned** (§7.1).
- [x] Phone is stored **E.164** today (§2.1), exactly what an SMS gateway needs.
- [x] `provider` column on `phone_verifications` records which gateway issued each code.

The same seam later powers **forgot-password** (`purpose:'reset'`) and **change-phone** (`purpose:'change_phone'`).

---

## 12. Sync authorization (per-user data scoping)

Offline-first sync ([`./14`](./14-offline-first-and-sync.md)) is the highest-volume authenticated surface and the easiest place to leak cross-user data, so it gets explicit rules:

- **Every** `POST /v1/sync/push` op and `GET /v1/sync/pull?since=` query is scoped to `auth.userId` from the verified access token. A client-supplied `user_id` inside an outbox op is **ignored** — the server stamps ownership from the token.
- **Push:** each op is validated (Zod), authorized (does `auth.userId` own the target row?), and applied with the entity's conflict policy. Ops targeting another user's row → silently dropped + `audit_log sync.reject` (never `403` that confirms existence). Idempotency via the op id (dedupe) prevents replay.
- **Pull:** the pull cursor (`device_sync` per user/device) only ever surfaces rows where `user_id = auth.userId`; **shared reference data** (libraries, `app_content`, `safety_rules` snapshots) is pulled via separate, non-user-scoped read endpoints and carries no PHI.
- **PHI in sync:** sensitive columns (§8.2) are decrypted server-side only for the owning user and re-sealed locally is *not* attempted — Dexie stores the user's own decrypted data on-device (it is theirs), protected by the OS/webview sandbox; the device cache is wiped on logout (`AuthTransport.clear()` + Dexie `clear()`).
- Rate limits per §7.1; large reconnect batches are chunked, not unbounded.

---

## 13. Threat model (quick reference)

| Threat | Mitigation |
|---|---|
| Credential stuffing / brute force | per-account lockout (§2.5) + per-IP+phone rate limit (§7.1) + generic errors |
| User enumeration | uniform timing (constant dummy hash verify), generic `401`/`409` messages |
| Token theft (XSS) | httpOnly cookies (web); JS can't read `oc_at`/`oc_rt`; strict CSP (§7.4) |
| Refresh-token replay | hashed at rest, single-use rotation, family revoke on reuse (§3.2) |
| CSRF | SameSite cookies + double-submit token (§7.3); bearer flows exempt by design |
| DB dump / backup leak | PHI column-level AES-256-GCM envelope encryption (§8.2) |
| Cross-user data access | row scoping by token `sub`, sync authZ (§12), `requireRole` (§5) |
| Privilege escalation | role in DB is truth; admin routes double-check; audited role changes (§9) |
| Secret leakage | env-only secrets, fail-fast validation, pino redaction (§7.5) |
| Clickjacking / framing | `frame-ancestors 'none'` + `X-Frame-Options: DENY` (§7.4) |
| Insider PHI snooping | every PHI read audited; admin cross-user access flagged (§9) |
| Lost/stolen device | `logout-all`, session list/revoke (§3.3), on-logout Dexie wipe (§12) |

---

## 14. Build checklist (stage-01 unless noted)

**Auth core**
- [ ] `users`, `sessions`, `phone_verifications`, `consents`, `audit_log` migrations (drizzle-kit).
- [ ] `normalizeBdPhone` + `PhoneSchema`/`PasswordSchema`/`RegisterSchema`/`LoginSchema` in `@ohonik/types`.
- [ ] `hashPassword`/`verifyPassword` (`Bun.password` argon2id, tuned params).
- [ ] `signAccess`/`jwtVerify` (`jose`, EdDSA, JWKS by `kid`).
- [ ] Opaque refresh tokens: random 256-bit, SHA-256 at rest, rotation + family reuse detection.
- [ ] `POST /v1/auth/register|login|refresh|logout|logout-all|password`, `GET /v1/auth/me|sessions`, `DELETE /v1/auth/sessions/:id`.
- [ ] Account lockout + uniform-timing verify (anti-enumeration).

**Dual delivery**
- [ ] `webTransport` (cookie + double-submit CSRF) and `nativeTransport` (secure-storage bearer) in `@ohonik/api-client`.
- [ ] Cookie config (`oc_at`/`oc_rt`/`oc_csrf` flags) and `X-Client-Platform` plumbing.
- [ ] 401→refresh→retry interceptor (shared, offline-aware per [`./14`](./14-offline-first-and-sync.md)).

**RBAC**
- [ ] `requireAuth` + `requireRole`; `/admin/*` gated to admin+ (controller), `/coach/*` to coach+ (stage-07/09).

**OTP-ready**
- [ ] `VerificationProvider` interface + `NoopProvider`; `/v1/auth/verify/start|confirm` no-op endpoints.
- [ ] `users.phone_verified`, `phone_verifications.provider`, reserved `#/intake?step=verify`, pre-tuned rate bucket.

**Runtime hardening**
- [ ] Rate-limit middleware (table §7.1, `feature_flags`-configurable).
- [ ] CORS allow-list, security-headers middleware + static-host header config, CSP for app/controller/Capacitor.
- [ ] `loadEnv()` fail-fast validation; pino redaction; `.env.example` complete.
- [ ] `bun audit` + Biome gates in CI ([`./18`](./18-testing-quality-and-devops.md)).

**Privacy / PHI**
- [ ] `encrypted()` Drizzle column type (AES-256-GCM envelope, versioned `PHI_ENC_KEY`); apply to the §8.2 set.
- [ ] `phiAccess(subjectId, purpose)` service routing all PHI reads through audit + purpose check.
- [ ] `audit_log` append-only writes for `auth.*`, `phi.*`, `consent.*`, `admin.*`, `export/erasure`.
- [ ] `consents` capture at register + `#/settings?modal=privacy`; `health_data_processing` gate.
- [ ] `POST /v1/me/export` + `GET /v1/me/export/:jobId`; `POST /v1/me/delete` (re-auth → soft-delete + crypto-shred job).
- [ ] Retention jobs (sessions, phone_verifications, ai_requests, audit pruning).

**Sync authZ**
- [ ] Token-derived `user_id` stamping on push; ownership check per op; non-user-scoped reference reads carry no PHI; Dexie wipe on logout.

---

## 15. Definition of Done

- A user can register (phone+name+password), log in (phone+password), refresh transparently, log out one or all devices, and change password — on **both** web (cookies+CSRF) and a Capacitor build (secure-storage bearer) — with identical server behavior.
- No endpoint trusts a client-supplied identity; every PHI read is scoped, purpose-checked, and audited; sensitive columns are encrypted at rest and recoverable only with `PHI_ENC_KEY`.
- Enabling SMS OTP later requires **only** flipping a flag + adding an `SmsProvider` — verified by a test that runs the full register/login flow against a fake `SmsProvider` with **no** schema or route changes.
- Rate limits, CORS, CSRF, and security headers are enforced and covered by integration tests; secrets fail-fast at boot and never appear in logs.
- A user can export and irreversibly delete their data; erasure crypto-shreds PHI while retaining only the legally required financial/audit minimum.
- The security test matrix in [`./18`](./18-testing-quality-and-devops.md) (enumeration, brute-force lockout, refresh reuse, CSRF, cross-user sync, PHI audit) passes in CI.
