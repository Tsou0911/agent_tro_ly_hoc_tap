# Operations & Monitoring Baseline (OPS-02 / OPS-03)

## 1. Daily Encrypted Database Backup (`.github/workflows/db-backup.yml`)

**What it makes.** Every day at `19:00 UTC` (`02:00 ICT`), or on demand, an artifact kept for 14 days with two files, compressed and encrypted (AES-256, `BACKUP_ENCRYPTION_KEY`) before they touch the disk. Their SHA-256 sums are in the run log. Any problem makes the run red; only a green run made a backup.
- `lang-companion-<STAMP>.data.sql.gz.enc`: all rows of `public`, `learning_private`, `auth.users` and `auth.identities`, from one snapshot. This is the file to restore.
- `lang-companion-<STAMP>.schema.sql.gz.enc`: the live structure, only for comparison (restore step 3). It lacks the trigger on `auth.users`, the buckets and the Storage policies.

**What is NOT in the backup**
- **Storage files: uploaded materials, exam audio, exam recordings.** Copy the buckets `materials`, `exam-audio` and `exam-recordings` yourself, regularly, **keeping the folder paths**: a file without its path cannot be matched to its row.
- Sessions and MFA factors (users sign in again, passwords still work), Auth settings and environment variables. Keep `LLM_KEY_SECRET` in a password manager: without it the saved teacher LLM keys are lost.

### Activation (Owner)

1. **The repository must be private**; the job refuses to run otherwise, because any signed-in GitHub user can download the artifacts of a public one. It is public today, so choose: make it private, or have the backup moved to other private storage. In a private repository everyone with read access can still download the encrypted files, and anyone with write access can read the secrets through a workflow. Before making it public again, wait for running backups to finish and delete every `db-backup-*` artifact.
2. Supabase Dashboard → **Connect → Session pooler**: copy the URI (port 5432). Not the direct connection (IPv6 only, GitHub runners have none), not port 6543, no `?` parameters. Percent-encode special characters in the password.
3. `BACKUP_ENCRYPTION_KEY` must be the output of `openssl rand -base64 32`. Save it in a password manager too: GitHub never shows it again, and without it every backup is useless.
4. GitHub → **Settings → Secrets and variables → Actions**: add `SUPABASE_DB_URL` and `BACKUP_ENCRYPTION_KEY`.
5. The schedule starts only after this file is merged to `main`. Then use **Run workflow** once and check that it is green.
6. **Every week, check that the newest green run is less than two days old.** GitHub may disable schedules in a public repository after 60 days without activity, and a stopped schedule shows no red run.

### Restore into a new, empty Supabase project

Practise on a staging project first. You need bash, `openssl`, `psql` and `pg_dump` 17.6 or newer, and this repository at the commit whose schema was live at backup time. Download and unzip the artifact, compare `sha256sum *.enc` with the run log. In one bash window:

```bash
export PGSSLMODE=require PGCLIENTENCODING=UTF8
export MSYS2_ENV_CONV_EXCL=BACKUP_ENCRYPTION_KEY # Git Bash: do not rewrite a key that starts with "/"
export NEW_DB_URL='...'              # Session pooler URI of the NEW project
export BACKUP_ENCRYPTION_KEY='...'
export BACKUP='lang-companion-<STAMP>' # path without .data.sql.gz.enc
decrypt() { openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_ENCRYPTION_KEY -in "$BACKUP.$1.sql.gz.enc" | gunzip; }
stop() { echo "STOP: $1"; exit 1; }
export -f decrypt stop
```

Save each script as a file in the repository root and run it with `bash` from that window.

**Script A: check and install the structure**

