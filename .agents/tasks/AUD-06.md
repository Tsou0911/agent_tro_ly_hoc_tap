# AUD-06 — The browser loads only the dictionary it needs

| Owner | Reviewer | QA | Milestone | Depends | Branch |
|---|---|---|---|---|---|
| Claude | lc-reviewer | Claude | S2 | — | working tree of feat/S2-01-connected-data |

Written on the owner's request (2026-12-23: fix every audit finding, with self-review until done). No commit, push or merge without the owner.

## Context
src/lib/i18n/index.ts imports six dictionaries, so every page ships all of them (149 KB gzip in one chunk).

## Scope — files allowed to change
- src/lib/i18n/{index,store,server,client,vi}.ts(x), i18n.test.ts (edit), new files in src/lib/i18n if needed
- src/app/layout.tsx (edit)
- Components that copy strings at module level (e.g. `const TYPES = {...t.types}`), only to move that copy into render. NOT src/components/learning/tests/exam-attempt.tsx: report a needed change there instead.

## Contract
- Vietnamese stays bundled (default and proxy shape). Any other locale loads as its own chunk, only when active, before its text is hydrated: no hydration mismatch, no flash of Vietnamese.
- The server keeps synchronous access to all six. `vi.x.y` call sites and module-level aliases stay unchanged. Dictionaries contain functions, so they cannot be passed as props.
- Do not edit the six dictionary files (AUD-04 adds a key to them). No new dependency.

## Acceptance criteria
- [x] AC1 Build output: no shared chunk holds more than Vietnamese; report First Load JS before and after.
- [x] AC2 Checked in a real browser (playwright-cli) on /login in vi and de: right language, no hydration error in the console. Stop any server you start.
- [x] AC3 i18n tests pass.

---

## Handoff — owner
**Files**
- `src/lib/i18n/dicts.ts` (new): all six dictionaries, imported only by `server.ts` and the test.
- `src/lib/i18n/index.ts`: bundles Vietnamese; `loadDict()` fetches another locale as its own chunk and never rejects.
- `src/lib/i18n/client.tsx`: `LocaleProvider` suspends until the active dictionary is loaded, and gives the HTML render of client components the request's locale.
- `src/lib/i18n/server.ts`, `store.ts` (comment), `i18n.test.ts` (2 new tests).
- Module-level copies moved into render: `progress.tsx`, `tests/test-builder.tsx`, `(auth)/login/page.tsx`, `(auth)/register/page.tsx` (tab title), `src/lib/progress/mastery.ts`.

**Sizes** (First Load JS, before → after)
| /login | /student | /student/practice | /student/self-learn | /teacher/groups/[id] |
|---|---|---|---|---|
| 351 → 227 kB | 287 → 163 kB | 299 → 175 kB | 276 → 152 kB | 293 → 169 kB |

Shared dictionary chunk: 455 KB raw / 149 KB gzip → 74 KB / 26 KB, Vietnamese only. The other five are separate async chunks of 23–27 KB gzip each.

**Checks**: `tsc --noEmit`, eslint on the changed files and `npm run build` pass, also after round 2; vitest in round 1 on `src/lib/i18n`, `src/lib/progress` and `tests/i18n-literals.test.ts`: 69 passed. Real browser against `next start`:
- /login in all six locales and without a cookie: right heading, title and `lang`, no hydration error; only the active locale's chunk is requested (none for vi).
- de with its chunk delayed 3 s: German HTML stays on screen, the heading never shows Vietnamese.
- de with its chunk blocked: the page becomes Vietnamese and stays interactive. React logs one recoverable #418, because the server HTML was German; `lang` and the title stay German.
- Switching vi → de → vi, client navigation login → register, `/`, and a forced render error (`error.tsx`, with and without the blocked chunk): right text.
- 160 parallel requests in four locales: no language mixed up.

**Also fixed**: before this change the server rendered client components in Vietnamese for every locale (`/login` with `lc_locale=de` returned Vietnamese HTML), so other locales already had a flash and a mismatch.

**Round 2 (after the review)**
1. Nested server components use the request's language: `server.ts` keeps it in a `React.cache` cell for the render. `/` with `lc_locale=de` gives "LinguaCompanion · Startseite" on both Brand links; 200 parallel requests for `/` in five locales mixed nothing. Outside a React render `cache()` does not memoise, so AsyncLocalStorage stays the source there (route handlers, vitest).
2. `LocaleProvider` sets `window.__LC_LOCALE__` only after the dictionary is loaded. Checked with an en → de cookie change, `router.refresh()` and a chunk delayed 1 s: English stays until German appears.
3. The switcher writes only the cookie before the reload.
4. A failed import is retried once at once. After a second failure the promise is dropped after 30 s, not immediately: React renders again when it settles, and a new promise there would suspend in a loop. Checked with one and with two failures.
5. `socraticReply` was removed from `src/lib/ai/guardrails.ts`; `api/practice/route.ts` reads `vi.ai.socraticReply` per request. `joinErrors` in `api/groups/route.ts` stores message keys, not text.
6. New `src/app/not-found.tsx`, with `vi.api.notFound` and `vi.commonUi.home`. In round 1 the 404 page was Next's built-in English text, so its "right text" claim was wrong; now it is translated (checked in vi and de).

Round 2 vitest (i18n, literals, groups, practice, api, mastery): 68 passed. The /login checks above were repeated on the new build; the forced `error.tsx` check was not. First Load JS is unchanged from the table.

**Deviation**: `src/lib/progress/mastery.ts` is not a component, but it holds the module-level copy that `mastery.tsx` shows; one label is now read at call time.

**Open**
- `vi.api.notFound` ("Không tìm thấy dữ liệu.") is a general text; a dedicated 404 string would need a new key in the six dictionaries.
- After two failed downloads the page is Vietnamese while `lang`, the tab title and server-rendered text stay in the chosen language.

Closed: AUD-01 moved `TYPES` in `exam-attempt.tsx` into render. The module-level zod messages in `api/teacher/llm-settings/route.ts` and `api/tests/route.ts` are harmless: `respond()` does not send them to the client.

**Not verified**: pages behind login in a browser (no login allowed), the full test suite, `next dev`.

## Review
- `lc-reviewer` round 1: CHANGES_REQUESTED (1 MAJOR, 6 MINOR), all fixed. Round 2: APPROVE, 1 MINOR (no automated test for the nested-component fix), noted in `server.ts`.
