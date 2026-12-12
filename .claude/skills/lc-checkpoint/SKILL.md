---
name: lc-checkpoint
description: >-
  Run a lang-companion milestone checkpoint (M0–M4 from docs/ROADMAP.md §4):
  verify tasks are merged, run all gates on a clean main, run a security audit
  on the changes since the previous tag, collect browser-QA evidence, and write
  docs/checkpoints/M<n>.md with a GO/NO-GO verdict for the human to sign. Use
  for "/lc-checkpoint M<n>".
---

# Claude — Milestone checkpoint

## Steps
1. **Criteria.** Read the exit criteria for `M<n>` in `docs/ROADMAP.md` §4.2. List the milestone's task IDs from §3.
2. **Tasks.** Every task in the milestone must be `passed` in `.agents/task-status.json`, and its commit must be on `origin/main` (`git fetch`, then `git branch -r --contains <sha>`). Any task missing → NO-GO, list it.
3. **Gates on main.** Use a clean worktree of `origin/main`: `git worktree add ../lc-checkpoint origin/main`, copy `.env.local` into it if needed, then `npm ci`, `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`. Record the exact results and the SHA. Remove the worktree afterwards.
4. **Security.** Run the `lc-security-auditor` agent on `git diff m<n-1>..origin/main` (for M0, the whole of `src/` + `supabase/`). Any BLOCKER or HIGH → NO-GO.
5. **QA evidence.** Collect the QA sections of the milestone's task specs and `docs/checkpoints/evidence/M<n>/qa.md`. If the milestone's scenarios have not been run (see the `ag-browser-qa` scenario table), stop. Tell the human to run `/ag-browser-qa M<n> <url>` in Antigravity, then resume.
6. **Milestone-specific checks** that only a human can perform (dashboards, email delivery, Preview with the dev machine off): list them as checkboxes for the human. Do not tick them yourself.
7. **Write** `docs/checkpoints/M<n>.md` in Vietnamese using the template below.
8. **Do not** tag, merge or push. Print the exact commands for the human to run after signing.

## Template — docs/checkpoints/M<n>.md
```markdown
# Checkpoint M<n> — <tên mốc>
Ngày: <YYYY-MM-DD> · SHA main: `<sha>` · Tag trước: `m<n-1>`

## Kết luận: GO | NO-GO
<1–3 câu lý do>

## Task trong mốc
| ID | Trạng thái | Commit | Reviewer | QA |

## Cổng kiểm tra trên main
| Lệnh | Kết quả |

## Kiểm toán bảo mật
| Mức | Phát hiện | Xử lý |

## Bằng chứng QA
| Kịch bản | Kết quả | Ảnh |

## Việc Bạn phải tự xác nhận
- [ ] …

## Rủi ro còn mở → task theo dõi
| Rủi ro | Task |

## Ký
Người duyệt: ______  Ngày: ______
Sau khi ký: `git tag -a m<n> -m "Checkpoint M<n>" <sha>` rồi `git push origin m<n>`
```

## Verdict rules
GO only if: every task is merged, all gates pass, there is no BLOCKER/HIGH, every required QA scenario is PASS, and the exit criteria in ROADMAP §4.2 are met. Otherwise NO-GO. Propose `FIX-<n>` tasks (ID, owner, scope in one line) for each gap.