```bash
set -euo pipefail

# 1. Tools and files, before anything is written. An older psql cannot read the dump (\restrict).
for tool in psql pg_dump; do
  v=$("$tool" --version | grep -oE '[0-9]+\.[0-9]+' | head -n 1)
  printf '17.6\n%s\n' "$v" | sort -V -C || stop "$tool $v is older than 17.6"
done
decrypt data > /dev/null || stop "wrong key or damaged data file"
decrypt schema > /dev/null || stop "wrong key or damaged schema file"
[ "$(psql "$NEW_DB_URL" -Atc "select count(*) from auth.users")" = 0 ] || stop "the project has accounts, or cannot be reached"

# 2. Tables, trigger, grants, RLS, buckets.
psql "$NEW_DB_URL" -v ON_ERROR_STOP=1 -f supabase/schema.sql
```

**Script B: compare** (can be repeated; script A cannot once step 2 has worked)

```bash
set -euo pipefail
# 3. Structure at backup time (<) against the new project (>).
pg_dump "$NEW_DB_URL" --no-owner --schema-only --schema=public --schema=learning_private > ../new-schema.sql
decrypt schema > ../backup-schema.sql
diff --strip-trailing-cr ../backup-schema.sql ../new-schema.sql || true
```

Read the diff. Another order of columns or objects, other `\restrict` codes and a function whose text differs are fine. A table, column or constraint on one side only means the wrong commit: start again with a **new empty project** and the right one.

**Script C: load the rows**

```bash
set -euo pipefail

# 4. All or nothing. Replica mode, for this transaction only, stops the sign-up trigger from creating a second
#    profile for each account, and skips the other triggers and foreign key checks, so table order does not matter.
decrypt data | psql "$NEW_DB_URL" -v ON_ERROR_STOP=1 --single-transaction \
  -c "set local session_replication_role = replica" -f -

# 5. Every account has a profile and every profile an account.
n=$(psql "$NEW_DB_URL" -Atc "select count(*) from auth.users u full join public.profiles p on p.id = u.id where u.id is null or p.id is null")
[ "$n" = 0 ] || stop "$n accounts or profiles without a match"

# 6. Old confirmation and password-reset links must not work.
psql "$NEW_DB_URL" -v ON_ERROR_STOP=1 -c "update auth.users set confirmation_token = '', recovery_token = '',
  email_change_token_current = '', email_change_token_new = '', phone_change_token = '', reauthentication_token = ''"
```

**If step 4 fails**, nothing was written. Connection problem: run script C again. "duplicate key": the rows are already loaded, so run only steps 5 and 6. Unknown table or column: wrong schema, so take a new empty project and start again from script A. If only step 6 fails, compare its column names with the project's `auth.users` table and run it again.

### Before users come back

7. Repeat what happened after the backup, or withdrawn data comes back. If the old project still opens, copy its newer consents (set `OLD_DB_URL` and the backup time first):
   ```bash
   psql "$OLD_DB_URL" -v ON_ERROR_STOP=1 -c "\copy (select id, student_id, kind, granted, policy_version, created_at from public.consents where created_at > '<backup time, UTC>+00') to '../consents.csv' csv header"
   psql "$NEW_DB_URL" -v ON_ERROR_STOP=1 -c "create temp table c (like public.consents)" \
     -c "\copy c (id, student_id, kind, granted, policy_version, created_at) from '../consents.csv' csv header" \
     -c "insert into public.consents (id, student_id, kind, granted, policy_version, created_at) select id, student_id, kind, granted, policy_version, created_at from c where student_id in (select id from public.profiles) on conflict (id) do nothing"
   ```
   In **Authentication → Users**, delete every account that no longer exists in the old project or is listed in `account-deletions.log`. If it does not open, use the requests you received for both. Then, in the SQL Editor:
   ```sql
   delete from public.writing_baselines b where (select c.granted from public.consents c
     where c.student_id = b.student_id and c.kind = 'writing_baseline' order by c.created_at desc limit 1) is not true;
   delete from public.voice_baselines b where (select c.granted from public.consents c
     where c.student_id = b.student_id and c.kind = 'voice_baseline' order by c.created_at desc limit 1) is not true;
   select public.run_retention();
   ```
