# 11 — Data Model & API Contract

**Purpose:** The definitive, build-ready relational schema (Drizzle/Postgres) and REST API contract for Ohonik Care. This is the single source of truth every other doc references.

**Reads with:** [`./10-architecture-and-repo.md`](./10-architecture-and-repo.md) · [`./13-url-routing-and-navigation.md`](./13-url-routing-and-navigation.md) · [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md) · [`./15-ai-and-asset-pipeline.md`](./15-ai-and-asset-pipeline.md) · [`./16-auth-security-and-privacy.md`](./16-auth-security-and-privacy.md) · [`./17-i18n-and-localization.md`](./17-i18n-and-localization.md) · [`./18-testing-quality-and-devops.md`](./18-testing-quality-and-devops.md)

---

## 0. How to read this doc

- **Schema first (§2–§4):** every canonical entity from the brief, with columns, types, PK/FK, indexes, enums, JSONB shapes, soft-delete + timestamps, and sensitivity markings.
- **API second (§5–§22):** every endpoint, grouped by module — method + path + auth/role + Zod request + response shape + errors.
- **Cross-cutting contract (§5):** versioning, the error envelope, pagination, rate-limit headers, idempotency keys. Read this once; every endpoint obeys it.
- **Zod is the source of truth.** All request/response shapes are Zod schemas in [`@ohonik/types`](../../packages/types). TS types are `z.infer`-ed. Drizzle tables are hand-aligned to those schemas; a CI test (see [`18`](./18-testing-quality-and-devops.md)) asserts they don't drift.
- **Sensitivity legend:** 🔒 = SENSITIVE health/PII column (strict scoping, audit on read, candidate for column-level encryption — see [`16`](./16-auth-security-and-privacy.md) §"Encryption at rest"). 🔑 = secret/credential material (never returned by any API).

### Global conventions baked into every table

| Convention | Rule |
|---|---|
| **PK** | `id uuid primary key default gen_random_uuid()` unless noted (catalogs may use stable `text` codes). |
| **Timestamps** | `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()` (app-maintained; trigger `set_updated_at` also enforces). |
| **Soft delete** | `deleted_at timestamptz` (null = live). Sync-relevant tables MUST have it (tombstones drive pull-sync). Catalogs use `active boolean` instead where deletion is rare. |
| **Sync versioning** | User-owned, syncable tables carry `version integer not null default 1` (bumped on every write) and `updated_at` (the pull cursor key). See [`14`](./14-offline-first-and-sync.md). |
| **Ownership** | User-owned rows have `user_id uuid not null references users(id) on delete cascade` + index. |
| **Enums** | Declared as Postgres `enum` types (Drizzle `pgEnum`) AND mirrored as Zod enums in `@ohonik/types/enums.ts`. |
| **JSONB** | Every JSONB column has a named Zod schema (the shape is documented inline). The DB stores `jsonb`; the API validates with the Zod schema. |
| **Money** | `numeric(12,2)`; currency always `BDT` (column kept for forward-compat). |
| **Naming** | snake_case columns, plural table names, exact names from the brief — VERBATIM. |

---

## 1. ER overview

```
                                  ┌───────────┐
                                  │   users   │ 1───* sessions
                                  │           │ 1───* phone_verifications
                                  │           │ 1───1 profiles
                                  └─────┬─────┘ 1───* audit_log (actor)
        ┌───────────────┬──────────────┼───────────────┬──────────────────┐
        │               │              │               │                  │
  ┌─────▼─────┐  ┌──────▼──────┐  ┌────▼─────┐   ┌──────▼──────┐   ┌───────▼────────┐
  │ profiles  │  │intake_      │  │  goals   │   │   plans     │   │ subscriptions  │
  │(baseline) │  │sessions     │  │          │   │             │   │  payments      │
  └───────────┘  └─────────────┘  └────┬─────┘   └──┬───┬──────┘   └────────────────┘
        │ user_health_conditions ──────┘            │   │
        │ user_medications                          │   │ 1───* plan_meals
        │ user_allergies (HARD)                     │   │ 1───* plan_workouts
        │ food_preferences / lifestyle              │   │ 1───1 safety_evaluations
        │ home_setup / consents                     │   └─────* (ai_requests via ai_request_id)
        │
  catalogs (global, not user-owned):
  health_conditions · medications · allergens · exercise_library · food_library · safety_rules
        │
  assets (1───* on exercise_library/food_library/plan_*) ── asset_generation_jobs
        │
  tracking (user-owned, LWW sync):
  meal_logs · workout_logs · checkins · water_logs · streaks · progress_snapshots
  stage_advancements · reminders · notifications
        │
  community (later): communities · posts · challenges · challenge_participants · coaches · coach_sessions
        │
  platform: feature_flags · app_content · device_sync · audit_log
```

**Sync classes** (drives conflict policy — see [`14`](./14-offline-first-and-sync.md)):

| Class | Tables | Conflict policy |
|---|---|---|
| **Server-authoritative** | plans, plan_meals, plan_workouts, safety_evaluations, ai_requests, assets, subscriptions, payments | Server wins; client read-only mirror. |
| **LWW (last-write-wins)** | meal_logs, workout_logs, checkins, water_logs, streaks, reminders | Highest `updated_at` wins; ties broken by `id`. |
| **Client-wins-unless-server-newer** | profiles, food_preferences, lifestyle, home_setup, user_* link tables, goals, intake_sessions | Compare `updated_at`+`version`; server newer → server wins. |
| **Pull-only catalog** | exercise_library, food_library, health_conditions, medications, allergens, app_content | Server → client only; pre-pulled for offline. |
| **Never synced** | sessions, phone_verifications, audit_log, ai_requests (raw), safety_rules, feature_flags | Network-only / server-only. |

---

## 2. Identity, auth & platform

### 2.1 `users`

```ts
// drizzle: server/src/db/schema/users.ts
export const userStatus = pgEnum('user_status', ['active', 'suspended', 'deleted']);
export const userRole   = pgEnum('user_role',   ['user', 'admin', 'coach']);
export const userLocale = pgEnum('user_locale', ['en', 'bn']);
export const themePref  = pgEnum('theme_pref',  ['system', 'light', 'dark']);

export const users = pgTable('users', {
  id:            uuid('id').primaryKey().defaultRandom(),
  phone:         varchar('phone', { length: 20 }).notNull(),         // E.164, e.g. +8801XXXXXXXXX  🔒(PII)
  name:          varchar('name', { length: 120 }).notNull(),         // 🔒(PII)
  passwordHash:  text('password_hash').notNull(),                    // 🔑 Bun.password argon2id — never returned
  role:          userRole('role').notNull().default('user'),
  status:        userStatus('status').notNull().default('active'),
  phoneVerified: boolean('phone_verified').notNull().default(false), // false now; OTP later (no rework)
  locale:        userLocale('locale').notNull().default('en'),
  theme:         themePref('theme').notNull().default('system'),
  lastLoginAt:   timestamp('last_login_at', { withTimezone: true }),
  createdAt:     timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:     timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt:     timestamp('deleted_at', { withTimezone: true }),
}, (t) => ({
  phoneUq: uniqueIndex('users_phone_uq').on(t.phone).where(sql`${t.deletedAt} is null`),
  roleIdx: index('users_role_idx').on(t.role),
}));
```
- Login identity = `phone`. Registration = `phone + name + password`. Soft-deleted phones may be re-registered (partial unique on live rows only).

### 2.2 `sessions` (refresh tokens, hashed)

```ts
export const sessions = pgTable('sessions', {
  id:               uuid('id').primaryKey().defaultRandom(),
  userId:           uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  refreshTokenHash: text('refresh_token_hash').notNull(),    // 🔑 sha-256 of opaque refresh token
  deviceId:         varchar('device_id', { length: 64 }),    // client-generated; ties to device_sync
  userAgent:        text('user_agent'),
  ip:               varchar('ip', { length: 45 }),           // 🔒(PII)
  expiresAt:        timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt:        timestamp('revoked_at', { withTimezone: true }),
  createdAt:        timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:        timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  userIdx:  index('sessions_user_idx').on(t.userId),
  tokenUq:  uniqueIndex('sessions_token_uq').on(t.refreshTokenHash),
  liveIdx:  index('sessions_live_idx').on(t.userId, t.expiresAt).where(sql`${t.revokedAt} is null`),
}));
```
- Access tokens are stateless JWT (jose); refresh tokens are opaque, hashed here, rotated on every refresh (see [`16`](./16-auth-security-and-privacy.md) §"Token lifecycle").

### 2.3 `phone_verifications` (designed, inactive now)

```ts
export const verificationStatus = pgEnum('verification_status', ['pending', 'verified', 'expired', 'failed']);

export const phoneVerifications = pgTable('phone_verifications', {
  id:         uuid('id').primaryKey().defaultRandom(),
  userId:     uuid('user_id').references(() => users.id, { onDelete: 'cascade' }), // nullable: pre-account flows
  phone:      varchar('phone', { length: 20 }).notNull(),    // 🔒(PII)
  codeHash:   text('code_hash'),                             // 🔑 hashed OTP — null while feature off
  provider:   varchar('provider', { length: 40 }),           // VerificationProvider id (e.g. 'noop','ssl_wireless')
  status:     verificationStatus('status').notNull().default('pending'),
  attempts:   integer('attempts').notNull().default(0),
  maxAttempts:integer('max_attempts').notNull().default(5),
  expiresAt:  timestamp('expires_at', { withTimezone: true }),
  verifiedAt: timestamp('verified_at', { withTimezone: true }),
  createdAt:  timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:  timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ phoneIdx: index('phone_verifications_phone_idx').on(t.phone) }));
```
- **Inactive now.** A `VerificationProvider` interface (default `NoopVerificationProvider` returns "verified") gates this. Enabling SMS OTP later = swap provider + flip a feature flag; schema unchanged. See [`16`](./16-auth-security-and-privacy.md) §"VerificationProvider".

