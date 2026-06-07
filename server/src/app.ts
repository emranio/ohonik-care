import {
  AdminOverviewSchema,
  AuthResponseSchema,
  ExerciseSchema,
  FoodSchema,
  IntakeSaveRequestSchema,
  LoginRequestSchema,
  PlanGenerateRequestSchema,
  PlanSchema,
  type Profile,
  ProfileSchema,
  PushRequestSchema,
  RegisterRequestSchema,
  type SafetyEvaluation,
  TrackingCreateRequestSchema,
  UserSchema,
} from "@ohonik/types";
import { type Context, Hono } from "hono";
import { cors } from "hono/cors";
import { getAiProvider } from "./ai/provider";
import { sql } from "./db/client";
import { corsOrigins, env } from "./env";
import { clientIp, writeAudit } from "./lib/audit";
import { hashPassword, signAccessToken, verifyPassword } from "./lib/auth";
import {
  currentUser,
  type HonoEnv,
  jsonError,
  requireAdmin,
  requireUser,
  toApiError,
} from "./lib/http";
import { requestLogger } from "./lib/logger";
import { rateLimit } from "./lib/rate-limit";
import { evaluateSafety } from "./safety/engine";

export const app = new Hono<HonoEnv>();

app.use("*", requestLogger);
app.use("*", async (c, next) => {
  await next();
  c.header("x-content-type-options", "nosniff");
  c.header("x-frame-options", "DENY");
  c.header("referrer-policy", "no-referrer");
  c.header("permissions-policy", "camera=(), microphone=(), geolocation=()");
  if (new URL(c.req.url).pathname.startsWith("/v1/auth")) c.header("cache-control", "no-store");
});
app.use(
  "*",
  cors({
    origin: (origin) => (origin && corsOrigins.includes(origin) ? origin : ""),
    allowHeaders: ["content-type", "authorization", "x-device-id", "accept-language"],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  }),
);
app.use("*", rateLimit);

app.onError((error, c) => {
  const apiError = toApiError(error);
  if (apiError.status >= 500) console.error(error);
  return c.json(apiError.body, apiError.status as any);
});

app.get("/health", (c) =>
  c.json({
    ok: true,
    version: "0.1.0",
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  }),
);

app.get("/ready", async (c) => {
  const started = performance.now();
  try {
    await sql`select 1`;
    return c.json({
      ok: true,
      db: true,
      storage: true,
      checks: {
        db: { ok: true, latencyMs: Math.round(performance.now() - started) },
        storage: { ok: true, provider: "not_configured" },
      },
    });
  } catch {
    return c.json(
      {
        ok: false,
        db: false,
        storage: false,
        checks: { db: { ok: false, latencyMs: Math.round(performance.now() - started) } },
      },
      503 as any,
    );
  }
});

app.post("/v1/auth/register", async (c) => {
  const body = RegisterRequestSchema.parse(await c.req.json());
  const phone = normalizePhone(body.phone);
  const passwordHash = await hashPassword(body.password);
  const rows = await sql`
    insert into users (phone, name, password_hash)
    values (${phone}, ${body.name.trim()}, ${passwordHash})
    returning id, phone, name, role, locale, theme, subscription_tier as "subscriptionTier"
  `.catch((error) => {
    if (String(error).includes("duplicate"))
      throw jsonError("phone_exists", "Phone already registered", 409);
    throw error;
  });
  const user = UserSchema.parse(rows[0]);
  await sql`insert into subscriptions (user_id, tier, status) values (${user.id}, 'free', 'active') on conflict do nothing`;
  await sql`insert into intake_sessions (user_id) values (${user.id}) on conflict do nothing`;
  await writeAudit(c, {
    action: "auth.register",
    actor: user,
    targetType: "user",
    targetId: user.id,
  });
  const accessToken = await signAccessToken(user.id);
  return c.json(AuthResponseSchema.parse({ user, accessToken }));
});

app.post("/v1/auth/login", async (c) => {
  const body = LoginRequestSchema.parse(await c.req.json());
  const user = await authenticatePassword(c, body);
  const accessToken = await signAccessToken(user.id);
  return c.json(AuthResponseSchema.parse({ user, accessToken }));
});

