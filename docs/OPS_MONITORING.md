# Operations & Monitoring Baseline (OPS-02 / OPS-03)

## 1. Daily Encrypted Database Backup (`.github/workflows/db-backup.yml`)

- Runs daily at `19:00 UTC` (`02:00 ICT`) and on manual `workflow_dispatch`.
- Dumps `public` and `learning_private` schemas via `pg_dump --no-owner --no-privileges`, compresses with `gzip -9`, encrypts with `openssl enc -aes-256-cbc -pbkdf2 -salt` using `BACKUP_ENCRYPTION_KEY`, and uploads a 14-day artifact (`*.sql.gz.enc`).
- **Activation (Owner):**
  1. In Supabase Dashboard → **Connect → Session pooler / Direct connection**, copy the connection URI.
  2. Generate a strong passphrase (e.g. `openssl rand -base64 32`) and store it safely in a password manager.
  3. In GitHub Repository → **Settings → Secrets and variables → Actions**, add both `SUPABASE_DB_URL` and `BACKUP_ENCRYPTION_KEY`.
  4. Trigger **Daily Database Backup → Run workflow** to verify the first encrypted artifact.
- **Decrypt & restore drill (Staging only, never Production blindly):**
  ```bash
  # 1. Decrypt to .sql.gz
  openssl enc -d -aes-256-cbc -pbkdf2 \
    -in lang-companion-<STAMP>.sql.gz.enc \
    -out lang-companion-<STAMP>.sql.gz \
    -pass env:BACKUP_ENCRYPTION_KEY

  # 2. Restore into staging
  gunzip -c lang-companion-<STAMP>.sql.gz | psql "$STAGING_DB_URL"
  ```
- **Important `auth` schema note:** Because Supabase manages `auth.*` separately and `pg_dump` only exports `public` and `learning_private`, tables such as `public.profiles` reference `auth.users(id)`. On a **fresh** Supabase project, restore/migrate `auth.users` first (via Supabase Auth backup/export or Supabase PITR) before replaying the `public` dump, or disable FK checks only in an isolated staging drill.

## 2. Error Monitoring (`src/lib/monitoring/sentry.ts`)

- Local development and CI require **zero** Sentry configuration (`SENTRY_DSN` unset → strict no-op).
- **Activation (Owner):**
  1. Create a free Sentry Next.js project and copy its DSN.
  2. Set `SENTRY_DSN` (and optionally `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_ENVIRONMENT=production`) in Vercel Environment Variables.
- **Privacy:** `sanitizeTags()` strips keys matching `token`, `secret`, `password`, `authorization`, `cookie`, `api_key`, `answer`, and `transcript`.
- **Future upgrade:** Replace the internal `fetch()` envelope sender in `src/lib/monitoring/sentry.ts` with `@sentry/nextjs` (`Sentry.captureException`) without changing callers.