8. Run the newer files of `supabase/migrations/` in name order, if the app is newer than the commit used.
9. Put the Storage files back in **Dashboard → Storage** (or an S3 client), into the same bucket under exactly the same key. **Not with the app's upload button**: it creates new rows and leaves the old ones broken. Leave out recordings older than one year (retention). This lists every key:
   ```sql
   select 'materials' as bucket, title, file_url as key from public.materials
   union all select 'exam-audio', concat_ws(' / ', t.title, s.title), s.audio_path
     from public.test_sections s join public.tests t on t.id = s.test_id where s.audio_path is not null
   union all select 'exam-recordings', concat_ws(' / ', t.title, e.started_at::date), r.value
     from public.exam_sessions e join public.tests t on t.id = e.test_id, jsonb_each_text(e.recordings) r
   order by 1, 2;
   ```
10. Set the environment variables and Auth settings, then sign in as one teacher and one student and open a material. Delete the downloaded and decrypted files, `../consents.csv` included.

**In a drill** the copy holds real student data: turn sign-ups off, configure no SMTP, do not set `LLM_KEY_SECRET`, and sign in only with your own accounts. Afterwards delete the staging project and every downloaded or decrypted file, `../consents.csv` included.

## 1b. Delete an account on request (LEGAL-01)

`scripts/delete-account.ts` deletes the account, every row that belongs to it (all tables cascade from `auth.users`) and its Storage files. **For a teacher this includes their classes and all students' work in them**: agree with the class first.

1. Check that the request comes from the account's owner (a reply from its email address). Copy the user ID from **Authentication → Users**.
2. The script uses the project in `.env.local`. Dry run; check the host, email and counts it prints:
   `npm run delete-account -- <user-id>`
3. Delete: `npm run delete-account -- <user-id> --yes`. If it stops with an error, run the same command again: files go first, the account last.
4. The script adds a line without name or email to `account-deletions.log` (not in Git). Keep that file somewhere safe: it is the record, and after restoring a backup these accounts must be deleted again (restore step 7).
5. Answer the requester. Copies outside the script's reach: encrypted backups (gone after 14 days), your own copies of the Storage buckets, Supabase's auth log, and text already sent to AI providers.

## 2. Error Monitoring (`src/lib/monitoring/sentry.ts`)

- Local development and CI require **zero** Sentry configuration (`SENTRY_DSN` unset → strict no-op).
- **Activation (Owner):**
  1. Create a free Sentry Next.js project and copy its DSN.
  2. Set `SENTRY_DSN` (and optionally `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_ENVIRONMENT=production`) in Vercel Environment Variables.
- **What is reported:** `respond()` in `src/lib/api.ts` writes one `server error …` line with `console.error` (Vercel → Logs) and calls `captureException()` for every unexpected error and unmapped database error (status 500). It waits at most 1.5 s for Sentry; a failing or slow Sentry never changes the response. Expected 4xx and friendly 502/503 provider errors are not reported. The same helper, `reportFailure()`, reports a failed `/api/cron/retention` run (thrown errors included), failed recording removal (once per run) and a failed `/api/health?deep=1`; unauthorized calls are not reported.
- **Privacy:** a report holds the error name, code, message and the first stack frames (in Sentry as the `at` tag, cut to 200 characters), which show the failing route. Request bodies and Postgres `details`/`hint` are never included, and text that parser, header, PostgREST filter or Postgres data/syntax errors quote from their input is replaced by `[REDACTED]`. `sanitizeTags()` strips keys matching `token`, `secret`, `password`, `authorization`, `cookie`, `api_key`, `answer`, and `transcript`.
- **Future upgrade:** Replace the internal `fetch()` envelope sender in `src/lib/monitoring/sentry.ts` with `@sentry/nextjs` (`Sentry.captureException`) without changing callers.
