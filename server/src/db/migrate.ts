import { closeDb, sql } from "./client";

await sql`create extension if not exists pgcrypto`;
await sql`create extension if not exists citext`;

await sql`
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  phone citext not null unique,
  name text not null,
  password_hash text not null,
  role text not null default 'user',
  locale text not null default 'en',
  theme text not null default 'system',
  subscription_tier text not null default 'free',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
)`;

await sql`alter table users add column if not exists failed_login_count int not null default 0`;
await sql`alter table users add column if not exists locked_until timestamptz`;
await sql`alter table users add column if not exists last_login_at timestamptz`;
await sql`alter table users add column if not exists last_login_ip text`;

await sql`
create table if not exists profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references users(id) on delete cascade,
  age int,
  sex text,
  height_cm numeric(5,1),
  weight_kg numeric(5,1),
  goal text,
  activity_level text,
  budget_tier text default 'economy',
  conditions jsonb not null default '[]'::jsonb,
  allergies jsonb not null default '[]'::jsonb,
  food_likes jsonb not null default '[]'::jsonb,
  food_dislikes jsonb not null default '[]'::jsonb,
  home_objects jsonb not null default '[]'::jsonb,
  conservative_mode boolean not null default false,
  updated_at timestamptz not null default now()
)`;

await sql`
create table if not exists intake_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references users(id) on delete cascade,
  status text not null default 'not_started',
  answers jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
)`;

await sql`
create table if not exists food_library (
  id uuid primary key default gen_random_uuid(),
  name_en text not null,
  name_bn text,
  category text not null,
  calories numeric(8,2) not null,
  protein numeric(8,2) not null,
  carbs numeric(8,2) not null,
  fat numeric(8,2) not null,
  allergens jsonb not null default '[]'::jsonb,
  budget_tier text not null default 'economy',
  prompt jsonb not null default '{}'::jsonb,
  active boolean not null default true
)`;

await sql`
create table if not exists exercise_library (
  id uuid primary key default gen_random_uuid(),
  name_en text not null,
  name_bn text,
  difficulty text not null,
  minutes int not null,
  muscles jsonb not null default '[]'::jsonb,
  contraindications jsonb not null default '[]'::jsonb,
  equipment jsonb not null default '[]'::jsonb,
  prompt jsonb not null default '{}'::jsonb,
  active boolean not null default true
)`;

await sql`
create table if not exists plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  type text not null,
  stage text not null default 'foundation',
  status text not null default 'active',
  title text not null,
  summary text not null,
  payload jsonb not null,
  safety jsonb not null,
  created_at timestamptz not null default now()
)`;

await sql`
create table if not exists tracking_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  kind text not null,
  value numeric(10,2),
  note text,
  logged_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
)`;

await sql`
create table if not exists subscriptions (
  user_id uuid primary key references users(id) on delete cascade,
  tier text not null default 'free',
  status text not null default 'active',
  expires_at timestamptz,
  updated_at timestamptz not null default now()
)`;

await sql`
create table if not exists community_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id) on delete set null,
  author_name text not null,
  body text not null,
  created_at timestamptz not null default now()
)`;

await sql`
create table if not exists feature_flags (
  key text primary key,
  enabled boolean not null default false,
  rollout jsonb not null default '{}'::jsonb,
  description text,
  updated_at timestamptz not null default now()
)`;

await sql`
create table if not exists device_pings (
  id uuid primary key,
  user_id uuid references users(id) on delete cascade,
  device_id text not null,
  note text not null,
  version int not null default 1,
  updated_at timestamptz not null default now(),
  _deleted boolean not null default false
)`;

await sql`
create table if not exists op_dedup (
  op_id text primary key,
  user_id uuid,
  seen_at timestamptz not null default now()
)`;

await sql`
create table if not exists change_log (
  server_seq bigserial primary key,
  user_id uuid,
  entity text not null,
  entity_id uuid not null,
  op text not null,
  payload jsonb not null,
  changed_at timestamptz not null default now()
)`;

await sql`
create table if not exists audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references users(id) on delete set null,
  action text not null,
  target_type text,
  target_id text,
  ip text,
  user_agent text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
)`;

await sql`create index if not exists change_log_seq_idx on change_log(server_seq)`;
await sql`create index if not exists plans_user_idx on plans(user_id, created_at desc)`;
await sql`create index if not exists tracking_user_idx on tracking_logs(user_id, logged_at desc)`;
await sql`create index if not exists audit_logs_created_idx on audit_logs(created_at desc)`;

console.log("Database migrated");
await closeDb();