### 2.4 `audit_log` (sensitive-access + admin trail)

```ts
export const auditAction = pgEnum('audit_action', [
  'auth.login','auth.logout','auth.refresh','auth.password_change',
  'phi.read','phi.export','phi.delete',
  'admin.safety_rule.update','admin.content.update','admin.user.suspend','admin.asset.generate',
  'plan.generate','payment.webhook',
]);

export const auditLog = pgTable('audit_log', {
  id:         uuid('id').primaryKey().defaultRandom(),
  actorId:    uuid('actor_id').references(() => users.id, { onDelete: 'set null' }), // null = system
  actorRole:  userRole('actor_role'),
  action:     auditAction('action').notNull(),
  entityType: varchar('entity_type', { length: 60 }),
  entityId:   uuid('entity_id'),
  targetUserId: uuid('target_user_id'),   // whose PHI was touched
  meta:       jsonb('meta'),              // { ip, reason, diff, ... } — no raw PHI values
  createdAt:  timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  actorIdx:  index('audit_actor_idx').on(t.actorId, t.createdAt),
  targetIdx: index('audit_target_idx').on(t.targetUserId, t.createdAt),
  actionIdx: index('audit_action_idx').on(t.action, t.createdAt),
}));
```
- Append-only (no `updated_at`/`deleted_at`). Every 🔒 read/export/delete writes a `phi.*` row. Detail in [`16`](./16-auth-security-and-privacy.md).

### 2.5 `feature_flags`, `app_content`, `device_sync`

```ts
export const featureFlags = pgTable('feature_flags', {
  key:         varchar('key', { length: 80 }).primaryKey(),         // e.g. 'otp_enabled','community','coach_sessions'
  enabled:     boolean('enabled').notNull().default(false),
  rollout:     jsonb('rollout'),   // { percentage?, allowRoles?[], allowUserIds?[] } — Zod: RolloutRule
  description: text('description'),
  updatedAt:   timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const contentStatus = pgEnum('content_status', ['draft', 'published', 'archived']);
export const appContent = pgTable('app_content', {
  id:        uuid('id').primaryKey().defaultRandom(),
  slug:      varchar('slug', { length: 120 }).notNull(),   // e.g. 'education.hypertension.salt'
  type:      varchar('type', { length: 40 }).notNull(),    // 'education'|'tip'|'paywall'|'legal'|'onboarding'
  titleEn:   text('title_en').notNull(),
  titleBn:   text('title_bn'),
  bodyEn:    text('body_en').notNull(),
  bodyBn:    text('body_bn'),
  status:    contentStatus('status').notNull().default('draft'),
  version:   integer('version').notNull().default(1),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => ({ slugUq: uniqueIndex('app_content_slug_uq').on(t.slug).where(sql`${t.deletedAt} is null`) }));

// device_sync: server-side pull cursor per (user, device). Detail in 14.
export const deviceSync = pgTable('device_sync', {
  id:          uuid('id').primaryKey().defaultRandom(),
  userId:      uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  deviceId:    varchar('device_id', { length: 64 }).notNull(),
  pullCursor:  timestamp('pull_cursor', { withTimezone: true }).notNull().default(sql`'epoch'`),
  lastPushAt:  timestamp('last_push_at', { withTimezone: true }),
  lastPullAt:  timestamp('last_pull_at', { withTimezone: true }),
  platform:    varchar('platform', { length: 20 }),  // 'web'|'ios'|'android'
  appVersion:  varchar('app_version', { length: 20 }),
  createdAt:   timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:   timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ uq: uniqueIndex('device_sync_uq').on(t.userId, t.deviceId) }));
```

---

## 3. Profile, intake, health & catalogs

### 3.1 `profiles` (body baseline) 🔒

```ts
export const sexEnum     = pgEnum('sex', ['male', 'female', 'other', 'prefer_not_to_say']);
export const bloodGroup  = pgEnum('blood_group', ['A+','A-','B+','B-','AB+','AB-','O+','O-','unknown']);

export const profiles = pgTable('profiles', {
  id:           uuid('id').primaryKey().defaultRandom(),
  userId:       uuid('user_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  dateOfBirth:  date('date_of_birth'),               // 🔒 derive age; <18 → extra-care mode
  sex:          sexEnum('sex'),                       // 🔒
  heightCm:     numeric('height_cm', { precision: 5, scale: 1 }),    // 🔒
  weightKg:     numeric('weight_kg', { precision: 5, scale: 1 }),    // 🔒 baseline (current weight in checkins)
  measurements: jsonb('measurements'),               // 🔒 Zod: Measurements { waistCm?, hipCm?, chestCm?, armCm? }
  bloodGroup:   bloodGroup('blood_group'),           // 🔒
  isPregnant:   boolean('is_pregnant').notNull().default(false),     // 🔒 red-flag
  pregnancyWeeks: integer('pregnancy_weeks'),        // 🔒
  bmi:          numeric('bmi', { precision: 4, scale: 1 }),          // server-computed, denormalized
  version:      integer('version').notNull().default(1),
  createdAt:    timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:    timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt:    timestamp('deleted_at', { withTimezone: true }),
});
```

### 3.2 `intake_sessions` (status, resume)

```ts
export const intakeStatus = pgEnum('intake_status', ['not_started','in_progress','completed','abandoned']);

export const intakeSessions = pgTable('intake_sessions', {
  id:          uuid('id').primaryKey().defaultRandom(),
  userId:      uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  status:      intakeStatus('status').notNull().default('in_progress'),
  currentStep: varchar('current_step', { length: 40 }).notNull().default('intent'),
  // step ids match URL ?step=: intent|goal|body|health|medications|lifestyle|food|home|safety|consent|review
  answers:     jsonb('answers').notNull().default(sql`'{}'::jsonb`), // 🔒 Zod: IntakeAnswers (full conditional shape)
  completedSteps: jsonb('completed_steps').notNull().default(sql`'[]'::jsonb`), // string[]
  branchFlags: jsonb('branch_flags').notNull().default(sql`'{}'::jsonb`),       // { redFlag?, conservative?, under18? }
  version:     integer('version').notNull().default(1),
  startedAt:   timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt:   timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:   timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt:   timestamp('deleted_at', { withTimezone: true }),
}, (t) => ({ userIdx: index('intake_user_idx').on(t.userId, t.status) }));
```
- `answers` JSONB is the resumable working copy. On completion, a service **projects** it into the normalized tables (§3.4–§3.9). Step ids ↔ URL `?step=` in [`13`](./13-url-routing-and-navigation.md). Intake flow detail in `stage-02-intelligent-intake.md`.

### 3.3 Catalogs: `health_conditions`, `medications`, `allergens`

```ts
// Stable text codes (e.g. 'hypertension','ckd','t2dm','pregnancy') used across safety_rules & exercise contraindications.
export const conditionSeverity = pgEnum('condition_severity', ['low','moderate','high','red_flag']);

export const healthConditions = pgTable('health_conditions', {
  code:        varchar('code', { length: 40 }).primaryKey(),  // 'hypertension','ckd','t2dm','t1dm','heart_disease',
                                                              // 'pregnancy','thyroid','autoimmune','clotting',
                                                              // 'joint_injury','digestive','respiratory','eating_disorder', ...
  group:       varchar('group', { length: 40 }).notNull(),    // 'cardio'|'metabolic'|'renal'|'reproductive'|...
  nameEn:      text('name_en').notNull(),
  nameBn:      text('name_bn'),
  severity:    conditionSeverity('severity').notNull().default('moderate'),
  isRedFlag:   boolean('is_red_flag').notNull().default(false), // pregnancy, ckd, heart, etc.
  followUps:   jsonb('follow_ups'),   // Zod: FollowUpQuestion[] (conditional intake questions)
  active:      boolean('active').notNull().default(true),
  createdAt:   timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:   timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const medications = pgTable('medications', {
  code:        varchar('code', { length: 60 }).primaryKey(),  // 'metformin','amlodipine','warfarin', ...
  nameEn:      text('name_en').notNull(),
  nameBn:      text('name_bn'),
  class:       varchar('class', { length: 60 }),              // 'antihypertensive','anticoagulant', ...
  interactsWith: jsonb('interacts_with'),  // { conditions?:[], nutrients?:[], notes? } — informs safety limits
  active:      boolean('active').notNull().default(true),
  createdAt:   timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:   timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const allergens = pgTable('allergens', {
  code:        varchar('code', { length: 40 }).primaryKey(),  // 'prawn','shellfish','peanut','milk','egg','gluten', ...
  nameEn:      text('name_en').notNull(),
  nameBn:      text('name_bn'),
  category:    varchar('category', { length: 40 }),
  active:      boolean('active').notNull().default(true),
  createdAt:   timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:   timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
```

### 3.4–3.9 User health link tables 🔒 (all client-wins-unless-server-newer sync)

