---
name: ag-browser-qa
description: >-
  ANTIGRAVITY ONLY (role: Browser QA). Run lang-companion acceptance scenarios
  in the browser for a task in status "qa" or for a milestone checkpoint
  (M0–M4), on local or a Vercel Preview URL; capture evidence and write a
  PASS/FAIL verdict. Use for "/ag-browser-qa <ID|M<n>> <url>". Reports only;
  never fixes code.
---

# Antigravity — Browser QA

## Inputs
- Target: a task ID `X` (status `qa`) or a milestone `M<n>`.
- Base URL: local `http://127.0.0.1:3000` (start with `npm.cmd run dev -- -H 127.0.0.1`) or a Preview URL given by the human.
- Test accounts: the human gives them in chat. Never write passwords into files.
- Commit under test: record `git rev-parse --short HEAD` (local) or the Preview deployment SHA.

## Rules
- Viewports: 360×800, 390×844, 1280×800. A scenario passes only if it works at all three.
- Every scenario: no console errors, no failed requests except the ones the scenario expects.
- **Leak check on every scenario:** in DevTools Network, no response body or page HTML contains `api_key`, `key_ciphertext`, `service_role`, `question_keys`, or a full LLM key (only `key_last4` is allowed).
- Only fake data. Blur or crop any key or email in screenshots.
- Do not edit source code. On failure, write the steps to reproduce, then expected vs actual.

## Scenario library
Run the scenarios listed in the spec's Test plan. For a milestone, run the set for that milestone.

| ID | Scenario | Milestone |
|---|---|---|
| S1 | Register teacher + student; email confirm returns to the right page | M3 |
| S2 | Student joins by code, link and QR; no duplicate membership | M3 |
| S3 | Teacher uploads PDF/DOCX ≤4 MiB; >4 MiB is rejected with a Vietnamese message | M3 |
| S4 | Tutor: question from the material → answer with `[Nguồn: file - Đoạn n]` citation | M2, M3 |
| S5 | Tutor: in-scope question without a source → escalated; teacher answers in the inbox | M2, M3 |
| S6 | Tutor: off-topic → polite refusal; "làm hộ bài" → hints only | M3 |
| S7 | Tests: student never sees the answer key; reload keeps the timer; double submit is blocked | M3 |
| S8 | Practice: mic denied → typed fallback works; one activity logged per completion | M3 |
| S9 | Kết nối AI: save a valid (free) key → status `ok` → student gets AI answers | M2 |
| S10 | Kết nối AI: invalid key → status `invalid` + banner; the student still gets an answer via trial or no-AI mode | M2 |
| S11 | Daily cap reached / no key → no-AI mode label; tutor shows material excerpts with citations; no 5xx | M2 |
| S12 | Delete key → only `key_last4` ever shown; the key is not visible in Network/HTML | M2 |
| S13 | Every page at 360/390px: no horizontal scroll, buttons ≥44px, forms usable | M3 |
| S14 | Preview works with the developer machine off (no 9router dependency); `/api/health?deep=1` ok | M3 |

## Output
- Task: fill the **QA** section of `.agents/tasks/X.md` (env, SHA, table of scenario → PASS/FAIL → evidence path). Verdict PASS → set X.status = `ready_to_merge`. FAIL → `in_progress`.
- Milestone: write `docs/checkpoints/evidence/M<n>/qa.md` with the same table, for `/lc-checkpoint` to collect.
- Screenshots: `docs/checkpoints/evidence/<X or M<n>>/<scenario>-<width>.png`, PNG ≤200 KB.
