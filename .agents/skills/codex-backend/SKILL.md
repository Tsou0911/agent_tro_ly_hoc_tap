---
name: codex-backend
description: >-
  CODEX ONLY (role: Backend · Test · CI). Implement a lang-companion task owned
  by Codex: API route handlers, pure lib logic, quota/usage, vitest tests,
  GitHub Actions, vercel.json, scripts. Use when Codex is asked to "do/implement
  task <ID>". Antigravity and Claude must not use this skill.
---

# Codex — Backend · Test · CI

## Inputs
Task ID `X`. Spec at `.agents/tasks/X.md`. Follow `.agents/skills/task-gate/SKILL.md` §1 before writing code.

## Workflow
1. Run task-gate §1. Read only the files named in the spec's Scope and Contract, plus helpers you call.
2. Write or extend tests first for pure logic. Then implement.
3. Run task-gate §2 gates. Fix until green.
4. Handoff per task-gate §3. Close with a summary of ≤10 lines.

For test-only chunks you may delegate to the `test_writer` agent (`.codex/agents/test_writer.toml`). Review its output before committing.

## Patterns to follow

**Route handler** (copy the shape of `src/app/api/chat/route.ts`):
```ts
const input = z.object({ group_id: z.string().uuid(), /* … */ }).strict();
export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");          // 1. auth + role first
    enforceRateLimit(`name:${ctx.user.id}`);        //    burst limit on LLM routes
    const data = input.parse(await jsonBody(req));  // 2. zod
    await requireGroup(ctx, data.group_id);         // 3. ownership / membership
    // 4. logic; writes that need service role go through createAdminClient() only now
    return { /* typed JSON, never secrets */ };
  });
}
```
- Errors: `throw new HttpError(status, vi.<ns>.<key>, "CODE")`. Every user-facing message lives in `src/lib/i18n/vi.ts`. Only append keys in your task's namespace.
- `checkDb(result.error)` after every Supabase call.
- LLM: use only `complete` / `completeJson` from `src/lib/llm/client.ts`, with the config from `resolveLlmConfig(groupId)` once C-14 exists. Count usage with `bump_llm_usage` before the call.
- Never return or log: teacher LLM keys (return `key_last4` only), `SUPABASE_SERVICE_ROLE_KEY`, `question_keys`, raw provider error bodies.
- Teacher-supplied URLs: `https://` only, host must be in `LLM_ALLOWED_HOSTS`. Never fetch a URL the client chose without that check.

**SQL** (only when the spec's Scope lists `supabase/**`):
- New file `supabase/migrations/<YYYYMMDDHHMM>_<slug>.sql`. Mirror the same objects into `supabase/schema.sql`, which is the source of truth.
- `enable row level security` on every new table. Grant explicitly. `security definer` functions get `set search_path = ''` and check `auth.uid()`.
- Test only on local Supabase (`docs/DEPLOYMENT.md` "Chạy lại trên máy"). Never run against a remote project.

**Tests** (vitest):
- Colocate `*.test.ts` next to the lib file. Mock `fetch` for LLM calls. No network in default tests. Live-LLM tests run only under `RUN_LLM_TESTS=1`.
- Cover the error and limit branches (401/402/429, cap reached, invalid input), not only the happy path.

**CI / deploy files:** `.github/workflows/*.yml` uses Node 22 and `npm ci`, with placeholder env values that are not secrets. `vercel.json` crons call routes protected by `CRON_SECRET`.

## Do not
- Edit UI files (`page.tsx`, `src/components/**`, CSS) unless they appear in Scope.
- Add dependencies, touch `.env*`, push to `main` or run remote SQL.
- Mark your own task `passed`.
