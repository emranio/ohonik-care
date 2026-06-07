import { randomUUID } from "node:crypto";
import type { Context, Next } from "hono";
import pino from "pino";
import { clientIp } from "./audit";

export const log = pino({
  level: process.env.LOG_LEVEL ?? "info",
  base: null,
});

export async function requestLogger(c: Context, next: Next) {
  const requestId = c.req.header("x-request-id") ?? randomUUID();
  const started = performance.now();
  c.header("x-request-id", requestId);
  try {
    await next();
  } finally {
    log.info({
      requestId,
      method: c.req.method,
      path: new URL(c.req.url).pathname,
      status: c.res.status,
      durationMs: Math.round(performance.now() - started),
      ip: clientIp(c),
      userAgent: c.req.header("user-agent") ?? null,
    });
  }
}
