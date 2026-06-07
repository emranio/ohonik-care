import { z } from "zod";

export const LocaleSchema = z.enum(["en", "bn"]);
export const ThemeSchema = z.enum(["system", "light", "dark"]);
export const PlanTypeSchema = z.enum(["diet", "exercise"]);
export const PlanStageSchema = z.enum(["foundation", "build", "sustain"]);
export const PlanStatusSchema = z.enum(["draft", "active", "archived"]);
export const SubscriptionTierSchema = z.enum(["free", "premium", "premium_plus"]);
export const EntityNameSchema = z.enum([
  "device_pings",
  "profile",
  "intake",
  "tracking_logs",
  "plans",
]);
export const OutboxOpKindSchema = z.enum(["upsert", "delete"]);
export const PasswordSchema = z
  .string()
  .min(10)
  .max(120)
  .regex(/[A-Za-z]/, "Password must include a letter")
  .regex(/[0-9]/, "Password must include a number");

export const ErrorEnvelopeSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    fieldErrors: z.record(z.string(), z.array(z.string())).optional(),
  }),
});

export const HealthResponseSchema = z.object({
  ok: z.boolean(),
  version: z.string(),
});

export const ReadyResponseSchema = z.object({
  ok: z.boolean(),
  db: z.boolean(),
  storage: z.boolean().optional(),
});

export const RegisterRequestSchema = z.object({
  phone: z.string().min(6).max(24),
  name: z.string().min(2).max(120),
  password: PasswordSchema,
});

export const LoginRequestSchema = z.object({
  phone: z.string().min(6).max(24),
  password: PasswordSchema,
});

export const UserSchema = z.object({
  id: z.string().uuid(),
  phone: z.string(),
  name: z.string(),
  role: z.enum(["user", "admin", "coach"]),
  locale: LocaleSchema,
  theme: ThemeSchema,
  subscriptionTier: SubscriptionTierSchema.default("free"),
});

export const AuthResponseSchema = z.object({
  user: UserSchema,
  accessToken: z.string(),
});

export const ProfileSchema = z.object({
  id: z.string().uuid().optional(),
  userId: z.string().uuid().optional(),
  age: z.number().int().min(13).max(100).optional(),
  sex: z.enum(["male", "female", "other", "prefer_not_to_say"]).optional(),
  heightCm: z.number().min(80).max(240).optional(),
  weightKg: z.number().min(25).max(300).optional(),
  goal: z.enum(["lose_weight", "build_muscle", "manage_condition", "feel_better"]).optional(),
  activityLevel: z.enum(["low", "moderate", "high"]).optional(),
  budgetTier: z.enum(["economy", "standard", "premium"]).optional(),
  conditions: z.array(z.string()).default([]),
  allergies: z.array(z.string()).default([]),
  foodLikes: z.array(z.string()).default([]),
  foodDislikes: z.array(z.string()).default([]),
  homeObjects: z.array(z.string()).default([]),
  conservativeMode: z.boolean().default(false),
  updatedAt: z.string().optional(),
});

export const IntakeSaveRequestSchema = z.object({
  step: z.string(),
  answers: z.record(z.string(), z.unknown()),
  completed: z.boolean().default(false),
});

export const IntakeSessionSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["not_started", "in_progress", "completed"]),
  answers: z.record(z.string(), z.unknown()),
  updatedAt: z.string(),
});

export const FoodSchema = z.object({
  id: z.string().uuid(),
  nameEn: z.string(),
  nameBn: z.string().nullable().optional(),
  category: z.string(),
  calories: z.number(),
  protein: z.number(),
  carbs: z.number(),
  fat: z.number(),
  allergens: z.array(z.string()),
  budgetTier: z.enum(["economy", "standard", "premium"]),
  prompt: z.record(z.string(), z.unknown()).optional(),
});

export const ExerciseSchema = z.object({
  id: z.string().uuid(),
  nameEn: z.string(),
  nameBn: z.string().nullable().optional(),
  difficulty: z.enum(["easy", "moderate", "hard"]),
  minutes: z.number(),
  muscles: z.array(z.string()),
  contraindications: z.array(z.string()),
  equipment: z.array(z.string()),
  prompt: z.record(z.string(), z.unknown()).optional(),
});

