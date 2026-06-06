# Stage 3 — Content Libraries & Asset / Prompt Pipeline

> **Purpose:** Build the `exercise_library` and `food_library` content catalogs (with admin CRUD), pre-pull them for offline browse (`#/library/exercises`, `#/library/foods`), and stand up the full **asset/prompt system** — the `assets` table, the canonical `AssetPrompt` JSON, the branded `<PlaceholderAsset>` rendered everywhere, and the `asset_generation_jobs` batch scaffold — so real imagery/video can be generated later from persisted prompts. Seed an initial library set with a prompt JSON per asset. This stage is a hard prerequisite for **Stage 4** plan generation.
>
> **Reads with:** [`./15-ai-and-asset-pipeline.md`](./15-ai-and-asset-pipeline.md) (AssetPrompt + batch pipeline) · [`./11-data-model-and-api.md`](./11-data-model-and-api.md) (tables + API) · [`./12-design-system-and-ui.md`](./12-design-system-and-ui.md) (PlaceholderAsset + primitives) · [`./14-offline-first-and-sync.md`](./14-offline-first-and-sync.md) (pre-pull + SW media cache) · [`./13-url-routing-and-navigation.md`](./13-url-routing-and-navigation.md) (library routes/filters/panels) · [`./17-i18n-and-localization.md`](./17-i18n-and-localization.md) (locale columns + namespaces) · [`./18-testing-quality-and-devops.md`](./18-testing-quality-and-devops.md) (test plan) · depends on [`./stage-00-foundations.md`](./stage-00-foundations.md).

---

## 1. Objective & why it matters

Ohonik Care's value is a **safe, local, no-equipment** plan. That promise is only real if the engine has a curated, condition-aware **content vocabulary** to compose from:

- **The exercise vocabulary** must encode everyday-object equipment (a chair, water bottles, a rice bag, a wall), difficulty, target muscles, and — critically — **`contraindications` by condition code** plus an `alt_movement_id` safe fallback. This is what lets the Stage-4 safety layer *deterministically* remove a contraindicated movement and refill with a safe one (see [`./15`](./15-ai-and-asset-pipeline.md) §5.4 step 2 & step 5). Nusrat's "30-minute, equipment-free home workout using her chair" (user-journey §3A) and Rakib's "water bottles and a sturdy bag" (§3B) are only buildable because the library carries that metadata.
- **The food vocabulary** must encode `name_en/name_bn`, per-serving nutrition (calories, macros, **sodium, potassium**), `cost_tier`, **`allergens[]`**, and condition tags (`low_sodium`, `diabetic_friendly`, `high_protein`). This is what lets the safety layer enforce Nusrat's "no prawn, ever" hard-allergen exclusion and Karim's low-sodium / mineral-controlled CKD plan (user-journey §3A/§3C), and what powers in-plan **swaps** ("easy swaps for eating out", §3A).
- **Offline browse** (`#/library/*`) lets users explore movements and foods on a Dhaka commute with no signal — libraries are user-agnostic and **pre-pulled into Dexie** on first sync ([`./14`](./14-offline-first-and-sync.md) §4.3).
- **Assets now, generation later.** Per locked decision #10, all illustrative imagery/video is AI-generated **later**. We render a branded labelled `<PlaceholderAsset>` immediately (no broken-image feel, zero layout shift) and **persist a precise `AssetPrompt` JSON per asset** so a future funded batch run generates exactly what the placeholder previewed. This stage builds that whole seam.

Without this stage, Stage 4 has nothing safe to compose plans from. **Libraries are the safety layer's catalog.**

---

## 2. Prerequisites / depends-on

| Need | From |
|---|---|
| Monorepo, Bun+Hono server, Drizzle + drizzle-kit, Postgres, MinIO/R2 dev storage, Biome, `bun test`, CI | [`./stage-00-foundations.md`](./stage-00-foundations.md), [`./10-architecture-and-repo.md`](./10-architecture-and-repo.md), [`./18`](./18-testing-quality-and-devops.md) |
| `health_conditions` / `allergens` catalogs (condition & allergen codes) seeded | Stage 0 / [`./11`](./11-data-model-and-api.md) §3.3 (this stage *consumes* their codes for `contraindications` / `allergens`) |
| Auth + roles middleware (`user`, `admin`), `audit_log` | [`./stage-01-auth-and-profile.md`](./stage-01-auth-and-profile.md), [`./16`](./16-auth-security-and-privacy.md) |
| Sync engine (`/v1/sync/pull`, Dexie, cursor) scaffold | [`./14`](./14-offline-first-and-sync.md) — this stage adds the **pull-only catalog** path |
| `@ohonik/types`, `@ohonik/api-client`, `@ohonik/design-system`, `@ohonik/i18n` packages exist | [`./10`](./10-architecture-and-repo.md) |
| Service Worker (Workbox) shell | [`./14`](./14-offline-first-and-sync.md) §10 — this stage adds media cache-first route |

> If condition/allergen catalogs are not yet seeded, this stage seeds **stub rows** for the codes it references and flags them for Stage-2 enrichment; `contraindications`/`allergens` must reference valid codes or seed validation fails.

---

## 3. Scope

