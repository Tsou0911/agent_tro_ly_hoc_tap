# AUD-13 — Fixes from the project check of 2026-12-30

| Owner | Reviewer | QA | Milestone | Depends | Branch |
|---|---|---|---|---|---|
| Claude | `lc-reviewer` | Claude | S2 | none | working tree of feat/S2-01-connected-data |

Requested by the owner on 2026-12-30.

| Problem | Fix |
|---|---|
| An exam absence of any length was stored as about 5 seconds, so `FOCUS_TIME` (over 60 s, 15 points) almost never fired | `AwayTimer` sends the same event (same seq) again every 30 s and on return; `record_exam_events` raises `away_ms` and counts no second violation |
| Messages raised in SQL were shown in Vietnamese in every UI language | `dbMessage()` in `src/lib/i18n/db-errors.ts`; a test compares the list with `schema.sql` |
| Drafting reading practice used up a student-size daily share of the teacher | `withLlm(group, null, …)`, as for the other teacher drafts; class caps still apply |
| CI job `browser` never loaded the self-learning bank that `e2e/practice.e2e.ts` needs | One `seed-db.mjs` step before `test:e2e` |

Migration `202612300101_exam_away_time.sql`: same signature, may run before or after the app is deployed.

## Limits
- Time away after the exam is locked or submitted is not recorded (no telemetry is accepted then).
- Exams taken before this fix keep the short times.