```ts
export const user_health_conditions = pgTable('user_health_conditions', {
  id:        uuid('id').primaryKey().defaultRandom(),
  userId:    uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  conditionCode: varchar('condition_code', { length: 40 }).notNull().references(() => healthConditions.code),
  detail:    jsonb('detail'),    // 🔒 Zod: ConditionDetail { stage?, controlled?, diagnosedYear?, notes? }
  version:   integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => ({ uq: uniqueIndex('uhc_uq').on(t.userId, t.conditionCode).where(sql`${t.deletedAt} is null`) }));

export const user_medications = pgTable('user_medications', {
  id:        uuid('id').primaryKey().defaultRandom(),
  userId:    uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  medicationCode: varchar('medication_code', { length: 60 }).references(() => medications.code), // null = free-text
  freeText:  text('free_text'),    // 🔒 for meds not in catalog
  dosage:    text('dosage'),       // 🔒
  version:   integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => ({ userIdx: index('umed_user_idx').on(t.userId) }));

// HARD exclusions — the safety layer treats these as absolute.
export const user_allergies = pgTable('user_allergies', {
  id:        uuid('id').primaryKey().defaultRandom(),
  userId:    uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  allergenCode: varchar('allergen_code', { length: 40 }).references(() => allergens.code), // null = free-text
  freeText:  text('free_text'),
  severity:  varchar('severity', { length: 20 }),  // 'intolerance'|'allergy'|'anaphylaxis'
  version:   integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => ({ uq: uniqueIndex('uallergy_uq').on(t.userId, t.allergenCode).where(sql`${t.deletedAt} is null`) }));

export const food_preferences = pgTable('food_preferences', {
  id:        uuid('id').primaryKey().defaultRandom(),
  userId:    uuid('user_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  diet:      varchar('diet', { length: 20 }),       // 'veg'|'nonveg'|'eggetarian'
  halal:     boolean('halal').notNull().default(true),
  loves:     jsonb('loves').default(sql`'[]'::jsonb`),     // string[] food_library codes / free text
  dislikes:  jsonb('dislikes').default(sql`'[]'::jsonb`),
  mealsPerDay: integer('meals_per_day'),
  mealTimes: jsonb('meal_times'),                   // Zod: MealTimes { breakfast?, lunch?, ... }
  fasting:   varchar('fasting', { length: 20 }),    // 'none'|'ramadan'|'intermittent'
  cook:      varchar('cook', { length: 20 }),       // 'self'|'family'|'help'
  budgetTier: varchar('budget_tier', { length: 10 }), // 'low'|'mid'|'high'
  eatsOutPerWeek: integer('eats_out_per_week'),
  version:   integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const lifestyle = pgTable('lifestyle', {
  id:        uuid('id').primaryKey().defaultRandom(),
  userId:    uuid('user_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  occupation: varchar('occupation', { length: 40 }),  // 'desk'|'field'|'student'|'home'|...
  sleepHours: numeric('sleep_hours', { precision: 3, scale: 1 }),
  bedtime:   varchar('bedtime', { length: 10 }),
  activityLevel: varchar('activity_level', { length: 20 }), // 'sedentary'|'light'|'moderate'|'active'
  commute:   varchar('commute', { length: 20 }),
  sports:    jsonb('sports').default(sql`'[]'::jsonb`),
  stress:    varchar('stress', { length: 20 }),       // 'low'|'mid'|'high'
  version:   integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const home_setup = pgTable('home_setup', {
  id:        uuid('id').primaryKey().defaultRandom(),
  userId:    uuid('user_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  space:     varchar('space', { length: 20 }),        // 'tiny'|'small'|'medium'|'large'
  objects:   jsonb('objects').default(sql`'[]'::jsonb`), // string[] e.g. ['chair','water_bottle','bag','wall']
  privacy:   varchar('privacy', { length: 20 }),      // 'private'|'shared'|'public_ok'
  intensityComfort: varchar('intensity_comfort', { length: 20 }), // 'gentle'|'moderate'|'challenging'
  preferredTime: varchar('preferred_time', { length: 20 }),       // 'morning'|'midday'|'evening'|'night'
  sessionMinutes: integer('session_minutes'),
  daysPerWeek: integer('days_per_week'),
  version:   integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const consents = pgTable('consents', {
  id:        uuid('id').primaryKey().defaultRandom(),
  userId:    uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind:      varchar('kind', { length: 40 }).notNull(), // 'health_data'|'terms'|'privacy'|'marketing'|'doctor_share'
  granted:   boolean('granted').notNull(),
  policyVersion: varchar('policy_version', { length: 20 }).notNull(),
  grantedAt: timestamp('granted_at', { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ userKindIdx: index('consents_user_kind_idx').on(t.userId, t.kind) }));
```

---

## 4. Goals, plans, libraries, AI, assets, safety, tracking, monetization, community

### 4.1 `goals`

```ts
export const goalType   = pgEnum('goal_type',   ['lose_weight','build_muscle','get_stronger','tone_area','improve_stamina','manage_condition','feel_better']);
export const goalStage  = pgEnum('goal_stage',  ['foundation','build','sustain']);
export const goalStatus = pgEnum('goal_status', ['active','achieved','paused','abandoned']);

export const goals = pgTable('goals', {
  id:           uuid('id').primaryKey().defaultRandom(),
  userId:       uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  type:         goalType('type').notNull(),
  target:       jsonb('target'),       // Zod: GoalTarget { weightKg?, bodyArea?, metric?, value? }
  timeline:     jsonb('timeline'),     // Zod: GoalTimeline { weeks?, targetDate? }
  safePace:     jsonb('safe_pace'),    // server-computed { unit, perWeek, rationale } — e.g. 0.5 kg/wk
  area:         varchar('area', { length: 40 }),  // for tone_area: 'abdomen'|'arms'|...
  currentStage: goalStage('current_stage').notNull().default('foundation'),
  status:       goalStatus('status').notNull().default('active'),
  version:      integer('version').notNull().default(1),
  createdAt:    timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:    timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt:    timestamp('deleted_at', { withTimezone: true }),
}, (t) => ({ userIdx: index('goals_user_idx').on(t.userId, t.status) }));
```

### 4.2 `plans` (+ `plan_meals`, `plan_workouts`) — server-authoritative

```ts
export const planType    = pgEnum('plan_type',    ['diet','exercise']);
export const planStatus  = pgEnum('plan_status',  ['draft','active','archived']);

export const plans = pgTable('plans', {
  id:                 uuid('id').primaryKey().defaultRandom(),
  userId:             uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  goalId:             uuid('goal_id').references(() => goals.id, { onDelete: 'set null' }),
  type:               planType('type').notNull(),
  stage:              goalStage('stage').notNull().default('foundation'),
  version:            integer('version').notNull().default(1),  // plan revision (also the sync version)
  status:             planStatus('status').notNull().default('draft'),
  aiRequestId:        uuid('ai_request_id').references(() => aiRequests.id), // provenance
  safetyEvaluationId: uuid('safety_evaluation_id').references(() => safetyEvaluations.id),
  conservativeMode:   boolean('conservative_mode').notNull().default(false),
  summary:            jsonb('summary'),  // Zod: PlanSummary { calories?, intensity?, notes_en, notes_bn, doctorNote? }
  activatedAt:        timestamp('activated_at', { withTimezone: true }),
  createdAt:          timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:          timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt:          timestamp('deleted_at', { withTimezone: true }),
}, (t) => ({
  userActiveIdx: index('plans_user_active_idx').on(t.userId, t.type, t.status),
}));

export const plan_meals = pgTable('plan_meals', {
  id:         uuid('id').primaryKey().defaultRandom(),
  planId:     uuid('plan_id').notNull().references(() => plans.id, { onDelete: 'cascade' }),
  dayOfWeek:  integer('day_of_week').notNull(),     // 0..6
  slot:       varchar('slot', { length: 20 }).notNull(), // 'breakfast'|'lunch'|'dinner'|'snack'
  foodItems:  jsonb('food_items').notNull(),        // Zod: FoodItem[] { foodLibraryId?, name_en, name_bn, qty, unit }
  calories:   integer('calories'),
  macros:     jsonb('macros'),                      // Zod: Macros { proteinG, carbG, fatG, fiberG?, sodiumMg? }
  budgetTier: varchar('budget_tier', { length: 10 }),
  swaps:      jsonb('swaps'),                        // Zod: Swap[] alternative items (eating-out / availability)
  createdAt:  timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:  timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ planIdx: index('plan_meals_idx').on(t.planId, t.dayOfWeek) }));

export const plan_workouts = pgTable('plan_workouts', {
  id:         uuid('id').primaryKey().defaultRandom(),
  planId:     uuid('plan_id').notNull().references(() => plans.id, { onDelete: 'cascade' }),
  dayOfWeek:  integer('day_of_week').notNull(),     // 0..6 (rest days have isRest=true)
  isRest:     boolean('is_rest').notNull().default(false),
  warmup:     jsonb('warmup'),                       // Zod: Movement[]
  blocks:     jsonb('blocks').notNull(),            // Zod: WorkoutBlock[] { movementId, name_en, name_bn, sets, reps?, durationSec?, restSec }
  cooldown:   jsonb('cooldown'),                     // Zod: Movement[]
  intensity:  varchar('intensity', { length: 20 }), // 'gentle'|'moderate'|'challenging'
  estMinutes: integer('est_minutes'),
  createdAt:  timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:  timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ planIdx: index('plan_workouts_idx').on(t.planId, t.dayOfWeek) }));
```

### 4.3 Libraries: `exercise_library`, `food_library` — pull-only catalogs

```ts
export const difficulty = pgEnum('difficulty', ['beginner','intermediate','advanced']);

export const exercise_library = pgTable('exercise_library', {
  id:             uuid('id').primaryKey().defaultRandom(),
  slug:           varchar('slug', { length: 80 }).notNull().unique(),
  nameEn:         text('name_en').notNull(),
  nameBn:         text('name_bn'),
  muscles:        jsonb('muscles').notNull(),       // string[] e.g. ['quads','glutes']
  difficulty:     difficulty('difficulty').notNull().default('beginner'),
  equipment:      jsonb('equipment'),               // string[] everyday objects: ['chair','water_bottle']
  instructionsEn: jsonb('instructions_en'),         // string[] steps
  instructionsBn: jsonb('instructions_bn'),
  safetyNotes:    jsonb('safety_notes'),            // Zod: SafetyNote[] { text_en, text_bn, severity }
  contraindications: jsonb('contraindications'),    // string[] health_conditions.code → safety layer excludes
  assetId:        uuid('asset_id').references(() => assets.id),       // image/video (placeholder now)
  altMovementId:  uuid('alt_movement_id'),          // self-ref: easier/safer alternative
  active:         boolean('active').notNull().default(true),
  createdAt:      timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:      timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  difficultyIdx: index('exlib_difficulty_idx').on(t.difficulty),
  contraGin:     index('exlib_contra_gin').using('gin', t.contraindications),
}));

export const food_library = pgTable('food_library', {
  id:         uuid('id').primaryKey().defaultRandom(),
  slug:       varchar('slug', { length: 80 }).notNull().unique(),
  nameEn:     text('name_en').notNull(),
  nameBn:     text('name_bn'),
  category:   varchar('category', { length: 40 }),   // 'grain'|'protein'|'veg'|'dairy'|'fruit'|...
  perServing: jsonb('per_serving').notNull(),       // Zod: Nutrition { servingG, calories, proteinG, carbG, fatG, fiberG?, sodiumMg?, potassiumMg? }
  costTier:   varchar('cost_tier', { length: 10 }),  // 'low'|'mid'|'high'
  allergens:  jsonb('allergens').default(sql`'[]'::jsonb`), // string[] allergens.code
  tags:       jsonb('tags').default(sql`'[]'::jsonb`),      // ['low_sodium','high_protein','diabetic_friendly']
  assetId:    uuid('asset_id').references(() => assets.id),
  active:     boolean('active').notNull().default(true),
  createdAt:  timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:  timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  categoryIdx: index('foodlib_category_idx').on(t.category),
  allergenGin: index('foodlib_allergen_gin').using('gin', t.allergens),
  tagsGin:     index('foodlib_tags_gin').using('gin', t.tags),
}));
```

