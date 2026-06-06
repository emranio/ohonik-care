# Stage 7 — Community, Challenges & Human Coaching

> **Purpose:** build the **optional, privacy-first** community + friendly challenges, and the **premium human-coach escalation** (the product's "path to a human") — feature-flagged, network-required (with sensible offline read-caching), and tied to the safety principle that we escalate to a human whenever something is beyond what an app should handle.
>
> **Reads with:** [`./11-data-model-and-api.md`](./11-data-model-and-api.md) · [`./16-auth-security-and-privacy.md`](./16-auth-security-and-privacy.md) · [`./12-design-system-and-ui.md`](./12-design-system-and-ui.md) · [`./13-url-routing-and-navigation.md`](./13-url-routing-and-navigation.md) · [`./17-i18n-and-localization.md`](./17-i18n-and-localization.md) · also [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md) · [`./15-ai-and-asset-pipeline.md`](./15-ai-and-asset-pipeline.md) · [`./18-testing-quality-and-devops.md`](./18-testing-quality-and-devops.md) · stages [`./stage-05-daily-loop-and-tracking.md`](./stage-05-daily-loop-and-tracking.md) · [`./stage-06-progress-adaptation-and-stages.md`](./stage-06-progress-adaptation-and-stages.md) · [`./stage-08-monetization-and-payments.md`](./stage-08-monetization-and-payments.md) · [`./stage-09-controller-admin.md`](./stage-09-controller-admin.md)

---

## 1. Objective & why it matters

Two journey threads converge here, and **both are optional by design** — the core product is whole without them.

1. **Quiet belonging without exposure.** Nusrat's Stage-6 moment: *"The private community shows other women doing the same thing quietly at home — she feels part of something without ever exposing herself"* (`user-journey.md`, Stage 6 / Part 5: *"a friendly community moment or optional challenge for those who want it"*). Community here is **opt-in, anonymity-respecting, women-respecting by default** — never a public feed that pressures or exposes. Friendly **challenges** turn the solo streak (Stage 5) into gentle, non-competitive shared momentum.

2. **The honest path to a human.** The journey's safety promise (`user-journey.md`, Part 7): *"whenever something is beyond what an app should handle, the product says so and points to a human (premium coach) or a doctor."* This stage builds that escalation concretely — **premium-plus** access to verified dietitians/trainers via `coaches` / `coach_sessions`, and the in-context "talk to a human" affordance wired into the safety surfaces from [`./stage-04`](./stage-04-ai-plans-and-safety-layer.md) and the conservative-mode banner ([`./12`](./12-design-system-and-ui.md) `SafetyBanner`).

**Why these are *one* stage:** both are social/human-trust surfaces, both are **mostly network-required**, both demand **strong privacy + consent + moderation**, and both are **feature-flagged** so launch is decoupled from the core habit loop. They share the `#/community` route, the controller moderation queue (Stage 9), and the `community`/`coach_sessions` flags.

**Personas:**

| Persona | What this stage gives them |
|---|---|
| **Nusrat** (privacy-sensitive woman, home workouts) | A **private, anonymous-by-default** community of people like her; opt-in only; never auto-joined; a quiet challenge she can leave anytime. |
| **Rakib** (budget student) | Friendly **challenges** + streak sharing for motivation; community is free-tier readable but coaching is gated (he stays free). |
| **Mr. Karim** (red-flag, doctor-aware) | The **"talk to a human"** escalation: when his plan is conservative, a clear, calm route to a verified dietitian (premium-plus) sitting *beside* the "confirm with your doctor" prompt — app coaching never replaces his doctor. |
| **Sadia** (red-flag history) | Same human-escalation path; reporting/blocking tools so community is safe; consent gates so nothing health-related is ever shared without explicit opt-in. |

---

## 2. Prerequisites / depends-on

| Needs | From | Why |
|---|---|---|
| Auth, sessions, RBAC (`user`/`coach`/`admin`), `requireRole`, Dexie-on-logout wipe | [`./stage-01-auth-and-profile.md`](./stage-01-auth-and-profile.md) · [`./16`](./16-auth-security-and-privacy.md) §5,§12 | `coach` role + `/coach/*` gating; community is authed-only |
| Subscriptions + entitlements (`free`/`premium`/`premium_plus`), `requirePremium` guard, paywall overlay | [`./stage-08-monetization-and-payments.md`](./stage-08-monetization-and-payments.md) · [`./13`](./13-url-routing-and-navigation.md) §8.1 | coach sessions are `premium_plus`-gated; community read is free, posting may be tier-tuned |
| Streaks, check-ins, progress snapshots | [`./stage-05-daily-loop-and-tracking.md`](./stage-05-daily-loop-and-tracking.md) · [`./stage-06-progress-adaptation-and-stages.md`](./stage-06-progress-adaptation-and-stages.md) | challenge progress + streak-sharing read from these |
| Safety layer + conservative-mode banner + doctor summary | [`./stage-04-ai-plans-and-safety-layer.md`](./stage-04-ai-plans-and-safety-layer.md) · [`./12`](./12-design-system-and-ui.md) `SafetyBanner` | the "escalate to a human" trigger lives here |
| Asset pipeline (`PlaceholderAsset`, prompt JSON, moderation of user uploads) | [`./stage-03-libraries-and-asset-pipeline.md`](./stage-03-libraries-and-asset-pipeline.md) · [`./15`](./15-ai-and-asset-pipeline.md) | `posts.assetId` images; user-uploaded media path |
| `feature_flags` infra + controller toggles | [`./stage-00-foundations.md`](./stage-00-foundations.md) · [`./16`](./16-auth-security-and-privacy.md) §7.1 | `community` / `coach_sessions` flags |
| Sync engine + Service Worker media cache | [`./14`](./14-offline-first-and-sync.md) | offline read-cache of feed/challenge snapshots |
| Controller shell + audit log | [`./stage-09-controller-admin.md`](./stage-09-controller-admin.md) · [`./16`](./16-auth-security-and-privacy.md) §9 | moderation queue consumes reports written here |

**Feeds forward:** Stage 9 ([`./stage-09-controller-admin.md`](./stage-09-controller-admin.md)) builds the **moderation console** (reports queue, hide/restore, ban) on top of the `posts.status` + report rows this stage writes; Stage 8 entitlements decide coach access.

---

## 3. Scope

### In scope

- **Communities & posts** — `communities` (private / goal-based / public), `posts` with text + optional moderated image; like/unlike; **report** (the moderation seam); soft-delete by author; **anonymity options** (display as a chosen alias, never the real `users.name`/phone); **women-respecting defaults** (women-only and private communities, opt-in only).
- **Challenges** — `challenges` + `challenge_participants`: join/leave, progress driven by existing tracking (streak days, workouts logged, check-ins), a **non-competitive leaderboard** (rank optional/anonymized), streak-sharing to the feed (opt-in).
- **Human coaching** — `coaches` (verified dietitians/trainers) directory; **request a coach session** (`premium_plus`-gated); coach session lifecycle (`requested→confirmed→done|cancelled`); a minimal **coach surface inside app-frontend** (`/coach/*`, `requireRole('coach',…)`) for coaches to see assigned clients' **explicitly shared** data and run sessions; the in-app **"talk to a human" escalation** entry points from safety surfaces.
- **Privacy & consent** — explicit opt-in to community (a new `community` consent), per-post anonymity, what (if anything) a coach may read is **scoped + audited** PHI access (a `coach_share` consent), report/block flows, network-required posture with offline read-cache.
- **i18n** — new `community` namespace; coach/challenge copy; `bn` scaffolded; report reasons localized.
- **Feature flags** — `community` and `coach_sessions` gate every endpoint and the route.

### Out of scope (explicitly deferred)

- **Real-time chat / DMs** between users or with coaches (this stage = request + scheduled session + async notes; live chat is a later stage).
- **Video calling** infra for coach sessions (we store a `meetingLink` reference; the call happens off-platform initially).
- **The moderation *console* UI** — built in [`./stage-09`](./stage-09-controller-admin.md); here we only emit reports + provide the admin moderation endpoints.
- **Automated content moderation (AI toxicity scan)** — designed as a hook (`posts.status='flagged'` + a `ModerationProvider` seam) but a `NoopModerationProvider` ships now; AI scan lands later, **no rework** (mirrors the OTP seam pattern in [`./16`](./16-auth-security-and-privacy.md) §11).
- **Coach payouts / marketplace economics** — coaches are Ohonik-employed/contracted in v1; payout accounting is out of scope.
- **Public web-indexable profiles** — there are none; everything is in-app, authed.

---

## 4. Deliverables

- [ ] `/v1/community/*` + `/v1/coaches/*` endpoints behind `feature_flags('community')` / `('coach_sessions')` ([`./11`](./11-data-model-and-api.md) §20), incl. report + admin moderation endpoints.
- [ ] `coach` role wired (`/coach/*` gated by `requireRole('coach','admin','superadmin')`, [`./16`](./16-auth-security-and-privacy.md) §5).
- [ ] Schema deltas (§7): `community_members`, `post_likes`, `post_reports`, anonymity/consent columns; minor additions to canonical `communities`/`posts`/`challenges`/`challenge_participants`/`coaches`/`coach_sessions`.
- [ ] `community` consent + `coach_share` consent types ([`./16`](./16-auth-security-and-privacy.md) §10.1) and the opt-in gate.
- [ ] `#/community` screen with `?tab=` (feed / challenges / coaches), `?modal=` (compose, report, join-challenge, coach-request, community-onboarding), `?panel=` (post detail, challenge detail, coach profile), `?sheet=` (post actions, anonymity picker) — all via [`./13`](./13-url-routing-and-navigation.md) conventions.
- [ ] Coach surface `#/coach` (coach-role only) — assigned clients, session queue, session notes.
- [ ] In-context **"Talk to a human"** affordance on `SafetyBanner` (conservative mode) and `#/profile` health summary, deep-linking to `#/community?tab=coaches`.
- [ ] `ModerationProvider` seam + `NoopModerationProvider`; report → `post_reports` → controller queue.
- [ ] Offline read-cache (Dexie mirror of feed/challenges snapshots) + offline/network-required states.
- [ ] `community` i18n namespace (en complete, bn scaffolded) + report-reason / coach-specialty localized labels.
- [ ] Analytics events (§13), privacy-safe (no PHI, no post bodies).
- [ ] Tests (§15): unit, component, integration (authZ, entitlement gate, report flow), e2e (opt-in → post → report; coach request gated), security (cross-user, anonymity leak, feature-flag-off).

---

## 5. Workstreams & granular task checklists

### 5.1 Server (Bun + Hono + Drizzle)

**Schema & migrations**
- [ ] drizzle-kit migration adding `community_members`, `post_likes`, `post_reports` and the column deltas in §7.
- [ ] Add `community` + `coach_share` to the `consent_type` enum ([`./16`](./16-auth-security-and-privacy.md) §10.1); migration.
- [ ] Add `feature_flags` seed rows `community` (default off) and `coach_sessions` (default off).
- [ ] Mirror all new tables/columns in `@ohonik/types` Zod entities; pass the drift-guard test ([`./11`](./11-data-model-and-api.md) §23, [`./18`](./18-testing-quality-and-devops.md)).

**Feature-flag + entitlement gating (middleware)**
- [ ] `requireFlag('community')` Hono middleware → `403 { code:'feature_disabled' }` when off (per [`./11`](./11-data-model-and-api.md) §20).
- [ ] `requireFlag('coach_sessions')` on all `/v1/coaches/*` write routes.
- [ ] `requireEntitlement('premium_plus')` (reads `subscriptions`/entitlements from [`./stage-08`](./stage-08-monetization-and-payments.md)) on `POST /v1/coaches/:id/sessions` → `403 { code:'forbidden' }` with a paywall hint payload.
- [ ] `requireRole('coach','admin','superadmin')` on `/v1/coach/*` (coach surface).

**Community service**
- [ ] `community.listFeed({ communityId?, cursor, limit })` — cursor pagination ([`./11`](./11-data-model-and-api.md) §5.4); only returns `status='visible'` posts from communities the user **is a member of** (or public ones); never leaks `userId`/`name` when a post is `anonymous` (return `authorAlias` only).
- [ ] `community.join(communityId)` / `leave` — writes `community_members`; **requires `community` consent** (reject `403 { code:'consent_required' }` if not granted); honors women-only `community.audience` (reject ineligible joins).
- [ ] `community.createPost({ communityId, body, assetId?, anonymous })` — validates membership; runs `moderation.screen(body)` (Noop now → `status='visible'`; later may set `flagged`); strips PHI markers per §6 privacy note; idempotent via `Idempotency-Key`/sync op id.
- [ ] `community.likeToggle(postId)` — upsert/delete `post_likes`, maintain `posts.likeCount` atomically (SQL `+1/-1`, never trust client count).
- [ ] `community.report({ postId, reason, detail? })` — insert `post_reports`; on threshold (configurable flag) auto-set `posts.status='flagged'`; **never reveal to the reporter whether others reported**; `audit_log` `community.report`.
- [ ] `community.deleteOwnPost(postId)` — author soft-delete (`deleted_at`); admins use moderation endpoints.

**Challenge service**
- [ ] `challenges.list({ active, cursor })` — public list of joinable challenges.
- [ ] `challenges.join(challengeId)` / `leave` — `challenge_participants` upsert (unique `(challengeId,userId)`); `community` consent required only if the challenge surfaces the user to others.
- [ ] `challenges.computeProgress(challengeId, userId)` — derive from existing `streaks`/`workout_logs`/`checkins` ([`./stage-05`](./stage-05-daily-loop-and-tracking.md)); store rollup in `challenge_participants.progress` (server-authoritative; recomputed on relevant sync push + nightly).
- [ ] `challenges.leaderboard(challengeId)` — **anonymized by default** (alias + rank only; opt-in to show alias); paginated; never exposes raw weight/PHI — only the challenge metric.

**Coaching service**
- [ ] `coaches.listVerified({ specialty?, cursor })` — only `verified=true && active=true`; returns localized bio (`pickLocalized`, [`./17`](./17-i18n-and-localization.md) §12).
- [ ] `coaches.requestSession(coachId, { scheduledAt?, note? })` — entitlement-gated; create `coach_sessions(status='requested')`; **`coach_share` consent required** so a coach may later read shared data; `409 conflict` if the slot is taken; notify coach.
- [ ] `coaches.mySessions()` — user's sessions.
- [ ] **Coach surface** (`/v1/coach/*`, role `coach`): `coach.assignedClients()`, `coach.sessionQueue()`, `coach.confirmSession/complete/cancel`, `coach.writeNote(sessionId, notes)` (🔒 stored in `coach_sessions.notes`), `coach.readClientShared(userId)` — **only data the client consented to share** (`coach_share` scope) and every read writes `phi.read` audit with `subjectId=client`, `actorRole='coach'` ([`./16`](./16-auth-security-and-privacy.md) §9).

**Escalation seam**
- [ ] `POST /v1/coaches/escalation` (or reuse `requestSession` with `reason:'safety_escalation'`) — invoked from the safety banner; pre-fills the request with the user's safety context **reference** (the `safety_evaluation_id`, never raw PHI) so a coach has context; gated by `coach_sessions` flag; if user is not `premium_plus`, returns a paywall hint (the affordance still shows, the upsell handles the gate).

**Moderation seam (designed, Noop now)**
- [ ] `ModerationProvider` interface: `screen(text): Promise<{ action: 'allow'|'flag'|'block'; reasons?: string[] }>`; `NoopModerationProvider` returns `{ action:'allow' }`.
- [ ] Wire `moderation.screen` into `createPost`; provider selected by `MODERATION_PROVIDER` env + a `feature_flags('ai_moderation')` gate (off now) — enabling later is config-only.

**Privacy / audit**
- [ ] All community/coach reads scoped to `auth.userId` (or coach RBAC grant); never trust client-supplied `userId` ([`./16`](./16-auth-security-and-privacy.md) §3,§12).
- [ ] `audit_log` rows for `community.report`, coach `phi.read` (client data), `coach_share`/`community` consent grant/revoke, admin moderation actions (Stage 9).
- [ ] Add audit actions `community.report`, `community.moderate`, `coach.session.request`, `coach.phi.read` to the `audit_action` set ([`./11`](./11-data-model-and-api.md) §2.4).
- [ ] Rate-limit buckets: `POST /v1/community/posts` (per-user, e.g. 10/min), `…/report` (per-user, 20/hour), `…/like` (per-user, 60/min), `POST /v1/coaches/:id/sessions` (per-user, 5/hour) — `feature_flags`-tunable ([`./16`](./16-auth-security-and-privacy.md) §7.1).

### 5.2 app-frontend (React 19 + Vite, offline-first webview)

**Route + shell**
- [ ] `#/community` screen chunk (`community` lazy chunk, already declared in [`./13`](./13-url-routing-and-navigation.md) §2) guarded `requireAuth` + `requireFlag('community')` (resolver renders a "coming soon"/disabled state if flag off, never a broken route).
- [ ] `?tab=` REPLACE: `feed` (default) · `challenges` · `coaches`. Active tab from URL, not state ([`./13`](./13-url-routing-and-navigation.md) §5).
- [ ] First-visit **community onboarding** as `?modal=community-onboarding` (PUSH): explains privacy, anonymity, women-respecting defaults; the **opt-in consent** lives here (writes `community` consent). User cannot post until opted in; reading public content may be allowed pre-opt-in (flag-tunable).

**Feed (`?tab=feed`)**
- [ ] `CommunityFeed` (composite, app-level) using `Card`/`Avatar`/`Chip`/`EmptyState`/`Skeleton` ([`./12`](./12-design-system-and-ui.md) §11); infinite scroll (cursor), virtualize >50 rows.
- [ ] `PostCard` composite: author alias/avatar (or "Anonymous" + neutral avatar when `anonymous`), body, optional `PlaceholderAsset`/image, like button (optimistic), `⋯` opens `?sheet=post-actions` (report / hide / delete-own).
- [ ] **Compose** `?modal=compose` (PUSH): `Textarea`, optional image picker, **anonymity `Switch`** (default ON for women-only/private communities), community selector; submit posts via online API (network-required) with a clear offline state.
- [ ] **Report** `?modal=report&id=<postId>` (PUSH): `RadioGroup` of localized reasons (`spam`, `harassment`, `unsafe_advice`, `nudity`, `self_harm`, `other`) + optional detail; success toast is **neutral** ("Thanks, we'll review") — never confirms outcome.
- [ ] **Streak-share** entry from `#/today`/`#/progress` (Stage 5/6): "Share to community" → `?modal=compose&prefill=streak` (opt-in, anonymized option preselected).

**Challenges (`?tab=challenges`)**
- [ ] `ChallengeList` → join/leave; `?panel=challenge&id=<id>` (PUSH) challenge detail with rules, dates (`fmt.date`), **anonymized leaderboard**, my progress `ProgressRing`.
- [ ] `?modal=join-challenge&id=<id>` (PUSH) confirm + consent reminder.
- [ ] Progress reads from local streak/log mirror where possible (Stage 5 Dexie) for instant display; authoritative rollup from server on pull.

**Coaches (`?tab=coaches`)**
- [ ] `CoachDirectory` → cards (specialty `Badge`, verified `Badge`, localized bio); `?panel=coach&id=<id>` (PUSH) coach profile.
- [ ] `?modal=coach-request&id=<id>` (PUSH): scheduling `Input`/`Select`, note `Textarea`, **`coach_share` consent** explainer + `Switch`; **entitlement gate** — non-`premium_plus` taps surface `?modal=paywall&plan=premium_plus` ([`./13`](./13-url-routing-and-navigation.md) §7.4) instead of submitting.
- [ ] "My sessions" list (`?tab=coaches` sub-section or `?panel=my-sessions`): status chips, scheduled time.

**Escalation affordance (the "path to a human")**
- [ ] Add a **"Talk to a human"** action to `SafetyBanner` `conservative` variant ([`./12`](./12-design-system-and-ui.md) §11.4) and `#/profile` health summary; deep-links to `#/community?tab=coaches&from=safety` (preserves context); copy is calm and sits *beside* the existing "confirm with your doctor" prompt — **app coaching ≠ medical care**.
- [ ] When `coach_sessions` flag is off or user not eligible, the affordance still renders but routes to an explainer/paywall (never a dead end — `EmptyState`/`ErrorState` tone, [`./12`](./12-design-system-and-ui.md)).

**Coach surface `#/coach` (coach role only)**
- [ ] Guard `requireRole('coach')` (client guard + server enforces); top-level entry only visible to coaches.
- [ ] Assigned-clients list; session queue (`requested`/`confirmed`); `?panel=session&id=<id>` with **only shared** client data + a notes `Textarea` (writes 🔒 `coach_sessions.notes`, audited server-side).

**Offline behavior**
- [ ] Dexie mirror tables `community_feed_cache`, `challenges_cache`, `coach_directory_cache` (read-instant, last-pulled snapshot); writes (post/like/report/join/request) are **network-required** → queued with a clear "needs connection" state, NOT silently outboxed as durable domain writes (these are not LWW user-owned logs). See §10.
- [ ] Offline state components for each tab (`ErrorState` offline variant): "You're offline — showing the latest we saved. Posting needs a connection."

**i18n + a11y**
- [ ] Use `useTranslation('community')`; no literals; report reasons + specialties via keys/`pickLocalized` ([`./17`](./17-i18n-and-localization.md)).
- [ ] All overlays focus-trapped, `Esc`/scrim/swipe close via `useUrlState` `close()`; report/compose forms keyboard-operable; verify bn wrapping.

### 5.3 controller-frontend (admin)

> Full moderation console is [`./stage-09`](./stage-09-controller-admin.md). This stage delivers the **endpoints + a thin reports panel** so moderation is operable from day one of community launch.

- [ ] **Reports queue** view (reads `GET /v1/admin/community/reports`): open reports grouped by post, reason counts, reporter count (not identities), quick actions **hide / restore / delete** post and **warn / suspend** author (reuses `POST /v1/admin/users/:id/suspend`, [`./11`](./11-data-model-and-api.md) §21).
- [ ] **Communities admin**: create/edit `communities` (slug, name_en/bn, kind, audience, active), feature-flag a community.
- [ ] **Challenges admin**: create/edit `challenges` (title_en/bn, goalType, dates, rules JSON), activate/deactivate.
- [ ] **Coaches admin**: create coach (link a `users` row, set `role='coach'`), set specialty/bio_en/bn, **verify** toggle, activate.
- [ ] **Feature-flag toggles** for `community`, `coach_sessions`, `ai_moderation` (reuse `/v1/admin/feature-flags`).
- [ ] Every write emits `audit_log` (`community.moderate`, `admin.user.suspend`, etc.) — [`./16`](./16-auth-security-and-privacy.md) §9.
- [ ] Uses standard controller query-param filters + REPLACE ([`./13`](./13-url-routing-and-navigation.md) §13); `controller` i18n namespace.

### 5.4 Shared packages

- [ ] `@ohonik/types`: entities `Community`, `CommunityMember`, `Post`, `PostLike`, `PostReport`, `Challenge`, `ChallengeParticipant`, `ChallengeProgress`, `Coach`, `CoachSession`; enums `CommunityKind`, `CommunityAudience`, `PostStatus`, `ReportReason`, `CoachSpecialty`, `CoachSessionStatus`; requests `CreatePostRequest`, `ReportRequest`, `JoinChallengeRequest`, `CoachSessionRequest`, `CoachNoteRequest`, `ModerationActionRequest`.
- [ ] `@ohonik/api-client`: typed methods for every endpoint in §8; entitlement/feature-flag `403` mapped to a typed `FeatureDisabledError`/`EntitlementError` so the UI can route to paywall/coming-soon cleanly.
- [ ] `@ohonik/i18n`: `community` namespace `en/community.json` (complete) + `bn/community.json` (`__UNTRANSLATED__` scaffold); register in `namespaces.ts` + route loader warm.
- [ ] `@ohonik/design-system`: no new primitives required (reuse `Card`, `Avatar`, `Chip`, `Badge`, `Switch`, `RadioGroup`, `Tabs`, `Modal`, `BottomSheet`, `Drawer`, `ProgressRing`, `EmptyState`, `ErrorState`, `SafetyBanner`, `PlaceholderAsset`). If a `LeaderboardRow` / `PostCard` is wanted, they are **app-level composites** ([`./12`](./12-design-system-and-ui.md) §11.6), not design-system additions.

---

## 6. Data model additions / changes

Canonical community/coaching tables already exist in [`./11-data-model-and-api.md`](./11-data-model-and-api.md) §4.8 (`communities`, `posts`, `challenges`, `challenge_participants`, `coaches`, `coach_sessions`). This stage adds **three join/moderation tables** and a few **columns**, keeping all canonical names verbatim. All are **server-authoritative** (not user-owned LWW); offline = read-cache only (§10).

### 6.1 New tables

```ts
// server/src/db/schema/community.ts  (Drizzle / PostgreSQL)

export const communityRole = pgEnum('community_role', ['member','moderator']);

// Membership (opt-in) — gates feed visibility + posting.
export const community_members = pgTable('community_members', {
  id:          uuid('id').primaryKey().defaultRandom(),
  communityId: uuid('community_id').notNull().references(() => communities.id, { onDelete: 'cascade' }),
  userId:      uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  role:        communityRole('role').notNull().default('member'),
  alias:       varchar('alias', { length: 40 }),     // anonymity display name (NEVER users.name)
  mutedUntil:  timestamp('muted_until', { withTimezone: true }),
  joinedAt:    timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt:   timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:   timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt:   timestamp('deleted_at', { withTimezone: true }),  // leave = soft-delete
}, (t) => ({ uq: uniqueIndex('comm_member_uq').on(t.communityId, t.userId).where(sql`${t.deletedAt} is null`) }));

export const post_likes = pgTable('post_likes', {
  id:        uuid('id').primaryKey().defaultRandom(),
  postId:    uuid('post_id').notNull().references(() => posts.id, { onDelete: 'cascade' }),
  userId:    uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ uq: uniqueIndex('post_like_uq').on(t.postId, t.userId) }));  // toggle = insert/delete; likeCount maintained on posts

export const reportReason = pgEnum('report_reason', ['spam','harassment','unsafe_advice','nudity','self_harm','misinformation','other']);
export const reportStatus = pgEnum('report_status', ['open','reviewing','actioned','dismissed']);

export const post_reports = pgTable('post_reports', {
  id:          uuid('id').primaryKey().defaultRandom(),
  postId:      uuid('post_id').notNull().references(() => posts.id, { onDelete: 'cascade' }),
  reporterId:  uuid('reporter_id').notNull().references(() => users.id, { onDelete: 'set null' }),
  reason:      reportReason('reason').notNull(),
  detail:      text('detail'),                       // user free-text; treated as user content (no PHI expected)
  status:      reportStatus('status').notNull().default('open'),
  resolvedBy:  uuid('resolved_by').references(() => users.id, { onDelete: 'set null' }), // admin
  resolvedAt:  timestamp('resolved_at', { withTimezone: true }),
  createdAt:   timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:   timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  postIdx:   index('post_reports_post_idx').on(t.postId, t.status),
  reporterUq: uniqueIndex('post_reports_one_per_user_uq').on(t.postId, t.reporterId), // one report per user per post
}));
```

### 6.2 Column additions to canonical tables ([`./11`](./11-data-model-and-api.md) §4.8)

| Table | Add column | Type / default | Why |
|---|---|---|---|
| `communities` | `audience` | `pgEnum community_audience ['all','women','goal']` not null default `'all'` | women-respecting defaults; gate joins |
| `communities` | `descriptionEn` / `descriptionBn` | `text` | localized blurb ([`./17`](./17-i18n-and-localization.md) §12) |
| `communities` | `flagKey` | `varchar(80)` nullable | optionally feature-flag a single community |
| `posts` | `anonymous` | `boolean` not null default `false` | per-post anonymity (default ON for women/private communities) |
| `posts` | `kind` | `varchar(20)` default `'text'` | `'text'|'streak_share'|'milestone'` |
| `posts` | `reportCount` | `integer` not null default `0` | threshold → auto-`flagged` |
| `challenges` | `metric` | `varchar(20)` | `'streak_days'|'workouts'|'checkins'` — what progress measures |
| `challenges` | `visibility` | `varchar(20)` default `'anonymized'` | `'anonymized'|'aliased'|'private'` leaderboard mode |
| `challenge_participants` | `alias` | `varchar(40)` nullable | leaderboard display name (never real name) |
| `coaches` | `verifiedAt` / `verifiedBy` | `timestamptz` / `uuid` | who/when verified (trust) |
| `coach_sessions` | `kind` | `varchar(20)` default `'general'` | `'general'|'safety_escalation'` (from the safety banner) |
| `coach_sessions` | `safetyEvaluationId` | `uuid` ref `safety_evaluations(id)` nullable | escalation context **reference** (not raw PHI) |
| `coach_sessions` | `meetingLink` | `text` nullable | off-platform call link (no calling infra yet) |
| `coach_sessions` | `notes` | already 🔒 in §4.8 | coach notes — encrypted-at-rest candidate ([`./16`](./16-auth-security-and-privacy.md) §8.2) |

### 6.3 Consent additions ([`./16`](./16-auth-security-and-privacy.md) §10.1)

Add to `consent_type`: **`community`** (opt-in to participate / be visible) and **`coach_share`** (allow an assigned coach to read explicitly shared profile/plan/tracking data). Both default off, independently revocable; revoking `coach_share` immediately stops coach reads (enforced in `coach.readClientShared`).

### 6.4 Sync class

All Stage-7 tables are **server-authoritative** ([`./11`](./11-data-model-and-api.md) §1 sync table). They are **not** added to the `SyncEntity` outbox set — community/coach writes go through their REST endpoints (network-required), and reads are cached client-side as plain query snapshots (see §10). This deliberately keeps PHI-adjacent social data off the durable outbox.

---

## 7. API endpoints (added / wired)

All under `/v1`, JSON, error envelope + headers per [`./11`](./11-data-model-and-api.md) §5. **Gating:** every route below requires `requireAuth` (role `user` unless noted) **and** the relevant `feature_flags` check → `403 { code:'feature_disabled' }` when off. Writes that create content take `Idempotency-Key`.

### 7.1 Community (`/v1/community`) — flag `community`

| Method | Path | Role | Req → Res | Notes |
|---|---|---|---|---|
| GET | `/v1/community/communities` | user | → `{ items: Community[], page }` | joinable + joined; `audience` filtered to eligibility |
| POST | `/v1/community/communities/:id/join` | user | `{}` → `201 CommunityMember` | **requires `community` consent**; `403 consent_required` else; `403 forbidden` if women-only & ineligible |
| POST | `/v1/community/communities/:id/leave` | user | `{}` → `204` | soft-delete membership |
| GET | `/v1/community/feed` | user | `?communityId=&cursor=&limit=` → `{ items: FeedPost[], page }` | only member/public communities; `FeedPost` hides author identity when `anonymous` (returns `authorAlias` only) |
| POST | `/v1/community/posts` | user | `CreatePostRequest` → `201 Post` | member-only; `moderation.screen` runs; `Idempotency-Key` |
| DELETE | `/v1/community/posts/:id` | user | → `204` | author soft-delete only |
| POST | `/v1/community/posts/:id/like` | user | `{}` → `200 { liked, likeCount }` | toggle; server-maintained count |
| POST | `/v1/community/posts/:id/report` | user | `ReportRequest` → `202 { received:true }` | neutral response; one per user; `audit_log community.report` |

```ts
// @ohonik/types
CreatePostRequest = { communityId: string, body: string /* 1..2000 */, assetId?: string, anonymous?: boolean, kind?: 'text'|'streak_share'|'milestone' }
ReportRequest     = { reason: ReportReason, detail?: string /* <=500 */ }
FeedPost = { id, communityId, kind, body, asset?: Asset, likeCount, likedByMe: boolean,
             author: { alias: string, avatarSeed?: string } /* identity withheld; never userId/name when anonymous */,
             createdAt }
```
Errors: `validation_error`; `forbidden` (403, not a member / ineligible / feature off); `consent_required` (403); `rate_limited` (429); `not_found`.

### 7.2 Challenges (`/v1/community/challenges`) — flag `community`

| Method | Path | Role | Req → Res | Notes |
|---|---|---|---|---|
| GET | `/v1/community/challenges` | user | `?active=true&cursor=` → `{ items: Challenge[], page }` | localized title/desc |
| GET | `/v1/community/challenges/:id` | user | → `Challenge & { myProgress?, leaderboard }` | leaderboard per `visibility` (anonymized default) |
| POST | `/v1/community/challenges/:id/join` | user | `{}` → `201 ChallengeParticipant` | unique per user; consent if surfaced |
| POST | `/v1/community/challenges/:id/leave` | user | `{}` → `204` | |
| GET | `/v1/community/challenges/:id/leaderboard` | user | `?cursor=` → `{ items: { alias, rank, value }[], page, myRank? }` | **no PHI** — only the challenge metric value |

Progress is **server-computed** from `streaks`/`workout_logs`/`checkins` ([`./stage-05`](./stage-05-daily-loop-and-tracking.md)); clients never post challenge progress.

### 7.3 Coaching (`/v1/coaches`) — flag `coach_sessions`

| Method | Path | Role | Req → Res | Notes |
|---|---|---|---|---|
| GET | `/v1/coaches` | user | `?specialty=&cursor=` → `{ items: Coach[], page }` | `verified && active` only; localized bio |
| GET | `/v1/coaches/:id` | user | → `Coach` | profile |
| POST | `/v1/coaches/:id/sessions` | user | `CoachSessionRequest` → `201 CoachSession` | **`premium_plus`-gated**; **`coach_share` consent required**; `409` slot taken |
| GET | `/v1/coaches/sessions/me` | user | `?status=&cursor=` → `{ items: CoachSession[], page }` | my sessions |
| POST | `/v1/coaches/sessions/:id/cancel` | user | `{}` → `200 CoachSession` | user cancels own |
| POST | `/v1/coaches/escalation` | user | `{ safetyEvaluationId?, note? }` → `201 CoachSession \| 200 { paywall:'premium_plus' }` | from `SafetyBanner`; `kind='safety_escalation'`; non-eligible → paywall hint |

```ts
CoachSessionRequest = { scheduledAt?: string /* ISO */, note?: string /* <=1000 */, kind?: 'general'|'safety_escalation', safetyEvaluationId?: string }
```
Errors: `forbidden` (403, tier/feature/consent), `conflict` (409, slot), `not_found`, `rate_limited`.

### 7.4 Coach surface (`/v1/coach`) — role `coach`

| Method | Path | Role | Req → Res | Notes |
|---|---|---|---|---|
| GET | `/v1/coach/clients` | coach | → `{ items: AssignedClient[] }` | clients with an active session assigned to this coach |
| GET | `/v1/coach/sessions` | coach | `?status=&cursor=` → `{ items: CoachSession[], page }` | this coach's queue |
| POST | `/v1/coach/sessions/:id/confirm` | coach | `{ scheduledAt, meetingLink? }` → `200 CoachSession` | |
| POST | `/v1/coach/sessions/:id/complete` | coach | `CoachNoteRequest` → `200 CoachSession` | writes 🔒 `notes` |
| GET | `/v1/coach/clients/:userId/shared` | coach | → `{ profileSummary?, planHighlights?, recentAdherence? }` | **only `coach_share`-consented fields**; every call writes `phi.read` audit (`actorRole='coach'`, `subjectId=userId`) |

```ts
CoachNoteRequest = { notes: string /* <=4000, 🔒 */, outcome?: 'followup'|'referred_to_doctor'|'resolved' }
```
`readClientShared` returns `403 forbidden` (or empty) if the client has **not** granted `coach_share`, and is hard-scoped to clients with a real session relationship (no coach can read an arbitrary user).

### 7.5 Admin moderation (`/v1/admin/community`) — role `admin` (console in [`./stage-09`](./stage-09-controller-admin.md))

| Method | Path | Role | Req → Res | Notes |
|---|---|---|---|---|
| GET | `/v1/admin/community/reports` | admin | `?status=open&cursor=` → `{ items: ReportGroup[], page }` | grouped by post; counts only, not reporter identities |
| POST | `/v1/admin/community/posts/:id/moderate` | admin | `ModerationActionRequest` → `200 Post` | `action: 'hide'|'restore'|'delete'`; sets `posts.status`; `audit_log community.moderate` |
| POST | `/v1/admin/community/reports/:id/resolve` | admin | `{ resolution: 'actioned'|'dismissed' }` → `200 PostReport` | |
| GET/POST/PATCH | `/v1/admin/community/communities` `/:id` | admin | CRUD `communities` | audience/flag/localized fields |
| GET/POST/PATCH | `/v1/admin/community/challenges` `/:id` | admin | CRUD `challenges` | |
| GET/POST/PATCH | `/v1/admin/coaches` `/:id` | admin | CRUD `coaches` (+ verify) | sets `users.role='coach'` |

---

## 8. URL routes & UI states added

Per the canonical hash + query conventions ([`./13`](./13-url-routing-and-navigation.md) §2,§3). `#/community` is already in the route map ([`./13`](./13-url-routing-and-navigation.md) §2); `#/coach` is **new** (added here, coach-role only).

| URL | UI | History |
|---|---|---|
| `#/community` | Community screen (default `?tab=feed`) | — |
| `#/community?tab=feed` / `?tab=challenges` / `?tab=coaches` | Tabs | **REPLACE** |
| `#/community?modal=community-onboarding` | First-visit privacy/consent opt-in | **PUSH** |
| `#/community?modal=compose` (+ `&prefill=streak`) | Compose post | **PUSH** |
| `#/community?modal=report&id=<postId>` | Report a post | **PUSH** |
| `#/community?modal=join-challenge&id=<challengeId>` | Join confirm | **PUSH** |
| `#/community?modal=coach-request&id=<coachId>` | Request a coach session | **PUSH** |
| `#/community?sheet=post-actions&id=<postId>` | Post `⋯` actions (report/hide/delete) | **PUSH** |
| `#/community?sheet=anonymity` | Anonymity / alias picker (within compose) | **PUSH** |
| `#/community?panel=post&id=<postId>` | Post detail (tablet two-pane) | **PUSH** |
| `#/community?panel=challenge&id=<challengeId>` | Challenge detail + leaderboard | **PUSH** |
| `#/community?panel=coach&id=<coachId>` | Coach profile | **PUSH** |
| `#/community?tab=coaches&from=safety` | Coaches tab entered from the safety banner | REPLACE (tab) + `from` preserved |
| `#/coach` | Coach surface (role `coach`) | — |
| `#/coach?tab=clients` / `?tab=sessions` | Coach tabs | **REPLACE** |
| `#/coach?panel=session&id=<sessionId>` | Session detail + shared client data + notes | **PUSH** |

Rules honored: tabs/filters **REPLACE**; modals/sheets/panels **PUSH** so the Capacitor hardware Back closes them one layer at a time ([`./13`](./13-url-routing-and-navigation.md) §4). Entitlement-gated taps (coach request when not `premium_plus`) route to `?modal=paywall&plan=premium_plus` ([`./13`](./13-url-routing-and-navigation.md) §7.4) — the gate is a PUSHed overlay, Back returns to the directory. Locale is **never** in the URL ([`./17`](./17-i18n-and-localization.md) §11).

---

## 9. Offline behavior

Community + coaching are **network-required for writes** by design (social/PHI-adjacent, server-authoritative). The route always **resolves** and shows cached reads + a clear offline state — it never fails the route or the app ([`./13`](./13-url-routing-and-navigation.md) §9.3).

| Surface | Offline behavior |
|---|---|
| Feed read | Render last-pulled snapshot from Dexie `community_feed_cache` (cache-first); banner "showing saved — posting needs a connection". |
| Challenges read | Last-pulled `challenges_cache` + my locally-known progress (from Stage-5 streak/log mirror) for instant display; authoritative leaderboard on reconnect. |
| Coach directory | Last-pulled `coach_directory_cache` (rarely changes); request action disabled offline with explainer. |
| Post / like / report / join / coach-request | **Disabled offline** with a friendly `ErrorState` ("You're offline — we'll be ready when you're back"). These are **not** durable outbox writes (they are not LWW user-owned logs); a single optimistic action is allowed only if it can be confirmed before navigating away, otherwise it's gated. |
| Media in posts | Service-Worker cache-first, LRU ([`./14`](./14-offline-first-and-sync.md)); `PlaceholderAsset` while not cached. |
| Coach `notes` / shared client reads | Online-only (PHI; never cached on the coach's device beyond the session view; wiped on logout, [`./16`](./16-auth-security-and-privacy.md) §12). |

**Sync touchpoints:** none added to the durable outbox ([`./11`](./11-data-model-and-api.md) §13 `SyncEntity` is unchanged). Caches are refreshed via @tanstack/react-query on focus/reconnect; challenge progress recompute is triggered server-side on the relevant Stage-5 `/v1/sync/push` (a meal/workout/checkin write) + nightly.

---

## 10. AI / asset involvement

Per [`./15-ai-and-asset-pipeline.md`](./15-ai-and-asset-pipeline.md) and locked decision 10:

- **No AI-generated illustrative assets are introduced by this stage.** Community avatars use a deterministic generated seed (initials/identicon), not AI imagery.
- **User-uploaded post images** (`posts.assetId`) flow through the existing `assets` table but with `entity_type='post'`, `kind='image'`, uploaded to S3/R2 via the asset pipeline; they are **not** AI-generated and **not** placeholder-prompted (real user media). They are subject to the `ModerationProvider` seam.
- **`ModerationProvider`** is the only AI hook: a future image/text toxicity scan plugs in here (config-only), mirroring the swappable-provider pattern. Ships as `NoopModerationProvider` now (`action:'allow'`).
- **Challenge progress charts** and **leaderboard** are **client-rendered from real data** (Recharts/visx), never AI assets (locked decision 10).
- The coach **doctor-summary** reuses the existing safety-gated `GET /v1/plans/:id/doctor-summary` / `POST /v1/ai/doctor-summary` ([`./11`](./11-data-model-and-api.md) §9,§15) — no new AI surface; a coach session may reference it.

---

## 11. i18n keys / namespaces

New namespace **`community`** ([`./17`](./17-i18n-and-localization.md) §4): register in `namespaces.ts`, warm in the `#/community` route loader, `en/community.json` complete, `bn/community.json` scaffolded (`__UNTRANSLATED__`). Report reasons + coach specialties also exist as **codes localized client-side** ([`./17`](./17-i18n-and-localization.md) §12.1); coach bios are **server-localized** (`bio_en`/`bio_bn`, `pickLocalized`).

```jsonc
// en/community.json (excerpt — keys role-suffixed per ./17 §5)
{
  "tab": { "feed": "Community", "challenges": "Challenges", "coaches": "Coaches" },
  "onboarding": {
    "title": "A quiet place, on your terms",
    "body": "Join only if you want to. You can be anonymous, leave anytime, and your health details are never shared.",
    "consent": "I'd like to join the community",
    "cta": "Maybe later"
  },
  "feed": {
    "empty": { "title": "Nothing here yet", "body": "Be the first to share a quiet win." },
    "anonymous": "Anonymous",
    "offline": "You're offline — showing what we saved. Posting needs a connection."
  },
  "compose": {
    "title": "Share something",
    "placeholder": "A small win, a question, some encouragement…",
    "anonymous": "Post anonymously",
    "cta": "Share"
  },
  "post": { "like": "Like", "report": "Report", "delete": "Delete", "delete_confirm": "Delete this post?" },
  "report": {
    "title": "Report this post",
    "help": "Thanks for helping keep this space safe.",
    "reason": {
      "spam": "Spam", "harassment": "Harassment", "unsafe_advice": "Unsafe advice",
      "nudity": "Nudity", "self_harm": "Self-harm", "misinformation": "Misinformation", "other": "Something else"
    },
    "done": "Thanks — we'll review this."
  },
  "challenge": {
    "join": "Join challenge", "leave": "Leave",
    "leaderboard": { "title": "How everyone's doing", "you": "You", "anonymized": "Names are hidden by default." },
    "metric": { "streak_days": "{count, plural, one {# day} other {# days}}", "workouts": "{count, plural, one {# workout} other {# workouts}}" }
  },
  "coach": {
    "title": "Talk to a human",
    "subtitle": "Sometimes a real person helps. Our coaches are verified dietitians and trainers.",
    "specialty": { "dietitian": "Dietitian", "trainer": "Trainer" },
    "verified": "Verified",
    "request": { "title": "Request a session", "note_label": "Anything you'd like them to know?", "share_consent": "Allow this coach to see what I share", "cta": "Request" },
    "gate": { "title": "Coaching is part of Premium Plus", "body": "Get a verified human coach beside your plan.", "cta": "See Premium Plus" },
    "safety_entry": "This plan is careful by design. If you'd like, you can talk to a verified human coach — alongside your doctor, never instead of them.",
    "session": { "status": { "requested": "Requested", "confirmed": "Confirmed", "done": "Done", "cancelled": "Cancelled" } }
  }
}
```

Hard rules honored ([`./17`](./17-i18n-and-localization.md) §14): no literals, `fmt`/ICU for numbers/dates, plurals via ICU, `bn` parity scaffolded, locale not in URL. The safety-escalation copy (`coach.safety_entry`, `coach.gate.*`) is **template-keyed** so the "path to a human" message is correct and reviewable in both languages.

---

## 12. i18n keys / namespaces (cross-ref)

The required i18n workstream is specified in **§11** above (the `community` namespace, key sketch, server-localized coach bios, and the template-keyed safety-escalation copy). This anchor exists only to keep section numbering aligned with the canonical stage structure — see §11 and §6.3 (localized `descriptionEn/Bn`, `bio_en/bn`).

---

## 13. Analytics / telemetry events

Privacy-first ([`./16`](./16-auth-security-and-privacy.md) §9): events carry **ids + enums only — never post bodies, reporter identity, coach notes, or any PHI**. Emitted via the shared analytics util; mirrored to `audit_log` only for the security-relevant ones (report, moderate, consent, coach PHI read).

| Event | Props (no PHI) | Purpose |
|---|---|---|
| `community_optin_shown` / `community_optin_granted` / `_declined` | `{}` | opt-in funnel |
| `community_joined` / `_left` | `{ communityId, audience }` | membership |
| `post_created` | `{ communityId, kind, anonymous, hasImage }` | posting (no body) |
| `post_liked` | `{ communityId }` | engagement |
| `post_reported` | `{ reason }` | safety/moderation signal (no reporter id beyond audit) |
| `post_moderated` (admin) | `{ action }` | moderation throughput (audited) |
| `challenge_joined` / `_left` / `_completed` | `{ challengeId, metric }` | challenge funnel |
| `streak_shared` | `{ anonymous }` | viral loop |
| `coach_directory_viewed` | `{ specialty? }` | demand signal |
| `coach_request_started` / `_submitted` / `_blocked_entitlement` | `{ kind, fromSafety: boolean, tier }` | conversion + escalation usage |
| `coach_session_status_changed` | `{ status }` | ops |
| `safety_escalation_clicked` | `{ fromSurface: 'banner'|'profile', eligible: boolean }` | measures the "path to a human" |
| `feature_gate_hit` | `{ feature: 'community'|'coach_sessions' }` | demand while flag off |

---

## 14. Acceptance criteria / Definition of Done

- [ ] **Optional & flagged:** with `feature_flags('community')=off`, `#/community` renders a calm "coming soon" state, **all** `/v1/community/*` endpoints return `403 feature_disabled`, and the rest of the app is unaffected. Same for `coach_sessions`.
- [ ] **Opt-in only:** a user is never auto-joined; posting requires the **`community` consent**; declining keeps full app function. Anonymity defaults ON for `women`/`private` communities.
- [ ] **No identity leak:** an `anonymous` post never exposes `userId`, `name`, or phone via any endpoint or payload (verified by a security test inspecting `FeedPost`/leaderboard shapes).
- [ ] **Women-respecting:** `audience='women'` communities reject ineligible joins (`403`); challenge leaderboards are anonymized by default.
- [ ] **Report → moderation:** reporting writes one `post_reports` row per user, returns a neutral message, never reveals outcome; report threshold auto-`flagged`; admin moderation endpoints hide/restore/delete and write `audit_log community.moderate`.
- [ ] **Coaching gated correctly:** `POST /v1/coaches/:id/sessions` requires `premium_plus` **and** `coach_share` consent; a free/premium user tapping "request" sees the paywall overlay, not an error; the escalation entry from `SafetyBanner` deep-links to coaches with context preserved.
- [ ] **Coach PHI is scoped + audited:** a coach can read a client's data **only** with `coach_share` consent **and** a real session relationship; every read writes a `phi.read` audit row (`actorRole='coach'`); revoking `coach_share` immediately blocks reads.
- [ ] **"Path to a human" works:** conservative-mode `SafetyBanner` shows a calm "Talk to a human" action beside "confirm with your doctor"; it routes to coaches (or paywall/explainer if ineligible) — never a dead end; copy is template-keyed and present in en (+ bn scaffold).
- [ ] **URL-driven:** every overlay (compose/report/join/coach-request/onboarding) and panel/sheet is encoded in the hash; Capacitor hardware Back closes them one layer at a time; deep links restore state; tabs REPLACE, overlays PUSH.
- [ ] **Offline:** `#/community` resolves offline showing cached feed/challenges/coaches + a clear "needs connection to post" state; no crash, no infinite spinner; logout wipes any cached community/coach data.
- [ ] **i18n:** `community` namespace registered + route-warmed; zero literals; `i18n:check` passes; bn scaffolded; coach bios server-localized with fallback.
- [ ] **Analytics:** all §13 events fire with **no PHI / no post bodies**; report/moderate/consent/coach-PHI-read also land in `audit_log`.
- [ ] **Drift guard + lint** green ([`./18`](./18-testing-quality-and-devops.md)): Drizzle ↔ Zod aligned; no hardcoded hex / locations; CSP/headers unchanged-safe.

---

## 15. Test plan

Per [`./18-testing-quality-and-devops.md`](./18-testing-quality-and-devops.md).

**Unit (`bun test` / vitest)**
- [ ] `community.listFeed` strips author identity when `anonymous` (snapshot the returned shape — assert no `userId`/`name`).
- [ ] `likeToggle` maintains `likeCount` exactly under concurrent toggles (server count authoritative).
- [ ] `report` enforces one-per-user uniqueness; threshold flips `posts.status='flagged'`.
- [ ] `challenges.computeProgress` derives correctly from sample streak/log/checkin fixtures.
- [ ] entitlement gate: `requestSession` rejects non-`premium_plus`; consent gate rejects missing `coach_share`.
- [ ] `coach.readClientShared` returns only consented fields; throws without consent or without a session relationship.
- [ ] `ModerationProvider` Noop returns `allow`; swapping a fake provider that returns `flag` sets `status='flagged'` (no rework proof).

**Component (Testing Library)**
- [ ] `PostCard` renders "Anonymous" + neutral avatar for anonymous posts; like is optimistic + reconciles.
- [ ] Compose/report/coach-request modals mount purely from the URL param; `Esc`/scrim/swipe close via `close()`.
- [ ] Coach-request tap when not `premium_plus` opens `?modal=paywall&plan=premium_plus` (no submit).
- [ ] Renders in `en` and `bn`; missing-`bn`-key falls back to `en` (no raw keys/blanks); Bangla wrapping OK.

**Integration (server, Hono test client)**
- [ ] Feature-flag off → `403 feature_disabled` on all community/coach routes.
- [ ] Full report flow: create post → report → admin moderate(hide) → feed excludes it → `audit_log` rows present.
- [ ] Coach flow: grant `coach_share` → request session (premium_plus) → coach confirm → coach reads shared (audited) → user revokes consent → coach read now blocked.

**E2E (Playwright)**
- [ ] Opt-in journey: open `#/community` → onboarding modal → grant consent → compose anonymous post → see it in feed.
- [ ] **Back-button stack:** open `?panel=challenge` → `?modal=join-challenge`, press Back twice, assert unwind without leaving the screen; one more Back returns to `#/today`.
- [ ] Safety escalation: from a conservative plan's `SafetyBanner`, click "Talk to a human" → lands on `#/community?tab=coaches&from=safety`.
- [ ] Offline: kill network, open `#/community` → cached feed shows, compose is disabled with the offline copy; reconnect re-enables.

**Security (matrix, [`./16`](./16-auth-security-and-privacy.md) §15 / [`./18`](./18-testing-quality-and-devops.md))**
- [ ] **Anonymity leak:** no endpoint exposes `userId`/`name`/phone for anonymous posts or anonymized leaderboards.
- [ ] **Cross-user:** user A cannot read B's coach session/notes, cannot delete B's post, cannot read a community they aren't a member of.
- [ ] **Coach scope:** a coach cannot read an arbitrary user (only assigned + consented); every PHI read is audited.
- [ ] **Report privacy:** the reported author cannot enumerate who reported them; reporter identity never in feed/analytics (only `audit_log`).
- [ ] **Entitlement bypass:** non-`premium_plus` cannot create a coach session via direct API call.

---

## 16. Risks & mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Community becomes unsafe/toxic (harms the trust the safety layer built) | High | Opt-in only; report→moderation queue from day one; `ModerationProvider` AI-scan seam ready; admin hide/suspend; `audit_log`; conservative defaults. |
| Privacy breach / anonymity leak (a woman exposed) | Severe (core promise to Nusrat) | Anonymity default ON for women/private; identity withheld at the **API** layer, not just UI; security tests assert no leak; consent-gated participation; logout wipes caches. |
| Health misinformation in posts ("unsafe advice") | High | `unsafe_advice`/`misinformation` report reasons; moderation; in-feed reminder that community ≠ medical advice; safety copy points to coach/doctor. |
| Coach over-reach into PHI | Severe | `coach_share` consent required + session-relationship scope + per-read `phi.read` audit; instant revoke; coach notes 🔒 encrypted candidate. |
| Treating coaching as medical care | Severe (liability + user safety) | Copy everywhere: "alongside your doctor, never instead"; escalation sits beside (not replacing) "confirm with your doctor"; conservative red-flag users always pointed to a real clinician. |
| Feature creep delaying core launch | Medium | Entire stage feature-flagged off by default; core app ships and works without it; challenges/coaching can launch independently. |
| Offline expectations (users expect posting offline) | Medium | Explicit network-required posture + friendly offline copy; reads cached; never a silent failure or fake-success. |
| Leaderboard/competition demotivates (anti-journey) | Medium | Non-competitive by default, anonymized, opt-in surfacing; framed as "how everyone's doing", encouragement not ranking pressure. |
| Spam / abuse via volume | Medium | Per-user rate limits (post/like/report/request), one-report-per-post, `community` consent, idempotency. |

---

*Next: the moderation **console** UI and full admin surfaces are built in [`./stage-09-controller-admin.md`](./stage-09-controller-admin.md); entitlement tiers that gate coaching are defined in [`./stage-08-monetization-and-payments.md`](./stage-08-monetization-and-payments.md); the safety surfaces that trigger human escalation come from [`./stage-04-ai-plans-and-safety-layer.md`](./stage-04-ai-plans-and-safety-layer.md).*
