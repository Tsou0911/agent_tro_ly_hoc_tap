# AUD-05 — CI runs the database tests; the backup can really be restored

| Owner | Reviewer | QA | Milestone | Depends | Branch |
|---|---|---|---|---|---|
| Claude | lc-reviewer, lc-security-auditor | Claude | S2 | — | working tree of feat/S2-01-connected-data |

Written on the owner's request (2026-12-23: fix every audit finding, with self-review until done). No commit, push or merge without the owner.

## Context
CI never runs the RLS tests. The backup lacks auth users, reports green when its secrets are missing, and its pg_dump may be older than the Postgres 17 server.

## Scope — files allowed to change
- .github/workflows/ci.yml, db-backup.yml (edit)
- docs/OPS_MONITORING.md section 1 only (edit)

## Contract
- ci.yml: a separate job runs scripts/db-verify-pglite.mjs with exactly pinned PGlite versions (those installed in node_modules now) through npm i --no-save. package.json does not change.
- db-backup.yml: PostgreSQL 17 client by explicit version; also dump data of auth.users and auth.identities (same encryption, nothing unencrypted on disk or in logs); a missing secret fails the job with a clear error; pg_dump failure fails the job.
- Docs: exact restore order into a fresh project (schema.sql or dump, trigger on auth.users that creates profiles, FK order), and state plainly that Storage files are NOT in the backup.

## Acceptance criteria
- [x] AC1 YAML parses. The shell steps pass bash -n.
- [x] AC2 The CI command runs locally with ALL PASSED.
- [x] AC3 The restore steps are consistent with schema.sql (the create_profile trigger would otherwise duplicate profiles). State what could not be tested.

---

## Handoff — owner
**Files:** `.github/workflows/ci.yml`, `.github/workflows/db-backup.yml`, `docs/OPS_MONITORING.md` section 1. Not committed.

**What changed**
- CI: new job `database` installs `@electric-sql/pglite@0.6.3` + `@electric-sql/pglite-pgvector@0.1.3` with `npm i --no-save` and runs `scripts/db-verify-pglite.mjs`.
- Backup, before anything touches the database: stops unless the repository is private (API error included), both secrets exist, the key has 43+ characters, and the URI uses port 5432 without `?` parameters. No message prints a value.
- Backup: PostgreSQL 17 client by full path; two encrypted files per run (`data`: public, learning_private, auth.users, auth.identities in one snapshot; `schema`: for comparison, grants included); PBKDF2 with 600000 iterations; SHA-256 sums in the log; `permissions: {}`; `upload-artifact` pinned to the v4.6.2 commit (from `git ls-remote`).
- Docs: activation, restore as three scripts (install, compare, load), what to do when step 4 fails, token clearing, consents and deletions made after the backup, Storage keys, drill rules, schedule limits.

**Checks run (rounds 2 and 3)**
- AC1: both files parse; every workflow step and every bash block in the docs pass `bash -n`.
- AC2: `npm i --no-save` run in a copy: package.json unchanged, ALL PASSED; script also passed in this checkout (round 1; `ci.yml` not changed since).
- Check step, 12 cases with a fake `gh`: private passes; public, API error, missing secrets, 42-character key, port 6543, `?` parameter and unescaped passwords exit 1.
- Dump step with a fake `pg_dump`: failure exits 1, no plain text on disk. Restore scripts with fake `psql`/`pg_dump`: old psql or pg_dump, non-empty project, wrong key, failed pg_dump and orphans exit 1. A key starting with `/` decrypts in Git Bash with the documented export block and fails without `MSYS2_ENV_CONV_EXCL`.
- AC3: rehearsed on in-memory PGlite with `set local`: 48 tables, 585 rows and sequences identical, 90/90 foreign keys valid, 0 orphans, role back to `origin` after commit, new sign-up gets its profile. The documented token, baseline, retention and Storage key SQL ran on the restored copy. Without replica mode the load fails with a duplicate `profiles_pkey`.
- The six token columns are the ones in `internal/models/user.go` of supabase/auth (main branch).

**Deviations:** `--no-privileges` dropped, because a structure copy without grants would restore with open default permissions.

**Owner decision needed:** the repository is public, so every run is red until it is made private or the backup moves to other private storage.

**Follow-ups:** `PGREQUIREAUTH=scram-sha-256` not set: Supavisor's source uses SCRAM by default but asks for a cleartext password over TLS for some tenants, so it could break the job. For the same reason, consider `sslmode=verify-full` with Supabase's CA certificate: `require` encrypts but does not verify the server.

**Not verified:** no run on GitHub Actions (apt install, upload, `gh api` with `permissions: {}`), no real Supabase project (its `auth` tables, `postgres` rights to read and update `auth.users` and to set `session_replication_role`), no real `psql`/COPY load, step 3 diff or consent copy (step 7) (the rehearsal used INSERTs on a PGlite that is Postgres 19, not 17).

## Review
- lc-security-auditor: round 1 FAIL (2 HIGH: artifacts of a public repository, weak key handling), fixed; round 2 PASS.
- lc-reviewer: round 1 CHANGES_REQUESTED, fixed; round 2 CHANGES_REQUESTED (1 MAJOR: Git Bash rewrites a key starting with `/`), fixed in round 3; the round 3 fixes have not been reviewed again.
- Open follow-ups: `sslmode=verify-full` with Supabase's CA certificate; `PGREQUIREAUTH` (see Handoff).
- Round 3 (documentation only): read by the lead against the findings and schema.sql, accepted. No real GitHub Actions run or Supabase restore yet.