### 4.4 AI & assets: `ai_requests`, `assets`, `asset_generation_jobs`

```ts
export const aiStatus = pgEnum('ai_status', ['pending','succeeded','failed','rejected_by_safety']);

export const aiRequests = pgTable('ai_requests', {
  id:            uuid('id').primaryKey().defaultRandom(),
  userId:        uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  purpose:       varchar('purpose', { length: 40 }).notNull(), // 'diet_plan'|'exercise_plan'|'adapt'|'doctor_summary'
  provider:      varchar('provider', { length: 40 }).notNull().default('openai'),
  model:         varchar('model', { length: 60 }).notNull(),
  promptVersion: varchar('prompt_version', { length: 20 }).notNull(),
  inputHash:     varchar('input_hash', { length: 64 }).notNull(), // sha-256 of normalized input → caching/dedup
  rawOutput:     jsonb('raw_output'),    // 🔒 stored server-side only; never returned to client
  tokensIn:      integer('tokens_in'),
  tokensOut:     integer('tokens_out'),
  latencyMs:     integer('latency_ms'),
  status:        aiStatus('status').notNull().default('pending'),
  error:         text('error'),
  createdAt:     timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:     timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ hashIdx: index('ai_requests_hash_idx').on(t.inputHash), userIdx: index('ai_requests_user_idx').on(t.userId) }));

export const assetKind   = pgEnum('asset_kind',   ['image','video']);
export const assetStatus = pgEnum('asset_status', ['placeholder','generating','ready','failed']);

export const assets = pgTable('assets', {
  id:         uuid('id').primaryKey().defaultRandom(),
  kind:       assetKind('kind').notNull(),
  entityType: varchar('entity_type', { length: 40 }).notNull(), // 'exercise'|'food'|'plan_meal'|'plan_workout'|'education'
  entityId:   uuid('entity_id'),
  status:     assetStatus('status').notNull().default('placeholder'),
  prompt:     jsonb('prompt').notNull(),  // Zod: AssetPrompt — PERSISTED so assets batch-generate later
                                          // { subject, style, palette:'greens-7', aspect, negative?, refs?, locale }
  provider:   varchar('provider', { length: 40 }),
  model:      varchar('model', { length: 60 }),
  storageUrl: text('storage_url'),        // S3/R2 key — null while placeholder
  width:      integer('width'),
  height:     integer('height'),
  altTextEn:  text('alt_text_en'),
  altTextBn:  text('alt_text_bn'),
  createdAt:  timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:  timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ entityIdx: index('assets_entity_idx').on(t.entityType, t.entityId), statusIdx: index('assets_status_idx').on(t.status) }));

export const jobStatus = pgEnum('job_status', ['queued','running','done','failed','cancelled']);
export const assetGenerationJobs = pgTable('asset_generation_jobs', {
  id:        uuid('id').primaryKey().defaultRandom(),
  assetId:   uuid('asset_id').notNull().references(() => assets.id, { onDelete: 'cascade' }),
  status:    jobStatus('status').notNull().default('queued'),
  attempts:  integer('attempts').notNull().default(0),
  batchId:   uuid('batch_id'),         // groups a batch run
  result:    jsonb('result'),
  error:     text('error'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ statusIdx: index('agj_status_idx').on(t.status), batchIdx: index('agj_batch_idx').on(t.batchId) }));
```
- Full pipeline (placeholder rendering, prompt JSON shape, batch generation, S3) in [`15`](./15-ai-and-asset-pipeline.md).

### 4.5 Safety: `safety_rules`, `safety_evaluations`

```ts
export const ruleType    = pgEnum('rule_type',    ['min_calories','macro_range','sodium_limit','carb_control','protein_limit','mineral_limit','allergen_exclude','movement_contraindication','intensity_cap','require_doctor']);
export const ruleSeverity= pgEnum('rule_severity',['warn','block','red_flag']);

export const safety_rules = pgTable('safety_rules', {
  id:            uuid('id').primaryKey().defaultRandom(),
  code:          varchar('code', { length: 60 }).notNull().unique(), // e.g. 'min_cal_female_adult'
  conditionScope: jsonb('condition_scope'),  // Zod: ConditionScope { conditions?:[], allergens?:[], ageMin?, ageMax?, pregnancy?, sex? }
  ruleType:      ruleType('rule_type').notNull(),
  params:        jsonb('params').notNull(),  // Zod: per ruleType — e.g. { floor:1200 } | { sodiumMgMax:1500 } | { codes:['prawn'] }
  severity:      ruleSeverity('severity').notNull(),
  active:        boolean('active').notNull().default(true),  // editable in controller
  priority:      integer('priority').notNull().default(100), // lower runs first
  createdAt:     timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:     timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ activeIdx: index('safety_rules_active_idx').on(t.active, t.priority) }));

export const safety_evaluations = pgTable('safety_evaluations', {
  id:                  uuid('id').primaryKey().defaultRandom(),
  planId:              uuid('plan_id').references(() => plans.id, { onDelete: 'cascade' }),
  userId:              uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  passed:              jsonb('passed').notNull(),      // Zod: rule codes that passed
  violations:          jsonb('violations').notNull(),  // Zod: Violation[] { ruleCode, ruleType, severity, detail }
  adjustments:         jsonb('adjustments'),           // Zod: Adjustment[] applied to make plan safe
  requiresDoctorConfirm: boolean('requires_doctor_confirm').notNull().default(false),
  conservativeMode:    boolean('conservative_mode').notNull().default(false),
  outcome:             varchar('outcome', { length: 20 }).notNull(), // 'pass'|'pass_adjusted'|'regenerate'|'fallback'|'blocked'
  createdAt:           timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ planIdx: index('safety_eval_plan_idx').on(t.planId), userIdx: index('safety_eval_user_idx').on(t.userId) }));
```
- The deterministic rules engine (AI proposes, safety disposes) and the full violation/adjustment lifecycle live in [`15`](./15-ai-and-asset-pipeline.md) §"Safety layer" and `stage-04-ai-plans-and-safety-layer.md`. A `safety_evaluations` row is **always** persisted (audit), even when `outcome='pass'`.

### 4.6 Tracking & engagement (LWW sync)

