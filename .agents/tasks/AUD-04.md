# AUD-04 — Storage quota per teacher; self-learn attempts saved whole; mistakes filtered by language

| Owner | Reviewer | QA | Milestone | Depends | Branch |
|---|---|---|---|---|---|
| Claude | lc-reviewer, lc-security-auditor | Claude | S2 | — | working tree of feat/S2-01-connected-data |

Written on the owner's request (2026-12-23: fix every audit finding, with self-review until done). No commit, push or merge without the owner.

## Context
(a) Anyone can register as a teacher and fill the 1 GB Storage of the whole platform, also by uploading directly to Storage. (b) POST self-learn/attempts has no rate limit and writes attempt and responses in two steps. (c) GET ?mistakes=1 takes the latest 40 mistakes before filtering by language, so one language can look empty.

## Scope — files allowed to change
- supabase/migrations/202612230101_storage_quota.sql, 202612230201_self_learn_submit.sql (new)
- supabase/tests/storage_quota.sql, self_learn_submit.sql (new)
- supabase/schema.sql, src/types/database.ts (edit)
- src/app/api/self-learn/attempts/route.ts, src/app/api/self-learn/self-learn.test.ts (edit)
- src/app/api/materials/upload/route.ts, src/app/api/tests/audio/route.ts and their existing tests (edit)
- src/lib/i18n/{vi-dict,en,zh,ja,ko,de}.ts (add ONE message key each, nothing else)
- docs/DEPLOYMENT.md Storage row (edit)
- Round 2 (lead, after review): src/components/learning/tests/test-builder.tsx (audio cleanup), DELETE in src/app/api/tests/audio/route.ts, scripts/seed.ts (uploads with the server key, because a teacher token no longer can)
- Round 3 (lead): tests/migrations.test.ts, supabase/README.md

## Contract
- (a) Changed in round 2: signed upload links and resumable sessions are authorised once, so an INSERT policy cannot bound a quota. No teacher INSERT policy on storage.objects for materials and exam-audio: only the server uploads, after session("teacher") + requireGroup. 100 MB per teacher over all their groups and both buckets, at least 64 KiB per file, through `public.storage_quota_left(group, bytes)` (service_role only, one SQL constant). The routes check it with the incoming file size before parsing and answer 413 STORAGE_QUOTA. Only parallel uploads may overshoot. SELECT and DELETE policies stay.
- (a2) Audio uploaded for a test that the server refused (4xx), or before a failed later audio upload, is removed; never after a network error or 5xx on saving, and never when a test_sections row references it. No automatic deletion by cron.
- (b) One service_role-only RPC inserts the attempt and all responses in one transaction; the route keeps grading in TypeScript and checks as today, plus enforceRateLimit.
- (c) Filter on questions.language inside the first query (inner join); keep the newest mistake per question, then limit to 40 questions.
- Follow supabase/README.md; do not edit released migrations. Never run SQL on a remote project.

## Acceptance criteria
- [x] AC1 PGlite (`node scripts/db-verify-pglite.mjs`) ends with ALL PASSED, including new tests: a teacher token cannot insert into either bucket but reads and deletes; under and over quota; another teacher unaffected; storage_quota_left and the submit RPC refused for anon/authenticated; the submit RPC rolls back whole on a bad response row.
- [x] AC2 Vitest: 429 on submit, RPC called once with the right totals, a failed RPC is not a 200, mistakes by language, order, duplicates and unverified questions; quota checked before parsing; audio in use is never deleted.

---

## Handoff — owner
Uncommitted, in the working tree (2026-12-23), round 3: the MINOR points left after APPROVE and PASS.

**Changed:** both migrations and `schema.sql`; `database.ts`; attempts, upload and audio routes (audio also has DELETE); test-builder; seed; message `serverErrors.storageQuota` in 6 dictionaries; Storage row in DEPLOYMENT.md; 2 SQL tests and 4 vitest files; supabase/README.md.

**Checks:** `node scripts/db-verify-pglite.mjs` ALL PASSED (storage_quota 7 ok, self_learn_submit 3 ok; the DIFF lines for preview_group_invite and bump_self_learn_llm_usage are not from this task). Vitest on tests/, self-learn, materials, tests, groups routes and i18n: 483 passed, 1 skipped. eslint: 0 problems. `tsc --noEmit`: only TS6053 (missing generated `.next/types` files).

**Deploy order:** apply both migrations, then deploy the code right away. In between, the old code cannot upload materials or exam audio; the new code without the migrations can neither upload nor save self-learn attempts. Re-running the old migration 202612171101 alone brings the exam-audio INSERT policy back: always run through 202612230101.

**Notes:**
- Found while fixing: uploads with the server key skip the folder check of RLS, and a group id in capitals would land in a folder that the quota does not count. Both routes now use the id returned by requireGroup.
- Round 3: uploads send bytes, because storage-js ignores contentType for a File. Both routes share a limit of 40 uploads per minute (a test has up to 20 audio sections, and a refused save uploads them again).
- Round 3: a stored material file is removed only after a definite refusal (SQL error, PGRST2xx/3xx). After an ambiguous failure it stays, with a console warning that holds the file key. No row lookup: the save can still commit after an empty lookup.
- Round 3: tests/migrations.test.ts skips policies whose last migration statement is a drop, and no longer searches comments of schema.sql.
- test-builder calls fetch for the save because `request()` does not expose the HTTP status and client.tsx is outside Scope.
- `npm run seed` now also needs SUPABASE_SERVICE_ROLE_KEY in .env.local.
- Files of deleted accounts are not counted for anybody. Audio left after a network error or 5xx keeps counting for the teacher, with no screen to delete it. The cap is per account: about ten full accounts still fill 1 GB.

**Follow-ups, not now:** audio of saved tests can never be freed in the app, because tests cannot be deleted; signed upload links issued before the migration stay valid until they expire; a daily cap on self-learn submits; an index on exercise_responses(student_id, created_at); a sweep of unused exam audio, once the owner approves automatic deletion.

**Not verified:** a real Supabase Storage server, the seed script, the test-builder cleanup in a browser (no component test setup), full test suite, build.

## Review
| Round | Reviewer | Verdict |
|---|---|---|
| 1 | two independent reviews | CHANGES_REQUESTED |
| 2 | lc-reviewer | APPROVE |
| 2 | lc-security-auditor | PASS |

Both round 2 verdicts were reported by the coordinator, with MINOR points that round 3 handles. Round 3 itself has not been reviewed independently.
