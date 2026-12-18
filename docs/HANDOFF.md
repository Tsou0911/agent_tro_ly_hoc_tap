# HANDOFF — trạng thái để lượt chạy sau làm tiếp

Cập nhật: 2026-12-18 (Claude, full-stack lead). Đọc file này **trước** khi làm tiếp. Bảng trạng thái chính vẫn là [MASTER_PLAN.md](MASTER_PLAN.md).

## 1. Ảnh chụp hiện tại

- Nhánh làm việc: `feat/P1-core`. 4 cổng đạt: typecheck, lint, **549 test** (1 skip), build (env giả như CI).
- SQL **đã chạy trên Postgres thật** (PGlite, không cần Docker): cài mới, chạy lại mọi migration, nâng cấp từ `schema.sql` của `main`, và 16/16 file `supabase/tests`. Lệnh ở [supabase/README.md](../supabase/README.md).
- Chưa push, chưa merge `main` (việc của chủ dự án).
- Docker/Supabase local và proxy 9router **đang tắt**: chưa QA trình duyệt, chưa gọi LLM/STT thật.

## 2. Đã xong trong lượt này ([x] trong MASTER_PLAN)

| ID | Kết quả ngắn |
|---|---|
| [x] SEC-01 | Audit HIGH-1: 6 RPC thi của bài có giám sát chỉ chạy qua server, sau khi kiểm SEB + đồng ý |
| [x] M8-05 | Báo cáo rủi ro (`integrity_reports`), tính khi GV mở trang; chặn telemetry không ra báo cáo sạch; AI giải thích có kiểm số |
| [x] M8-10 | Trang hậu kiểm `/teacher/tests/[id]/integrity`: dòng thời gian, quyết định (không đổi điểm), "Cho thi tiếp" |
| [!] M8-07 | `READ_ALOUD` xong; `VOICE_MISMATCH` chờ chọn dịch vụ ngoài |
| [!] M8-06 | `STYLE_SHIFT`, `TEXT_INJECTION` xong; nhịp gõ phím chờ quyết định |
| [x] P1-02 | Phản tư cuối tuần dạng chat (`/api/reflection`, `lib/ai/reflector.ts`) |
| [x] C-27 | Trợ lý GV: soạn nháp trả lời + gom nhóm câu hỏi (`/api/escalations/assist`) |
| [x] C-28 | Soạn nháp đề ≤5 câu từ tài liệu (`/api/tests/draft`), không ghi DB |
| [x] C-30 | Báo cáo tuần của lớp (`/api/reports`) |
| [x] C-31, C-32 | UI GV cho C-27/C-28/C-30 |
| [x] C-35 | Luyện tập thích ứng (`lib/progress/adaptive.ts`, `GET /api/practice`) |
| [x] M6-01 | SQL lớp: join_mode/hạn link/khóa, `memberships.status`, mọi policy chỉ tính `active` |
| [x] M6-02 | Cài đặt lớp (duyệt tay, hạn link, khóa, đổi mã) + duyệt/từ chối/xóa thành viên |
| [x] M6-03 | SQL học liệu nhỏ giọt: `material_visible()` trên RLS materials/chunks/Storage/`match_chunks` |
| [x] M6-04 | Audio MP3/WAV (STT 1 lần, `LLM_MODEL_STT`), phụ đề `.vtt/.srt` theo mốc giờ, PDF theo trang |
| [x] M6-05 | Retriever chỉ thấy tài liệu đã mở, trích dẫn có trang/mốc giờ, `/api/materials/complete` |
| [x] M6-06 | GV đặt lịch mở/bài tiên quyết (chặn vòng lặp), trang HV `/student/materials` (khóa + lý do, audio, Đã học xong) |
| [x] M7-01 | SQL đề 4 kỹ năng, `exam_sessions`, RPC `start_exam`/`exam_questions` (đảo theo seed, không lộ đáp án) |
| [x] M8-14 | Cron 02:00 VN: chốt bài bỏ dở quá hạn, xóa telemetry 180 ngày / ghi âm 1 năm; kịch bản k6 1.000 HV (chưa chạy) |
| [x] M8-04 + M8-02 | Telemetry exam_events (chỉ service_role ghi, cần consent + SEB) + khóa web, áp violation_policy (cảnh báo/khóa/tự nộp) |
| [x] M7-05 | Ghi âm câu nói trong bài thi → STT điền câu trả lời; GV nghe lại khi chấm. **M7 hoàn tất** |
| [x] M8-03 | Dấu mờ truy vết (mã HV + IP + giờ) đổi vị trí trên bài có giám sát |
| [x] M8-08 | Safe Exam Browser: kiểm Config Key hash cho bài strict (key chỉ server đọc) |
| [x] M8-01 | Đồng ý giám sát (bảng consents chỉ thêm, màn hình trước bài thi có giám sát, 403 nếu chưa đồng ý) |
| [x] M7-04 | Trang làm bài thi: phần thi, đoạn đọc, audio đếm lượt, tự lưu, nộp gộp bản nháp |
| [x] M8-13 | Khung Học viên cần chú ý (3 quy tắc code thuần) ở tab Tiến độ; cron/email chờ chọn nhà cung cấp |
| [x] M8-11 | Kế hoạch tuần theo ngày (planner code thuần) ở trang chủ HV |
| M7-06 | Đã gỡ theo D9: chấm bài không dùng AI |
| [x] M7-08 | Bài kết thúc: AI giải thích câu sai theo tài liệu lớp + kiến thức nên bổ sung (`/api/test-review`), không lộ đáp án |
| [x] M8-12 | Thống kê tài liệu được hỏi nhiều nhất 7 ngày (ẩn lớp < 5 HV), tab Báo cáo |
| [x] M7-07 | Khóa 423 khi thi ở mọi route học tập/AI của HV + test quét tĩnh mọi route |
| [x] M7-03 | Form tạo đề: phần thi, đọc hiểu, audio + lượt nghe, câu nói/viết có rubric, cài đặt phòng thi |
| [x] M7-02 | Đảo câu theo seed khớp SQL (`lib/exam/shuffle.ts`), chấm `gap_fill`/`reading`/`listening` bằng code |