```ts
export const meal_logs = pgTable('meal_logs', {
  id:         uuid('id').primaryKey().defaultRandom(),
  userId:     uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  planMealId: uuid('plan_meal_id').references(() => plan_meals.id, { onDelete: 'set null' }),
  loggedAt:   timestamp('logged_at', { withTimezone: true }).notNull(),
  localDate:  date('local_date').notNull(),         // user-local day for streak math
  slot:       varchar('slot', { length: 20 }),
  status:     varchar('status', { length: 20 }).notNull().default('eaten'), // 'eaten'|'skipped'|'swapped'|'custom'
  items:      jsonb('items'),                        // FoodItem[] actually eaten (if swapped/custom)
  calories:   integer('calories'),
  notes:      text('notes'),
  version:    integer('version').notNull().default(1),
  createdAt:  timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:  timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt:  timestamp('deleted_at', { withTimezone: true }),
}, (t) => ({ userDateIdx: index('meal_logs_user_date_idx').on(t.userId, t.localDate) }));

export const workout_logs = pgTable('workout_logs', {
  id:           uuid('id').primaryKey().defaultRandom(),
  userId:       uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  planWorkoutId: uuid('plan_workout_id').references(() => plan_workouts.id, { onDelete: 'set null' }),
  loggedAt:     timestamp('logged_at', { withTimezone: true }).notNull(),
  localDate:    date('local_date').notNull(),
  status:       varchar('status', { length: 20 }).notNull().default('completed'), // 'completed'|'partial'|'skipped'|'stopped_unwell'
  durationMin:  integer('duration_min'),
  perceivedEffort: integer('perceived_effort'),     // 1..10 RPE
  blocksDone:   jsonb('blocks_done'),               // which blocks/sets completed
  notes:        text('notes'),
  version:      integer('version').notNull().default(1),
  createdAt:    timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:    timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt:    timestamp('deleted_at', { withTimezone: true }),
}, (t) => ({ userDateIdx: index('workout_logs_user_date_idx').on(t.userId, t.localDate) }));

export const checkins = pgTable('checkins', {
  id:          uuid('id').primaryKey().defaultRandom(),
  userId:      uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  localDate:   date('local_date').notNull(),
  weightKg:    numeric('weight_kg', { precision: 5, scale: 1 }),   // 🔒
  measurements: jsonb('measurements'),              // 🔒 Measurements
  energy:      integer('energy'),                   // 1..5
  mood:        integer('mood'),                     // 1..5
  sleepHours:  numeric('sleep_hours', { precision: 3, scale: 1 }),
  notes:       text('notes'),
  version:     integer('version').notNull().default(1),
  createdAt:   timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:   timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt:   timestamp('deleted_at', { withTimezone: true }),
}, (t) => ({ uq: uniqueIndex('checkins_user_date_uq').on(t.userId, t.localDate).where(sql`${t.deletedAt} is null`) }));

export const water_logs = pgTable('water_logs', {
  id:        uuid('id').primaryKey().defaultRandom(),
  userId:    uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  localDate: date('local_date').notNull(),
  glasses:   integer('glasses').notNull().default(0),
  ml:        integer('ml'),
  version:   integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => ({ uq: uniqueIndex('water_logs_user_date_uq').on(t.userId, t.localDate).where(sql`${t.deletedAt} is null`) }));

export const streaks = pgTable('streaks', {
  id:          uuid('id').primaryKey().defaultRandom(),
  userId:      uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind:        varchar('kind', { length: 20 }).notNull(), // 'daily'|'workout'|'meal_log'
  current:     integer('current').notNull().default(0),
  longest:     integer('longest').notNull().default(0),
  lastDate:    date('last_date'),
  version:     integer('version').notNull().default(1),
  createdAt:   timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:   timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt:   timestamp('deleted_at', { withTimezone: true }),
}, (t) => ({ uq: uniqueIndex('streaks_user_kind_uq').on(t.userId, t.kind) }));

// progress_snapshots: server-computed rollups for charts (client-rendered from real data, NOT AI assets).
export const progress_snapshots = pgTable('progress_snapshots', {
  id:        uuid('id').primaryKey().defaultRandom(),
  userId:    uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  periodStart: date('period_start').notNull(),
  periodEnd:   date('period_end').notNull(),
  metrics:   jsonb('metrics').notNull(),  // 🔒 Zod: ProgressMetrics { weightTrend[], adherence%, streak, measurements }
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => ({ userIdx: index('progress_user_idx').on(t.userId, t.periodEnd) }));

export const stage_advancements = pgTable('stage_advancements', {
  id:        uuid('id').primaryKey().defaultRandom(),
  userId:    uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  goalId:    uuid('goal_id').references(() => goals.id, { onDelete: 'set null' }),
  fromStage: goalStage('from_stage').notNull(),
  toStage:   goalStage('to_stage').notNull(),
  reason:    varchar('reason', { length: 40 }).notNull(), // 'breezing'|'manual'|'struggling_ease'
  acceptedAt: timestamp('accepted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ userIdx: index('stage_adv_user_idx').on(t.userId) }));

export const reminders = pgTable('reminders', {
  id:        uuid('id').primaryKey().defaultRandom(),
  userId:    uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind:      varchar('kind', { length: 20 }).notNull(),  // 'meal'|'workout'|'water'|'checkin'
  timeLocal: varchar('time_local', { length: 8 }).notNull(), // 'HH:MM'
  days:      jsonb('days').notNull(),                    // int[] 0..6
  enabled:   boolean('enabled').notNull().default(true),
  version:   integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => ({ userIdx: index('reminders_user_idx').on(t.userId) }));

export const notifications = pgTable('notifications', {
  id:        uuid('id').primaryKey().defaultRandom(),
  userId:    uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  type:      varchar('type', { length: 40 }).notNull(),  // 'streak'|'nudge'|'stage_up'|'system'|'payment'
  titleEn:   text('title_en').notNull(),
  titleBn:   text('title_bn'),
  bodyEn:    text('body_en'),
  bodyBn:    text('body_bn'),
  data:      jsonb('data'),                              // deep-link target etc.
  readAt:    timestamp('read_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => ({ userUnreadIdx: index('notif_user_unread_idx').on(t.userId, t.readAt) }));
```

### 4.7 Monetization: `subscriptions`, `payments`

```ts
export const subTier     = pgEnum('sub_tier',     ['free','premium','premium_plus']);
export const subProvider = pgEnum('sub_provider', ['bkash','nagad','card']);
export const subStatus   = pgEnum('sub_status',   ['active','past_due','cancelled','expired','trialing']);
export const payStatus   = pgEnum('pay_status',   ['pending','succeeded','failed','refunded']);

export const subscriptions = pgTable('subscriptions', {
  id:         uuid('id').primaryKey().defaultRandom(),
  userId:     uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tier:       subTier('tier').notNull().default('free'),
  provider:   subProvider('provider'),
  status:     subStatus('status').notNull().default('active'),
  period:     varchar('period', { length: 10 }),    // 'monthly'|'annual'
  startedAt:  timestamp('started_at', { withTimezone: true }),
  expiresAt:  timestamp('expires_at', { withTimezone: true }),
  autoRenew:  boolean('auto_renew').notNull().default(false),
  version:    integer('version').notNull().default(1),
  createdAt:  timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:  timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ userIdx: index('subs_user_idx').on(t.userId, t.status) }));

export const payments = pgTable('payments', {
  id:          uuid('id').primaryKey().defaultRandom(),
  userId:      uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  subscriptionId: uuid('subscription_id').references(() => subscriptions.id, { onDelete: 'set null' }),
  provider:    subProvider('provider').notNull(),
  amount:      numeric('amount', { precision: 12, scale: 2 }).notNull(),
  currency:    varchar('currency', { length: 3 }).notNull().default('BDT'),
  status:      payStatus('status').notNull().default('pending'),
  providerRef: varchar('provider_ref', { length: 120 }), // gateway txn id (unique per provider)
  idempotencyKey: varchar('idempotency_key', { length: 80 }),
  meta:        jsonb('meta'),
  createdAt:   timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:   timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  providerRefUq: uniqueIndex('payments_provider_ref_uq').on(t.provider, t.providerRef),
  idemUq:        uniqueIndex('payments_idem_uq').on(t.idempotencyKey),
  userIdx:       index('payments_user_idx').on(t.userId),
}));
```

### 4.8 Community & coaching (later stages — feature-flagged)

```ts
export const communities = pgTable('communities', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: varchar('slug', { length: 80 }).notNull().unique(),
  nameEn: text('name_en').notNull(), nameBn: text('name_bn'),
  kind: varchar('kind', { length: 20 }).notNull(), // 'public'|'private'|'goal_based'
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const posts = pgTable('posts', {
  id: uuid('id').primaryKey().defaultRandom(),
  communityId: uuid('community_id').notNull().references(() => communities.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  body: text('body').notNull(),
  assetId: uuid('asset_id').references(() => assets.id),
  likeCount: integer('like_count').notNull().default(0),
  status: varchar('status', { length: 20 }).notNull().default('visible'), // 'visible'|'hidden'|'flagged'
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => ({ commIdx: index('posts_comm_idx').on(t.communityId, t.createdAt) }));

export const challenges = pgTable('challenges', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: varchar('slug', { length: 80 }).notNull().unique(),
  titleEn: text('title_en').notNull(), titleBn: text('title_bn'),
  goalType: goalType('goal_type'),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  rules: jsonb('rules'),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const challenge_participants = pgTable('challenge_participants', {
  id: uuid('id').primaryKey().defaultRandom(),
  challengeId: uuid('challenge_id').notNull().references(() => challenges.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  progress: jsonb('progress'),
  joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ uq: uniqueIndex('chal_part_uq').on(t.challengeId, t.userId) }));

export const coaches = pgTable('coaches', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  specialty: varchar('specialty', { length: 40 }), // 'dietitian'|'trainer'
  bioEn: text('bio_en'), bioBn: text('bio_bn'),
  verified: boolean('verified').notNull().default(false),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const coach_sessions = pgTable('coach_sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  coachId: uuid('coach_id').notNull().references(() => coaches.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  scheduledAt: timestamp('scheduled_at', { withTimezone: true }),
  status: varchar('status', { length: 20 }).notNull().default('requested'), // 'requested'|'confirmed'|'done'|'cancelled'
  notes: text('notes'), // 🔒
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ coachIdx: index('coach_sess_idx').on(t.coachId), userIdx: index('coach_sess_user_idx').on(t.userId) }));
```

---

## 5. API cross-cutting contract (read once, applies everywhere)

**Base URL:** `https://api.ohonik.care` · **Dev:** `http://localhost:8787`
**Server:** Bun.serve + Hono. All bodies JSON (`application/json; charset=utf-8`).

### 5.1 Versioning
- Path-prefixed: **`/v1/...`**. Breaking changes → `/v2`. Additive changes stay in `/v1`.
- Clients send `X-App-Version: <semver>` and `X-Platform: web|ios|android`. Server may return `426 Upgrade Required` (error code `app_outdated`) below a min-version gate (driven by a `feature_flags` row).

### 5.2 Error envelope (every non-2xx)
```jsonc
{
  "error": {
    "code": "validation_error",        // stable machine code (Zod-enum: ErrorCode in @ohonik/types)
    "message": "Phone number is invalid.",  // human, localizable by code on client
    "details": [                        // optional; field-level for validation
      { "path": "phone", "message": "Must be a valid Bangladeshi number." }
    ],
    "requestId": "req_01H...",          // echoes X-Request-Id, traces to logs
    "retryable": false
  }
}
```
**Canonical `ErrorCode` enum** (`@ohonik/types/errors.ts`): `validation_error` (400) · `unauthorized` (401) · `forbidden` (403) · `not_found` (404) · `conflict` (409) · `idempotency_replay` (200, with original body) · `rate_limited` (429) · `payload_too_large` (413) · `unprocessable` (422) · `safety_blocked` (422) · `app_outdated` (426) · `feature_disabled` (403, feature flag off) · `consent_required` (403, required consent missing) · `provider_disabled` (503, provider turned off) · `provider_error` (502, AI/SMS/payment upstream) · `internal` (500) · `service_unavailable` (503).

Success envelope: endpoints return the **resource directly** (no wrapper) for single objects; lists use the pagination wrapper (§5.4).

