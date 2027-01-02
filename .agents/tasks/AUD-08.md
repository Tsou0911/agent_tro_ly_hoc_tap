# AUD-08 — Bugs found by running the real app

| Owner | Reviewer | QA | Milestone | Depends | Branch |
|---|---|---|---|---|---|
| Claude | none yet | Claude | S2 | AUD-07 | working tree of feat/S2-01-connected-data |

Requested by the owner on 2026-12-23: run the test cases and fix what fails.

## Fixed
- `PATCH /api/materials` always answered 403: service_role had no UPDATE on `materials`. Migration `202612230301_material_release_grant.sql`, `schema.sql`, check in `supabase/tests/material_drip.sql`.
- `supabase/tests/storage_quota.sql` failed on real Supabase (direct Storage deletes are blocked there; PGlite has no such guard).
- The user name in the sidebar broke letter by letter (`account.css`).
- Home page header overflowed on phones (`globals.css`); "Tùy chỉnh" was not translated on `/teacher/ai`; `/favicon.ico` 404 (new `src/app/icon.svg`).

## Checked (local Supabase, Postgres 17, `next start`, fake AI server, Chrome)
- API: 132 checks (roles, exam lock, exam, grading, quota, Safe Exam Browser header, consents, self-learning, cron).
- Browser: 133 page loads over 6 languages and 2 widths, plus login, join, PDF, exam, auto-submit, test builder, practice, tutor and self-learning flows.
- `scripts/db-verify.sh`: 24 files pass. vitest: 1119 passed, 1 skipped. typecheck, lint, build pass.

## Known, not changed
- An autosave that arrives just after the submit is refused with 400 in the browser console; the submit carries the answers.
- Not checked: real AI providers, speech (`NEXT_PUBLIC_VOICE_ENABLED`), a real Safe Exam Browser, Vercel.
