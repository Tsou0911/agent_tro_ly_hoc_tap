# Đội dự án — vai trò, quyền sở hữu, quy trình

Mục tiêu, pain point và kế hoạch của từng mảng: [areas/](areas/README.md). Trạng thái task: [MASTER_PLAN.md](MASTER_PLAN.md) (nguồn duy nhất; từ 17/12/2026 Claude làm full-stack lead theo Human Override, xem AGENTS.md). Thiết kế key và checkpoint: [ROADMAP.md](ROADMAP.md). Luật kỹ thuật: [AGENTS.md](../AGENTS.md). Cổng chất lượng: [task-gate](../.agents/skills/task-gate/SKILL.md).

## 1. Vai trò

| Vai trò | Người đảm nhận | Chịu trách nhiệm | Mảng |
|---|---|---|---|
| **Tech lead** | Claude Code | Viết spec, review code của Codex và Antigravity, chạy checkpoint mốc | — |
| **Backend** | Codex | Route API, logic thuần, vitest, script | [03-backend](areas/03-backend.md) |
| **Frontend** | Antigravity | Trang, component, chuỗi `vi.ts`, responsive | [04-frontend](areas/04-frontend.md) |
| **AI** | Claude Code | Client LLM, RAG, guardrail, pipeline gia sư, agent, eval | [05-ai](areas/05-ai.md) |
| **Data** | Claude Code | Schema, migration, RLS, RPC, số liệu thống kê | [02-data](areas/02-data.md) |
| **Hạ tầng / DevOps** | Codex (cấu hình) + Bạn (tài khoản) | CI, deploy Vercel/Supabase, cron, giám sát, sao lưu | [01-infra-ops](areas/01-infra-ops.md) |
| **Bảo mật** | Claude Code | Mã hóa key, audit mỗi mốc | [06-security-legal](areas/06-security-legal.md) |
| **QA** | Antigravity | Chạy kịch bản trên trình duyệt (local/Preview), chụp bằng chứng | — |
| **PM / Chủ dự án** | Bạn | Duyệt spec, giữ secrets, merge PR, gắn tag, ký checkpoint | — |

Review chéo: code của Codex và Antigravity do Claude review; code của Claude do Codex review.

## 2. Quyền sở hữu file theo vai trò

Spec của task có thể mở rộng Scope. Sửa file của vai trò khác chỉ khi file đó nằm trong Scope của spec.

| Vai trò | File/thư mục |
|---|---|
| Backend | `src/app/api/**`, `src/lib/{api,rate-limit,utils,learning-data}.ts`, `src/lib/{progress,tests,usage}/**`, `tests/**`, `scripts/**` |
| Frontend | `src/app/**/page.tsx`, `layout.tsx`, `error.tsx`, `src/components/**`, `src/app/*.css`, `public/**`, `docs/checkpoints/evidence/**` |
| AI | `src/lib/llm/**`, `src/lib/ai/**`, `src/lib/rag/**` |
| Data | `supabase/**`, `src/types/database.ts` |
| Bảo mật | `src/lib/crypto/**` |
| Hạ tầng | `.github/**`, `vercel.json` |
| Tech lead | `AGENTS.md`, `docs/**`, `.agents/tasks/**` |
| Cấu hình công cụ | `.claude/**` (Claude Code), `.codex/**` (Codex), `.agents/rules/**` (Antigravity) |
| Dùng chung | `src/lib/i18n/vi.ts`: chỉ **thêm** key trong namespace của task. `.agents/task-status.json`: mỗi người chỉ sửa dòng task của mình |
| Chỉ Bạn | `.env*`, dashboard Vercel/Supabase, chạy migration lên Supabase thật, merge vào `main`, gắn tag |

## 3. Vòng đời một task

```
pending ─(Tech lead viết spec, Bạn duyệt)─► spec_ready
        ─(owner nhận)────────────────────► in_progress
        ─(owner qua cổng, commit, Handoff)► review
        ─(reviewer APPROVE)──────────────► qa      (chỉ task có giao diện/luồng người dùng)
        ─(QA PASS)───────────────────────► ready_to_merge
        ─(Bạn merge, CI xanh)────────────► passed
CHANGES_REQUESTED / FAIL → in_progress   ·   tắc → blocked (ghi lý do trong spec)
```

Bàn giao **chỉ qua file spec** `.agents/tasks/<ID>.md`: owner ghi *Handoff*, reviewer ghi *Review*, QA ghi *QA*, Bạn ghi *Sign-off*. Mẫu: [_TEMPLATE.md](../.agents/tasks/_TEMPLATE.md).

## 4. Làm song song

Mỗi người làm trong một worktree riêng, mỗi task một nhánh `feat/<ID>-<slug>` tạo từ `main`:

```powershell
git worktree add ..\lc-claude -b feat/C-12-llm-config main
git worktree add ..\lc-codex  -b feat/C-14-resolve-config main
git worktree add ..\lc-ag     -b feat/CP-04-mobile main
# trong mỗi worktree: copy .env.local rồi chạy npm.cmd ci
```

Hai task cùng sửa một file thì không chạy song song; Tech lead ghi điều này vào spec.

## 5. Câu lệnh mẫu

| Việc | Gõ vào |
|---|---|
| Viết spec | Claude Code: `/lc-task-spec C-12` |
| Làm task | Claude Code: `Làm C-12 theo .agents/tasks/C-12.md, tuân thủ task-gate.` · Codex: `$codex-backend C-14` · Antigravity: `/ag-frontend C-16` |
| Review | Codex: `$codex-review C-12` · Claude Code: `Dùng agent lc-reviewer review C-14.` |
| QA | Antigravity: `/ag-browser-qa C-16 http://127.0.0.1:3000` |
| Audit bảo mật | Claude Code: `Dùng agent lc-security-auditor cho C-13.` |
| Checkpoint mốc | Claude Code: `/lc-checkpoint M1` |

## 6. Luật chung

- Không agent nào merge vào `main`, gắn tag, đọc/ghi `.env*` hay chạy SQL lên Supabase thật.
- Cùng một lỗi sửa hai lần vẫn hỏng: dừng lại, ghi `blocked` cùng lỗi chính xác vào spec, chuyển cho Tech lead (nếu Tech lead là owner thì chuyển cho Bạn).
- Không dùng dữ liệu học viên thật hay key thật trong test, ảnh chụp, log.
- Mỗi task một commit `<ID>: <mô tả>`. Tóm tắt cuối task tối đa 10 dòng.
- Chỉ push nhánh khi feature/task đã xong (qua đủ cổng, đã ghi Handoff). Trong lúc làm chỉ commit ở máy, không push từng bước nhỏ.