app.post("/v1/admin/auth/login", async (c) => {
  const body = LoginRequestSchema.parse(await c.req.json());
  const user = await authenticatePassword(c, body, { adminOnly: true });
  const accessToken = await signAccessToken(user.id, "8h");
  return c.json(AuthResponseSchema.parse({ user, accessToken }));
});

app.get("/v1/auth/me", async (c) => {
  const user = await currentUser(c);
  if (!user) throw jsonError("unauthorized", "Authentication required", 401);
  return c.json(UserSchema.parse(user));
});

app.get("/v1/admin/me", requireAdmin, async (c) => c.json(UserSchema.parse(c.get("user"))));

app.get("/v1/profile", requireUser, async (c) => {
  const user = c.get("user");
  const rows = await sql`select * from profiles where user_id = ${user.id}`;
  return c.json(profileFromRow(rows[0] ?? {}));
});

app.put("/v1/profile", requireUser, async (c) => {
  const user = c.get("user");
  const body = ProfileSchema.partial().parse(await c.req.json());
  const conservativeMode = Boolean(body.conservativeMode || body.conditions?.some(isRedFlag));
  const rows = await sql`
    insert into profiles (
      user_id, age, sex, height_cm, weight_kg, goal, activity_level, budget_tier,
      conditions, allergies, food_likes, food_dislikes, home_objects, conservative_mode
    )
    values (
      ${user.id}, ${body.age ?? null}, ${body.sex ?? null}, ${body.heightCm ?? null},
      ${body.weightKg ?? null}, ${body.goal ?? null}, ${body.activityLevel ?? null},
      ${body.budgetTier ?? "economy"}, ${sql.json(body.conditions ?? [])},
      ${sql.json(body.allergies ?? [])}, ${sql.json(body.foodLikes ?? [])},
      ${sql.json(body.foodDislikes ?? [])}, ${sql.json(body.homeObjects ?? [])},
      ${conservativeMode}
    )
    on conflict (user_id) do update set
      age = excluded.age,
      sex = excluded.sex,
      height_cm = excluded.height_cm,
      weight_kg = excluded.weight_kg,
      goal = excluded.goal,
      activity_level = excluded.activity_level,
      budget_tier = excluded.budget_tier,
      conditions = excluded.conditions,
      allergies = excluded.allergies,
      food_likes = excluded.food_likes,
      food_dislikes = excluded.food_dislikes,
      home_objects = excluded.home_objects,
      conservative_mode = excluded.conservative_mode,
      updated_at = now()
    returning *
  `;
  return c.json(profileFromRow(rows[0]));
});

app.get("/v1/intake", requireUser, async (c) => {
  const user = c.get("user");
  const rows = await sql`
    insert into intake_sessions (user_id)
    values (${user.id})
    on conflict (user_id) do update set updated_at = intake_sessions.updated_at
    returning id, status, answers, updated_at
  `;
  return c.json(intakeFromRow(rows[0]));
});

app.post("/v1/intake", requireUser, async (c) => {
  const user = c.get("user");
  const body = IntakeSaveRequestSchema.parse(await c.req.json());
  const existing = await sql`select answers from intake_sessions where user_id = ${user.id}`;
  const answers = { ...(existing[0]?.answers ?? {}), [body.step]: body.answers };
  const rows = await sql`
    insert into intake_sessions (user_id, status, answers)
    values (${user.id}, ${body.completed ? "completed" : "in_progress"}, ${sql.json(answers)})
    on conflict (user_id) do update set
      status = excluded.status,
      answers = excluded.answers,
      updated_at = now()
    returning id, status, answers, updated_at
  `;
  await projectProfileFromIntake(user.id, answers);
  return c.json(intakeFromRow(rows[0]));
});

app.get("/v1/library/foods", async (c) => {
  const rows = await sql`
    select id, name_en as "nameEn", name_bn as "nameBn", category, calories::float,
      protein::float, carbs::float, fat::float, allergens, budget_tier as "budgetTier", prompt
    from food_library where active order by category, name_en
  `;
  return c.json(FoodSchema.array().parse(rows));
});

