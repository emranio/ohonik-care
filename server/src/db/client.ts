import postgres from "postgres";
import { env } from "../env";

export const sql = postgres(env.DATABASE_URL, {
  max: 8,
  idle_timeout: 20,
  connect_timeout: 10,
  prepare: false,
});

export async function closeDb() {
  await sql.end({ timeout: 5 });
}
