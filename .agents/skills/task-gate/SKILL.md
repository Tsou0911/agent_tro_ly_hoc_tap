---
name: task-gate
description: >-
  Shared quality gate for the lang-companion project, used by every agent
  (Codex, Antigravity, Claude). Use it BEFORE starting any coding task and
  BEFORE handing a task off. Defines the task lifecycle, the gates a task must
  pass, the dependency rules and the commit convention. Do not move to another
  task until the current one passes.
---

# Task Gate — lang-companion

Roles, file ownership and handoff rules: `docs/AI_TEAM.md`. Task list, milestones and dependencies: `docs/ROADMAP.md`. Status board: `.agents/task-status.json`.

## 1. Before starting task X

1. Open `.agents/task-status.json`. X must be `spec_ready` (or `in_progress` and owned by you). Its `owner` must be your tool.
2. Every ID in X.`depends` must be `passed`. Otherwise print `⛔ Blocked: X needs <ids>` and stop.
3. Read `.agents/tasks/X.md` fully. The **Scope** list is the only set of files you may change.
4. Work on branch `feat/X-<slug>` created from an up-to-date `main`, in your own worktree. Never commit to `main`.
5. Set X.status = `in_progress` (edit only X's entry).

## 2. Gates — run before handoff (all must pass, in order)

| Gate | Command / check | Pass condition |
|---|---|---|
| G2.1 Typecheck | `npm run typecheck` | exit 0 |
| G2.2 Lint | `npm run lint` | exit 0, no new `eslint-disable` without a reason comment |
| G2.3 Tests | `npm test` | exit 0; spec's test plan implemented; pure logic has vitest coverage |
| G2.4 Build | `npm run build` | required when the task touches routes, config, middleware or env; else n.a. |
| G2.5 Scope | `git diff --name-only main...HEAD` | only files from Scope (+ X's own entry in task-status.json and X.md) |
| G2.6 Dependencies | `git diff main...HEAD -- package.json` | `dependencies` / `devDependencies` unchanged unless the spec says otherwise |

On Windows PowerShell use `npm.cmd`. One-shot (bash):
```bash
npm run typecheck && npm run lint && npm test && git diff --name-only main...HEAD
```
A failing gate means fix and re-run. Never mark your own task `passed`.

## 3. Handoff

1. One commit: `X: <short description>` (amend fixes into it on the same branch, or add `X: fix review round N`).
2. Fill the **Handoff** section of `.agents/tasks/X.md`: SHA, gate results, files changed, deviations, quick verify steps.
3. Set X.status = `review`. Push the branch; the human opens the PR.
4. Print the checklist:
```
✅/❌ typecheck  ✅/❌ lint  ✅/❌ tests  ✅/❌/n.a. build  ✅/❌ scope  ✅/❌ no new deps
📝 Files: …   📝 Tests added: …   📝 Summary (≤2 lines): …
```

## 4. Lifecycle (who moves the status)

`pending` → (Claude writes spec, human approves) `spec_ready` → (owner) `in_progress` → (owner, gates pass) `review` → (reviewer APPROVE) `qa` or `ready_to_merge` → (Antigravity PASS) `ready_to_merge` → (human merges, CI green) `passed`.
`CHANGES_REQUESTED` or QA `FAIL` → back to `in_progress`. Stuck → `blocked` with the exact error in X.md.

## 5. Rescue protocol

Same fix attempted twice and still failing: stop, set `blocked`, write the exact error + what was tried into X.md, hand to Claude (tech lead). If Claude is the owner, hand to the human.

## 6. AGENTS.md hard-rule checklist (every task)

| Rule | Check |
|---|---|
| 1 | `session("teacher"|"student")` first in every handler; RLS on every new table |
| 2 | Writes to attempts/answers/activity_events/practice_sessions via admin client AFTER auth + membership checks |
| 3 | Students never receive `question_keys`; teachers' LLM API keys never leave the server (only `key_last4`) |
| 4 | LLM calls only via `src/lib/llm/client.ts`; no SDKs; provider endpoints only as data in `presets.ts` |
| 5 | Structured LLM output → zod, retry once, then friendly error |
| 6 | Progress / grading / quota counting are deterministic code |
| 7 | Tutor answers only from retrieved chunks with citations; else escalate / refuse |
| 8 | Auth → zod → logic → typed JSON; LLM routes rate-limited and quota-counted |
| 9 | Speech: feature-detect + typed fallback |
| 10 | Learning actions logged to `activity_events` |