Đã sửa theo review (commit `35d2506`): lọc số theo giá trị số (không lấy số trong ngày/tiêu đề), lượt phản tư cuối bắt buộc `done`, `reflection_done` 1 lần/tuần, báo cáo đọc theo trang vượt 1000 dòng + cache nhận xét, migration ràng buộc `NOT VALID` rồi `VALIDATE`.

## 3. ĐANG DỞ — làm tiếp từ đây

Không còn việc dở, không còn agent hay worktree nào đang chạy. Mọi task không bị chặn đã xong; phần còn lại ở mục 4 và 5.

## 4. Cần kiểm tra khi bật Docker (chưa làm được)

1. `bash scripts/db-verify.sh` trên Supabase thật (RLS của Storage và GoTrue thật, PGlite chỉ giả lập), thử upload PDF/`.vtt`/`.mp3` (M6-04).
2. Audit bảo mật độc lập lần 2 (`lc-security-auditor`) trên `35d2506..HEAD`: lần 1 FAIL vì HIGH-1/HIGH-2, đã sửa cả hai nhưng chưa audit lại.
3. QA trình duyệt cho C-31, C-32, C-35, P1-02, M6-02, M6-06, M8-07, M8-10 (Antigravity; kịch bản trong `.agents/tasks/<ID>.md`).

## 5. Bị chặn

- C-22, C-23: cần chạy `npm run eval:tutor` (Supabase local + LLM) để có baseline. C-24, C-25, C-26 đã code xong, chờ chốt cùng checkpoint M5.
- C-10, REL-01: chủ dự án tạo Vercel Hobby + Supabase Free + SMTP, đặt biến theo DEPLOYMENT.md mục 3b, chạy `schema.sql`.
- C-36: phần còn lại là chuông thông báo, chờ chọn nhà cung cấp email/push (M8-13). Gợi ý bài luyện đã có ở C-35.
- M8-06: có cần đo nhịp gõ phím không? Nếu có phải đổi văn bản đồng ý, HV phải đồng ý lại.
- M8-07: `VOICE_MISMATCH` cần dịch vụ xác minh người nói + duyệt pháp lý.
- M8-09: Tauri/Android chỉ làm khi SEB không đáp ứng.

## 6. Hàng đợi tiếp theo (theo thứ tự)