### 5.3 Auth & roles
- **Bearer JWT** in `Authorization: Bearer <accessToken>` (jose-signed, ~15 min TTL). Claims: `sub` (userId), `role`, `tier`, `iat`, `exp`, `jti`.
- Roles: **`public`** (no token) · **`user`** · **`coach`** · **`admin`**. Each endpoint below lists its required role. Controller-frontend uses `admin`/`coach`. App-frontend uses `user`.
- Refresh via `POST /v1/auth/refresh` (opaque refresh token in httpOnly cookie on web; in secure storage for Capacitor). Rotation + reuse-detection in [`16`](./16-auth-security-and-privacy.md).

### 5.4 Pagination, filtering, sorting (lists)
- **Cursor pagination** (stable for sync + infinite scroll):
  - Request: `?limit=<1..100, default 20>&cursor=<opaque>`
  - Response wrapper:
    ```jsonc
    { "items": [ /* ... */ ], "page": { "nextCursor": "c_...|null", "hasMore": true, "limit": 20 } }
    ```
- **Filtering:** documented per endpoint as explicit query params (mirrors URL conventions in [`13`](./13-url-routing-and-navigation.md), e.g. `?filter=...&sort=...`). Multi-value via repeated params (`?muscle=quads&muscle=glutes`).
- **Sorting:** `?sort=<field>` ascending, `?sort=-<field>` descending; allowed fields enumerated per endpoint.

### 5.5 Rate limiting (headers on EVERY response)
| Header | Meaning |
|---|---|
| `X-RateLimit-Limit` | window quota |
| `X-RateLimit-Remaining` | remaining in window |
| `X-RateLimit-Reset` | unix seconds until reset |
| `Retry-After` | seconds (only on `429`) |

Buckets (per [`16`](./16-auth-security-and-privacy.md)): auth endpoints (strict, per-IP+phone), AI generate (per-user, low), sync (per-user, generous), default (per-user). Backed by a token-bucket in Postgres/Redis.

### 5.6 Idempotency
- **Required** on all unsafe POSTs that create money/AI/v1/plans/sync: send `Idempotency-Key: <uuid>`.
- Server stores `(key, route, userId) → first response` for 24h. Replays return the original status+body with `X-Idempotent-Replay: true` (code `idempotency_replay`). Sync uses per-op ids (§13) instead of a request-level key.

### 5.7 Other standard headers
- Request: `X-Request-Id` (client may set; server generates if absent), `Accept-Language: en|bn` (drives localized strings + error messages), `X-Device-Id`.
- Response: `X-Request-Id`, `ETag` on cacheable GETs (catalogs); clients send `If-None-Match` → `304`.

### 5.8 Where the Zod lives
All request/response/JSONB schemas are exported from **`@ohonik/types`** and consumed by both the server (validation) and `@ohonik/api-client` (typed fetch). Naming: `XxxRequest`, `XxxResponse`, plus shared entity schemas (e.g. `Plan`, `PlanMeal`, `Profile`, `IntakeAnswers`, `AssetPrompt`, `SafetyEvaluation`, `SyncOp`). Server route handlers `import { LoginRequest } from '@ohonik/types'` and `LoginRequest.parse(body)`.

---

## 6. Module: Auth (`/v1/auth`)

| Method | Path | Role | Purpose |
|---|---|---|---|
| POST | `/v1/auth/register` | public | Create account (phone + name + password) |
| POST | `/v1/auth/login` | public | Login (phone + password) |
| POST | `/v1/auth/refresh` | public(+cookie) | Rotate tokens |
| POST | `/v1/auth/logout` | user | Revoke current refresh session |
| POST | `/v1/auth/logout-all` | user | Revoke all sessions |
| POST | `/v1/auth/password/change` | user | Change password (old + new) |
| GET  | `/v1/auth/me` | user | Current user + tier + flags |
| POST | `/v1/auth/verify/request` | user | (designed, inactive) request OTP via VerificationProvider |
| POST | `/v1/auth/verify/confirm` | user | (designed, inactive) confirm OTP code |

**`POST /v1/auth/register`** — `Idempotency-Key` recommended. Strict rate limit.
```ts
// RegisterRequest @ohonik/types
{ phone: string /* E.164 BD */, name: string /* 2..120 */, password: string /* >=8 */, locale?: 'en'|'bn' }
// 201 AuthResponse
{ user: { id, phone, name, role, locale, theme, phoneVerified },
  tokens: { accessToken: string, expiresIn: number },   // refresh set as httpOnly cookie (web) or returned for native
  refreshToken?: string }                                // present only when X-Platform != web
```
Errors: `validation_error` (400); `conflict` (409, phone in use).

**`POST /v1/auth/login`** — `LoginRequest { phone, password }` → `200 AuthResponse`. Errors: `unauthorized` (401, bad creds — generic message, no user enumeration); `rate_limited` (429); `forbidden` (403, suspended).

**`POST /v1/auth/refresh`** — body empty (web reads cookie) or `{ refreshToken }` (native) → `200 { tokens, refreshToken? }`. Errors: `unauthorized` (401, invalid/expired/reused → all sessions revoked).

**`GET /v1/auth/me`** → `200 { user, subscription: { tier, status, expiresAt }, flags: Record<string,boolean>, intakeStatus }`. Errors: `unauthorized`.

**`POST /v1/auth/verify/request`** (inactive) → `202 { verificationId, channel:'sms', maskedPhone }`. With `NoopVerificationProvider` returns `{ status:'verified' }` immediately. **`/confirm`** → `VerifyConfirmRequest { verificationId, code }` → `200 { phoneVerified:true }`. Errors: `unprocessable` (422, expired/too many attempts).

---

## 7. Module: Profile (`/v1/profile`)

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/v1/profile` | user | Get full profile bundle |
| PATCH | `/v1/profile` | user | Update body baseline |
| PATCH | `/v1/profile/food-preferences` | user | Update food prefs |
| PATCH | `/v1/profile/lifestyle` | user | Update lifestyle |
| PATCH | `/v1/profile/home-setup` | user | Update home setup |
| PUT | `/v1/profile/health/conditions` | user | Replace condition set |
| PUT | `/v1/profile/health/medications` | user | Replace medication set |
| PUT | `/v1/profile/health/allergies` | user | Replace allergy set (HARD exclusions) |
| POST | `/v1/profile/consents` | user | Record/revoke a consent |
| POST | `/v1/profile/export` | user | Request PHI export (writes `phi.export` audit) |
| DELETE | `/v1/profile` | user | Request account deletion (soft-delete + cascade) |

**`GET /v1/profile`** → `200 ProfileBundle { profile, foodPreferences, lifestyle, homeSetup, conditions: UserHealthCondition[], medications: UserMedication[], allergies: UserAllergy[], consents: Consent[] }`. Every call writes a `phi.read` audit row. Errors: `unauthorized`.

**`PATCH /v1/profile`** — `ProfileUpdateRequest` (partial of `profiles`, accepts `version` for optimistic concurrency) → `200 Profile` (server recomputes `bmi`, bumps `version`). Errors: `validation_error`; `conflict` (409, stale `version` → returns current server row in `details`).

**`PUT /v1/profile/health/allergies`** — `AllergiesPutRequest { allergies: { allergenCode?, freeText?, severity? }[] }` → `200 { allergies }`. Replacing the set tombstones removed rows (sync-aware). These feed the **HARD allergen exclusion** safety rule.

---

## 8. Module: Intake (`/v1/intake`)

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/v1/intake/session` | user | Get/resume current intake session |
| POST | `/v1/intake/session` | user | Start (or restart) intake |
| PATCH | `/v1/intake/session` | user | Save a step's answers (autosave/resume) |
| POST | `/v1/intake/session/complete` | user | Finalize → project into normalized tables |
| GET | `/v1/intake/schema` | user | Get conditional question schema (drives the wizard) |

**`GET /v1/intake/session`** → `200 IntakeSession { id, status, currentStep, answers, completedSteps, branchFlags, version }`. The `currentStep` maps to URL `?step=` ([`13`](./13-url-routing-and-navigation.md)); `answers` restores the wizard offline.

**`PATCH /v1/intake/session`** — `IntakeStepRequest { step: IntakeStepId, answers: Partial<IntakeAnswers>, version }` → `200 IntakeSession` (server merges, recomputes `branchFlags` e.g. red-flag/under-18/conservative). Idempotent per step. Errors: `validation_error`; `conflict` (stale version).

**`POST /v1/intake/session/complete`** — `Idempotency-Key` required → `200 { intakeSession, projected: { profile, conditions, medications, allergies, foodPreferences, lifestyle, homeSetup, goal } }`. Validates required steps complete; sets a `consents('health_data')` row. Errors: `unprocessable` (422, missing required steps, lists which in `details`).

**`GET /v1/intake/schema`** → `200 IntakeSchema` (steps, fields, conditional `followUps` joined from `health_conditions`). `ETag`-cacheable. Powers a fully data-driven wizard.

---

## 9. Module: Goals & Plans (`/v1/goals`, `/v1/plans`)

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/v1/goals` | user | List goals |
| POST | `/v1/goals` | user | Create goal (server sets `safePace`) |
| PATCH | `/v1/goals/:id` | user | Update goal/stage |
| GET | `/v1/plans` | user | List plans (`?type=diet|exercise&status=active`) |
| GET | `/v1/plans/:id` | user | Get plan with meals/workouts |
| GET | `/v1/plans/active` | user | Active diet + exercise plans (the daily-loop source) |
| POST | `/v1/plans/generate` | user | **Generate** plan (AI → safety → persist) |
| POST | `/v1/plans/:id/activate` | user | Activate a draft (archives prior active of same type) |
| POST | `/v1/plans/:id/regenerate` | user | Regenerate (stricter / new constraints) |
| GET | `/v1/plans/:id/doctor-summary` | user | Shareable safe summary (for red-flag users) |

**`POST /v1/plans/generate`** — `Idempotency-Key` required; strict per-user AI rate limit (premium gets more). This is the heart of the product.
```ts
// PlanGenerateRequest
{ goalId: string, type: 'diet'|'exercise', stage?: 'foundation'|'build'|'sustain', regenerateStricter?: boolean }
// 201 PlanGenerateResponse  (server: build prompt from profile/health → ai_requests → SAFETY LAYER → persist)
{ plan: Plan,
  meals?: PlanMeal[], workouts?: PlanWorkout[],
  safety: { evaluationId, outcome, conservativeMode, requiresDoctorConfirm, violations: Violation[], adjustments: Adjustment[] } }