### In scope
- `exercise_library`, `food_library` tables (Drizzle), their Zod schemas in `@ohonik/types`, GIN indexes.
- `assets` + `asset_generation_jobs` tables + the canonical **`AssetPrompt`** Zod schema.
- **Read API** (`/v1/library/*`, `/v1/assets/:id`, `/v1/assets/:id/media`) — user role, ETag-cacheable, filter/sort/paginate, contraindication & allergen exclusion filters.
- **Admin CRUD** (`/v1/admin/library/exercises|foods`, `/v1/admin/assets/generate`, `/v1/admin/assets/jobs`) — admin role, audited.
- Server **AssetPrompt authoring helpers** (`authorExercisePrompt`, `authorFoodPrompt`) — brand-correct palette/negatives derived from the entity.
- **Seed pack**: an initial curated set of movements + foods, each with an `assets` row (`status:'placeholder'`) carrying a full `AssetPrompt`. Idempotent, re-runnable.
- **app-frontend**: `#/library/exercises` + `#/library/foods` screens (list + `?filter`/`?sort` + `?panel=movement|food&id=` detail), `useExerciseLibrary` / `useFoodLibrary` Dexie-backed hooks, library pre-pull on first sync, `<PlaceholderAsset>` wired to assets.
- **controller-frontend**: library CRUD screens + asset batch-generation trigger + job monitor (scaffold; deep admin UX lives in [`./stage-09-controller-admin.md`](./stage-09-controller-admin.md)).
- **Offline**: Dexie `exercise_library` / `food_library` / `assets` stores filled by pull-only sync; SW media cache-first; placeholders work fully offline.
- **`asset_generation_jobs` batch scaffold**: enqueue + worker loop + provider seam **stubbed** (real `generateImage/generateVideo` lands when funded), idempotent + retryable from the persisted prompt, validated against MinIO in dev.

### Out of scope (explicitly)
- **Real** image/video generation calls (provider image/video methods are stubbed; flow proven with a stub that uploads a generated brand placeholder PNG to MinIO). Real generation = a later funded batch.
- AI **plan** generation & the safety **engine** — Stage 4 ([`./stage-04-ai-plans-and-safety-layer.md`](./stage-04-ai-plans-and-safety-layer.md)). This stage only provides the catalog they consume and the `contraindications`/`allergens`/nutrition they read.
- `safety_rules` editor — Stage 4 / [`./stage-09`](./stage-09-controller-admin.md).
- Plan-attached assets (`entity_type='plan_meal'|'plan_workout'`) — created in Stage 4; the `assets` machinery here supports them.
- Education CMS (`app_content`) illustrations — same asset machinery, authored in [`./stage-09`](./stage-09-controller-admin.md).

---

## 4. Deliverables

- [ ] Migrations: `exercise_library`, `food_library`, `assets`, `asset_generation_jobs` (+ enums `difficulty`, `asset_kind`, `asset_status`, `job_status`) — exactly per [`./11`](./11-data-model-and-api.md) §4.3–4.4.
- [ ] `@ohonik/types`: `ExerciseLibraryItem`, `FoodLibraryItem`, `Nutrition`, `SafetyNote`, `AssetPrompt`, `Asset`, `AssetGenerationJob` Zod schemas + inferred TS + list/filter query schemas.
- [ ] Server services + routes: libraries (user read), assets (user read + media redirect), admin library CRUD, admin asset generate/jobs.
- [ ] `authorExercisePrompt()` / `authorFoodPrompt()` helpers + `assets` row creation on entity create.
- [ ] `asset_generation_jobs` orchestration scaffold (`jobs.ts`): enqueue, worker, idempotency, retry, MinIO upload (stub generator).
- [ ] Seed: `server/src/seed/exercises.seed.ts`, `foods.seed.ts`, `assets.seed.ts` + `bun run seed:libraries` (idempotent upsert by `slug`).
- [ ] `@ohonik/api-client`: typed `library.*`, `assets.*`, `admin.library.*`, `admin.assets.*` methods.
- [ ] `@ohonik/design-system`: `<PlaceholderAsset>` (all 3 states) — built/finalized here against real `AssetPrompt`.
- [ ] app-frontend: `screens/library/exercises`, `screens/library/foods`, `ExerciseCard`/`FoodCard`/`MovementDetailPanel`/`FoodDetailPanel`, `useExerciseLibrary`/`useFoodLibrary`, library pre-pull hooked into boot sync.
- [ ] controller-frontend: `/libraries/exercises`, `/libraries/foods` CRUD + `/assets/jobs` monitor + "Generate assets" action.
- [ ] Dexie: `exercise_library`, `food_library`, `assets` stores populated via pull-only sync (read-only mirror, overwrite-on-pull).
- [ ] SW: media cache-first route active; library bootstrap SWR.
- [ ] i18n: `plan` namespace keys for library UI; `controller` keys for admin (en now, bn scaffolded).
- [ ] Tests: unit (filters, prompt authoring, job idempotency), integration (API + admin audit), component (`<PlaceholderAsset>`, cards/panels), e2e (offline browse), seed validation.

---

## 5. Workstreams

### 5.1 Shared packages

**`@ohonik/types`** (source of truth — server & both frontends import, never re-define):
- [ ] `nutrition.ts` — `Nutrition` Zod: `{ servingG, calories, proteinG, carbG, fatG, fiberG?, sodiumMg?, potassiumMg? }`.
- [ ] `library.ts` — `SafetyNote { textEn, textBn?, severity: 'info'|'caution'|'warning' }`; `ExerciseLibraryItem`, `FoodLibraryItem` (response shapes, embed `asset`); `ExerciseListQuery`, `FoodListQuery` (filter/sort/paginate Zod, used for both API validation **and** the client `LibFilter`).
- [ ] `asset.ts` — **`AssetPrompt`** (canonical, see [`./15`](./15-ai-and-asset-pipeline.md) §9.1, reproduced in §11 below), `Asset` (API shape), `AssetGenerationJob`, `AssetGenerateRequest`.
- [ ] Re-export condition codes / allergen codes enums so `contraindications` / `allergens` validate against them.
- [ ] Mark sync entity names: `exercise_library`, `food_library`, `assets` are **pull-only / server-authoritative** (no outbox path) — add to the `EntityName` union + conflict-policy table cross-check ([`./14`](./14-offline-first-and-sync.md) §8.1).

**`@ohonik/api-client`**:
- [ ] `library.exercises.list(q)`, `library.exercises.get(slug)`, `library.foods.list(q)`, `library.foods.get(slug)` — pass `ETag`/`If-None-Match`, surface `304`.
- [ ] `assets.get(id)`, `assets.mediaUrl(id)` (returns the `/v1/assets/:id/media` URL — SW handles caching).
- [ ] `admin.library.exercises.{list,create,update,delete}`, `admin.library.foods.{...}`, `admin.assets.generate(req)`, `admin.assets.jobs.list(q)`.

