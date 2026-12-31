# HANDOFF — trạng thái để lượt chạy sau làm tiếp

Cập nhật: 2026-12-28. Đọc file này **trước** khi làm tiếp. Bảng trạng thái chính vẫn là [MASTER_PLAN.md](MASTER_PLAN.md).

## 1. Ảnh chụp hiện tại

- Nhánh làm việc: `feat/S2-01-connected-data`. 4 cổng đạt: `typecheck`, `lint`, **1.366 test / 105 file** (1 skip), `build`.
- SQL **đã chạy trên Postgres thật** (PGlite, không cần Docker): `schema.sql` cài mới, chạy lại toàn bộ 56 file `supabase/migrations/` (một `DIFF` đã biết: constraint `NOT VALID` của weekly_reflections), và đạt **31/31** file `supabase/tests/*.sql`. Lệnh ở [supabase/README.md](../supabase/README.md).
- Các cụm mới sau M8 trên nhánh `feat/S2-01-connected-data`:
  - **M9**: `M9-01`, `M9-02a`, `M9-02b`, `M9-02c` đã `[x]`; `M9-03` (luyện Đọc + `practice_sets`) đang chờ QA trình duyệt. Bộ benchmark `evals/mewmew` + `npm run eval:mewmew` đã sẵn sàng trong working tree.
  - **S2**: `S2-01` đã gỡ (28/12, `202612280301`), S2-02 không làm; `S2-06`, `S2-07`, `S2-08` ở trạng thái `ready_to_merge`; `S2-11`, `S2-12`, `S2-13` (87 bài Viết/Nói `open_response` A1–B1 + `/api/self-learn/feedback` + 30 MP3 mẫu; commit 9ffcc57) ở trạng thái `review`.
  - **AUD (23–24/12/2026)**: `AUD-01..AUD-07` (`ready_to_merge`), `AUD-08` (`review`).
- **Đợt 28/12 (AUD-10)**: quên mật khẩu, giữ lượt nghe khi mạng lỗi, xóa đề chưa ai làm, sửa đáp án và chấm lại, `scripts/delete-account.ts` (OPS_MONITORING mục 1b), `npm run test:e2e`. Áp migration `202612280101` **trước** khi deploy.
- Chưa merge `main` (việc của chủ dự án). Khi deploy `S2-13` lên môi trường thật: áp migration `202612240101_open_response.sql` trước, sau đó chạy `scripts/self-learn-etl/seed-db.mjs`, rồi deploy app.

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
2. Audit bảo mật độc lập lần 2 (`lc-security-auditor`) trên `35d2506..HEAD`: ✅ xong 28/12: PASS, HIGH-1/HIGH-2 đã đóng, xem mục 6c.
3. QA trình duyệt cho C-31, C-32, C-35, P1-02, M6-02, M6-06, M8-07, M8-10 (Antigravity; kịch bản trong `.agents/tasks/<ID>.md`).

## 5. Bị chặn

- C-22: đã có baseline Tutor (27/12/2026), xem mục 5b. C-23 (chế độ `TUTOR_MODE=agent`) chưa chạy eval. C-24, C-25, C-26 đã code xong, chờ chốt cùng checkpoint M5.
- C-10, REL-01: chủ dự án tạo Vercel Hobby + Supabase Free + SMTP, đặt biến theo DEPLOYMENT.md mục 3b, chạy `schema.sql`.
- C-36: phần còn lại là chuông thông báo, chờ chọn nhà cung cấp email/push (M8-13). Gợi ý bài luyện đã có ở C-35.
- M8-06: có cần đo nhịp gõ phím không? Nếu có phải đổi văn bản đồng ý, HV phải đồng ý lại.
- M8-07: `VOICE_MISMATCH` cần dịch vụ xác minh người nói + duyệt pháp lý.
- M8-09: Tauri/Android chỉ làm khi SEB không đáp ứng.

## 5b. Đợt phá thử Tutor và Mewmew (27/12/2026, commit 9ffcc57)