app.get("/v1/library/exercises", async (c) => {
  const rows = await sql`
    select id, name_en as "nameEn", name_bn as "nameBn", difficulty, minutes,
      muscles, contraindications, equipment, prompt
    from exercise_library where active order by difficulty, name_en
  `;
  return c.json(ExerciseSchema.array().parse(rows));
});

app.post("/v1/plans/generate", requireUser, async (c) => {
  const user = c.get("user");
  const request = PlanGenerateRequestSchema.parse(await c.req.json());
  const profileRows = await sql`select * from profiles where user_id = ${user.id}`;
  const profile = profileFromRow(profileRows[0] ?? {});
  const aiDraft = await getAiProvider()
    .generatePlan({ profile, request })
    .catch((error) => ({
      provider_error: error instanceof Error ? error.message : "provider_error",
    }));
  const safety = evaluateSafety(profile, aiDraft);
  if (safety.outcome === "blocked") {
    await writeAudit(c, {
      action: "plan.generate.blocked",
      actor: user,
      targetType: "user",
      targetId: user.id,
      metadata: { type: request.type, violations: safety.violations },
    });
    throw jsonError(
      "medical_review_required",
      "Medical review required before generating this plan.",
      409,
    );
  }
  const payload =
    request.type === "diet"
      ? await buildDietPayload(profile, safety)
      : await buildExercisePayload(profile, safety);
  const title = request.type === "diet" ? "Bangladeshi balanced diet plan" : "Home workout plan";
  const summary =
    request.type === "diet"
      ? "Familiar meals, safer portions, allergen exclusions, and budget-aware swaps."
      : "No-equipment sessions using home objects, warmups, cooldowns, and conservative safety notes.";
  const rows = await sql`
    insert into plans (user_id, type, stage, status, title, summary, payload, safety)
    values (
      ${user.id}, ${request.type}, ${request.stage}, 'active',
      ${title}, ${summary}, ${safeJson(payload)}, ${safeJson(safety)}
    )
    returning id, type, stage, status, title, summary, payload, safety, created_at::text as "createdAt"
  `;
  return c.json(PlanSchema.parse(rows[0]));
});

app.get("/v1/plans/active", requireUser, async (c) => {
  const user = c.get("user");
  const rows = await sql`
    select id, type, stage, status, title, summary, payload, safety, created_at::text as "createdAt"
    from plans where user_id = ${user.id} and status = 'active'
    order by created_at desc
  `;
  return c.json(PlanSchema.array().parse(rows));
});

app.get("/v1/tracking", requireUser, async (c) => {
  const user = c.get("user");
  const rows = await sql`
    select id, kind, value::float, note, logged_at as "loggedAt", updated_at as "updatedAt"
    from tracking_logs where user_id = ${user.id}
    order by logged_at desc limit 100
  `;
  return c.json(rows);
});

app.post("/v1/tracking", requireUser, async (c) => {
  const user = c.get("user");
  const body = TrackingCreateRequestSchema.parse(await c.req.json());
  const rows = await sql`
    insert into tracking_logs (user_id, kind, value, note)
    values (${user.id}, ${body.kind}, ${body.value ?? null}, ${body.note ?? null})
    returning id, kind, value::float, note, logged_at as "loggedAt", updated_at as "updatedAt"
  `;
  return c.json(rows[0]);
});

app.get("/v1/progress/summary", requireUser, async (c) => {
  const user = c.get("user");
  const rows = await sql`
    select kind, count(*)::int as count from tracking_logs where user_id = ${user.id} group by kind
  `;
  return c.json({ stage: "foundation", streak: 3, logs: rows });
});

app.get("/v1/community/posts", async (c) => {
  const rows = await sql`
    select id, author_name as "authorName", body, created_at as "createdAt"
    from community_posts order by created_at desc limit 20
  `;
  return c.json(rows);
});

