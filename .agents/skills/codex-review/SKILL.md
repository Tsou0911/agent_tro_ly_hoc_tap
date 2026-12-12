---
name: codex-review
description: >-
  CODEX ONLY (role: cross-reviewer). Review a lang-companion task owned by
  Claude or Antigravity whose status is "review": check the diff against its
  spec, AGENTS.md hard rules and security. Use when Codex is asked to
  "review task <ID>". Writes the verdict into the spec; never edits code.
---

# Codex — Cross-review

## Inputs
Task ID `X` with status `review`, where you are the listed reviewer. Spec: `.agents/tasks/X.md`. Branch: `feat/X-*`.

## Steps
1. Read the spec: Scope, Contract, Acceptance criteria, Handoff.
2. `git fetch` then `git diff main...origin/feat/X-<slug>` (or the local branch). Review only this diff plus the code it calls.
3. For a large diff, spawn the read-only `reviewer` agent (`.codex/agents/reviewer.toml`) per area and merge its findings.
4. Re-run the gates on the branch: `npm run typecheck && npm run lint && npm test` (+ `npm run build` if the task touches routes/config).
5. Check each item:
   - Every acceptance criterion is met and has a test or a clear verify step.
   - Only files in Scope changed. No new dependencies.
   - Hard rules 1–10 (table in task-gate §6).
   - Security: no secret in responses, logs, client bundles or error messages. Teacher URLs pass the https + allowlist check. RLS is enabled on new tables. Admin client is used only after auth checks. Crypto uses a random IV, verifies the tag and gets its secret from env.
   - Correctness: error paths, races (quota counter must be atomic in SQL), timezone (day buckets in Asia/Ho_Chi_Minh), null handling.
   - User-facing strings come from `vi.ts`.
6. Write the **Review** section of X.md: round number, verdict, then a findings table (`BLOCKER` / `MAJOR` / `MINOR`, `file:line`, finding, suggested fix).
7. Verdict rules: any BLOCKER or MAJOR → `CHANGES_REQUESTED` and set X.status = `in_progress`. Otherwise → `APPROVE` and set X.status = `qa` if the spec's QA ≠ none, else `ready_to_merge`. List MINORs as follow-ups.

## Do not
- Edit source code. The owner fixes it.
- Approve with a failing gate.
- Run a third round: after round 2 still failing, set `blocked` and escalate to the human.
