import { hashPassword } from "../lib/auth";
import { closeDb, sql } from "./client";

const phone = process.env.ADMIN_PHONE?.trim();
const name = process.env.ADMIN_NAME?.trim() || "Ohonik Admin";
const password = process.env.ADMIN_PASSWORD;

if (!phone || !password) {
  throw new Error("Set ADMIN_PHONE and ADMIN_PASSWORD in the environment.");
}

const passwordHash = await hashPassword(password);
const rows = await sql`
  insert into users (phone, name, password_hash, role)
  values (${phone.replace(/[\s-]/g, "")}, ${name}, ${passwordHash}, 'admin')
  on conflict (phone) do update set
    name = excluded.name,
    password_hash = excluded.password_hash,
    role = 'admin',
    failed_login_count = 0,
    locked_until = null,
    updated_at = now()
  returning id, phone
`;
const admin = rows[0];
if (!admin) throw new Error("Admin bootstrap failed.");

await sql`
  insert into audit_logs (actor_user_id, action, target_type, target_id, metadata)
  values (${admin.id}, 'admin.bootstrap', 'user', ${admin.id}, ${sql.json({ phone: admin.phone })})
`;

console.log(`Admin ready: ${admin.phone}`);
await closeDb();