export const SafetyEvaluationSchema = z.object({
  outcome: z.enum(["pass", "pass_adjusted", "fallback", "blocked"]),
  conservativeMode: z.boolean(),
  requiresDoctorConfirm: z.boolean(),
  violations: z.array(z.string()),
  adjustments: z.array(z.string()),
  blockedActions: z.array(z.string()).default([]),
  medicalReviewReasons: z.array(z.string()).default([]),
  disclaimer: z.string().default("This is wellness guidance, not medical diagnosis."),
});

export const PlanSchema = z.object({
  id: z.string().uuid(),
  type: PlanTypeSchema,
  stage: PlanStageSchema,
  status: PlanStatusSchema,
  title: z.string(),
  summary: z.string(),
  payload: z.record(z.string(), z.unknown()),
  safety: SafetyEvaluationSchema,
  createdAt: z.string(),
});

export const PlanGenerateRequestSchema = z.object({
  type: PlanTypeSchema,
  stage: PlanStageSchema.default("foundation"),
});

export const TrackingLogSchema = z.object({
  id: z.string().uuid(),
  kind: z.enum(["meal", "workout", "water", "checkin"]),
  value: z.number().optional(),
  note: z.string().optional(),
  loggedAt: z.string(),
  updatedAt: z.string(),
});

export const TrackingCreateRequestSchema = z.object({
  kind: z.enum(["meal", "workout", "water", "checkin"]),
  value: z.number().optional(),
  note: z.string().optional(),
});

export const DevicePingSchema = z.object({
  id: z.string().uuid(),
  device_id: z.string(),
  note: z.string(),
  updated_at: z.string(),
  version: z.number().int().default(1),
  _deleted: z.boolean().default(false),
});

export const PushOpSchema = z.object({
  op_id: z.string(),
  entity: EntityNameSchema,
  entity_id: z.string(),
  op: OutboxOpKindSchema,
  payload: z.record(z.string(), z.unknown()),
  client_updated_at: z.string(),
});

export const PushRequestSchema = z.object({
  device_id: z.string(),
  ops: z.array(PushOpSchema),
});

export const PushResponseSchema = z.object({
  results: z.array(
    z.object({
      op_id: z.string(),
      status: z.enum(["applied", "duplicate", "conflict", "rejected"]),
      entity: EntityNameSchema,
      entity_id: z.string(),
      server_version: z.number().optional(),
      message: z.string().optional(),
    }),
  ),
  server_time: z.string(),
});

export const PullResponseSchema = z.object({
  changes: z.array(
    z.object({
      entity: EntityNameSchema,
      entity_id: z.string(),
      op: OutboxOpKindSchema,
      payload: z.record(z.string(), z.unknown()),
      server_seq: z.number(),
    }),
  ),
  next_cursor: z.number(),
  has_more: z.boolean(),
  server_time: z.string(),
});

export const SubscriptionSchema = z.object({
  tier: SubscriptionTierSchema,
  status: z.enum(["active", "past_due", "expired"]),
  features: z.array(z.string()),
  expiresAt: z.string().nullable(),
});

export const AdminOverviewSchema = z.object({
  users: z.number(),
  plans: z.number(),
  logs: z.number(),
  foods: z.number(),
  exercises: z.number(),
  auditLogs: z.number().optional(),
});

export type Locale = z.infer<typeof LocaleSchema>;
export type User = z.infer<typeof UserSchema>;
export type Profile = z.infer<typeof ProfileSchema>;
export type IntakeSession = z.infer<typeof IntakeSessionSchema>;
export type Food = z.infer<typeof FoodSchema>;
export type Exercise = z.infer<typeof ExerciseSchema>;
export type SafetyEvaluation = z.infer<typeof SafetyEvaluationSchema>;
export type Plan = z.infer<typeof PlanSchema>;
export type TrackingLog = z.infer<typeof TrackingLogSchema>;
export type PushRequest = z.infer<typeof PushRequestSchema>;
export type PullResponse = z.infer<typeof PullResponseSchema>;
export type Subscription = z.infer<typeof SubscriptionSchema>;