Không còn task code nào làm được ngay. Thứ tự đề xuất: (1) bật Docker + 9router → mục 4; (2) audit lần 2; (3) `npm run eval:tutor` để chốt C-22…C-26; (4) chủ dự án push/merge và làm C-10.

## 6b. Audit bảo mật 35d2506..e078398 (18/12): FAIL → đã sửa, chờ audit lại

| Mức | Vấn đề | Trạng thái |
|---|---|---|
| HIGH-1 | SEB + consent chỉ kiểm ở route; HV gọi thẳng RPC `start_exam`/`exam_questions`/`save_exam_answers`/`submit_test`/`save_exam_recording` (+ RPC telemetry) bằng anon key để làm bài strict ngoài SEB, không consent | ✅ Bài `lockdown <> 'off'`: RPC từ chối mọi lời gọi trực tiếp của HV; route gọi bằng service role + `p_student_id` sau `requireExamAccess` (SEB + đồng ý). Migration 202612181101, kiểm trong `exam_telemetry.sql` |
| HIGH-2 | Đường cũ `begin_test`/`list_test_questions` + POST `{action:"begin"}` còn sống → nhân đôi thời gian, lộ đề | ✅ (gộp cùng M8-04, 2378e13) |
| MEDIUM | Bài không giới hạn giờ/hạn: khóa AI hết sau 3 giờ nhưng phiên vẫn nhận lưu/nộp | ✅ phiên mới kết thúc sau 3 giờ (phiên cũ không đổi) |
| MEDIUM | STT không giới hạn chi phí khi ghi âm lại liên tục | ✅ tối đa 3 lần ghi/câu nói/phiên (429) — migration 202612181001 |
| MEDIUM | Giờ từng phần chỉ kiểm ở trình duyệt | Chấp nhận tạm (rủi ro §7), làm khi có yêu cầu |
| LOW | `audio_path` có thể chứa `..` | ✅ regex `<group>/<uuid>.(mp3|wav)` ở zod + SQL |
| LOW | Rút consent qua RPC không xóa mẫu văn phong | ✅ xóa trong `record_consent` |
| LOW | Tài liệu vẫn đọc được khi đang thi | ✅ `material_visible` thêm `not active_test_lock()` |
| LOW | URL ký 60 giây tải cả file → lượt nghe đếm theo URL, không theo lần nghe | Chấp nhận tạm (rủi ro §7) |

## 7. Ghi chú rủi ro đã chấp nhận

- M8-05: trọng số và ngưỡng là giá trị khởi đầu, phải hiệu chỉnh sau đợt thi thử. Chưa có `FAST_READING` (client chưa ghi thời gian từng câu). HV bỏ dở quá nửa bài mà không nộp cũng bị mức "Trung bình" (mất tín hiệu).
- M8-10: mở khóa không đặt lại số vi phạm, thêm một lần là khóa lại. Quyết định "Không công nhận" không tự đổi điểm.
- SEC-01: HV rút đồng ý giữa giờ thi thì không lưu/nộp tiếp được; bài được chốt từ bản tự lưu lúc 02:00.
- Audit 18/12: giờ từng phần chỉ ở client; URL audio 60 giây cho tải cả file (nghe lại không giới hạn nếu HV lưu file).
- M7-04: giờ từng phần chỉ kiểm ở trình duyệt (server chỉ kiểm hạn cả bài). Đóng trình duyệt trước hạn → bản nháp chưa nộp, chưa có attempt (cần job chốt bài, gộp vào M8-14). Tạo URL ký lỗi vẫn tính 1 lượt nghe. HV vẫn gọi trực tiếp `begin_test`/`submit_test` được, bỏ qua phiên thi: M8-02 phải chặn với bài có `lockdown <> 'off'`.

- `retrieve()` gọi `embed()` bằng khóa nền tảng ngoài `withLlm` (giống P1-01), không tính vào quota.
- Bộ lọc số không bắt số viết bằng chữ ("ba học viên").
- Câu hỏi bài kiểm tra chưa có nhãn kỹ năng nên "lỗi lặp lại" trong phản tư đếm theo bài.
- Agent chạy song song: worktree của tool Agent tạo từ `origin/main`, phải `git reset --hard <HEAD hiện tại>` trước; lint trong worktree lồng dùng `npx eslint --no-eslintrc -c .eslintrc.json …`.
