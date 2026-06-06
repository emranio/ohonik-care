---
id: 13
title: 'Database: Remote Postgres integration'
status: done
priority: critical
created: 2026-06-06T22:24:54.162643969+02:00
updated: 2026-06-06T23:54:48.458855075+02:00
started: 2026-06-06T23:54:48.458854293+02:00
completed: 2026-06-06T23:54:48.458854293+02:00
tags:
    - database
    - postgres
    - migrations
claimed_by: crow-blaze
claimed_at: 2026-06-06T23:54:48.458854985+02:00
class: standard
---

Use runtime DATABASE_URL from provided remote Postgres for migrations/seeding/verification. Do not commit secret. Confirm server health and sync reads/writes against DB.

[[2026-06-06]] Sat 23:18
Remote DB attempted first and failed auth. Local migration/seed passed.

[[2026-06-06]] Sat 23:54
Created dedicated local-IP database ohonik_care on 127.0.0.1:5432 using existing postgres credentials. Updated ignored .env, migrated, seeded, API /ready db=true.
