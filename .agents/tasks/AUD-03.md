# AUD-03 — A busy or broken teacher model falls through to the next AI tier

| Owner | Reviewer | QA | Milestone | Depends | Branch |
|---|---|---|---|---|---|
| Claude | lc-reviewer | Claude | S2 | — | working tree of feat/S2-01-connected-data |

Written on the owner's request (2026-12-23: fix every audit finding, with self-review until done). No commit, push or merge without the owner.

## Context
withLlm only moves to the next tier on LlmProviderError (bad key, quota). 429/503, repeated 5xx/network errors and 404 (retired model) throw a plain HttpError, so a whole class sees an error although the trial tier or noAi() would work.

## Scope — files allowed to change
- src/lib/llm/client.ts, client.test.ts, resolve.ts, resolve.test.ts (edit)
- docs/ROADMAP.md section 2.3 table (edit)
- Extension by the lead (2026-12-23): src/app/api/chat/route.ts, src/app/api/mewmew/route.ts, src/app/api/practice/route.ts and their existing tests (edit)
- Extension by the lead after review: scripts/eval-tutor.ts (edit)

## Contract
- Provider-unavailable failures from the teacher tier go to trial, then noAi(); from trial and self-learning they go to noAi(). The teacher key is NOT marked invalid or exhausted for them.
- Not swallowed: 422 OCR_REQUIRED (the browser falls back to OCR), application HttpErrors thrown inside run(), and programming errors.
- deadlineAt still bounds the turn. No side effect may run twice when run() is retried on the next tier: read every withLlm caller and check. Keep the friendly error available to the key-test route (api/teacher/llm-settings/test), which calls the client directly and must keep reporting a wrong model name.
- invalidResponse / emptyResponse (model answered badly): decide after reading callers, and record the decision in the handoff.

## Acceptance criteria
- [x] AC1 Tests: teacher 429, 503, 404, network → trial used, key status untouched; trial busy → noAi; OCR_REQUIRED still propagates; self_learning busy → noAi.

---

## Handoff — owner
No commit (owner rule). Files: `src/lib/llm/client.ts`, `client.test.ts`, `resolve.ts`, `resolve.test.ts`, `docs/ROADMAP.md` §2.3; extension: the chat, mewmew and practice routes and their tests, `scripts/eval-tutor.ts`.

**What changed.** New `LlmUnavailableError` (503, code `LLM_UNAVAILABLE`), thrown when 429/503, repeated 5xx/network, 404 and other non-OK answers, or a missing model leave nothing to try. `withLlm` treats it like a key error for the tier switch, never marks the key, and logs one line (failure kind only).

**Decisions**
- `invalidResponse` / `emptyResponse` stay a friendly 502 and do not change tier: hard rule 5, and the tutor loop turns a 502 into an escalation (a write).
- "Connection failed" is now 503 instead of 502, so the loop does not escalate on an outage. Text is the same. The key-test route still reports it and keeps the stored status, because it is not an `LlmProviderError`.
- Other 4xx and "no model configured" also change tier. Some providers answer a bad key with 400.
- Classroom routes without their own `deadlineAt` (practice, practice-sets, reports, integrity) now get 50 s over both tiers; two slow tiers would pass `maxDuration` 60.
- Time: one of our own timeouts (25 s) is never retried on that model. While the trial tier is on (`LLM_TRIAL_DAILY_CAP` > 0) the teacher tier leaves 8 s for it (`reserveMs`, kept when a route sets its own deadlineAt), so a teacher model gets 17 s in /api/chat and the full 25 s per call in 50 s routes. With under 3 s left, after any failure type, no trial call is spent.
- Our own 2-call budget: used up before the provider was asked in that step (e.g. vision needed its retry), it is not an outage. The tier stays, the trial is not charged and the student sees "models are busy, try again later" (503); the guard is released, so resending works. If the calls were used up by 429/5xx in that same step, it is an outage. The budget is per tier, so a turn can make 4 calls.
- Vision outage (404/5xx/network/busy): the next tier is tried first, also for busy, which used to skip a working trial. If no tier reads the image (trial down, used up, or out of time) the turn ends in 422 OCR_REQUIRED instead of noAi(). A tier without any vision model still answers OCR_REQUIRED at once, as before. The browser resends text without the image, so it cannot loop.
- Duplicate guard: chat, mewmew and role-play release it on no_ai. release() only forgets this message's hash and its own 2 s cooldown; strikes, pauses and the 6/min rate limit stay. A finished exercise is recorded even without AI, so it stays guarded: the same session_id returns the saved result, the same text in a new session within 45 s is 409.

**Callers (all 13 route files read).** No write happens twice: writes come after `withLlm`, or after the last LLM call inside `run` (tutor escalation, translation_cache upsert). mewmew reads memory once for both tiers.

**Checks.** vitest `src/lib/llm`, `src/lib/ai`, all caller routes, the key-test route, guardrails, i18n-literals: 33 files, 569 passed, 1 skipped. The hang, reserve, 3 s minimum, call-budget and practice tests were each seen failing with their fix removed. `tsc --noEmit`: clean. eslint on the changed code clean. Not run: full suite, build, real providers, browser OCR, `scripts/eval-tutor.ts` (type-checked and linted only).

**Follow-ups (left as they are)**
- An image question may use two of the student's daily shares when every provider is down: one for the image turn that ends in OCR_REQUIRED, one for the resend with OCR text.
- When vision worked but the answer model is down in every tier, noAiTutor does not get the transcribed text. tutor() keeps it to itself; passing it out means changing orchestrator.ts, outside Scope.
- The 8 s reserve is still taken when the class's trial cap is already used up today.
- With a rate-limited first model, an image question spends both budgeted calls on vision and ends in "busy" on every resend; the agent loop ends in 503 instead of escalating when the budget runs out. The fix belongs in orchestrator.ts / loop.ts.
- A hanging platform model can use up the trial's time before its `LLM_BACKUP_*` providers are tried.
- noAi texts say the class is out of AI turns today, also when the provider is only busy.
- If the vision call fails on a rejected key or used-up quota (not an outage) in every tier, the image question still ends in noAi().

## Review
- Round 1 (independent review): CHANGES_REQUESTED. Two major points: a no-AI exercise could be recorded many times; a hanging teacher model never reached the trial. Minor points: minimum time for a trial call, own call budget, transcribed image text, eval script, handoff. Fixed, except the image text (follow-up).
- Round 2: CHANGES_REQUESTED. One major point: the 8 s reserve was taken with the trial off, which cut a healthy 20 s teacher model in /api/chat. Fixed, with a test for cap 0. The "hanging, 25000 ms" test, was seen failing once by another agent. Most likely cause: the round 1 mutation check briefly set reserveMs to 0 in the shared tree, which breaks exactly this test. The test also read the fake clock after real async work, a possible race; it now records when the trial is asked. resolve.test.ts then passed 12 runs of 12. No verdict on this fix yet.
- Lead check of the last fix (reserve only with the trial on): read, accepted.
