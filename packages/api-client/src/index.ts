import {
  AdminOverviewSchema,
  AuthResponseSchema,
  ExerciseSchema,
  FoodSchema,
  HealthResponseSchema,
  IntakeSessionSchema,
  PlanSchema,
  ProfileSchema,
  type PullResponse,
  PullResponseSchema,
  type PushRequest,
  PushResponseSchema,
  ReadyResponseSchema,
  SubscriptionSchema,
  TrackingLogSchema,
  UserSchema,
} from "@ohonik/types";
import type { z } from "zod";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

type ClientOptions = {
  baseUrl: string;
  getToken?: () => string | null | undefined;
  getDeviceId?: () => string;
  getLocale?: () => string;
};

export function createApiClient(options: ClientOptions) {
  async function request<T>(
    path: string,
    schema: z.ZodType<T>,
    init: RequestInit = {},
  ): Promise<T> {
    const token = options.getToken?.();
    const headers = new Headers(init.headers);
    headers.set("content-type", "application/json");
    headers.set("accept-language", options.getLocale?.() ?? "en");
    headers.set("x-device-id", options.getDeviceId?.() ?? "web");
    if (token) headers.set("authorization", `Bearer ${token}`);

    const response = await fetch(`${options.baseUrl}${path}`, { ...init, headers });
    const text = await response.text();
    const body = text ? JSON.parse(text) : null;
    if (!response.ok) {
      const error = body?.error;
      throw new ApiError(response.status, error?.code ?? "unknown", error?.message ?? "API error");
    }
    return schema.parse(body);
  }

  return {
    health: () => request("/health", HealthResponseSchema, { method: "GET" }),
    ready: () => request("/ready", ReadyResponseSchema, { method: "GET" }),
    auth: {
      register: (body: unknown) =>
        request("/v1/auth/register", AuthResponseSchema, {
          method: "POST",
          body: JSON.stringify(body),
        }),
      login: (body: unknown) =>
        request("/v1/auth/login", AuthResponseSchema, {
          method: "POST",
          body: JSON.stringify(body),
        }),
      me: () => request("/v1/auth/me", UserSchema, { method: "GET" }),
    },
    profile: {
      get: () => request("/v1/profile", ProfileSchema, { method: "GET" }),
      save: (body: unknown) =>
        request("/v1/profile", ProfileSchema, { method: "PUT", body: JSON.stringify(body) }),
    },
    intake: {
      get: () => request("/v1/intake", IntakeSessionSchema, { method: "GET" }),
      save: (body: unknown) =>
        request("/v1/intake", IntakeSessionSchema, {
          method: "POST",
          body: JSON.stringify(body),
        }),
    },
    libraries: {
      foods: () => request("/v1/library/foods", FoodSchema.array(), { method: "GET" }),
      exercises: () =>
        request("/v1/library/exercises", ExerciseSchema.array(), {
          method: "GET",
        }),
    },
    plans: {
      active: () => request("/v1/plans/active", PlanSchema.array(), { method: "GET" }),
      generate: (body: unknown) =>
        request("/v1/plans/generate", PlanSchema, {
          method: "POST",
          body: JSON.stringify(body),
        }),
    },
    tracking: {
      list: () => request("/v1/tracking", TrackingLogSchema.array(), { method: "GET" }),
      create: (body: unknown) =>
        request("/v1/tracking", TrackingLogSchema, {
          method: "POST",
          body: JSON.stringify(body),
        }),
    },
    subscriptions: {
      me: () => request("/v1/subscriptions/me", SubscriptionSchema, { method: "GET" }),
      checkout: (tier: string) =>
        request("/v1/subscriptions/checkout", SubscriptionSchema, {
          method: "POST",
          body: JSON.stringify({ tier }),
        }),
    },
    sync: {
      push: (body: PushRequest) =>
        request("/v1/sync/push", PushResponseSchema, {
          method: "POST",
          body: JSON.stringify(body),
        }),
      pull: (cursor = 0): Promise<PullResponse> =>
        request(`/v1/sync/pull?since=${cursor}`, PullResponseSchema, { method: "GET" }),
    },
    admin: {
      overview: () => request("/v1/admin/overview", AdminOverviewSchema, { method: "GET" }),
    },
  };
}
