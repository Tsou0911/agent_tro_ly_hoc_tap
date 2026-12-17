# HANDOFF — trạng thái để lượt chạy sau làm tiếp

Cập nhật: 2026-12-17 (Claude, full-stack lead). Đọc file này **trước** khi làm tiếp. Bảng trạng thái chính vẫn là [MASTER_PLAN.md](MASTER_PLAN.md).

## 1. Ảnh chụp hiện tại

- Nhánh làm việc: `feat/P1-core`. 4 cổng đạt: typecheck, lint, **362 test** (1 skip), build (env giả như CI).
- Chưa push, chưa merge `main` (việc của chủ dự án).
- Docker/Supabase local và proxy 9router **đang tắt**: mọi SQL test mới chưa chạy trên Postgres thật.

## 2. Đã xong trong lượt này ([x] trong MASTER_PLAN)

| ID | Kết quả ngắn |
|---|---|
| [x] P1-02 | Phản tư cuối tuần dạng chat (`/api/reflection`, `lib/ai/reflector.ts`) |
| [x] C-27 | Trợ lý GV: soạn nháp trả lời + gom nhóm câu hỏi (`/api/escalations/assist`) |
| [x] C-28 | Soạn nháp đề ≤5 câu từ tài liệu (`/api/tests/draft`), không ghi DB |
| [x] C-30 | Báo cáo tuần của lớp (`/api/reports`) |
| [x] C-31, C-32 | UI GV cho C-27/C-28/C-30 |
| [x] C-35 | Luyện tập thích ứng (`lib/progress/adaptive.ts`, `GET /api/practice`) |
| [x] M6-01 | SQL lớp: join_mode/hạn link/khóa, `memberships.status`, mọi policy chỉ tính `active` |
| [x] M6-03 | SQL học liệu nhỏ giọt: `material_visible()` trên RLS materials/chunks/Storage/`match_chunks` |
| [x] M6-05 | Retriever chỉ thấy tài liệu đã mở, trích dẫn có trang/mốc giờ, `/api/materials/complete` |
| [x] M7-01 | SQL đề 4 kỹ năng, `exam_sessions`, RPC `start_exam`/`exam_questions` (đảo theo seed, không lộ đáp án) |

Đã sửa theo review (commit `35d2506`): lọc số theo giá trị số (không lấy số trong ngày/tiêu đề), lượt phản tư cuối bắt buộc `done`, `reflection_done` 1 lần/tuần, báo cáo đọc theo trang vượt 1000 dòng + cache nhận xét, migration ràng buộc `NOT VALID` rồi `VALIDATE`.

## 3. ĐANG DỞ — làm tiếp từ đây

Hai agent dừng giữa chừng vì hết hạn mức 5 giờ. Công việc đã được lưu thành commit WIP trên nhánh riêng (chưa merge, **chưa chạy cổng**).

### M6-02 — API + UI cài đặt lớp ([~])
- Nhánh: `worktree-agent-a0b7696858f0d83cb`, commit WIP `c2e308c` (nằm trên M6-01 `d598d47`, M6-01 đã merge vào `feat/P1-core`).
- Đã có: `src/app/api/groups/members/route.ts` (duyệt/từ chối/xóa thành viên), sửa `api/groups/route.ts`, `class-settings.test.ts`, `settings-panel.tsx` (hạn link, chế độ duyệt, khóa lớp, đổi mã), `members-panel.tsx` (đang làm dở lúc dừng), `vi.ts`.
- Còn lại: hoàn thiện `members-panel.tsx` (danh sách chờ duyệt + nút duyệt/từ chối), trang `src/app/join/[code]` hiện "đang chờ duyệt"/lớp khóa/link hết hạn, viết `.agents/tasks/M6-02.md`, chạy 4 cổng, commit "M6-02: …", merge vào `feat/P1-core`.
- Cách lấy về: `git switch -c feat/M6-02 feat/P1-core && git merge worktree-agent-a0b7696858f0d83cb` (chỉ còn phần WIP vì M6-01 đã có), sửa xung đột `vi.ts` nếu có.
- Phù hợp cho **Antigravity** (phần UI) theo `.agents/rules/antigravity-role.md`.

### M7-02 — Chấm khách quan + đảo câu theo seed bằng TS ([~])
- Nhánh: `worktree-agent-a1874490d58106d91`, commit WIP `a158164` (nằm trên M7-01 `104901b`, đã merge).
- Đã có: `src/lib/exam/shuffle.ts` (+ test), `src/lib/tests/grading.ts` mở rộng (+ test, agent dừng lúc đang viết test chấm cho loại câu mới), `.agents/tasks/M7-02.md`.
- Còn lại: test chấm `gap_fill` (điểm từng ô) và `reading`; bộ vector cố định giống hệt trong `supabase/tests/exams.sql` để kiểm TS khớp SQL; chạy 4 cổng; commit "M7-02: …"; merge.
- Cách lấy về: `git switch -c feat/M7-02 feat/P1-core && git merge worktree-agent-a1874490d58106d91`.

## 4. Cần kiểm tra khi bật Docker (chưa làm được)

1. `bash scripts/db-verify.sh` cho `supabase/tests/{class_join_modes,material_drip,exams}.sql` và các test cũ (M6-01 đổi mọi policy membership).
2. Audit bảo mật (`lc-security-auditor`) trên `3a3b65a..HEAD`: RLS của M6-01 (HV `pending`/`removed` không thấy gì), M6-03 (không lộ tài liệu chưa mở qua Storage/`match_chunks`), M7-01 (không lộ đáp án qua `exam_questions`).
3. QA trình duyệt cho C-31, C-32, C-35, P1-02 (Antigravity).

## 5. Bị chặn

- C-22, C-23: cần chạy `npm run eval:tutor` (Supabase local + LLM) để có baseline. C-24, C-25, C-26 đã code xong, chờ chốt cùng checkpoint M5.
- C-10, REL-01: chủ dự án tạo Vercel Pro + Supabase Pro, đặt biến, chạy migration.
- C-36: chờ M8-13.

## 6. Hàng đợi tiếp theo (theo thứ tự)

M6-02 (dở) → M7-02 (dở) → M6-04 (upload audio/STT) → M6-06 (UI nhỏ giọt; cần RPC liệt kê tài liệu bị khóa cho HV và chặn vòng lặp bài tiên quyết) → M7-03 … M7-07 → M8-01 … M8-14.

## 7. Ghi chú rủi ro đã chấp nhận

- `retrieve()` gọi `embed()` bằng khóa nền tảng ngoài `withLlm` (giống P1-01), không tính vào quota.
- Bộ lọc số không bắt số viết bằng chữ ("ba học viên").
- Câu hỏi bài kiểm tra chưa có nhãn kỹ năng nên "lỗi lặp lại" trong phản tư đếm theo bài.
- Agent chạy song song: worktree của tool Agent tạo từ `origin/main`, phải `git reset --hard <HEAD hiện tại>` trước; lint trong worktree lồng dùng `npx eslint --no-eslintrc -c .eslintrc.json …`.
