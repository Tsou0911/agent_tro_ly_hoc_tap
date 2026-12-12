---
name: ag-frontend
description: >-
  ANTIGRAVITY ONLY (role: Frontend). Build or change lang-companion UI for a
  task owned by Antigravity: pages, components, Vietnamese strings in vi.ts,
  responsive layout (360/390px), accessibility, teacher "Kết nối AI" settings
  page. Use when Antigravity is asked to "do/implement task <ID>" or "/ag-frontend <ID>".
  Codex and Claude must not use this skill.
---

# Antigravity — Frontend

## Inputs
Task ID `X`. Spec: `.agents/tasks/X.md`. Run `.agents/skills/task-gate/SKILL.md` §1 first.

## Workflow
1. Read the spec's Scope and Contract. If the API is not merged yet, build against the JSON samples in the Contract with a local mock, and remove the mock before handoff.
2. Implement. Then self-check in the browser at 360×800, 390×844 and 1280×800 (see `ag-browser-qa` viewport rules).
3. Run task-gate §2 gates (`npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd test`, plus `npm.cmd run build` for new pages).
4. Handoff per task-gate §3. Attach 1–3 screenshots in `docs/checkpoints/evidence/X/` (PNG, ≤200 KB each, no secrets visible).

## Codebase conventions
- Server components (pages under `src/app/teacher/**`, `src/app/student/**`) read data with the server Supabase client. Interactive parts live in client components under `src/components/learning/*`.
- Call API routes only through `request()` and `useAction()` from `src/components/learning/client.tsx`. Show errors with `<Notice>`. Errors arrive as `{ error, code }`. Branch on `code` (for example `OCR_REQUIRED`, `NO_AI`, `QUOTA_EXCEEDED`), never on the message text.
- Strings: `import { vi } from "@/lib/i18n/vi"`. Add new keys under a namespace named after the feature (for example `vi.aiSettings.*`). Append only; never reorder or reformat existing keys.
- Styling: existing classes in `learning.css` / `account.css` first, then Tailwind utilities, then `src/components/ui/*` (shadcn). No new UI library.
- Never import `src/lib/supabase/admin.ts` or anything `server-only` into client code.

## UX rules
- Mobile first. No horizontal scroll at 360px. Touch targets ≥44px. Forms stay usable with the on-screen keyboard open. Tables collapse to cards on narrow screens.
- Accessibility: every input has a `<label>`; visible focus states; `role="alert"` for errors; text contrast ≥ 4.5:1.
- Mic, camera and speech: feature-detect, explain denied permission in Vietnamese and always offer typed input (AGENTS.md rule 9).
- Loading and empty states for every list. Disable submit buttons while pending (`Submit` does this).

## Teacher "Kết nối AI" page (C-16) specifics
- The key input is `type="password"` with `autoComplete="off"`. Never prefill it and never echo it back. After saving, show only `••••` + `key_last4`.
- Presets come from the API; label each one "Miễn phí (có hạn mức)" or "Trả phí". "Tùy chỉnh" shows a base-URL field.
- Show the status badge (`ok` / `invalid` / `quota_exhausted` / `unverified`), the "Kiểm tra kết nối" button, the daily cap per class, and usage for the last 7 days (calls and tokens).
- Show two warnings: a free tier may use data for training; a paid key is billed by the provider per use.
