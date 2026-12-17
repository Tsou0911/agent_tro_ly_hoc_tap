# HANDOFF — trạng thái để lượt chạy sau làm tiếp

Cập nhật: 2026-12-17 (Claude, full-stack lead). Đọc file này **trước** khi làm tiếp. Bảng trạng thái chính vẫn là [MASTER_PLAN.md](MASTER_PLAN.md).

## 1. Ảnh chụp hiện tại

- Nhánh làm việc: `feat/P1-core`. 4 cổng đạt: typecheck, lint, **519 test** (1 skip), build (env giả như CI).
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
| [x] M7-06 | AI gợi ý chấm tự luận/nói theo rubric (GV quyết định, không ghi DB) |
| [x] M8-12 | Thống kê tài liệu được hỏi nhiều nhất 7 ngày (ẩn lớp < 5 HV), tab Báo cáo |
| [x] M7-07 | Khóa 423 khi thi ở mọi route học tập/AI của HV + test quét tĩnh mọi route |
| [x] M7-03 | Form tạo đề: phần thi, đọc hiểu, audio + lượt nghe, câu nói/viết có rubric, cài đặt phòng thi |
| [x] M7-02 | Đảo câu theo seed khớp SQL (`lib/exam/shuffle.ts`), chấm `gap_fill`/`reading`/`listening` bằng code |

Đã sửa theo review (commit `35d2506`): lọc số theo giá trị số (không lấy số trong ngày/tiêu đề), lượt phản tư cuối bắt buộc `done`, `reflection_done` 1 lần/tuần, báo cáo đọc theo trang vượt 1000 dòng + cache nhận xét, migration ràng buộc `NOT VALID` rồi `VALIDATE`.

## 3. ĐANG DỞ — làm tiếp từ đây

Không còn việc dở. Hai agent bị dừng vì hết hạn mức (M6-02, M7-02) đã được Claude kiểm tra, chạy 4 cổng và merge. Lượt sau bắt đầu từ hàng đợi ở mục 6. M6-04 và M6-06 cũng đã xong (Claude tự làm khi agent bị giới hạn). **M6 đã hoàn tất.**

## 4. Cần kiểm tra khi bật Docker (chưa làm được)

1. `bash scripts/db-verify.sh` cho `supabase/tests/{class_join_modes,material_drip,exams}.sql`, thử upload PDF/`.vtt`/`.mp3` (M6-04, `save_material` đổi chữ ký) và các test cũ (M6-01 đổi mọi policy membership).
2. Audit bảo mật (`lc-security-auditor`) trên `3a3b65a..HEAD`: RLS của M6-01 (HV `pending`/`removed` không thấy gì), M6-03 (không lộ tài liệu chưa mở qua Storage/`match_chunks`), M7-01 (không lộ đáp án qua `exam_questions`).
3. QA trình duyệt cho C-31, C-32, C-35, P1-02, M6-02, M6-06 (Antigravity; kịch bản trong `.agents/tasks/<ID>.md`).

## 5. Bị chặn

- C-22, C-23: cần chạy `npm run eval:tutor` (Supabase local + LLM) để có baseline. C-24, C-25, C-26 đã code xong, chờ chốt cùng checkpoint M5.
- C-10, REL-01: chủ dự án tạo Vercel Pro + Supabase Pro, đặt biến, chạy migration.
- C-36: chờ M8-13.

## 6. Hàng đợi tiếp theo (theo thứ tự)

