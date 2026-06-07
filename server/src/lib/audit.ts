import type { Context } from "hono";
import { sql } from "../db/client";
import type { AppUser } from "./http";

type AuditInput = {
  action: string;
  actor?: AppUser | null;
  targetType?: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
};

export async function writeAudit(c: Context, input: AuditInput) {
  await sql`
    insert into audit_logs (actor_user_id, action, target_type, target_id, ip, user_agent, metadata)
    values (
      ${input.actor?.id ?? null},
      ${input.action},
      ${input.targetType ?? null},
      ${input.targetId ?? null},
      ${clientIp(c)},
      ${c.req.header("user-agent") ?? null},
      ${sql.json(JSON.parse(JSON.stringify(input.metadata ?? {})) as any)}
    )
  `.catch((error) => {
    console.error("audit_log_write_failed", error);
  });
}

export function clientIp(c: Context) {
  return (
    c.req.header("x-forwarded-for")?.split(",")[0]?.trim() || c.req.header("x-real-ip") || "unknown"
  );
}