**`@ohonik/design-system`**:
- [ ] Finalize **`<PlaceholderAsset>`** (§9 / [`./12`](./12-design-system-and-ui.md) §11.5) — consumes a real `asset` row + `AssetPrompt`, all 3 states, aspect-ratio reserved, `role="img"`.
- [ ] `Badge` tones for asset status (`placeholder`/`generating`/`ready`) and entity icon map (`exercise→Dumbbell`, `food→Utensils`, fallback `ImageOff`) using `lucide-react`.

**`@ohonik/i18n`**:
- [ ] Add library keys under `plan` namespace (per [`./17`](./17-i18n-and-localization.md) §4 — `plan` owns `#/library/*` copy) and admin keys under `controller`. en now, bn keys present → fallback to en (§12).

### 5.2 Server (Bun + Hono + Drizzle)

**Schema & types**
- [ ] `db/schema/libraries.ts` (`exercise_library`, `food_library`), `db/schema/assets.ts` (`assets`, `asset_generation_jobs`) + enums; drizzle-kit migration.
- [ ] GIN indexes: `exlib_contra_gin` on `contraindications`, `foodlib_allergen_gin` on `allergens`, `foodlib_tags_gin` on `tags` (drives `excludeCondition`/`excludeAllergen`/`tag` filters at the DB).
- [ ] FK `*.asset_id → assets.id`; `exercise_library.alt_movement_id` self-ref (validated to exist & be `active` on write).

**Library read service** (`services/library.service.ts`)
- [ ] `queryExercises(q)` / `queryFoods(q)` — build the WHERE from `ExerciseListQuery`/`FoodListQuery`; cursor pagination (keyset on `(name_en, id)` for `sort=name`, on `(difficulty, name_en, id)` for `sort=difficulty`); only `active=true`.
- [ ] `excludeCondition[]` → `NOT (contraindications ?| array[...])` (GIN). `excludeAllergen[]` → `NOT (allergens ?| array[...])`. `tag[]` / `muscle[]` / `equipment[]` → `?&`/`?|` as specified.
- [ ] Each item embeds `asset: { id, kind, status, storageUrl|null, altText }` (resolve `altText` per `Accept-Language`/`?lang`, en fallback) via a single join — no N+1.
- [ ] **ETag**: weak ETag = hash of `max(updated_at)` across the matched set + query; honor `If-None-Match` → `304`. (Libraries change rarely; lets clients/SW cheaply revalidate.)

**Assets read service** (`services/assets.service.ts`)
- [ ] `getAsset(id)` → `Asset` (storageUrl `null` unless `status='ready'`).
- [ ] `getMediaRedirect(id)` → `302` to a short-lived **signed** object-storage URL when `status='ready'`; `409 conflict` if not ready; `404` if no asset. (SW caches the signed-URL response cache-first, [`./14`](./14-offline-first-and-sync.md) §10.2.)

**Asset authoring helpers** (`ai/assets/authorPrompt.ts` — server, deterministic, no AI)
- [ ] `authorExercisePrompt(ex): AssetPrompt` — `kind:'image'` default; `subject` from name + key equipment ("person performing a chair-assisted squat"); `scene` "modest Bangladeshi home, daytime"; brand `palette` (greens, fixed `#238B45`); `negativePrompts` includes `["no text","no logos","no gym equipment beyond stated everyday objects","no faces of real people","culturally inappropriate attire"]`; `altTextEn` synthesized; `localeNeutral:true`. Optionally a second `kind:'video'` prompt (`motionHint:"slow loop, one rep, calm pacing"`).
- [ ] `authorFoodPrompt(food): AssetPrompt` — `subject` from name + category ("a bowl of dal, home plating"), same brand framing.
- [ ] `createPlaceholderAsset(entityType, entityId, prompt)` — inserts `assets` row `status:'placeholder'`, links `entity.asset_id`. Called on every library create.

**Admin library CRUD service** (`services/admin/library.admin.service.ts`)
- [ ] Create/update/delete for both libraries; validate `contraindications` ⊆ condition codes, `allergens` ⊆ allergen codes, `alt_movement_id` exists+active, `slug` unique.
- [ ] On create with no `asset_id` → auto-author prompt + create placeholder asset.
- [ ] **Soft-delete** = `active=false` (referenced by plans/assets; never hard-delete a catalog row that may be cited by a `plan_meal`/`plan_workout`). Every write → `audit_log` (`admin.content.update` / a new `admin.library.update`).

