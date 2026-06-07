# Database Backups

Run:

```bash
bun run db:backup
```

The script writes a compressed `pg_dump` custom-format file into `BACKUP_DIR` and removes dumps older than `BACKUP_RETENTION_DAYS`.

Production requirements:

- run this from a scheduler at least daily
- store dumps outside the app host after creation
- test restore before launch and after schema changes
- alert when a backup job fails or when no fresh backup exists

Restore example:

```bash
pg_restore --clean --if-exists --no-owner --dbname "$DATABASE_URL" backups/ohonik-YYYY-MM-DD.dump
```