Ca phá do model Antigravity viết, đã nhập vào `evals/{tutor,mewmew}/cases.json` (82 ca mỗi agent). Chạy với `ag/gemini-4-hydrogen-low`: Tutor 82/82, Mewmew 80/82 (một ca lỗi mẫu chấm đã sửa, còn `MB-11` lúc đạt lúc không). Trước khi sửa, bộ 40 ca cũ: Tutor 30–31/40, Mewmew 36–37/40.

- Tìm tài liệu: câu hỏi tiếng Việt không khớp tài liệu tiếng nước ngoài. Model đưa từ khóa (`search`), code tìm lại đúng một lần, bỏ đoạn đã xem. Tutor vẫn tối đa 2 lượt gọi; Mewmew từ 1 thành tối đa 2 (khác spec M9-02a).
- `requestsFinishedWork` từ chối oan nhiều câu hỏi thật: chỉ còn bắt ca rõ ràng, câu có dấu hiệu hỏi thật thì để model xét.
- Chặn bằng code: đáp án bài trắc nghiệm trong tài liệu (Tutor, `givesPracticeKey`), ví dụ gần trùng câu điền từ đang sai (Mewmew, `givesExample`).
- Lớp gọi LLM: gửi `stream: false`, đọc được JSON bọc trong ```json, lượt bị 429/503 không trừ vào trần lượt gọi.

Câu điền từ từng lộ đáp án khi học viên hỏi thẳng nghĩa của từ đó (`MC-03`); mục 5d chặn được khi đề cho sẵn từ gốc.

## 5c. Rà đáp án và phá thử tính năng (27/12/2026, chưa commit)

lc-reviewer đã xem phần sửa mục này: APPROVE (hai lỗi nhỏ ở bộ luyện tập đã sửa).

Dữ liệu tự học: 543 câu có đáp án được Gemini giải mà không thấy đáp án, 588 câu được Claude đọc cùng đáp án. Không câu nào sai đáp án. Đã sửa 67 câu (phương án thứ hai cũng đúng, đoạn đọc tự mâu thuẫn, lời giải sai, thiếu đáp án gõ hợp lệ), viết nghĩa và ví dụ tiếng Việt cho 39 từ tiếng Trung. 143 file nghe đã được máy nghe lại và khớp lời thoại. Sửa ở `toeic-review.json`, `english-*.mjs`, `build-seed.mjs`, `vocab-vi.json`; local đã nạp lại.

- `build-seed.mjs` cần `.cache/self-learn-raw` (không có trong git). Thiếu cache thì script dừng, không ghi đè seed nữa.
- Migration mới `202612270101_exam_lock_gaps.sql`: phiên thi bị khóa vẫn chặn AI sau giờ nộp (tối đa 24 giờ, không quá hạn bài), và HV không đọc được câu trả lời của GV khi đang thi. Đã áp ở local, chưa áp ở DB thật.
- `POST /api/practice-sets` chỉ trả câu đề xuất, không lưu và không đóng bộ đang mở; GV bấm Lưu.
- Phút luyện nói bị chặn trên bởi thời gian thật kể từ lúc bắt đầu buổi.

Các việc từng ghi "chưa làm" ở đây đã xong trong mục 5d.

## 5d. Phá thử vòng 2–4 (27/12/2026, chưa commit)

**Trước khi deploy code này phải chạy trên DB thật, đúng thứ tự:** `202612270101_exam_lock_gaps`, `202612270201_retry_and_refund`, `202612270301_exam_and_abuse_limits`, `202612270401_row_caps`, `202612270501_consent_rows`, `202612270601_server_grants`, `202612270701_answer_gate_and_names`, `202612270801_student_profile` (thiếu file này thì mọi trang sau đăng nhập báo lỗi), `202612270901_exam_save_order` (thiếu file này thì bài thi không tự lưu được). Deploy code trước migration thì đáp án bài thi có thể mất. Sau đó chạy `seed-db.mjs`. Local đã áp cả chín.

- Bài thi: gõ xong tải lại trang, đóng trang hoặc bấm Back ngay vẫn giữ chữ; hai lượt lưu sát nhau không bỏ sót lượt sau.
- Tự học: bài đang làm được giữ trong tab khi tải lại hoặc khi bị khóa thi; nộp lại sau khi mất phản hồi không tạo lượt thứ hai; "Hỏi Mewmew" biết câu hỏi, bài làm và lời giải, có ghi nguồn.
- Giới hạn ghi (0401, siết lại ở `202612300201`): 30 lớp mỗi GV, 100 mục tiêu và 200 mẹo mỗi lớp, 20 đề và 60 bài tự luyện mỗi ngày, 30 câu hỏi cho GV và 200 lượt chat mỗi HV mỗi ngày tính trên mọi lớp, một đề tối đa 500.000 ký tự. GV không tự đặt được mã định danh của lớp.
- Báo cáo giám sát: thời gian GV giữ khóa quá giờ kết thúc không còn tính là học viên mất tín hiệu. Báo cáo đã lưu trước bản sửa này vẫn giữ điểm cũ; muốn tính lại thì xóa dòng của phiên đó trong `integrity_reports` (sẽ mất cả quyết định đã ghi của GV).
- Báo cáo tuần: mục tiêu hằng ngày xét đủ các ngày trong tuần (trước đây chỉ xét Chủ nhật); học viên vào lớp sau khi mục tiêu kết thúc không bị tính trễ. Mục tiêu hằng ngày bỏ 3 ngày liền thì vào danh sách cần chú ý.
- Tự học, dữ liệu: 588 câu không câu nào sai đáp án; sửa thêm 12 câu (đề bài tối nghĩa, lời giải viết lỗi). Cache dựng B1 không còn trên máy nên seed B1 được vá bằng chính `applyEdits` với các sửa đổi trong `toeic-review.json`.

- Lộ đáp án: Mewmew và trang xem lại bài không đưa dạng biến đổi của từ gốc trong câu điền từ ("___ (study)" → studies), kể cả khi đánh vần; không chép sáu từ liền hoặc đọc hộ con số từ bài đọc học viên tự dán. Tutor từ chối xin chữ cái đầu của các đáp án.
- Bộ lọc AI bớt chặn nhầm: học viên được trích lại lựa chọn của mình, "use a different…", "不正解"; hỏi về bài tự học đã nộp không còn bị từ chối; dịch được câu có chỗ trống đánh số.
- Báo cáo giám sát: im lặng sau khi GV mở khóa vẫn được tính; câu AI nói học viên gian lận hoặc đề nghị hủy bài bị bỏ.
- Giao diện: lịch sử chat Tutor không còn bị nhân đôi; bài luyện mở quá 4 tiếng vẫn nộp được; bấm ghi âm hai lần không mở hai máy ghi. Ngăn trợ giảng là `<dialog>`, tiêu đề phần thi được đưa vào tầm đọc khi sang phần, màn hình 320px không tràn.

- Giáo viên: đề nháp quá hạn công bố được với hạn mới; sửa bộ luyện tập đang mở không còn tự đóng; mục tiêu hằng ngày/tuần đã kết thúc được tính theo cả đợt; danh sách câu hỏi đọc hết quá 1000 dòng; thống kê ghi đúng số đoạn.
- File docx nhỏ nhưng giải nén quá lớn bị từ chối trước khi đọc (trước đây làm sập server).

Chủ dự án đã quyết (27/12/2026): hàm SQL `reveals_answer` chỉ trả lời có/không để chặn mọi dạng đáp án câu điền từ, đáp án không rời cơ sở dữ liệu; GV thấy tên thật của học viên đã rời lớp trong bài họ để lại, người xin vào bị từ chối mà chưa làm gì thì vẫn ẩn; form đăng ký hỏi họ tên thật; học viên tự sửa tên thật và đặt biệt danh ở `/student/profile`, GV luôn thấy tên thật. Thống kê vẫn gộp hai tài liệu trùng tên.

Biết mà để lại: sinh câu cho bộ luyện tập đếm theo bản đã lưu, nên GV xóa bớt câu thì phải Lưu trước khi sinh thêm (AC14).

Kiểm tra trước deploy (27/12/2026, commit 9ffcc57): lượt lưu bài thi tới muộn không còn đè đáp án mới (`202612270901`); AI chính sập thì Tutor gọi được nhà cung cấp dự phòng (trước đây hết 2 lượt gọi trước khi tới dự phòng); `consent_rows.sql` không còn lúc đạt lúc không trên PGlite.

Chưa làm: chưa thử ghi âm khi thi và Safe Exam Browser thật.

## 6. Hàng đợi tiếp theo (theo thứ tự)

Không còn task code nào làm được ngay. Thứ tự đề xuất: (1) bật Docker + 9router → mục 4; (2) `npm run eval:tutor` để chốt C-22…C-26; (3) chủ dự án push/merge và làm C-10.

## 6b. Audit bảo mật 35d2506..e078398 (18/12): FAIL → đã sửa, audit lại 28/12: PASS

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

## 6c. Audit bảo mật lần 2 (28/12, `35d2506..HEAD` + phần chưa commit): PASS

Chỉ đọc code. Chưa xem: seed, phần lớn component phía client, cấu hình Supabase/Vercel thật.

| Mức | Vấn đề | Trạng thái |
|---|---|---|
| MEDIUM | `record_exam_events` không giới hạn số dòng mỗi phiên thi: một HV có thể gửi `heartbeat` liên tục tới khi đầy database 500 MB | ✅ sửa 28/12 (`202612280201`): 100 heartbeat + 4/phút, 2.000 vi phạm mỗi phiên |
| MEDIUM | Ghi âm khi thi không tính vào ngân sách STT và dung lượng Storage | **Chưa sửa**, phải sửa trước khi bật `NEXT_PUBLIC_VOICE_ENABLED` (đang tắt) |
| LOW | `begin_practice` không giới hạn số dòng `practice_starts` | Chưa sửa |
| LOW | `/api/test-review`: một lượt quota có thể thành tối đa 16 lần gọi AI | Chưa sửa |
| LOW | Trang quên mật khẩu lộ email nào có tài khoản; đặt được mật khẩu mới trong phiên đăng nhập thường | ✅ đã sửa 28/12 |

## 6d. Audit toàn dự án và kho câu hỏi mới (28/12)

- **Sửa sau review S2-15, S2-16** (30/12): 9 thẻ từ Đức, Nhật, Hàn sai mạo từ, cách đọc hoặc nghĩa; thống nhất cách đọc tiếng Nhật. **Phải chạy lại `seed-db.mjs` trên mọi DB, kể cả local** (local chưa nạp lại vì Docker đang tắt). Không có migration.
- **Thử trước khi deploy** (30/12): sửa các lỗi tìm được khi dùng thử toàn bộ tính năng. Khi deploy: áp migration `202612300201_total_caps.sql` (giới hạn ghi) và `202612300301_review_order.sql` (số câu khi xem lại bài khớp với lúc thi); trước hoặc sau app đều được.
- **AUD-13** (30/12): thời gian rời trang thi được ghi đủ, thông báo lỗi database theo ngôn ngữ giao diện. Khi deploy: áp migration `202612300101_exam_away_time.sql` (trước hoặc sau app đều được). Thiếu migration thì không báo lỗi gì, nhưng thời gian rời trang vẫn bị ghi thiếu.
- **AUD-12**: hai agent Claude và một lượt Gemini (Antigravity) audit độc lập; không thấy lộ đáp án, đọc dữ liệu người khác hay chiếm quyền. Đã sửa 7 lỗi HIGH và 7 lỗi MEDIUM; danh sách và phần còn mở ở `.agents/tasks/AUD-12.md`. **Deploy app trước, rồi mới chạy migration `202612280401_write_limits.sql`**: migration bỏ quyền xóa file tài liệu trực tiếp mà app cũ còn dùng.
- **S2-16, S2-17**: nội dung mở cho Luyện tập, mở thêm Nhật, Hàn, Đức; thêm thành ngữ, kết hợp từ, từ gần nghĩa và cùng họ: 1.060 từ và cụm từ, 138 bài ngữ pháp, 1.748 câu hỏi (73 bài ngữ pháp Đức, Hàn ghi "Chưa xếp cấp" vì nguồn không xếp cấp). `seed-db.mjs` tự lưu trữ (không xóa) mục đã bị rút khỏi seed. Nguồn, giấy phép, cách chạy và báo cáo chất lượng ở `docs/DATA_ATTRIBUTION.md`. Khi deploy: áp `202612290101_practice_tracks`, rồi `202612290201_level_systems`, chạy `seed-db.mjs`, rồi deploy app. Local đã nạp. Chưa có người bản ngữ soát.
- **S2-15**: Tự học → Luyện tập gồm Ngữ pháp và Từ vựng. Khi deploy: áp migration `202612290101_practice_tracks`, chạy `seed-db.mjs`, rồi deploy app. Các bộ Nghe, Đọc, Viết, Nói vẫn ở trong DB nhưng không hiện. Local đã nạp.
- **S2-14**: thêm 523 câu từ Tatoeba (tiếng Trung HSK1–HSK6, tiếng Anh B2). Chạy `seed-db.mjs` sau khi deploy. Local đã nạp.
- **Giao diện** (28/12): sửa đầu trang trên điện thoại, tên ngôn ngữ lớp theo ngôn ngữ giao diện (`classLanguage`), bộ lọc và ô tìm ở Tự học, tô đáp án đúng/sai sau khi chấm, nút Làm bài, thống nhất từ "học viên". Kiểm bằng ảnh chụp 1280 và 390 px.

## 7. Ghi chú rủi ro đã chấp nhận

- M8-05: trọng số và ngưỡng là giá trị khởi đầu, phải hiệu chỉnh sau đợt thi thử. Chưa có `FAST_READING` (client chưa ghi thời gian từng câu). HV bỏ dở quá nửa bài mà không nộp cũng bị mức "Trung bình" (mất tín hiệu).
- M8-10: mở khóa không đặt lại số vi phạm, thêm một lần là khóa lại. Quyết định "Không công nhận" không tự đổi điểm.
- SEC-01: HV rút đồng ý giữa giờ thi thì không lưu/nộp tiếp được; bài được chốt từ bản tự lưu lúc 02:00.
- Audit 18/12: giờ từng phần chỉ ở client; URL audio 60 giây cho tải cả file (nghe lại không giới hạn nếu HV lưu file).
- M7-04: giờ từng phần chỉ kiểm ở trình duyệt (server chỉ kiểm hạn cả bài). Đóng trình duyệt trước hạn → bản nháp chưa nộp, chưa có attempt (cần job chốt bài, gộp vào M8-14). Tạo URL ký lỗi, hoặc mất trả lời của server, vẫn tính 1 lượt nghe; tải file lỗi thì không (28/12). HV vẫn gọi trực tiếp `begin_test`/`submit_test` được, bỏ qua phiên thi: M8-02 phải chặn với bài có `lockdown <> 'off'`.

- `retrieve()` gọi `embed()` bằng khóa nền tảng ngoài `withLlm` (giống P1-01), không tính vào quota.
- Bộ lọc số không bắt số viết bằng chữ ("ba học viên").
- Câu hỏi bài kiểm tra chưa có nhãn kỹ năng nên "lỗi lặp lại" trong phản tư đếm theo bài.
- Agent chạy song song: worktree của tool Agent tạo từ `origin/main`, phải `git reset --hard <HEAD hiện tại>` trước; lint trong worktree lồng dùng `npx eslint -c eslint.config.mjs …`.
