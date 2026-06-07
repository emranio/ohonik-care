import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";

loadRootEnv();

const EnvSchema = z.object({
  DATABASE_URL: z.string().url().default("postgres://postgres@localhost:5432/ohonik"),
  PORT: z.coerce.number().int().positive().default(8787),
  CORS_ORIGINS: z.string().default("http://localhost:5173,http://localhost:3001"),
  JWT_SECRET: z.string().min(8).default(randomUUID()),
  PASSWORD_PEPPER: z.string().default(""),
  AI_PROVIDER: z.enum(["mock", "openai"]).default("mock"),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_MODEL_PLANS: z.string().default("gpt-4.1-mini"),
  VERIFICATION_PROVIDER: z.enum(["noop"]).default("noop"),
  AUTH_LOCKOUT_THRESHOLD: z.coerce.number().int().positive().default(5),
  AUTH_LOCKOUT_MINUTES: z.coerce.number().int().positive().default(15),
  RATE_LIMIT_GENERAL_PER_MINUTE: z.coerce.number().int().positive().default(240),
  RATE_LIMIT_AUTH_PER_MINUTE: z.coerce.number().int().positive().default(20),
  RATE_LIMIT_PLAN_PER_HOUR: z.coerce.number().int().positive().default(12),
  BACKUP_DIR: z.string().default("./backups"),
  BACKUP_RETENTION_DAYS: z.coerce.number().int().positive().default(14),
});

export const env = EnvSchema.parse(process.env);
export const corsOrigins = env.CORS_ORIGINS.split(",").map((origin) => origin.trim());

function loadRootEnv() {
  const path = fileURLToPath(new URL("../../.env", import.meta.url));
  if (!existsSync(path)) return;
  const text = readFileSync(path, "utf8");
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const index = line.indexOf("=");
    if (index < 1) continue;
    const key = line.slice(0, index);
    const value = line.slice(index + 1).replace(/^['"]|['"]$/g, "");
    process.env[key] = value;
  }
}