app.get("/v1/subscriptions/me", requireUser, async (c) => {
  const user = c.get("user");
  const rows =
    await sql`select tier, status, expires_at as "expiresAt" from subscriptions where user_id = ${user.id}`;
  const tier = rows[0]?.tier ?? "free";
  return c.json({
    tier,
    status: rows[0]?.status ?? "active",
    features: featuresForTier(tier),
    expiresAt: rows[0]?.expiresAt ?? null,
  });
});

app.post("/v1/subscriptions/checkout", requireUser, async (c) => {
  const user = c.get("user");
  const body = (await c.req.json()) as { tier?: string };
  const tier = body.tier === "premium_plus" ? "premium_plus" : "premium";
  const rows = await sql`
    insert into subscriptions (user_id, tier, status, expires_at)
    values (${user.id}, ${tier}, 'active', now() + interval '30 days')
    on conflict (user_id) do update set
      tier = excluded.tier,
      status = 'active',
      expires_at = excluded.expires_at,
      updated_at = now()
    returning tier, status, expires_at as "expiresAt"
  `;
  return c.json({ ...rows[0], features: featuresForTier(tier) });
});

app.get("/v1/admin/overview", requireAdmin, async (c) => {
  const [users, plans, logs, foods, exercises, auditLogs] = await Promise.all([
    sql`select count(*)::int as count from users`,
    sql`select count(*)::int as count from plans`,
    sql`select count(*)::int as count from tracking_logs`,
    sql`select count(*)::int as count from food_library`,
    sql`select count(*)::int as count from exercise_library`,
    sql`select count(*)::int as count from audit_logs`,
  ]);
  return c.json(
    AdminOverviewSchema.parse({
      users: users[0]?.count ?? 0,
      plans: plans[0]?.count ?? 0,
      logs: logs[0]?.count ?? 0,
      foods: foods[0]?.count ?? 0,
      exercises: exercises[0]?.count ?? 0,
      auditLogs: auditLogs[0]?.count ?? 0,
    }),
  );
});

app.get("/v1/admin/health", requireAdmin, async (c) => {
  const started = performance.now();
  await sql`select 1`;
  return c.json({
    ok: true,
    db: true,
    dbLatencyMs: Math.round(performance.now() - started),
    uptimeSeconds: Math.round(process.uptime()),
    rateLimits: {
      generalPerMinute: env.RATE_LIMIT_GENERAL_PER_MINUTE,
      authPerMinute: env.RATE_LIMIT_AUTH_PER_MINUTE,
      planPerHour: env.RATE_LIMIT_PLAN_PER_HOUR,
    },
    backup: {
      configured: Boolean(env.BACKUP_DIR),
      retentionDays: env.BACKUP_RETENTION_DAYS,
    },
  });
});

app.get("/v1/admin/audit", requireAdmin, async (c) => {
  const rows = await sql`
    select id, action, target_type as "targetType", target_id as "targetId",
      ip, user_agent as "userAgent", metadata, created_at as "createdAt"
    from audit_logs
    order by created_at desc
    limit 100
  `;
  return c.json(rows);
});

app.get("/v1/admin/stats/users", requireAdmin, async (c) => {
  const [users, admins, locked] = await Promise.all([
    sql`select count(*)::int as count from users`,
    sql`select count(*)::int as count from users where role = 'admin'`,
    sql`select count(*)::int as count from users where locked_until > now()`,
  ]);
  return c.json({
    users: users[0]?.count ?? 0,
    admins: admins[0]?.count ?? 0,
    locked: locked[0]?.count ?? 0,
  });
});

