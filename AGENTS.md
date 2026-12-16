# AGENTS.md — lang-companion

## Product

Commercial language-learning and assessment platform (4 skills: listening, speaking, reading, writing) with an AI learning companion (Plan → Do → Reflect) and proctored exams. Design: `docs/PLATFORM_DESIGN.md`. Task status: `docs/MASTER_PLAN.md` (single source of truth).

- Teacher: creates groups (join by code / link / QR), sets time-boxed aims, uploads course materials, builds tests (Google-Forms style), tracks aim progress, answers questions the AI escalates.
- Student: joins groups, asks the AI tutor (grounded in teacher materials, with citations), takes tests, practices listening / writing / speaking, can attach images.
- UI language: Vietnamese (all strings via `src/lib/i18n/vi.ts`). Target language is set per group (default English).

## Stack

Next.js App Router + TypeScript (strict) + Tailwind + shadcn/ui, Supabase (Auth, Postgres, Storage, RLS; pgvector from P1-01), zod, vitest, npm.

- Production (commercial): Vercel Pro + Supabase Pro (Storage for audio and speaking recordings). Paid tiers are allowed; keep cost per student visible.
- Local: Supabase in Docker + any OpenAI-compatible endpoint (9router by default). Everything must still run locally without paid services.

## Commands

Package manager: **npm** (`package-lock.json`). On Windows PowerShell use `npm.cmd`.
`npm run dev` · `npm run lint` · `npm run typecheck` · `npm test` · `npm run build`
Run typecheck + lint + test + build before marking any task passed.
Task status: `node scripts/task-status.mjs <ID> <status> ["result"] [commit]` (updates `docs/MASTER_PLAN.md` and `.agents/task-status.json` together).

## Structure

```
src/app/(auth)/login|register
src/app/teacher/**          teacher pages
src/app/student/**          student pages
src/app/join/[code]         join-by-link/QR
src/app/api/**              route handlers
src/lib/supabase/{client,server,admin}.ts
src/lib/api.ts              session() → zod → requireGroup() → respond() helpers
src/lib/llm/{client,schemas}.ts
src/lib/rate-limit.ts
src/lib/ai/guardrails.ts                   "do my work" regex, refusals, Socratic hints
src/lib/ai/prompts.ts                      prompts shared by tutor and practice
src/lib/ai/tutor/{orchestrator,classify,answer,escalate,verify}.ts   tutor pipeline (entry: orchestrator)
src/lib/rag/{parser,retriever}.ts          extract+chunk / search
src/lib/progress/{aims,mastery,overview}.ts
src/lib/speech/{recognize,speak}.ts
src/lib/i18n/vi.ts                         ALL UI and user-facing server copy (tests/i18n-literals.test.ts guards it)
src/components/learning/{class,tests}/     feature components (one panel / concern per file)
supabase/schema.sql         SOURCE OF TRUTH for data model + RLS (fresh install)
supabase/migrations/        idempotent upgrades; rules in supabase/README.md, checked by tests/migrations.test.ts
scripts/seed.ts · scripts/task-status.mjs
```

## Hard rules

