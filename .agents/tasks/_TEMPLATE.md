# <ID> — <short title>

| Owner | Reviewer | QA | Milestone | Depends | Branch |
|---|---|---|---|---|---|
| Claude / Antigravity | (≠ owner, or `lc-reviewer`) | Antigravity / none | M<n> | <IDs> | `feat/<ID>-<slug>` |

Status is tracked in `.agents/task-status.json` (single source of truth).

## Context
Why this task exists, in 2–4 lines. Link the ROADMAP row.

## Scope — files allowed to change
- `path/one.ts` (new | edit)
- `path/one.test.ts` (new)
Anything not listed here must not change (task-gate G4).

## Out of scope
- …

## Contract
Types, function signatures, request/response JSON, SQL objects, error codes.
For anything a different role consumes (API used by UI), give exact JSON samples so the consumer can mock it.

## Acceptance criteria
- [ ] AC1 …
- [ ] AC2 …

## Test plan
- Unit (vitest): …
- Manual / browser (QA scenarios, if QA ≠ none): …

## Risks / notes
- …

---

## Handoff — owner
Commit: `<sha>` · typecheck ✅ · lint ✅ · test ✅ (<n> passed) · build ✅ / n.a.
Files changed: …
Deviations from spec (and why): …
How to verify quickly: …

## Review — reviewer
Round: 1 · Verdict: APPROVE | CHANGES_REQUESTED
| Severity | File:line | Finding | Suggested fix |
|---|---|---|---|

## QA — Antigravity
Env: local / Preview `<url>` · SHA: `<sha>` · Viewports: 360, 390, 1280
| Scenario | Result | Evidence |
|---|---|---|
Verdict: PASS | FAIL

## Sign-off — human
PR: … · Merged SHA: … · Date: …