app.post("/v1/sync/push", async (c) => {
  const body = PushRequestSchema.parse(await c.req.json());
  const user = await currentUser(c);
  const results = [];
  for (const op of body.ops) {
    const seen = await sql`select op_id from op_dedup where op_id = ${op.op_id}`;
    if (seen.length) {
      results.push({
        op_id: op.op_id,
        status: "duplicate",
        entity: op.entity,
        entity_id: op.entity_id,
      });
      continue;
    }
    if (op.entity !== "device_pings") {
      results.push({
        op_id: op.op_id,
        status: "rejected",
        entity: op.entity,
        entity_id: op.entity_id,
        message: "Unsupported Stage 0 entity",
      });
      continue;
    }
    const payload = op.payload as { note?: string };
    const rows = await sql`
      insert into device_pings (id, user_id, device_id, note, version, updated_at, _deleted)
      values (${op.entity_id}, ${user?.id ?? null}, ${body.device_id}, ${payload.note ?? ""}, 1, now(), ${op.op === "delete"})
      on conflict (id) do update set
        note = excluded.note,
        version = device_pings.version + 1,
        updated_at = now(),
        _deleted = excluded._deleted
      returning *
    `;
    await sql`insert into op_dedup (op_id, user_id) values (${op.op_id}, ${user?.id ?? null})`;
    await sql`
      insert into change_log (user_id, entity, entity_id, op, payload)
      values (${user?.id ?? null}, 'device_pings', ${op.entity_id}, ${op.op}, ${safeJson(rows[0] ?? {})})
    `;
    results.push({
      op_id: op.op_id,
      status: "applied",
      entity: op.entity,
      entity_id: op.entity_id,
      server_version: Number(rows[0]?.version ?? 1),
    });
  }
  return c.json({ results, server_time: new Date().toISOString() });
});

app.get("/v1/sync/pull", async (c) => {
  const since = Number(c.req.query("since") ?? 0);
  const rows = await sql`
    select server_seq::int, entity, entity_id::text, op, payload
    from change_log
    where server_seq > ${since}
    order by server_seq asc
    limit 100
  `;
  const next = rows.at(-1)?.server_seq ?? since;
  return c.json({
    changes: rows,
    next_cursor: next,
    has_more: rows.length === 100,
    server_time: new Date().toISOString(),
  });
});

async function authenticatePassword(
  c: Context<HonoEnv>,
  body: { phone: string; password: string },
  options: { adminOnly?: boolean } = {},
) {
  const phone = normalizePhone(body.phone);
  const rows = await sql`
    select id, phone, name, password_hash, role, locale, theme,
      subscription_tier as "subscriptionTier", failed_login_count, locked_until
    from users
    where phone = ${phone}
  `;
  const row = rows[0];
  if (!row) {
    await writeAudit(c, {
      action: options.adminOnly ? "admin.login.unknown_phone" : "auth.login.unknown_phone",
      metadata: { phoneSuffix: phone.slice(-4) },
    });
    throw jsonError("invalid_credentials", "Invalid phone or password", 401);
  }

  if (row.locked_until && new Date(row.locked_until).getTime() > Date.now()) {
    await writeAudit(c, {
      action: options.adminOnly ? "admin.login.locked" : "auth.login.locked",
      targetType: "user",
      targetId: row.id,
      metadata: { phoneSuffix: phone.slice(-4) },
    });
    throw jsonError("account_locked", "Account locked. Try again later.", 423);
  }

  const valid = await verifyPassword(body.password, row.password_hash);
  if (!valid) {
    const failedCount = Number(row.failed_login_count ?? 0) + 1;
    const lockedUntil =
      failedCount >= env.AUTH_LOCKOUT_THRESHOLD
        ? new Date(Date.now() + env.AUTH_LOCKOUT_MINUTES * 60_000)
        : null;
    await sql`
      update users
      set failed_login_count = ${failedCount}, locked_until = ${lockedUntil}, updated_at = now()
      where id = ${row.id}
    `;
    await writeAudit(c, {
      action: options.adminOnly ? "admin.login.failed" : "auth.login.failed",
      targetType: "user",
      targetId: row.id,
      metadata: { failedCount, locked: Boolean(lockedUntil) },
    });
    throw jsonError("invalid_credentials", "Invalid phone or password", 401);
  }

  if (options.adminOnly && row.role !== "admin") {
    await writeAudit(c, {
      action: "admin.login.forbidden_role",
      targetType: "user",
      targetId: row.id,
      metadata: { role: row.role },
    });
    throw jsonError("invalid_credentials", "Invalid phone or password", 401);
  }

  await sql`
    update users
    set failed_login_count = 0, locked_until = null, last_login_at = now(),
      last_login_ip = ${clientIp(c)}, updated_at = now()
    where id = ${row.id}
  `;
  const user = UserSchema.parse(row);
  await writeAudit(c, {
    action: options.adminOnly ? "admin.login.success" : "auth.login.success",
    actor: user,
    targetType: "user",
    targetId: user.id,
  });
  return user;
}