```
- **AI never reaches the user unchecked.** Pipeline: assemble safe prompt → call OpenAI via server adapter (writes `ai_requests`) → run deterministic `safety_rules` → if violations: adjust, else regenerate stricter, else fall back to safe template; persist a `safety_evaluations` row **always**; plan starts `status='draft'`.
- Red-flag users → `conservativeMode=true`, `requiresDoctorConfirm=true`, and a `doctor-summary` becomes available.
- Errors: `safety_blocked` (422, plan could not be made safe → returns the violations + suggested next action); `provider_error` (502, OpenAI down → client may retry, offline-queued); `forbidden` (403, premium-gated stage); `rate_limited` (429).

**`GET /v1/plans/active`** → `200 { diet?: PlanWithMeals, exercise?: PlanWithWorkouts }`. Server-authoritative; mirrored read-only into Dexie for the offline daily loop.

**`GET /v1/plans/:id/doctor-summary`** → `200 { summary: { conditions, planHighlights, cautions, generatedAt }, shareToken? }`. Only when `requiresDoctorConfirm`. Writes `phi.export` audit.

---

## 10. Module: Libraries (`/v1/library`) — pull-only, ETag-cacheable, offline pre-pulled

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/v1/library/exercises` | user | List exercises (filter/sort/paginate) |
| GET | `/v1/library/exercises/:slug` | user | Exercise detail |
| GET | `/v1/library/foods` | user | List foods |
| GET | `/v1/library/foods/:slug` | user | Food detail |
| GET | `/v1/library/conditions` | user | Health conditions catalog (for intake) |
| GET | `/v1/library/allergens` | user | Allergens catalog |
| GET | `/v1/library/medications` | user | Medications catalog |

**`GET /v1/library/exercises`** — filters mirror URL conventions ([`13`](./13-url-routing-and-navigation.md) `?filter=&sort=`):
`?muscle=<code>(repeatable)&difficulty=beginner|intermediate|advanced&equipment=<code>(repeatable)&excludeCondition=<code>(repeatable)&q=<search>&sort=name|-difficulty&limit=&cursor=`
→ `200 { items: ExerciseLibraryItem[], page }`. `excludeCondition` applies contraindication filtering server-side (GIN index). `ETag` for offline diffing. Errors: `validation_error`.

**`GET /v1/library/foods`** — `?category=&tag=(repeatable)&excludeAllergen=<code>(repeatable)&costTier=&q=&sort=&limit=&cursor=` → `200 { items: FoodLibraryItem[], page }`.

All library responses embed `asset: { id, kind, status, storageUrl|null, altText }` (placeholder until generated — see [`15`](./15-ai-and-asset-pipeline.md)).

---

## 11. Module: Tracking (`/v1/track`) — also flows through sync (§13)

Direct REST endpoints exist for online clients and admin; **the app-frontend primarily writes via the offline outbox → `/v1/sync/push`** ([`14`](./14-offline-first-and-sync.md)). Both paths hit the same service layer.

| Method | Path | Role | Purpose |
|---|---|---|---|
| POST | `/v1/track/meals` | user | Log a meal |
| PATCH | `/v1/track/meals/:id` | user | Edit meal log |
| POST | `/v1/track/workouts` | user | Log a workout |
| PATCH | `/v1/track/workouts/:id` | user | Edit workout log |
| PUT | `/v1/track/checkins/:localDate` | user | Upsert daily check-in |
| PUT | `/v1/track/water/:localDate` | user | Upsert water log |
| GET | `/v1/track/day/:localDate` | user | Everything logged for a day |
| GET | `/v1/track/streaks` | user | Current streaks |
| GET | `/v1/track/reminders` | user | List reminders |
| PUT | `/v1/track/reminders` | user | Replace reminder set |

**`POST /v1/track/meals`** — `MealLogRequest { planMealId?, loggedAt, localDate, slot?, status, items?, calories?, notes? }` → `201 MealLog`. Idempotent via `Idempotency-Key` (or sync op id). Updates `streaks` server-side.

**`PUT /v1/track/checkins/:localDate`** — `CheckinUpsertRequest { weightKg?, measurements?, energy?, mood?, sleepHours?, notes?, version? }` → `200 Checkin` (one row per local date; 🔒 weight/measurements). LWW conflict policy on sync.

**`GET /v1/track/day/:localDate`** → `200 { meals: MealLog[], workouts: WorkoutLog[], checkin?: Checkin, water?: WaterLog }`.

---

## 12. Module: Progress (`/v1/progress`)

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/v1/progress/summary` | user | Headline metrics (streak, adherence, weight trend) |
| GET | `/v1/progress/series` | user | Time series for client charts |
| GET | `/v1/progress/snapshots` | user | Stored periodic snapshots |
| POST | `/v1/progress/stage/evaluate` | user | Ask "should I advance/ease a stage?" |
| POST | `/v1/progress/stage/accept` | user | Accept a stage advancement |

**`GET /v1/progress/series`** — `?metric=weight|adherence|energy|mood&from=<date>&to=<date>&bucket=day|week` → `200 { metric, bucket, points: { date, value }[] }`. **Real data, client-rendered (Recharts/visx) — never an AI asset** (locked decision 10). 🔒 (weight series).

**`POST /v1/progress/stage/evaluate`** → `200 { recommendation: 'advance'|'ease'|'hold', fromStage, toStage?, reason, rationale_en, rationale_bn }`. **`/accept`** → `StageAcceptRequest { goalId, toStage }` → `200 { goal, advancement }` (writes `stage_advancements`; typically triggers `/v1/plans/regenerate`).

---

## 13. Module: Sync (`/v1/sync`) — the offline-first backbone

Detailed engine, Dexie schema, triggers, conflict resolution in [`14`](./14-offline-first-and-sync.md). This section is the **wire contract**.

| Method | Path | Role | Purpose |
|---|---|---|---|
| POST | `/v1/sync/push` | user | Drain client outbox (idempotent ops) |
| GET | `/v1/sync/pull` | user | Pull server changes since cursor |

### 13.1 `POST /v1/sync/push`
```ts
// SyncPushRequest @ohonik/types
{
  deviceId: string,
  ops: SyncOp[]   // ordered; each applied transactionally, server-authoritative
}
// SyncOp
{
  opId: string,            // client uuid — idempotency unit (server dedups)
  entity: SyncEntity,      // 'meal_log'|'workout_log'|'checkin'|'water_log'|'streak'|'reminder'
                           // |'profile'|'food_preferences'|'lifestyle'|'home_setup'
                           // |'user_health_condition'|'user_medication'|'user_allergy'|'goal'|'intake_session'
  type: 'create'|'update'|'delete',
  entityId: string,        // client-assigned uuid (offline rows mint their own ids)
  payload: unknown,        // entity-shaped (validated by the entity's Zod schema)
  baseVersion?: number,    // for client-wins-unless-server-newer conflict checks
  clientUpdatedAt: string  // ISO; LWW tiebreaker
}
// 200 SyncPushResponse
{
  results: {
    opId: string,
    status: 'applied'|'duplicate'|'conflict'|'rejected',
    serverEntity?: unknown,        // authoritative row after apply (or on conflict)
    conflict?: { policy: 'lww'|'server_authoritative'|'client_wins_unless_newer', winner: 'client'|'server' },
    error?: { code: ErrorCode, message: string }
  }[],
  cursor: string                   // advance pull cursor to here
}
```
- Server-authoritative entities (`plan*`, `safety*`, `subscription*`) are **not** push-able — sending them returns `rejected` with `forbidden`. Conflicts never error the whole batch; each op reports independently. Errors (whole request): `validation_error` (400, malformed batch); `payload_too_large` (413, cap ops/size).

### 13.2 `GET /v1/sync/pull`
```
GET /v1/sync/pull?since=<cursor>&entities=<csv|omit=all>&limit=<default 500>
```
```ts
// 200 SyncPullResponse
{
  changes: {
    entity: SyncEntity | 'plan' | 'plan_meal' | 'plan_workout' | 'safety_evaluation' | 'subscription' | 'notification',
    type: 'upsert'|'delete',       // delete = tombstone (deleted_at set)
    entityId: string,
    payload?: unknown,             // present for upsert
    updatedAt: string,
    version?: number
  }[],
  cursor: string,                  // new cursor (pass next time)
  hasMore: boolean                 // true → loop pull until false
}
```
- Cursor = opaque encoding of `updated_at` watermark per entity (stored in `device_sync.pullCursor`). Pull-only catalogs use ETag, not the sync cursor. Conflict policy per entity is in §1 and enforced server-side.

---

## 14. Module: Assets (`/v1/assets`)

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/v1/assets/:id` | user | Asset metadata (kind, status, url|null, altText) |
| GET | `/v1/assets/:id/media` | user | Redirect/stream media (signed S3 URL) — only when `status='ready'` |

**`GET /v1/assets/:id`** → `200 Asset { id, kind, entityType, entityId, status, storageUrl?, width?, height?, altTextEn, altTextBn }`. While `placeholder`/`generating`, `storageUrl=null` → client renders the branded labelled placeholder. Admin generation endpoints live in §21. Full pipeline in [`15`](./15-ai-and-asset-pipeline.md).

**`GET /v1/assets/:id/media`** → `302` to a short-lived signed URL (Service Worker caches cache-first, LRU — [`14`](./14-offline-first-and-sync.md)). Errors: `not_found` (404, no asset); `conflict` (409, not yet ready).

---

## 15. Module: AI (`/v1/ai`) — server-side only, thin adapter

