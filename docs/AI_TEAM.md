# Đội AI agent — vai trò, quy trình, bàn giao

Áp dụng cho [ROADMAP.md](ROADMAP.md). Luật kỹ thuật chung vẫn nằm trong [AGENTS.md](../AGENTS.md), cổng chất lượng nằm trong [task-gate](../.agents/skills/task-gate/SKILL.md).

## 1. Vai trò

| Vai trò | Công cụ | Làm gì | Vì sao chọn công cụ này |
|---|---|---|---|
| **Tech lead · AI · Bảo mật** | Claude Code | Viết spec cho task. Làm phần lõi LLM, mã hóa key, migration/RLS, pipeline gia sư. Review code của Codex và Antigravity. Chạy checkpoint theo mốc | Mạnh về suy luận nhiều bước và rà soát bảo mật |
| **Backend · Test · CI** | Codex | Route API, thư viện logic thuần, vitest, CI, script. Review code của Claude | Làm tốt các task backend có spec rõ, viết test chặt |
| **Frontend · QA trình duyệt** | Antigravity | Trang, component, chuỗi `vi.ts`, CSS/responsive. Chạy kịch bản QA trên trình duyệt (local/Preview) và chụp bằng chứng | Có agent trình duyệt tích hợp để bấm thử và chụp màn hình |
| **PM · Chủ dự án** | Bạn | Duyệt spec, giữ secrets, cấu hình Vercel/Supabase/SMTP, merge PR, ký checkpoint | Các quyết định không giao cho agent |

## 2. Quyền sở hữu file

Spec của từng task có thể mở rộng Scope ra ngoài bảng này. Sửa file của vai trò khác chỉ được phép khi file đó có trong Scope của spec.

| Owner | File/thư mục mặc định |
|---|---|
| Claude | `src/lib/llm/**`, `src/lib/agent/**`, `src/lib/agents/**`, `src/lib/verifier/**`, `src/lib/rag/**`, `src/lib/crypto/**`, `supabase/**`, `AGENTS.md`, `docs/**`, `.agents/tasks/**`, `.claude/**` |
| Codex | `src/app/api/**`, `src/lib/{api,rate-limit,utils,learning-data}.ts`, `src/lib/{progress,tests,usage}/**`, `tests/**`, `scripts/**`, `.github/**`, `vercel.json`, `.codex/**` |
| Antigravity | `src/app/**/page.tsx`, `layout.tsx`, `error.tsx`, `src/components/**`, `src/app/*.css`, `public/**`, `docs/checkpoints/evidence/**` |
| Dùng chung | `src/lib/i18n/vi.ts`: chỉ **thêm** key trong namespace của task, không sắp xếp lại hay định dạng lại key cũ. `.agents/task-status.json`: mỗi agent chỉ sửa dòng task của mình |
| Chỉ Bạn | `.env*`, dashboard Vercel/Supabase, chạy migration lên Supabase thật, merge vào `main`, gắn tag |

## 3. Mỗi công cụ đọc file nào

| Công cụ | Tự động đọc | File của dự án này |
|---|---|---|
| Codex | `AGENTS.md`, `.agents/skills/*/SKILL.md`, `.codex/agents/*.toml` | skill `task-gate`, `codex-backend`, `codex-review`; agent `reviewer`, `test_writer` |
| Antigravity | `AGENTS.md`, `.agents/rules/*.md`, `.agents/skills/*/SKILL.md` | rule `antigravity-role`; skill `task-gate`, `ag-frontend`, `ag-browser-qa` |
| Claude Code | `AGENTS.md`, `.claude/skills/*/SKILL.md`, `.claude/agents/*.md` | skill `lc-task-spec`, `lc-checkpoint`; agent `lc-reviewer`, `lc-security-auditor`. Đọc `task-gate` theo chỉ dẫn trong AGENTS.md |

Codex và Antigravity **cùng thấy** mọi skill trong `.agents/skills/`. Vì vậy skill có tiền tố theo vai trò (`codex-*`, `ag-*`), và AGENTS.md ghi rõ mỗi công cụ chỉ dùng skill của mình.

## 4. Vòng đời một task

```
pending ─(Claude: lc-task-spec, Bạn duyệt)─► spec_ready
        ─(owner nhận)──────────────────────► in_progress
        ─(owner qua G2, commit, Handoff)───► review
        ─(reviewer APPROVE)────────────────► qa      (chỉ task có UI/luồng người dùng)
        ─(Antigravity PASS)────────────────► ready_to_merge
        ─(Bạn merge, CI xanh)──────────────► passed
CHANGES_REQUESTED / FAIL → quay về in_progress   ·   tắc → blocked (ghi lý do trong spec)
```

**Bàn giao chỉ qua file spec** `.agents/tasks/<ID>.md`, vì ba công cụ không chia sẻ ngữ cảnh. Mỗi bên ghi vào đúng mục của mình: *Handoff* (owner), *Review* (reviewer), *QA* (Antigravity), *Sign-off* (Bạn). Mẫu spec: [_TEMPLATE.md](../.agents/tasks/_TEMPLATE.md).

## 5. Làm song song mà không giẫm chân nhau

Mỗi công cụ làm trong một worktree riêng, mỗi task một nhánh:

```powershell
git worktree add ..\lc-claude -b feat/C-12-llm-config main
git worktree add ..\lc-codex  -b feat/C-11-ci main
git worktree add ..\lc-ag     -b feat/CP-04-mobile main
# trong mỗi worktree: copy .env.local (đã gitignore) rồi chạy npm.cmd ci
```

- Mở Claude Code trong `..\lc-claude`, Codex trong `..\lc-codex`, Antigravity trong `..\lc-ag`.
- Khi xong một task: push nhánh, mở PR vào `main`. Bạn merge.
- Nhận task mới: `git switch main; git pull; git switch -c feat/<ID>-<slug>`.
- Hai task cùng sửa một file thì không chạy song song. Claude ghi phụ thuộc này vào spec.

## 6. Câu lệnh mẫu cho từng công cụ

| Việc | Gõ vào |
|---|---|
| Viết spec | Claude Code: `/lc-task-spec C-12` |
| Làm task | Claude Code: `Làm C-12 theo .agents/tasks/C-12.md, tuân thủ task-gate.` · Codex: `$codex-backend C-14` · Antigravity: `/ag-frontend C-16` |
| Review | Codex: `$codex-review C-12` · Claude Code: `Dùng agent lc-reviewer review C-14.` |
| QA | Antigravity: `/ag-browser-qa C-16 http://127.0.0.1:3000` |
| Kiểm toán bảo mật | Claude Code: `Dùng agent lc-security-auditor cho C-13.` |
| Checkpoint mốc | Claude Code: `/lc-checkpoint M1` · Antigravity: `/ag-browser-qa M2 <url>` |

Cú pháp gọi skill có thể khác theo phiên bản. Nếu lệnh không nhận, gõ tên skill bằng lời, ví dụ "dùng skill codex-backend cho task C-14".

## 7. Luật chung

- Không agent nào merge vào `main`, gắn tag, đọc/ghi `.env*` hay chạy SQL lên Supabase thật.
- Cùng một lỗi sửa hai lần vẫn hỏng: dừng lại, ghi `blocked` + lỗi chính xác vào spec, chuyển cho Claude. Nếu Claude là owner thì chuyển cho Bạn.
- Không dùng dữ liệu học viên thật hay key thật trong test, ảnh chụp hay log. Che key trong ảnh.
- Mỗi task một commit `<ID>: <mô tả>`. Tóm tắt cuối task tối đa 10 dòng.