function normalizePhone(phone: string) {
  return phone.replace(/[\s-]/g, "").trim();
}

function isRedFlag(code: string) {
  return [
    "pregnancy",
    "ckd",
    "heart_disease",
    "diabetes_uncontrolled",
    "hypertension_severe",
    "eating_disorder_history",
    "under_18",
  ].includes(code);
}

function profileFromRow(row: any) {
  return ProfileSchema.parse({
    id: row.id,
    userId: row.user_id,
    age: row.age ?? undefined,
    sex: row.sex ?? undefined,
    heightCm: row.height_cm ? Number(row.height_cm) : undefined,
    weightKg: row.weight_kg ? Number(row.weight_kg) : undefined,
    goal: row.goal ?? undefined,
    activityLevel: row.activity_level ?? undefined,
    budgetTier: row.budget_tier ?? "economy",
    conditions: row.conditions ?? [],
    allergies: row.allergies ?? [],
    foodLikes: row.food_likes ?? [],
    foodDislikes: row.food_dislikes ?? [],
    homeObjects: row.home_objects ?? [],
    conservativeMode: row.conservative_mode ?? false,
    updatedAt: row.updated_at?.toISOString?.() ?? row.updated_at,
  });
}

function intakeFromRow(row: any) {
  return {
    id: row.id,
    status: row.status,
    answers: row.answers ?? {},
    updatedAt: row.updated_at?.toISOString?.() ?? row.updated_at,
  };
}

async function projectProfileFromIntake(userId: string, answers: Record<string, unknown>) {
  const flat = Object.assign({}, ...Object.values(answers).filter(Boolean)) as Record<
    string,
    unknown
  >;
  const conditions = Array.isArray(flat.conditions) ? flat.conditions.map(String) : [];
  const allergies = Array.isArray(flat.allergies) ? flat.allergies.map(String) : [];
  const conservativeMode = conditions.some(isRedFlag);
  await sql`
    insert into profiles (
      user_id, age, sex, height_cm, weight_kg, goal, activity_level, budget_tier,
      conditions, allergies, food_likes, food_dislikes, home_objects, conservative_mode
    )
    values (
      ${userId}, ${asNumber(flat.age)}, ${asString(flat.sex)}, ${asNumber(flat.heightCm)},
      ${asNumber(flat.weightKg)}, ${asString(flat.goal)}, ${asString(flat.activityLevel)},
      ${asString(flat.budgetTier) ?? "economy"}, ${sql.json(conditions)}, ${sql.json(allergies)},
      ${sql.json(asArray(flat.foodLikes))}, ${sql.json(asArray(flat.foodDislikes))},
      ${sql.json(asArray(flat.homeObjects))}, ${conservativeMode}
    )
    on conflict (user_id) do update set
      age = excluded.age,
      sex = excluded.sex,
      height_cm = excluded.height_cm,
      weight_kg = excluded.weight_kg,
      goal = excluded.goal,
      activity_level = excluded.activity_level,
      budget_tier = excluded.budget_tier,
      conditions = excluded.conditions,
      allergies = excluded.allergies,
      food_likes = excluded.food_likes,
      food_dislikes = excluded.food_dislikes,
      home_objects = excluded.home_objects,
      conservative_mode = excluded.conservative_mode,
      updated_at = now()
  `;
}

function asNumber(value: unknown) {
  return typeof value === "number" ? value : null;
}

function asString(value: unknown) {
  return typeof value === "string" ? value : null;
}

function asArray(value: unknown) {
  return Array.isArray(value) ? value.map(String) : [];
}

function safeJson(value: unknown) {
  return sql.json(JSON.parse(JSON.stringify(value)) as any);
}

