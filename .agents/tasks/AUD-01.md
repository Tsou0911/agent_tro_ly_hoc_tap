# AUD-01 — Exam timer uses server time, not the student's clock

| Owner | Reviewer | QA | Milestone | Depends | Branch |
|---|---|---|---|---|---|
| Claude | lc-reviewer | Claude | S2 | — | working tree of feat/S2-01-connected-data |

Written on the owner's request (2026-12-23: fix every audit finding, with self-review until done). No commit, push or merge without the owner.

## Context
The exam page compares the server deadline with the browser's Date.now(). A computer whose clock runs ahead sees "time up" on opening and auto-submits a blank exam; the only attempt is lost.

## Scope — files allowed to change
- src/app/api/exam/route.ts, src/app/api/exam/exam.test.ts (edit)
- src/components/learning/tests/exam-attempt.tsx (edit)
- src/lib/exam/clock.ts, clock.test.ts (new, only if a pure helper is needed for the test)

## Contract
- POST /api/exam also returns `server_now` (ISO) inside `session`.
- The page computes the offset once when the exam opens and uses it for the whole-exam countdown and auto-submit. The per-section timer only measures elapsed time and must stay consistent, also after a reload with a saved step.
- A clock change during the exam must not cause an early submit (prefer elapsed monotonic time, performance.now(), if it is as simple).

## Acceptance criteria
- [ ] AC1 Clock 1 h fast and a 45 min exam: about 45 min left, no submit. Clock 1 h slow: same countdown.
- [ ] AC2 The normal deadline still auto-submits exactly once.
- [ ] AC3 A vitest test fails on the old logic.

---

## Handoff — owner
Files: src/app/api/exam/{route.ts,exam.test.ts}, src/components/learning/tests/exam-attempt.tsx, src/lib/exam/{clock.ts,clock.test.ts} (new). Not committed. Decisions are pure functions in clock.ts.

Round 1: `session.server_now`; the page counts in server time (offset + performance.now()).

Round 2 (review):
1. Resync: on visibilitychange (visible), pageshow, online, a jump of Date.now() against performance.now() over 3 s, a refused autosave or a failed submit. It re-POSTs /api/exam and updates only offset, deadline and section start; answers are neither read nor saved. One at a time, at most one per 10 s (`syncDue`). The route adds `code`: EXAM_EXPIRED (deadline really passed, page submits) or EXAM_CLOSED (submitted, locked, expired: page stops and shows the message).
2. A saved step without a stored deadline (old page, device time) keeps its index and restarts its section at server now.
3. The step stores the deadline and `seenAt` (last tick). After a resume the section start moves by the larger of (new deadline - saved deadline) and (`unlocked_at` - seenAt). The second covers a due date that caps the deadline, where the deadline difference is too small or 0. The route now returns `unlocked_at`.
4. Auto-submit (`autoAction`) waits for a pending action and a pending sync, and retries a failed submit after 10 s.
5. AUD-06: the question-type labels are merged in render, not at module level; no other string was copied at module level in this file.

Checks: `npx vitest run src/lib/exam src/app/api/exam` 71 passed; `npx tsc --noEmit` and `npx eslint` on the changed files clean. The real component also ran in headless Chrome with a mocked API and StrictMode (temporary script, not in the repo), 13 scenarios passed: clock 1 h fast/slow, deadline submits once, sleep past the deadline, sleep mid-exam, offline without a loop, closed session, old step, capped resume, Listen pending at the deadline, failed submit retried, section advance, back online after a resume.

Known limits:
- `server_now` is the app server's clock, the deadline is Postgres time: the countdown is off by any difference between the two.
- The page's clock lags by the response latency. A later save or sync corrects it forward, so a section can lose the few seconds a slow start response took.
- While a sync is pending (offline) a timed section does not move on by itself; section limits are client-only anyway.
- When perf time does not pause in sleep (no jump) and no visibility event fires, no resync runs; the countdown is right in that case.
- An open page that kept ticking through a lock gets no section time back when due_date caps the deadline.
- Not run against a real Supabase or Safe Exam Browser.

## Review
Independent review, verdicts as relayed by the coordinator (2026-12-23):
- Round 1: CHANGES_REQUESTED (3 major, 2 minor), fixed in round 2.
- Round 2: APPROVE, with two last points, fixed after the verdict and not re-reviewed: resync on `online`; EXAM_EXPIRED only when the stored deadline has passed, otherwise no code and the page asks again (route test added).
