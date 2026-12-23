# AUD-02 — Server errors are logged and reported

| Owner | Reviewer | QA | Milestone | Depends | Branch |
|---|---|---|---|---|---|
| Claude | lc-reviewer | Claude | S2 | — | working tree of feat/S2-01-connected-data |

Written on the owner's request (2026-12-23: fix every audit finding, with self-review until done). No commit, push or merge without the owner.

## Context
respond() turns unknown errors into a 500 and drops them; checkDb() drops the database error. captureException exists but nothing calls it.

## Scope — files allowed to change
- src/lib/api.ts, src/lib/api.test.ts (edit)
- src/lib/monitoring/sentry.ts, sentry.test.ts (edit)
- docs/OPS_MONITORING.md section 2 only (edit)
- Extension by the lead: src/app/api/cron/retention/route.ts, src/app/api/health/route.ts and their tests; src/lib/consent.ts (edit)

## Contract
- Every response with status >= 500 made from an unexpected error or a database failure writes one console.error line and awaits captureException, with a short timeout so a slow Sentry cannot hold the request.
- checkDb keeps the database code and message on the error as `cause`; the client response stays exactly as before.
- Never log request bodies, answers, tokens or the Postgres `details`/`hint` (they can hold row values). Expected 4xx and friendly 502/503 provider errors are not reported to Sentry.

## Acceptance criteria
- [x] AC1 Unknown error and unmapped database error: logged, captured, response unchanged.
- [x] AC2 4xx: nothing logged.
- [x] AC3 captureException failing or hanging never changes the response.
- [x] AC4 Tests for each.

---

## Handoff — owner
- **Files:** `src/lib/api.ts`, `src/lib/api.test.ts`, `src/lib/monitoring/sentry.ts`, `src/lib/monitoring/sentry.test.ts`, `src/app/api/cron/retention/{route,retention.test}.ts`, `src/app/api/health/{route,health.test}.ts`, `src/lib/consent.ts`, `docs/OPS_MONITORING.md` section 2. No commit.
- **Behavior:** `respond()` reports every status 500 (unknown error, unmapped database error, explicit `HttpError(500)`): one `console.error` line, then `captureException` raced against 1.5 s; the Sentry fetch itself also aborts at 1.5 s. `checkDb` keeps `{ code, message }` as `cause`. Client responses are unchanged.
- **Privacy addition:** double-quoted text in non-database messages and in PostgREST `PGRST1xx` and Postgres `22xxx`/`42601` messages is logged as `[REDACTED]`, because JSON.parse, header and filter errors quote student text or keys. This is the one deviation from "keep the message" and affects the log line and the Sentry report; `cause` is intact.
- **Checks:** targeted vitest (api, monitoring, all `src/app/api`, llm, security, rate-limit, exam, exam-lock, i18n-literals): see the result line below; `npx tsc --noEmit` and `npx eslint` on the changed code files: clean.
- **Result:** 45 files, 416 of 417 tests passed in the last run. The one failure is the new AUD-03 test in `practice.test.ts`, which another agent was still editing; a `resolve.test.ts` failure in the run before (also being edited) was gone. All tests for the files above pass.
- **Extension:** `reportFailure()` and `dbFailure()` are exported from `api.ts`. The cron reports a failed or empty `run_retention` and failed Storage batches (first error, once per run); deep health reports its failure (`HTTP <status>` when the HEAD error has no message). Responses are unchanged; 401 is not reported. The log prefix is `server error`, since health answers 503.
- **Review round 1 (5 points, all fixed):** (1) the cron reports thrown errors once and rethrows them, so the response is as before; Next.js also prints its own line for a rethrown error. (2) `hasConsent` throws `dbFailure()` with the same client text as before. (3) The stack location goes to Sentry as the `at` tag (200 characters); `dbFailure`/`checkDb` leave themselves out of the stack so the caller comes first. (4) `42601` is redacted. (5) Test for `HttpError(500)` without cause.
- **Follow-ups (not changed):** `session()` turns an auth outage into 401; `retriever.ts` returns [] when `match_chunks` fails; `resolve.ts` drops the database code; storage failures thrown as 502 (`exam/audio`, `exam/recording`, `materials/upload`) and the 503 after five join-code collisions (`groups`) are not reported.
- **Not verified:** a real Sentry project (fetch was mocked), full test suite and build (left to the coordinator).

## Review
- `lc-reviewer` round 1: CHANGES_REQUESTED (1 MAJOR, 4 MINOR), all fixed. Round 2: APPROVE, 1 MINOR (node: frames could push the route out of the `at` tag), fixed by the lead with a test.