**Asset batch scaffold** (`ai/assets/jobs.ts`)
- [ ] `enqueueGeneration({ entityType, entityIds?, filter?, batchId? })` — selects `assets` where `status='placeholder'` (+ filters), inserts `asset_generation_jobs` (`status:'queued'`), flips asset `status:'generating'`, returns `{ batchId, queued }`. Idempotent: an already-`ready` asset is skipped; an asset with a live `queued`/`running` job is not double-enqueued.
- [ ] `runJob(jobId)` worker step: read `assets.prompt` → call provider **image/video seam** (`provider.generateImage?` — **stubbed**: returns a brand-green placeholder PNG buffer at the prompt's aspect ratio) → upload to MinIO → set `assets {status:'ready', storage_url, width, height, provider, model}`, job `status:'done'`. On error: job `status:'failed' + error`, asset reverts to `placeholder` (retryable, attempts++).
- [ ] Worker loop runnable from CLI (`bun run assets:generate --batch <id>`) and from the controller endpoint; bounded concurrency; **never client-triggered** (locked decision #6/#10).
- [ ] Idempotency proven: re-running a batch over `ready` assets is a no-op; a `failed` job re-runs purely from the persisted prompt (no re-authoring).

**Routes** (`routes/library.routes.ts`, `routes/assets.routes.ts`, `routes/admin/library.routes.ts`, `routes/admin/assets.routes.ts`) — exact signatures in §8; Zod-validate every input; rate-limit headers per [`./11`](./11-data-model-and-api.md) §5.5.

### 5.3 app-frontend (React 19 + Vite, offline-first, hash routing)

- [ ] Routes (lazy, per [`./13`](./13-url-routing-and-navigation.md) §router): `/library/exercises` → `@/screens/library/exercises`, `/library/foods` → `@/screens/library/foods`. Both warm the `plan` namespace in their loader ([`./17`](./17-i18n-and-localization.md) §6).
- [ ] **Dexie-backed hooks** (read Dexie only; network refresh owned by sync engine — [`./14`](./14-offline-first-and-sync.md) §5.2b):
  - `useExerciseLibrary(filter: LibFilter)` and `useFoodLibrary(filter: LibFilter)` — `useQuery` over `librariesRepo.queryExercises/queryFoods(filter)`, `staleTime: 1h`.
  - `useExercise(id)` / `useFood(id)` — single-row reads for the detail panel.
  - `useAsset(id)` — read Dexie `assets` mirror (metadata only; bytes via SW).
- [ ] **`librariesRepo`** (`db/repos/libraries.repo.ts`) — query Dexie with the same filter semantics (muscle/difficulty/equipment via multi-entry indexes; allergen/condition exclusion + free-text `q` via in-memory filter post index narrowing). Virtualize lists beyond ~50 rows ([`./12`](./12-design-system-and-ui.md) §14).
- [ ] **Components** (built from design-system primitives):
  - `ExerciseCard`, `FoodCard` — `Card.Media` hosts `<PlaceholderAsset aspectRatio="4:3">`; difficulty `Badge`; equipment/tag `Chip`s; `AllergenPill` row for foods.
  - `LibraryFilters` — `Chip` filter bar wired to `useFilter()` (REPLACE), `SegmentedControl` for sort; **encodes to `?filter=&sort=`** ([`./13`](./13-url-routing-and-navigation.md) §filters).
  - `MovementDetailPanel` / `FoodDetailPanel` — opened via `usePanel('movement')` / `usePanel('food')` (**PUSH**, `?panel=…&id=…`); show instructions, muscles, safety notes, contraindications (as informational badges), `alt_movement_id` link; food shows full `Nutrition` + allergens + tags + cost tier.
  - `LibrarySearch` — debounced `q`, writes `?filter` (REPLACE), restores from URL.
- [ ] **URL fidelity:** filters/sort = REPLACE; opening a movement/food = PUSH (`?panel=…&id=…`) so the Capacitor/native Back closes the panel and restores list scroll (`data-scroll-key`, [`./13`](./13-url-routing-and-navigation.md) §scroll). Every state restorable from a deep link, **including offline**.
- [ ] **Pre-pull wiring:** on first authenticated sync, ensure `exercise_library`/`food_library`/`assets` are pulled to completion (paginated) before marking libraries "ready"; show `SkeletonCard` grid meanwhile; `EmptyState` if a filter matches nothing.

### 5.4 controller-frontend (Next.js static export, admin)

> Scaffold here; full admin UX in [`./stage-09-controller-admin.md`](./stage-09-controller-admin.md).
- [ ] `/libraries/exercises`, `/libraries/foods` — table list (filters/sort via `?status=&sort=`, REPLACE — [`./13`](./13-url-routing-and-navigation.md) §controller), create/edit forms.
- [ ] Forms: all fields incl. `name_bn` (admins author Bangla domain content — [`./17`](./17-i18n-and-localization.md) §8), `muscles`, `equipment`, `instructions_en/bn`, `safety_notes`, `contraindications` (multiselect from conditions catalog), `alt_movement_id` (picker); foods: `per_serving` nutrition, `cost_tier`, `allergens` (multiselect), `tags`.
- [ ] **Asset panel** per entity: show `<PlaceholderAsset>` preview + the `AssetPrompt` JSON (editable later), "Regenerate prompt" (re-author from entity), and a **"Generate asset"** action → `POST /v1/admin/assets/generate`.
- [ ] **`/assets/jobs`** monitor — list `asset_generation_jobs` (`status`, `attempts`, `batchId`, `error`), filter by status/batch, "retry failed".

---

## 6. Data model additions / changes

All canonical in [`./11`](./11-data-model-and-api.md) §4.3 (libraries) & §4.4 (assets). Reproduced for build convenience — **do not diverge**.

### `exercise_library` (pull-only catalog)
| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk | |
| `slug` | varchar(80) unique | stable id used in URLs/seed upsert |
| `name_en` / `name_bn` | text / text? | bn scaffolded |
| `muscles` | jsonb | `string[]` e.g. `['quads','glutes']` |
| `difficulty` | enum `difficulty` | `beginner`/`intermediate`/`advanced` |
| `equipment` | jsonb | `string[]` everyday objects: `['chair','water_bottle']` |
| `instructions_en` / `instructions_bn` | jsonb | `string[]` steps |
| `safety_notes` | jsonb | `SafetyNote[]` |
| `contraindications` | jsonb | `string[]` `health_conditions.code` → **safety layer excludes** (GIN) |
| `asset_id` | uuid → assets.id | placeholder now |
| `alt_movement_id` | uuid (self-ref) | easier/safer alternative (safety-layer refill) |
| `active` | bool | soft-delete = `false` |
| `created_at`/`updated_at` | timestamptz | `updated_at` is the pull/ETag basis |

Indexes: `exlib_difficulty_idx(difficulty)`, `exlib_contra_gin` GIN(contraindications).

### `food_library` (pull-only catalog)
| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk | |
| `slug` | varchar(80) unique | |
| `name_en` / `name_bn` | text / text? | |
| `category` | varchar(40) | `grain`/`protein`/`veg`/`dairy`/`fruit`/… |
| `per_serving` | jsonb | `Nutrition { servingG, calories, proteinG, carbG, fatG, fiberG?, sodiumMg?, potassiumMg? }` |
| `cost_tier` | varchar(10) | `low`/`mid`/`high` |
| `allergens` | jsonb | `string[]` `allergens.code` (GIN; HARD exclusion source) |
| `tags` | jsonb | `['low_sodium','high_protein','diabetic_friendly']` (GIN) |
| `asset_id` | uuid → assets.id | |
| `active` | bool | |
| `created_at`/`updated_at` | timestamptz | |

Indexes: `foodlib_category_idx`, `foodlib_allergen_gin` GIN(allergens), `foodlib_tags_gin` GIN(tags).

### `assets`
`id, kind(asset_kind), entity_type(varchar40), entity_id(uuid), status(asset_status default 'placeholder'), prompt jsonb NOT NULL (=AssetPrompt), provider?, model?, storage_url? (null while placeholder), width?, height?, alt_text_en, alt_text_bn?, created_at, updated_at`. Indexes: `assets_entity_idx(entity_type, entity_id)`, `assets_status_idx(status)`.
Enums: `asset_kind ['image','video']`, `asset_status ['placeholder','generating','ready','failed']`.

### `asset_generation_jobs`
`id, asset_id → assets.id (cascade), status(job_status default 'queued'), attempts int default 0, batch_id uuid?, result jsonb?, error text?, created_at, updated_at`. Indexes: `agj_status_idx(status)`, `agj_batch_idx(batch_id)`. Enum `job_status ['queued','running','done','failed','cancelled']`.

> **Sync classification** ([`./11`](./11-data-model-and-api.md) §1, [`./14`](./14-offline-first-and-sync.md) §8.1): `exercise_library`, `food_library`, `assets` are **server-authoritative / pull-only** — pull always overwrites, no outbox, no conflict UI. `asset_generation_jobs` is **server-only** (never synced to the app).

---

## 7. API endpoints added

All under `/v1`. Standard envelope, auth/roles, pagination, rate-limit, ETag per [`./11`](./11-data-model-and-api.md) §5. Request/response bodies are `@ohonik/types` Zod-validated.

### User read — Libraries (`/v1/library`)
| Method · Path | Auth | Req | Res |
|---|---|---|---|
| `GET /v1/library/exercises` | user | query: `?muscle=(rpt)&difficulty=&equipment=(rpt)&excludeCondition=(rpt)&q=&sort=name\|-difficulty&limit=&cursor=` | `200 { items: ExerciseLibraryItem[], page }` · `ETag` · `304` on `If-None-Match` |
| `GET /v1/library/exercises/:slug` | user | – | `200 ExerciseLibraryItem` · `404 not_found` |
| `GET /v1/library/foods` | user | query: `?category=&tag=(rpt)&excludeAllergen=(rpt)&costTier=&q=&sort=&limit=&cursor=` | `200 { items: FoodLibraryItem[], page }` · `ETag` |
| `GET /v1/library/foods/:slug` | user | – | `200 FoodLibraryItem` · `404` |

`ExerciseLibraryItem` / `FoodLibraryItem` embed `asset: { id, kind, status, storageUrl|null, altText }`. `excludeCondition`/`excludeAllergen` apply server-side via GIN (`validation_error` on unknown codes).

### User read — Assets (`/v1/assets`)
| Method · Path | Auth | Res |
|---|---|---|
| `GET /v1/assets/:id` | user | `200 Asset { id, kind, entityType, entityId, status, storageUrl?, width?, height?, altTextEn, altTextBn }`; `storageUrl=null` while not `ready` |
| `GET /v1/assets/:id/media` | user | `302` → short-lived signed object-storage URL when `ready`; `409 conflict` (not ready); `404 not_found` |

### Admin CRUD (`/v1/admin/library`, `/v1/admin/assets`) — role `admin`, every write → `audit_log`
| Method · Path | Req | Res |
|---|---|---|
| `GET /v1/admin/library/exercises` | `?q=&difficulty=&active=&sort=&limit=&cursor=` | `200 { items, page }` (incl. inactive) |
| `POST /v1/admin/library/exercises` | `ExerciseLibraryRequest` (no `asset_id` → auto-author placeholder) | `201 ExerciseLibraryItem` · `validation_error` (bad codes/alt id/slug) |
| `PATCH /v1/admin/library/exercises/:id` | partial `ExerciseLibraryRequest` | `200 ExerciseLibraryItem` |
| `DELETE /v1/admin/library/exercises/:id` | – | `200 { id, active:false }` (soft-delete) |
| `GET/POST/PATCH/DELETE /v1/admin/library/foods` `/:id` | `FoodLibraryRequest` | same shape for foods |
| `POST /v1/admin/assets/generate` | `AssetGenerateRequest { entityType, entityIds?: string[], filter?, batchId? }` | `202 { batchId, queued: number }` — reads persisted `assets.prompt`, enqueues `asset_generation_jobs` (server-only generation) |
| `GET /v1/admin/assets/jobs` | `?status=&batchId=&limit=&cursor=` | `200 { items: AssetGenerationJob[], page }` |

> `POST /v1/admin/assets/generate` is the **only** way generation is triggered, server-side, admin-only (locked decisions #6/#10). It never returns generated bytes synchronously — clients poll `/v1/admin/assets/jobs` and read updated `assets` via sync/`GET /v1/assets/:id`.

---

## 8. URL routes & UI states added (app-frontend)

Per [`./13`](./13-url-routing-and-navigation.md) canonical conventions. `language`/`theme` are **persisted prefs, never in the URL** ([`./17`](./17-i18n-and-localization.md)).

| Route / state | URL | History | Restores |
|---|---|---|---|
| Exercise library | `#/library/exercises` | — | list + scroll |
| Food library | `#/library/foods` | — | list + scroll |
| Filters / sort | `#/library/foods?filter=veg,low_sodium&sort=protein` · `#/library/exercises?filter=beginner,chair&sort=name` | **REPLACE** | active filter chips + sort |
| Free-text search | `#/library/exercises?filter=…&q=squat` *(q rides with filter)* | **REPLACE** | query box value |
| Movement detail | `#/library/exercises?panel=movement&id=ex_211` | **PUSH** | open panel for that movement |
| Food detail | `#/library/foods?panel=food&id=food_044` | **PUSH** | open panel for that food |

Rules honored: filters/sort = REPLACE (no history spam); detail panel = PUSH (native Back closes it, restores list scroll). `panel`/`id`/`filter`/`sort`/`q` go through the single `useUrlState`/`useFilter`/`usePanel` hooks — no component touches `navigate` directly ([`./13`](./13-url-routing-and-navigation.md) §13).

> `filter` is a **comma-token list** mixing exercise facets (difficulty + equipment) or food facets (category/tag/costTier); the screen maps tokens → the typed `LibFilter` it passes to `useExerciseLibrary`/`useFoodLibrary` and to the API query params.

---

## 9. Offline behavior

Per [`./14`](./14-offline-first-and-sync.md). Libraries are the canonical **pull-only catalog**.

- **Pre-pulled on first sync.** `exercise_library`, `food_library`, `assets` (metadata) flow through `GET /v1/sync/pull` and land in the Dexie stores `exercise_library`/`food_library`/`assets` (§4.3 store map). They are **user-agnostic**, so on user-switch wipe they are **kept** (not leaked, not re-fetched).
- **Browse fully offline.** `#/library/exercises?filter=…` and `?panel=movement&id=…` render from Dexie with zero network ([`./13`](./13-url-routing-and-navigation.md) §457, [`./14`](./14-offline-first-and-sync.md) §2). Hooks read Dexie only; the sync engine refreshes in the background.
- **Conflict policy:** server-authoritative / read-only → **pull always overwrites**; no `_dirty`, no outbox, no conflict records ([`./14`](./14-offline-first-and-sync.md) §8.1). Libraries are never written from the app.
- **Media:** placeholders need **no network** and work offline. Real media (later) is fetched via `GET /v1/assets/:id/media` and **SW cache-first + LRU** (`ohonik-media-v1`, max 300 entries, [`./14`](./14-offline-first-and-sync.md) §10.2). On cache miss offline → `<PlaceholderAsset>` falls back to the branded surface with the asset's `alt_text` (`status='ready'` but bytes absent ⇒ placeholder visual, never a broken image).
- **Library bootstrap SWR:** `GET /library/*` is also stale-while-revalidate at the SW (`ohonik-api-swr-v1`) for the rare online-direct read ([`./14`](./14-offline-first-and-sync.md) §10.3); the durable source remains Dexie.
- **Hydration order:** libraries are part of the cold-start pull but **not** blocking for the daily loop (`today`/`plan`); the library route shows skeletons until its slice is present.

---

## 10. AI / asset involvement

Per [`./15`](./15-ai-and-asset-pipeline.md) §9. **No AI runs in this stage** — we author prompts deterministically and render placeholders; generation is a later batch.

- **Every** new library entity gets an `assets` row `status:'placeholder'` with a **fully-populated `AssetPrompt`** authored by `authorExercisePrompt`/`authorFoodPrompt` (brand greens, correct negatives, synthesized alt text). What the placeholder previews **is** what the later batch generates.
- `<PlaceholderAsset>` reads the `AssetPrompt` only to render a label/icon/aspect-ratio surface — it **never** calls AI (per [`./12`](./12-design-system-and-ui.md) §11.5).
- The `asset_generation_jobs` batch scaffold (`enqueueGeneration`/`runJob`) is wired with the **provider image/video seam stubbed** — additive `generateImage()/generateVideo()` on `AIProvider` land when funded ([`./15`](./15-ai-and-asset-pipeline.md) §2.1/§9.4). The stub uploads a brand placeholder PNG to MinIO so the *flow* (queue → generating → upload → ready → sync → SW cache) is proven end-to-end now.
- **Not AI assets:** progress charts (client-rendered from real data), `app_content` text. Library nutrition/contraindication metadata is **authored data**, not generated.

### `AssetPrompt` (canonical — stored on `assets.prompt`)
```ts
export const AssetPrompt = z.object({
  version: z.literal("asset.v1"),
  kind: z.enum(["image","video"]),
  subject: z.string(),               // "person performing a chair-assisted squat"
  scene: z.string(),                 // "modest Bangladeshi home bedroom, daytime"
  style: z.string(),                 // "clean modern illustration, soft 3D, friendly"
  palette: z.object({
    primary: z.literal("#238B45"),   // green-600 (brand-locked)
    accents: z.array(z.string()),    // ["#6EC970","#C7E9C0","#EDF8E9"]
    background: z.string(),          // "#EDF8E9"
  }),
  composition: z.string(),           // "centered subject, generous negative space, eye-level"
  aspectRatio: z.enum(["1:1","4:3","3:4","16:9","9:16"]),
  negativePrompts: z.array(z.string()),
  localeNeutral: z.boolean(),        // true ⇒ no embedded text, reusable across en/bn
  targetModel: z.string(),           // advisory, e.g. "openai-image-1"
  altTextEn: z.string(),
  altTextBn: z.string().optional(),
  durationSec: z.number().optional(),// video only
  motionHint: z.string().optional(), // video only
  seed: z.number().optional(),
});
```

---

## 11. i18n keys / namespaces

Per [`./17`](./17-i18n-and-localization.md): the `plan` namespace owns `#/library/*`; `controller` owns admin. en authored now, **bn keys present → fallback to en**. Domain content (food/movement names) is **server-localized** (`name_en/name_bn`), not in resource bundles.

`plan` namespace (app-frontend library UI):
```
library.exercises.title          "Movement library"
library.foods.title              "Food library"
library.search.placeholder       "Search movements / foods"
library.filter.difficulty        "Difficulty"
library.filter.equipment         "Equipment"
library.filter.muscle            "Muscle"
library.filter.category          "Category"
library.filter.tag               "Tag"
library.filter.costTier          "Budget"
library.filter.clear             "Clear filters"
library.sort.name                "A–Z"
library.sort.difficulty          "Difficulty"
library.sort.protein             "Protein"
library.empty.title              "No matches"
library.empty.body               "Try removing a filter."
library.detail.instructions      "How to do it"
library.detail.muscles           "Works"
library.detail.equipment         "You'll need"
library.detail.safetyNotes       "Stay safe"
library.detail.altMovement       "Easier alternative"
library.detail.nutrition         "Per serving"
library.detail.allergens         "Allergens"
library.detail.costTier          "Budget"
asset.placeholder.label          "AI art coming soon"
asset.placeholder.generating     "Generating…"
asset.alt.fallback               "Illustration coming soon: {{subject}}"   # ICU
```
`controller` namespace (admin):
```
library.admin.exercises.title    "Exercises"
library.admin.foods.title        "Foods"
library.admin.field.nameBn       "Name (Bangla)"
library.admin.field.contraindications "Contraindications"
library.admin.field.altMovement  "Alternative movement"
library.admin.action.generateAsset "Generate asset"
library.admin.jobs.title         "Asset jobs"
library.admin.jobs.retry         "Retry failed"
```
Bangla numerals in nutrition follow the locale numeral pref ([`./17`](./17-i18n-and-localization.md) §number formatting); kcal/g via `common.unit.*` ICU.

---

## 12. Analytics / telemetry events

Privacy-safe (no PHI in event props — [`./16`](./16-auth-security-and-privacy.md)). Names dot-cased.

| Event | Props | Why |
|---|---|---|
| `library.exercises.viewed` | `filterCount`, `offline` | engagement / offline usage |
| `library.foods.viewed` | `filterCount`, `offline` | |
| `library.search` | `area:'exercise'\|'food'`, `hasQuery`, `resultBucket` | search quality |
| `library.filter.applied` | `area`, `facet`, `valueCount` | which filters matter |
| `library.movement.opened` | `exerciseId`, `offline` | content interest |
| `library.food.opened` | `foodId`, `offline` | |
| `library.altMovement.followed` | `fromId`, `toId` | safety-fallback discovery |
| `asset.placeholder.rendered` | `entityType`, `status`, `kind` | placeholder coverage |
| `asset.media.cacheMiss` | `assetId`, `offline` | SW media health |
| `admin.library.saved` | `area`, `created` | (controller) |
| `admin.assets.generate.requested` | `entityType`, `queued`, `batchId` | (controller) batch usage |
| `asset.job.completed` | `status`, `attempts`, `durationMs` | (server) batch reliability |

---

## 13. Acceptance criteria / Definition of Done

- [ ] Migrations create `exercise_library`, `food_library`, `assets`, `asset_generation_jobs` with all columns, enums, FKs, and GIN indexes exactly per [`./11`](./11-data-model-and-api.md); `drizzle-kit` migration is reversible-safe and CI-clean.
- [ ] `GET /v1/library/exercises` honors `muscle`/`difficulty`/`equipment`/`excludeCondition`/`q`/`sort`/cursor; `excludeCondition` provably **removes contraindicated movements** via GIN (integration test). `GET /v1/library/foods` honors `category`/`tag`/`excludeAllergen`/`costTier`/`q`/`sort`; `excludeAllergen` provably removes allergen-bearing foods.
- [ ] Every library list/detail response embeds a resolved `asset` block (no N+1); `altText` resolves per locale with en fallback.
- [ ] `ETag`/`304` works on both list endpoints; library bootstrap is SWR-cached at the SW.
- [ ] Admin CRUD enforces: valid condition/allergen codes, existing+active `alt_movement_id`, unique `slug`; **delete = soft (`active=false`)**; every write emits an `audit_log` row.
- [ ] Creating a library entity **auto-creates** an `assets` row `status:'placeholder'` with a schema-valid `AssetPrompt` (brand `palette.primary='#238B45'`, required negatives present, alt text non-empty). **Every** `assets` row in the DB has a valid `AssetPrompt` (CI assert over seed).
- [ ] `<PlaceholderAsset>` renders all three states (`placeholder`/`generating`/`ready`) from a real `assets` row + `AssetPrompt`, **reserves aspect-ratio space (CLS ≈ 0)**, exposes `role="img"` + localized `aria-label`, and works **offline** (no network). Aligns with [`./12`](./12-design-system-and-ui.md) §11.5 DoD.
- [ ] app-frontend: `#/library/exercises` and `#/library/foods` render from Dexie; filters/sort drive `?filter=&sort=` (REPLACE); opening an item drives `?panel=…&id=…` (PUSH); a **deep link to a filtered + paneled URL restores exactly that state, offline**; native Back closes the panel and restores list scroll.
- [ ] Libraries are pre-pulled into Dexie on first sync and **survive a user-switch wipe** (user-agnostic); offline browse works with the network fully disabled (e2e).
- [ ] `POST /v1/admin/assets/generate` enqueues `asset_generation_jobs` from persisted prompts and returns `{ batchId, queued }`; the **batch flow is idempotent** (re-run skips `ready`) and **retryable from the persisted prompt** (a `failed` job re-runs with no re-authoring), validated end-to-end against **MinIO** in dev (queued → generating → uploaded → ready → asset `storage_url` set).
- [ ] No client bundle (app or controller) contains any provider key or image/video generation SDK; generation is server-only (bundle assertion, [`./15`](./15-ai-and-asset-pipeline.md) §11).
- [ ] Seed pack is idempotent (re-run = no dupes; upsert by `slug`), seeds movements + foods **each with a placeholder asset + AssetPrompt**, and references only valid condition/allergen codes; `bun run seed:libraries` succeeds clean.
- [ ] i18n: all library/admin keys present in `en`; `bn` keys present (may equal en) → no raw keys, no blanks at runtime.

---

## 14. Test plan

Per [`./18`](./18-testing-quality-and-devops.md) (`bun test` server, vitest + Testing Library frontend, Playwright e2e).

**Server unit (`bun test`)**
- [ ] Filter builders: each of `muscle`/`difficulty`/`equipment`/`excludeCondition`/`q`/`sort`/cursor produces correct SQL/results; `excludeCondition`/`excludeAllergen` exclude via GIN; empty/edge filters.
- [ ] `authorExercisePrompt`/`authorFoodPrompt`: output passes `AssetPrompt.parse`, `palette.primary==='#238B45'`, required negatives present, non-empty `altTextEn`, correct `kind`/`aspectRatio`.
- [ ] `createPlaceholderAsset` links `entity.asset_id` and sets `status:'placeholder'`.
- [ ] Job orchestration: `enqueueGeneration` is idempotent (skips `ready`, no double-enqueue of live jobs); `runJob` happy path (stub) sets asset `ready` + `storage_url`; failure path reverts asset to `placeholder`, increments `attempts`, sets job `failed`; **retry re-runs from persisted prompt only**.
- [ ] Admin validation: bad condition/allergen code, missing/inactive `alt_movement_id`, duplicate `slug` → `validation_error`; delete sets `active=false` (not removed).

**Server integration**
- [ ] Library list/detail endpoints (user) incl. `ETag`/`304`, embedded `asset`, locale alt text; unknown codes → `validation_error`.
- [ ] Admin CRUD round-trip + **`audit_log` row written** per write.
- [ ] `POST /v1/admin/assets/generate` → jobs created, asset → `generating`; run worker (stub) → asset `ready` with **MinIO** upload (dev compose); `GET /v1/assets/:id` then `/media` → `302` signed URL when ready, `409` while not.
- [ ] Auth: user cannot hit `/v1/admin/*` (403); media `409`/`404` paths.

**Seed validation (CI)**
- [ ] `seed:libraries` idempotent (run twice → identical counts); every seeded `assets.prompt` passes `AssetPrompt.parse`; every `contraindications`/`allergens` code exists in its catalog; every `alt_movement_id` resolves.

**Frontend component (vitest + Testing Library)**
- [ ] `<PlaceholderAsset>` all 3 states; aspect-ratio box reserved (no CLS); `role="img"` + localized aria-label; offline (no fetch) renders placeholder; `ready` renders `<img>`/video affordance.
- [ ] `ExerciseCard`/`FoodCard`/`MovementDetailPanel`/`FoodDetailPanel` render from a mock Dexie row incl. allergens/contraindications/nutrition.
- [ ] `LibraryFilters` writes `?filter`/`?sort` (REPLACE) and restores from URL; panel mounts purely from `?panel=…&id=…`.

**E2E (Playwright)**
- [ ] **Offline browse:** seed Dexie → go offline → navigate `#/library/foods?filter=veg,low_sodium` → results render → open `?panel=food&id=…` → detail renders → native Back closes panel, list scroll restored — **all with network blocked**.
- [ ] Deep-link a filtered+paneled URL cold (offline) → exact state restored.
- [ ] Filter REPLACE vs panel PUSH history semantics verified (`useNavigationType`).

**Controller (vitest + Playwright)**
- [ ] Create/edit an exercise + food (incl. `name_bn`, contraindications, alt movement, nutrition, allergens); save → list reflects; placeholder asset shown.
- [ ] "Generate asset" → `202` → `/assets/jobs` monitor shows the job; retry-failed action.

---

## 15. Risks & mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Library too thin → Stage-4 safety refill (step 5) can't find safe replacements | Plans fall back to templates too often | Seed a **breadth-first** initial set: ≥1 safe alternative per common condition bucket (HTN/diabetes/CKD/pregnancy) per meal slot & movement pattern; CI asserts refill coverage per condition. |
| Wrong/missing `contraindications` or `allergens` codes | A contraindicated movement / allergen food could reach a plan | Validate codes ⊆ catalogs on **write and seed**; GIN-filter at query time; Stage-4 safety layer is the second deterministic guard (defense in depth, [`./15`](./15-ai-and-asset-pipeline.md) §6.1). |
| `alt_movement_id` cycles / dangling refs | Refill loops or nulls | On write, require alt exists+active and is **different**; seed check forbids cycles (alt graph is a DAG). |
| Placeholder looks "broken" → users distrust the app | Churn | Branded gradient + entity icon + "AI art coming soon" label + correct alt text; **never** a broken-image glyph; CLS ≈ 0 (reserved aspect box). |
| Asset batch run hammers provider / costs spike (future) | Cost | Bounded concurrency, idempotent (skip `ready`), batch by `batchId`, retry caps; generation **only** via admin endpoint/CLI, never client (locked #6/#10). |
| Pull-only catalog bloats first sync on slow Dhaka networks | Slow cold start | Libraries are **non-blocking** for the daily loop; paginated pull; SWR + SW precache; text-only metadata (media lazy + SW cache-first). |
| Locale gaps: `name_bn` missing | Bangla users see en | en fallback is the policy ([`./17`](./17-i18n-and-localization.md)); admin can fill `name_bn` later; no raw keys ever. |
| Two stages name the library i18n owner differently (`library` in [`./13`](./13-url-routing-and-navigation.md) vs `plan` in [`./17`](./17-i18n-and-localization.md)) | Drift | **[`./17`](./17-i18n-and-localization.md) is authoritative for namespaces** → library copy lives under `plan`. Flagged here; routing doc's `library` label is informal. |

---

*Next: [`./stage-04-ai-plans-and-safety-layer.md`](./stage-04-ai-plans-and-safety-layer.md) consumes these catalogs — the safety layer reads `exercise_library.contraindications` / `food_library.allergens` + nutrition to evaluate & refill AI drafts, and plan-attached assets reuse this same `assets`/`AssetPrompt`/`<PlaceholderAsset>` machinery.*
