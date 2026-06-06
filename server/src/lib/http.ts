import type { Context, Next } from "hono";
import { HTTPException } from "hono/http-exception";
import { sql } from "../db/client";
import { verifyAccessToken } from "./auth";

export type AppUser = {
  id: string;
  phone: string;
  name: string;
  role: "user" | "admin" | "coach";
  locale: "en" | "bn";
  theme: "system" | "light" | "dark";
  subscriptionTier: "free" | "premium" | "premium_plus";
};

export type HonoEnv = {
  Variables: {
    user: AppUser;
  };
};

export async function currentUser(c: Context): Promise<AppUser | null> {
  const header = c.req.header("authorization");
  if (!header?.startsWith("Bearer ")) return null;
  const userId = await verifyAccessToken(header.slice("Bearer ".length));
  const rows = await sql<AppUser[]>`
    select id, phone, name, role, locale, theme, subscription_tier as "subscriptionTier"
    from users where id = ${userId}
  `;
  return rows[0] ?? null;
}

export async function requireUser(c: Context<HonoEnv>, next: Next) {
  const user = await currentUser(c);
  if (!user) {
    throw new HTTPException(401, { message: "Authentication required" });
  }
  c.set("user", user);
  await next();
}

export function jsonError(code: string, message: string, status = 400) {
  return new HTTPException(status as any, {
    message,
    cause: { code },
  });
}

export function toApiError(error: unknown) {
  if (error instanceof HTTPException) {
    const cause = error.cause as { code?: string } | undefined;
    return {
      status: error.status,
      body: {
        error: {
          code: cause?.code ?? (error.status === 401 ? "unauthorized" : "request_error"),
          message: error.message,
        },
      },
    };
  }
  return {
    status: 500,
    body: {
      error: {
        code: "internal_error",
        message: "Internal server error",
      },
    },
  };
}
