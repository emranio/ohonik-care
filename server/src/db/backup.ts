import { mkdir, readdir, stat, unlink } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { env } from "../env";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const backupDir = resolve(repoRoot, env.BACKUP_DIR);
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const file = resolve(backupDir, `ohonik-${stamp}.dump`);

await mkdir(backupDir, { recursive: true });

const proc = Bun.spawn(
  ["pg_dump", "--format=custom", "--no-owner", "--file", file, env.DATABASE_URL],
  {
    stdout: "pipe",
    stderr: "pipe",
  },
);

const exitCode = await proc.exited;
if (exitCode !== 0) {
  const error = await new Response(proc.stderr).text();
  throw new Error(`pg_dump failed: ${error}`);
}

await removeOldBackups();
console.log(`Backup written: ${file}`);

async function removeOldBackups() {
  const cutoff = Date.now() - env.BACKUP_RETENTION_DAYS * 24 * 60 * 60_000;
  const names = await readdir(backupDir).catch(() => []);
  await Promise.all(
    names
      .filter((name) => name.startsWith("ohonik-") && name.endsWith(".dump"))
      .map(async (name) => {
        const path = resolve(backupDir, name);
        const info = await stat(path);
        if (info.mtimeMs < cutoff) await unlink(path);
      }),
  );
}
