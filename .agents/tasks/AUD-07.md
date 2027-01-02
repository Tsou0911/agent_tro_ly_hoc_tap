# AUD-07 — Upgrade zod and next past their security advisories

| Owner | Reviewer | QA | Milestone | Depends | Branch |
|---|---|---|---|---|---|
| Claude | lc-reviewer | Claude | S2 | AUD-01, AUD-02, AUD-03, AUD-04, AUD-05, AUD-06 | working tree of feat/S2-01-connected-data |

Written on the owner's request (2026-12-23: fix every audit finding, with self-review until done). No commit, push or merge without the owner.

## Context
npm audit: zod < 4.6.6 (high), next's bundled postcss.

## Scope — files allowed to change
- package.json, package-lock.json, .eslintrc.json or eslint.config.*, next.config.mjs, tsconfig.json, src/middleware.ts (or its Next 16 replacement)
- Any src file the new versions break (smallest edit)

## Contract
- First zod 4, then next 16, each verified on its own. Never npm audit fix --force. Read the official migration guides.
- zod: ZodError handling in respond(), .strict(), datetime/uuid strictness (zod 4 uuid() is stricter: stored ids must still pass) and default() behaviour must stay the same for clients.
- If one upgrade cannot pass the gates cleanly, revert only that one and explain. Fallback for next: stay on 15 and use npm `overrides` to give next a patched postcss.

## Acceptance criteria
- [ ] AC1 typecheck, lint, test, build pass. npm audit --omit=dev reports no high.
- [ ] AC2 Login redirect and role routing still work (tests or browser).

---

## Handoff — owner
Working tree only, no commit. Both upgrades stayed; the postcss fallback was not needed.

| Package | Before | After | Why |
|---|---|---|---|
| zod | 3.25.76 | 4.6.7 | advisory |
| next | 15.5.29 | 16.5.3 | bundled postcss advisory (now 8.5.23) |
| eslint-config-next (dev) | 15.5.29 | 16.5.3 | matches next |
| eslint (dev) | 8.57.1 | 9.39.5 | peer minimum of eslint-config-next 16 |

React 19.3.1, TypeScript 5.9.3 and Node 22.x already meet the minimums and did not move.

**Files**
- `package.json`, `package-lock.json`. `npm run lint` is now `eslint src tests` (`next lint` covered only `src`).
- `.eslintrc.json` → `eslint.config.mjs`: same two presets.
- `src/middleware.ts` → `src/proxy.ts`, function renamed. The logic in `src/lib/supabase/middleware.ts` is untouched.
- `next.config.mjs`: `agentRules: false` and `experimental.agentUpgrade: false`. Without them `next dev` 16 writes its own instructions into `AGENTS.md` (it did once here; that text was removed again by hand).
- `tsconfig.json`, `next-env.d.ts`: changes `next build` makes itself.
- `src/components/auth-form.tsx`: tests the email with zod's own regex instead of a schema, which takes zod out of the login bundle (zod 4 would have added 10 kB). 3 million random strings: same verdict as zod 3.
- `src/lib/api.test.ts`: one test for the 400 texts of `respond()` and for database-style ids and timestamps.

**zod behaviour**: 108 module-level schemas of `src` were run under zod 3 and zod 4 with 25,639 valid and broken inputs, comparing accept/reject, output and first error path. One difference: a datetime without seconds (`2026-01-01T00:00Z`) is now refused. All senders in the app use `toISOString()`, so it was left. From the source, not in that run: `uuid()` now needs RFC version/variant bits. Ids come from `gen_random_uuid()`, `crypto.randomUUID()` and Supabase Auth, and the only non-RFC ids in the repo are three test values that never reach zod, so `uuid()` stays.

**Lint**: three rules new in react-hooks 7 are off by name: `set-state-in-effect` (16 findings, each needs a component rework), `purity` (1, in a server component) and `immutability` (1, the deliberate `__LC_LOCALE__` write). The other new rules are on and pass. No inline suppressions.

**Checks**
- After zod: typecheck, lint, build pass; vitest 96 files, 1115 passed, 1 skipped.
- After next: typecheck (also without `.next`), lint, build (Turbopack) pass; vitest the same; `db-verify-pglite` ALL PASSED; `npm audit --omit=dev` 0 vulnerabilities.
- `next start`: `/`, `/login` and an unknown URL (404) are right in six locales, Brand label included; 200 parallel requests in five locales mixed nothing. `/student` and `/teacher` → `/login?next=…`; API → 401 JSON.
- Role routing with a local stand-in for Supabase: student and teacher are sent to their own area, an expired session is refreshed and its cookie also survives a redirect, 403 and 400 texts are right.
- Browser: `/`, `/login`, `/student` in vi, de, ja: no hydration error, only the active locale's dictionary is loaded (none extra for vi). `next dev` starts and serves `/`.

**Script size** (Next 16 no longer prints First Load JS; gzip sum of the scripts in the HTML)

| Page | Next 15, zod 3 | Next 16 | Next 16 with `--webpack` |
|---|---|---|---|
| /login | 230.0 kB | 253.9 kB | 247.8 kB |
| / | 143.1 kB | 179.5 kB | 174.0 kB |

The growth is in the React and Next runtime chunks, not in app code.

**Known limits**
- `proxy` runs on Node.js; the old middleware ran on Edge. Not tested on Vercel: check login and redirects on a preview deployment first.
- Next 16 needs Chrome/Edge/Firefox 111+ or Safari 16.4+.
- Dev tools: `npm audit fix` (no `--force`, run by the lead) patched cross-spawn. tinypool and @vitest/mocker need vitest 5 (major): follow-up, test machines only.
- The old file names in DEPLOYMENT.md, WORKFLOW.md and HANDOFF.md were corrected by the lead.
- Not verified: logged-in pages in a browser, `/student` script size, seed and eval scripts (typecheck only), Node 22 (this machine runs Node 26), ids in the hosted database.

## Review
- `lc-reviewer` round 1: APPROVE, 2 MINOR. Fixed by the lead: this handoff, and an older bug in `material-workspace.tsx` (marking a material done reset the PDF view).
