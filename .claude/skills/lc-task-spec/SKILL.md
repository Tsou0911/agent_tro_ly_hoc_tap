---
name: lc-task-spec
description: >-
  Claude (tech lead) writes or refreshes the spec for a lang-companion task in
  .agents/tasks/<ID>.md so Codex, Antigravity or Claude can implement it without
  shared context. Use for "/lc-task-spec <ID>", "write the spec for C-xx", or
  when a task must be split.
---

# Claude — Task spec

## Inputs
A task ID from `docs/ROADMAP.md` §3. Owner, reviewer, QA and dependencies come from that table and from `.agents/task-status.json`.

## Steps
1. Read the task's ROADMAP row and the design sections it depends on (ROADMAP §2 for the teacher-key work).
2. Read only the code the task touches. Find the exact files, functions and call sites (use Grep). Do not guess paths.
3. Copy `.agents/tasks/_TEMPLATE.md` to `.agents/tasks/<ID>.md` and fill:
   - **Scope:** an explicit allowlist of files, marked new or edit. Include the test files. Include `src/lib/i18n/vi.ts` and name the namespace if strings change.
   - **Contract:** TypeScript signatures, SQL objects, request/response JSON with real-looking samples, and error `code`s. When another role consumes the work (an API used by the UI), the samples must be enough to mock it.
   - **Acceptance criteria:** each one testable and observable, never "works well".
   - **Test plan:** the unit tests to write and the risky branches to cover. For UI or user-flow tasks, list the `ag-browser-qa` scenario IDs (S1–S14) plus any new ones.
   - **Risks / notes:** files another in-flight task also touches. Mark them "do not run in parallel with <ID>".
4. Size check: the task must fit one agent session, about ≤400 changed lines and ≤8 files. Otherwise split it into `<ID>a`, `<ID>b` and add them to ROADMAP and task-status with dependencies.
5. Respect AGENTS.md hard rules in the design itself: auth → zod → logic, admin writes after checks, no secrets to the client, LLM only via `client.ts`, deterministic counting.
6. Update only this task's entry in `.agents/task-status.json`: keep `pending`, add `"spec": ".agents/tasks/<ID>.md"`.
7. Ask the human to approve. Show the Scope list, the contract and the criteria in ≤15 lines. After approval, set the status to `spec_ready`.

## Quality bar
An agent with no memory of this conversation can implement it from the spec plus AGENTS.md alone. Every file path in the spec exists, or is marked new. No step says "as discussed".