async function buildDietPayload(profile: Profile, safety: SafetyEvaluation) {
  const foods = await sql`
    select name_en, category, calories::float, protein::float, carbs::float, fat::float,
      allergens, budget_tier
    from food_library where active order by budget_tier, category limit 12
  `;
  const safeFoods = foods.filter((food) => isFoodAllowed(food, profile));
  const pool = safeFoods.length >= 4 ? safeFoods : foods.filter((food) => !food.allergens?.length);
  const breakfast = mealTitle(pool, ["protein", "grain", "fruit"], "Balanced breakfast");
  const lunch = mealTitle(pool, ["grain", "protein", "vegetable"], "Rice, dal and vegetables");
  const dinner = mealTitle(pool, ["protein", "vegetable", "dairy"], "Light dal and vegetables");
  const calories = safety.blockedActions.includes("calorie_deficit") ? 1850 : 1650;
  return {
    days: [1, 2, 3, 4, 5, 6, 7].map((day) => ({
      day,
      calories,
      meals: [
        { slot: "breakfast", title: breakfast, items: pool.slice(0, 3) },
        { slot: "lunch", title: lunch, items: pool.slice(1, 5) },
        { slot: "dinner", title: dinner, items: pool.slice(2, 6) },
      ],
    })),
    safetyNotes: [...safety.adjustments, ...safety.medicalReviewReasons],
    profile,
  };
}

async function buildExercisePayload(profile: Profile, safety: SafetyEvaluation) {
  const exercises = await sql`
    select name_en, difficulty, minutes, muscles, contraindications, equipment, prompt
    from exercise_library where active order by difficulty, name_en
  `;
  const safeExercises = exercises.filter((exercise) =>
    isExerciseAllowed(exercise, profile, safety),
  );
  const blocks =
    safeExercises.length >= 2
      ? safeExercises
      : exercises.filter((exercise) => exercise.difficulty === "easy");
  return {
    sessions: [1, 2, 3, 4].map((day) => ({
      day,
      minutes: safety.conservativeMode ? 20 : 28,
      warmup: "Breathing, shoulder rolls, easy marching",
      blocks: blocks.slice(0, 4),
      cooldown: "Slow walking, calf stretch, relaxed breathing",
    })),
    safetyNotes: [...safety.adjustments, ...safety.medicalReviewReasons],
    profile,
  };
}

function isFoodAllowed(food: any, profile: Profile) {
  const allergies = new Set((profile.allergies ?? []).map((item) => item.toLowerCase()));
  const allergens = ((food.allergens as string[]) ?? []).map((item) => item.toLowerCase());
  return !allergens.some(
    (allergen) => allergies.has(allergen) || allergyFamilyBlocked(allergen, allergies),
  );
}

function allergyFamilyBlocked(allergen: string, allergies: Set<string>) {
  if (allergen === "fish") return allergies.has("seafood");
  if (allergen === "prawn") return allergies.has("shellfish") || allergies.has("seafood");
  return false;
}

function mealTitle(foods: any[], categories: string[], fallback: string) {
  const names = categories
    .map((category) => foods.find((food) => food.category === category)?.name_en)
    .filter(Boolean);
  return names.length ? names.join(", ") : fallback;
}

function isExerciseAllowed(exercise: any, profile: Profile, safety: SafetyEvaluation) {
  const conditions = new Set(profile.conditions ?? []);
  const contraindications = new Set((exercise.contraindications as string[]) ?? []);
  if (conditions.has("knee_pain") && contraindications.has("knee_pain_severe")) return false;
  if (conditions.has("pregnancy") && contraindications.has("pregnancy_late")) return false;
  if (conditions.has("heart_disease") && contraindications.has("heart_disease_unstable"))
    return false;
  if (conditions.has("hypertension_severe") && contraindications.has("hypertension_severe")) {
    return false;
  }
  if (safety.blockedActions.includes("heavy_overhead_lifting")) {
    return !String(exercise.name_en).toLowerCase().includes("shoulder press");
  }
  return true;
}

function featuresForTier(tier: string) {
  if (tier === "premium_plus") return ["full_video_library", "adaptive_replan", "coach_sessions"];
  if (tier === "premium") return ["full_video_library", "adaptive_replan"];
  return ["basic_plan", "safety_floor"];
}