The client **never** calls OpenAI. These endpoints wrap the server-side provider adapter; OpenAI key is server-only ([`16`](./16-auth-security-and-privacy.md)). Most AI is invoked internally by `/v1/plans/generate`; the public surface is minimal.

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/v1/ai/requests/:id` | user | Status/provenance of an AI request (no raw output) |
| POST | `/v1/ai/doctor-summary` | user | Generate a doctor-shareable summary (safety-gated) |

**`GET /v1/ai/requests/:id`** → `200 { id, purpose, status, model, promptVersion, latencyMs, createdAt }`. **`rawOutput` is never returned** (🔒, server-only). Errors: `forbidden` (403, not owner), `not_found`.

**`POST /v1/ai/doctor-summary`** — `Idempotency-Key`; → `202 { aiRequestId, status:'pending' }` then poll `/requests/:id`, or `200` if cached. Output passes the safety layer before storage. Errors: `provider_error` (502), `rate_limited`.

---

## 16. Module: Safety (`/v1/safety`) — read-only for users; rules edited in admin

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/v1/safety/evaluations/:id` | user | Get a safety evaluation (own plan) |
| GET | `/v1/safety/evaluations?planId=` | user | Evaluations for a plan |

**`GET /v1/safety/evaluations/:id`** → `200 SafetyEvaluation { id, planId, passed, violations: Violation[], adjustments: Adjustment[], requiresDoctorConfirm, conservativeMode, outcome, createdAt }`. Users see *why* their plan is shaped as it is (trust-building). `safety_rules` CRUD is admin-only (§21). Errors: `forbidden`, `not_found`.

---

## 17. Module: Subscriptions (`/v1/subscriptions`)

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/v1/subscriptions/me` | user | Current subscription + entitlements |
| GET | `/v1/subscriptions/plans` | public | Available tiers/prices (BDT) |
| POST | `/v1/subscriptions/checkout` | user | Start a checkout (returns gateway redirect) |
| POST | `/v1/subscriptions/cancel` | user | Cancel auto-renew |

**`GET /v1/subscriptions/me`** → `200 { subscription: Subscription, entitlements: { tier, features: string[] } }`. Drives the paywall route `#/paywall` ([`13`](./13-url-routing-and-navigation.md)).

**`POST /v1/subscriptions/checkout`** — `Idempotency-Key` required → `CheckoutRequest { tier:'premium'|'premium_plus', period:'monthly'|'annual', provider:'bkash'|'nagad'|'card' }` → `200 { paymentId, redirectUrl, providerRef }`. Errors: `validation_error`, `provider_error` (502), `conflict` (409, already on tier).

---

## 18. Module: Payments (`/v1/payments`)

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/v1/payments` | user | Payment history (paginated) |
| GET | `/v1/payments/:id` | user | One payment |
| POST | `/v1/payments/webhooks/:provider` | public(signed) | Gateway webhook (bkash/nagad/card) |

**`POST /v1/payments/webhooks/:provider`** — public but **signature-verified** (provider HMAC; reject otherwise). Idempotent on `providerRef` (unique index → dup webhooks are no-ops). Updates `payments` + `subscriptions`, writes `payment.webhook` audit. → `200 { received:true }`. Errors: `unauthorized` (401, bad signature), `unprocessable` (422, unknown event).

**`GET /v1/payments`** → `200 { items: Payment[], page }`. Provider refs/secrets never exposed beyond `providerRef`.

---

## 19. Module: Notifications & Reminders (`/v1/notifications`)

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/v1/notifications` | user | List (`?unread=true`, paginated) |
| POST | `/v1/notifications/:id/read` | user | Mark read |
| POST | `/v1/notifications/read-all` | user | Mark all read |
| POST | `/v1/notifications/devices` | user | Register push device token |

Reminders are managed under `/v1/track/reminders` (§11). `POST /v1/notifications/devices` — `{ token, platform }` → `201 { id }` (FCM/APNs registration for Capacitor).

---

## 20. Module: Community & Coaching (`/v1/community`, `/v1/coaches`) — feature-flagged

Gated by `feature_flags('community')` / `('coach_sessions')`; `403 forbidden (code: feature_disabled)` when off.

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/v1/community/feed` | user | Paginated feed (`?communityId=`) |
| POST | `/v1/community/posts` | user | Create post |
| POST | `/v1/community/posts/:id/like` | user | Like/unlike |
| POST | `/v1/community/posts/:id/report` | user | Report post (moderation) |
| GET | `/v1/community/challenges` | user | List challenges |
| POST | `/v1/community/challenges/:id/join` | user | Join challenge |
| GET | `/v1/coaches` | user | List verified coaches |
| POST | `/v1/coaches/:id/sessions` | user | Request a coach session (premium_plus) |
| GET | `/v1/coaches/sessions/me` | user | My coach sessions |

**`POST /v1/coaches/:id/sessions`** → entitlement-gated (`premium_plus`); `CoachSessionRequest { scheduledAt?, note? }` → `201 CoachSession`. Errors: `forbidden` (403, tier), `conflict` (409, slot taken).

---

## 21. Module: Admin / Controller (`/v1/admin`) — role `admin`

Used by the static-export Next.js controller-frontend ([`10`](./10-architecture-and-repo.md)). Every write emits an `audit_log` row.

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/v1/admin/users` | admin | Search/list users (paginated, filtered) |
| GET | `/v1/admin/users/:id` | admin | User detail (🔒 PHI access audited) |
| POST | `/v1/admin/users/:id/suspend` | admin | Suspend/unsuspend |
| GET/POST/PATCH/DELETE | `/v1/admin/safety-rules` `/:id` | admin | CRUD `safety_rules` (the live rules engine) |
| POST | `/v1/admin/safety-rules/test` | admin | Dry-run rules against a sample plan |
| GET/POST/PATCH/DELETE | `/v1/admin/library/exercises` `/:id` | admin | Manage `exercise_library` |
| GET/POST/PATCH/DELETE | `/v1/admin/library/foods` `/:id` | admin | Manage `food_library` |
| GET/POST/PATCH/DELETE | `/v1/admin/catalogs/conditions` `/:code` | admin | Manage `health_conditions` |
| (same) | `/v1/admin/catalogs/medications` · `/allergens` | admin | Manage catalogs |
| GET/POST/PATCH | `/v1/admin/content` `/:id` | admin | Manage `app_content` (localized CMS) |
| POST | `/v1/admin/content/:id/publish` | admin | Publish content |
| GET/PATCH | `/v1/admin/feature-flags` `/:key` | admin | Toggle flags / rollout |
| POST | `/v1/admin/assets/generate` | admin | Enqueue asset generation (batch) |
| GET | `/v1/admin/assets/jobs` | admin | List `asset_generation_jobs` |
| GET | `/v1/admin/metrics` | admin | Ops dashboards (signups, retention, AI cost) |
| GET | `/v1/admin/audit` | admin | Query `audit_log` |

**`POST /v1/admin/safety-rules`** — `SafetyRuleRequest { code, conditionScope, ruleType, params, severity, active, priority }` → `201 SafetyRule`. **`/test`** — `{ rule, samplePlan }` → `200 { violations, adjustments }` (validate before going live; rules are the product's safety floor).

**`POST /v1/admin/assets/generate`** — `AssetGenerateRequest { entityType, entityIds?: string[], filter?, batchId? }` → `202 { batchId, queued: number }`. Reads the persisted `assets.prompt` JSON and enqueues `asset_generation_jobs` (OpenAI image/video via server adapter). See [`15`](./15-ai-and-asset-pipeline.md).

**`GET /v1/admin/users/:id`** — returns PHI; **always** writes a `phi.read` audit row with `targetUserId`. Errors: `forbidden` (403, non-admin).

---

## 22. Health & meta (`/v1`)

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/v1/health` | public | Liveness `{ ok:true }` |
| GET | `/v1/ready` | public | Readiness (db, storage, ai adapter) |
| GET | `/v1/meta` | public | App config: min versions, enabled public flags, locales, content-policy version |

---

## 23. Appendix — canonical Zod modules in `@ohonik/types`

| File | Exports (selected) |
|---|---|
| `enums.ts` | all `pgEnum` mirrors: `GoalType`, `PlanType`, `ConditionCode`, `Difficulty`, `SubTier`, `AssetKind`, `RuleType`, `SyncEntity`, `ErrorCode`, ... |
| `entities/*.ts` | `User`, `Session`, `Profile`, `Measurements`, `IntakeSession`, `IntakeAnswers`, `Goal`, `GoalTarget`, `Plan`, `PlanMeal`, `PlanWorkout`, `FoodItem`, `Macros`, `Movement`, `WorkoutBlock`, `ExerciseLibraryItem`, `FoodLibraryItem`, `Nutrition`, `AssetPrompt`, `Asset`, `AiRequest`, `SafetyRule`, `SafetyEvaluation`, `Violation`, `Adjustment`, `MealLog`, `WorkoutLog`, `Checkin`, `WaterLog`, `Streak`, `Reminder`, `Notification`, `Subscription`, `Payment`, community/coach types |
| `requests/*.ts` | `RegisterRequest`, `LoginRequest`, `AuthResponse`, `ProfileUpdateRequest`, `AllergiesPutRequest`, `IntakeStepRequest`, `PlanGenerateRequest`/`Response`, `MealLogRequest`, `CheckinUpsertRequest`, `CheckoutRequest`, `SafetyRuleRequest`, `AssetGenerateRequest`, ... |
| `sync.ts` | `SyncOp`, `SyncEntity`, `SyncPushRequest`/`Response`, `SyncPullResponse` |
| `api.ts` | `ErrorEnvelope`, `ErrorCode`, `Page`, `Paginated<T>`, header constants |

**Drift guard:** a `bun test` in [`18`](./18-testing-quality-and-devops.md) compares Drizzle column names/types against the Zod entity schemas and fails CI on mismatch. The contract here is binding for `server`, `app-frontend`, and `controller-frontend` alike.