1. Roles live in `profiles.role` (teacher | student). Enforce with RLS AND server-side checks. Never trust the client.
2. Writes to attempts, answers, activity_events, practice_sessions go through server routes, either with the admin client AFTER verifying auth + group membership, or through a `security definer` RPC that checks `auth.uid()` membership itself (e.g. `submit_test`, `begin_test`). Never a direct table write from the browser. Never expose `SUPABASE_SERVICE_ROLE_KEY` to the client.
3. Students must never receive `question_keys` (answers/rubrics).
4. LLM calls only via `src/lib/llm/client.ts` (OpenAI-compatible; env `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` for quality, `LLM_MODEL_FAST` for cheap tasks). No provider SDKs and no provider-specific code paths: endpoints appear only as data in `src/lib/llm/presets.ts`. Per request the key is chosen by `withLlm()` in `src/lib/llm/resolve.ts` (teacher key → platform trial → no AI). Teacher base URLs must pass `safeLlmBaseUrl()` (https + allowlisted host, `LLM_ALLOWED_HOSTS`). Default base URL is a 9router proxy (`http://localhost:20128/v1`).
5. Every structured LLM output is JSON validated with zod; retry once on parse failure, then return a friendly error.
6. Progress, aim status and objective grading (mcq/short) are deterministic code. The LLM never computes them.
7. Tutor giải thích kiến thức CHỈ từ các chunk tìm được trong lượt hiện tại và trích dẫn `[file, chunk]`. Thông tin về tiến độ hoặc bài đã chấm của chính học viên chỉ được lấy từ dữ liệu công cụ trong cùng lượt và được gắn nhãn "Dữ liệu của bạn". Không có nguồn phù hợp thì chuyển GV. Ngoài phạm vi thì từ chối lịch sự. Yêu cầu làm hộ thì từ chối và đưa gợi ý, không bao giờ đưa bài hoàn chỉnh hay đáp án.
8. Every API route: auth check → zod-validate input → logic → typed JSON response. Rate-limit LLM routes.
9. Speech uses the browser Web Speech API. Feature-detect and always provide a typed fallback.
10. Log learning actions to `activity_events` (type + value).
11. Every DB change = a new idempotent migration + the same change in `schema.sql` (supabase/README.md). Migrations never destroy data without `-- destructive: ok` and owner approval.
12. Exams: while a student has an `active` exam session, every learning/AI route returns 423 (server-side, never client-only). Exam routes never import `src/lib/ai/*` tutor code.
13. Integrity: risk scores are deterministic code; the LLM only explains computed signals. AI never voids a result; only the teacher decides. Telemetry and voice/writing baselines require recorded student consent.
14. Materials: students and the tutor see only released materials (`material_visible`), enforced in RLS, Storage and the retriever.

## Team (three AI agents share this repo)

Identify which tool you are and act only in that role. Roles (Backend, Frontend, AI, Data, DevOps, Security, QA), file ownership and handoff: `docs/TEAM.md`. Aims and plan per area: `docs/areas/`. Task status: `docs/MASTER_PLAN.md`; key-vault design and checkpoints: `docs/ROADMAP.md`.

**Human Override (from 2026-12-17):** the owner made Claude full-stack lead. Claude may change any area (SQL, routes, AI, UI, tests, this file) without a Codex/Antigravity handoff, one task at a time following `docs/MASTER_PLAN.md` (mark `[~]` → implement + tests → all four gates → mark `[x]`). Codex and Antigravity keep their roles when the owner assigns them a task.

| You are | Role | Your skills / agents |
|---|---|---|
| Claude (Claude Code) | Tech lead: task specs, LLM/AI pipeline, key vault, SQL/RLS, reviews Codex + Antigravity, milestone checkpoints | `.claude/skills/lc-*`, `.claude/agents/lc-*` |
| Codex | Backend routes, pure logic, tests, CI, deploy config; reviews Claude | `.agents/skills/codex-*`, `.codex/agents/*` |
| Antigravity | Frontend UI + browser QA | `.agents/rules/antigravity-role.md`, `.agents/skills/ag-*` |

- Before any task read `.agents/skills/task-gate/SKILL.md` and the spec `.agents/tasks/<ID>.md`; change only files in its Scope. Never use another role's skills.
- Handoff happens only through the spec file and your task's entry in `.agents/task-status.json`.
- No agent merges to `main`, creates tags, edits `.env*`, or runs SQL against a remote Supabase project; the human does.

## Working style

- One feature per task. Small diffs. Do not touch unrelated files. No new dependency unless necessary.
- Read only the files you need; do not dump logs or whole files in replies.
- Add vitest tests for pure logic (chunking, grading, progress, schemas).
- Finish with a summary of at most 10 lines: what changed, what to run, what is left.
