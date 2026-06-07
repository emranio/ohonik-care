import type { Context, Next } from "hono";
import { env } from "../env";
import { clientIp } from "./audit";
import { jsonError } from "./http";

type Bucket = {
  count: number;
  resetAt: number;
};

const buckets = new Map<string, Bucket>();

type Policy = {
  name: string;
  limit: number;
  windowMs: number;
};

export async function rateLimit(c: Context, next: Next) {
  const policy = policyFor(new URL(c.req.url).pathname);
  const now = Date.now();
  const key = `${policy.name}:${clientIp(c)}`;
  const bucket = buckets.get(key);
  const current =
    !bucket || bucket.resetAt <= now ? { count: 0, resetAt: now + policy.windowMs } : bucket;
  current.count += 1;
  buckets.set(key, current);

  c.header("ratelimit-limit", String(policy.limit));
  c.header("ratelimit-remaining", String(Math.max(0, policy.limit - current.count)));
  c.header("ratelimit-reset", String(Math.ceil((current.resetAt - now) / 1000)));

  if (current.count > policy.limit) {
    c.header("retry-after", String(Math.ceil((current.resetAt - now) / 1000)));
    throw jsonError("rate_limited", "Too many requests. Try again later.", 429);
  }

  if (Math.random() < 0.01) sweepBuckets(now);
  await next();
}

function policyFor(path: string): Policy {
  if (path.startsWith("/v1/auth") || path.startsWith("/v1/admin/auth")) {
    return { name: "auth", limit: env.RATE_LIMIT_AUTH_PER_MINUTE, windowMs: 60_000 };
  }
  if (path === "/v1/plans/generate") {
    return { name: "plans", limit: env.RATE_LIMIT_PLAN_PER_HOUR, windowMs: 60 * 60_000 };
  }
  return { name: "general", limit: env.RATE_LIMIT_GENERAL_PER_MINUTE, windowMs: 60_000 };
}

function sweepBuckets(now: number) {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}
