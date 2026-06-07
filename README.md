# Ohonik Care

A personalised, safety-first health & fitness coach, built for Bangladesh — AI-generated, condition-aware diet plans built on Bangladeshi food, plus home/no-equipment exercise plans, with a deterministic safety layer over all AI output. Offline-first, bilingual (English now, Bangla later), tablet/mobile-optimised.

## Running the app

```bash
bun install
bun run db:migrate
bun run db:seed
bun run dev
```

Open:

- app: http://localhost:5173
- controller: http://localhost:3001
- API: http://localhost:8787/health

Create a dedicated local Postgres database (for example `ohonik_care`) and set
`DATABASE_URL` in ignored `.env`. Do not commit secrets into `.env`.

## Production hardening

- Protect `controller-frontend` with admin login. Optionally add platform Basic Auth by setting
  `CONTROLLER_BASIC_AUTH_USER` and `CONTROLLER_BASIC_AUTH_PASSWORD`.
- Create the first admin with `ADMIN_PHONE`, `ADMIN_NAME`, `ADMIN_PASSWORD`, then run
  `bun run db:create-admin`.
- Run `bun run db:backup` from a scheduler. Store resulting dumps outside the app host and test
  restore before launch.
- API exposes `/health` for liveness and `/ready` for DB/storage readiness. Admin-only health and
  audit endpoints live under `/v1/admin/*`.
- Rotate any key pasted into chat before deployment.

## Repository layout (target)

A **monorepo** with shared packages:

| Path | What |
|---|---|
| `/server` | Bun + Hono + Drizzle API server (PostgreSQL) |
| `/app-frontend` | React 19 + Vite + Tailwind v4 PWA — offline-first, **hash routing**, wrapped later via Capacitor/Ionic |
| `/controller-frontend` | Next.js (static export) admin app — manage users, content, safety rules, assets |
| `/packages/*` | `@ohonik/types`, `@ohonik/api-client`, `@ohonik/design-system`, `@ohonik/i18n` |

## Documentation

- **Product / business / research** — [`documentation/plan.md`](documentation/plan.md), [`documentation/user-journey.md`](documentation/user-journey.md), [`documentation/research-data.md`](documentation/research-data.md)
- **Development plan (build straight from this)** — [`documentation/development/`](documentation/development/), start at [`00-index-and-overview.md`](documentation/development/00-index-and-overview.md)

### Locked engineering decisions

1. Monorepo + shared packages; each app builds standalone.
2. Backend: latest **Bun** + **TypeScript** + **PostgreSQL** (Drizzle, Hono, Zod).
3. app-frontend: **React 19** + **Vite** + **Tailwind v4**, **hash routing only**, **offline-first** via **Dexie + outbox sync**.
4. controller-frontend: **Next.js** with `output: 'export'` → 100% static, admin-only.
5. **URL-driven everything**: steps, modals, drawers, sheets, tabs, filters all encoded in hash + query params so the mobile native Back button works.
6. AI = **OpenAI**, server-side only, behind a swappable adapter. **AI proposes, the deterministic safety layer disposes.**
7. Auth = **phone + name + password** (login: phone + password). No OTP now, but OTP-ready hooks.
8. **Light + dark** mode; **English now**, Bangla scaffolded.
9. All exercise/food/illustrative media is **AI-generated later** — render branded placeholders now, but persist a precise **asset prompt JSON** for each.

> The build sequence is **Stage 0 → Stage 10**. See [`documentation/development/00-index-and-overview.md`](documentation/development/00-index-and-overview.md) for the stage map, dependency graph, and cross-cutting reference specs.