ĐANG CHẠY (2 agent song song): agent M8-05 phần 2 + M8-10 (bảng integrity_reports, route GV tính báo cáo/timeline/giải thích AI/quyết định, trang `/teacher/tests/[id]/integrity`; migration dự kiến 202612181201, base 1a8a31b) và agent SEC-01 (audit HIGH-1: 6 RPC thi chỉ service_role cho bài lockdown≠off, route gọi bằng admin + p_student_id sau requireSeb/hasConsent; migration dự kiến 202612181101). Khi xong: gộp, cập nhật §6b, rồi M8-05 phần 2 (phần 1 xong: `src/lib/integrity/score.ts` integrityReport code thuần + client gửi `meta.away_ms`; còn: bảng `integrity_reports`, route GV tính/làm mới báo cáo từ exam_events + writing_baselines (STYLE_SHIFT) + mẫu giọng (READ_ALOUD), LLM giải thích có kiểm số liệu) → M8-06/M8-07 phần 2. Dọn worktree cũ `.claude/worktrees/agent-a1dcd9a8583d6d45c` (đã gộp, chỉ còn là thư mục làm việc của shell). M8-07 [~]: đã có `src/lib/integrity/speech.ts`. Phần 2 (làm SAU khi gộp SEC-01 + M8-05, vì đụng `/api/exam/recording` và `compute.ts`): Web Speech API không có mốc thời gian nên baseline lấy từ chính các bản ghi bài nói đã chuyển STT (`transcribe` trả segments) → bảng `voice_baselines` (chỉ số, không audio; cần consent voice_baseline; nguồn = phiên thi) ; READ_ALOUD của phiên = features bản ghi phiên đó so với baseline các phiên TRƯỚC; bỏ `shortcut:` readAloud [] trong compute.ts.

## 6b. Audit bảo mật 35d2506..e078398 (18/12): FAIL → đang sửa

| Mức | Vấn đề | Trạng thái |
|---|---|---|
| HIGH-1 | SEB + consent chỉ kiểm ở route; HV gọi thẳng RPC `start_exam`/`exam_questions`/`save_exam_answers`/`submit_test`/`save_exam_recording` (+ RPC telemetry) bằng anon key để làm bài strict ngoài SEB, không consent | **Đang sửa (agent SEC-01).** bài `lockdown <> 'off'` → các RPC này chỉ cho service_role, nhận `p_student_id`; route gọi bằng admin sau `session()` + `requireSeb` + `hasConsent` |
| HIGH-2 | Đường cũ `begin_test`/`list_test_questions` + POST `{action:"begin"}` còn sống → nhân đôi thời gian, lộ đề | ✅ (gộp cùng M8-04, 2378e13) |
| MEDIUM | Bài không giới hạn giờ/hạn: khóa AI hết sau 3 giờ nhưng phiên vẫn nhận lưu/nộp | ✅ phiên mới kết thúc sau 3 giờ (phiên cũ không đổi) |
| MEDIUM | STT không giới hạn chi phí khi ghi âm lại liên tục | ✅ tối đa 3 lần ghi/câu nói/phiên (429) — migration 202612181001 |
| MEDIUM | Giờ từng phần chỉ kiểm ở trình duyệt | Chấp nhận tạm (rủi ro §7), làm khi có yêu cầu |
| LOW | `audio_path` có thể chứa `..` | ✅ regex `<group>/<uuid>.(mp3|wav)` ở zod + SQL |
| LOW | Rút consent qua RPC không xóa mẫu văn phong | ✅ xóa trong `record_consent` |
| LOW | Tài liệu vẫn đọc được khi đang thi | ✅ `material_visible` thêm `not active_test_lock()` |
| LOW | URL ký 60 giây tải cả file → lượt nghe đếm theo URL, không theo lần nghe | Chấp nhận tạm (rủi ro §7) |

## 7. Ghi chú rủi ro đã chấp nhận

- Audit 18/12: giờ từng phần chỉ ở client; URL audio 60 giây cho tải cả file (nghe lại không giới hạn nếu HV lưu file).
- M7-04: giờ từng phần chỉ kiểm ở trình duyệt (server chỉ kiểm hạn cả bài). Đóng trình duyệt trước hạn → bản nháp chưa nộp, chưa có attempt (cần job chốt bài, gộp vào M8-14). Tạo URL ký lỗi vẫn tính 1 lượt nghe. HV vẫn gọi trực tiếp `begin_test`/`submit_test` được, bỏ qua phiên thi: M8-02 phải chặn với bài có `lockdown <> 'off'`.

- `retrieve()` gọi `embed()` bằng khóa nền tảng ngoài `withLlm` (giống P1-01), không tính vào quota.
- Bộ lọc số không bắt số viết bằng chữ ("ba học viên").
- Câu hỏi bài kiểm tra chưa có nhãn kỹ năng nên "lỗi lặp lại" trong phản tư đếm theo bài.
- Agent chạy song song: worktree của tool Agent tạo từ `origin/main`, phải `git reset --hard <HEAD hiện tại>` trước; lint trong worktree lồng dùng `npx eslint --no-eslintrc -c .eslintrc.json …`.
