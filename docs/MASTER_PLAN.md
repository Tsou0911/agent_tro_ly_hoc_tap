# MASTER PLAN — bảng theo dõi tiến độ duy nhất

Cập nhật bởi Claude (Full-stack Lead, **Human Override** của chủ dự án từ 17/12/2026). File này là nguồn sự thật duy nhất về trạng thái task. `.agents/task-status.json` được đồng bộ bằng `node scripts/task-status.mjs <ID> <status>` (cập nhật cả hai file).
**Làm tiếp từ đâu:** đọc [HANDOFF.md](HANDOFF.md) (việc đang dở, cách lấy nhánh WIP, việc cần Docker).
Thiết kế chi tiết: [PLATFORM_DESIGN.md](PLATFORM_DESIGN.md) (M6–M8), [AGENT_DESIGN.md](AGENT_DESIGN.md) (M5), [ROADMAP.md](ROADMAP.md) (thiết kế key giáo viên M1–M4).

**Ký hiệu:** `[ ]` pending · `[~]` in_progress · `[x]` passed (ngày, file chính) · `[!]` blocked (lý do)
**Vòng lặp mỗi task:** đánh `[~]` → code + test → `typecheck`, `lint`, `test`, `build` đều qua → đánh `[x]` → task tiếp theo.
**Không đổi:** không agent nào merge vào `main`, gắn tag, sửa `.env*` hay chạy SQL lên Supabase thật. Đó là việc của chủ dự án.

## Quyết định đã chốt (D1–D13)

| # | Quyết định |
|---|---|
| D1 | Giữ Next.js route handler + Supabase. Telemetry thi gửi bằng HTTP theo lô, không dùng WebSocket |
| D2 | Hybrid search: pgvector + FTS trong Supabase, không dùng Qdrant |
| D3 | Agent dùng giao thức JSON + zod, không dùng LangGraph. Module nằm trong `src/lib/ai/*` |
| D4 | Lockdown cấp OS: Safe Exam Browser (kiểm tra header ở server) + wrapper native (Tauri `setContentProtected`, Android `FLAG_SECURE`) cho thiết bị không có SEB |
| D5 | Chưa dùng Redis. Bộ đếm nguyên tử trong Postgres. Chỉ dùng Upstash nếu load test cho thấy cần |
| D6 | **Giai đoạn đầu phi thương mại, miễn phí** (đổi 18/12/2026): Vercel Hobby + Supabase Free + key AI miễn phí, mở cho mọi người, lớp khoảng 30 HV. Cấu hình: DEPLOYMENT.md mục 3b. Trước khi thu tiền phải chuyển sang Vercel Pro + Supabase Pro. Vẫn chạy local được bằng Supabase Docker |
| D7 | Phân tích văn phong/giọng nói chỉ là tín hiệu tham khảo. Bắt buộc HV đồng ý (màn hình consent). AI không tự hủy bài. Văn bản pháp lý (DPIA, chính sách) cần luật sư duyệt trước khi bật thu giọng nói ở production |
| D8 | **Tạm chưa triển khai tính năng giọng nói** (18/12/2026): ghi âm câu nói trong bài thi, mẫu giọng (`READ_ALOUD`), micro ở luyện nói. Tắt mặc định, bật lại bằng `NEXT_PUBLIC_VOICE_ENABLED=on` rồi build lại. `VOICE_MISMATCH` (M8-07) hoãn |
| D9 | **Chấm bài không dùng AI** (18/12/2026): câu khách quan chấm bằng code, câu tự luận/nói do GV chấm. AI chỉ giải thích lỗi sai và gợi ý kiến thức cần ôn sau khi bài hết hạn và đã chấm (M7-08) |
| D10 | **Năm ngôn ngữ trước** (18/12/2026): Anh, Trung, Nhật, Hàn, Đức (`src/lib/languages.ts`); mở thêm sau. AI chữa bài bằng ngôn ngữ đang học, kèm bản tiếng Việt hiện khi bấm nút dịch. Hai bản sinh trong cùng một lần gọi, không có endpoint dịch tự do |
| D11 | **Tự học ngang hàng với Lớp học** (22/12/2026): giáo viên vẫn giao bài và quản lớp; học viên tự ôn thêm; cả hai góp được tài liệu. Kho chung: giáo viên được chủ dự án xác nhận tài khoản một lần rồi đăng không cần duyệt; tài liệu của học viên phải được giáo viên duyệt (STUDENT_EXPERIENCE_V2_SPEC.md mục 5.5) |
| D12 | **Kho ôn luyện kiểu Study4** (22/12/2026): nền trắng chữ đen, bôi vàng, dịch nghĩa; mỗi lần mở ra một đề khác (đảo câu hoặc rút câu mới). Có nút dịch nghĩa cho đoạn được chọn, nên phần "không có endpoint dịch tự do" của D10 không áp dụng cho trang ôn luyện |
| D13 | **File gốc của lớp học lưu trên Cloudflare R2** (22/12/2026), cấp link tạm sau khi server kiểm quyền. Database vẫn là Supabase Free |

---

## Phase 0 — Chuẩn hóa cấu trúc & dọn nợ kỹ thuật

| | ID | Việc | Kết quả |
|---|---|---|---|
| [x] | P0-01 | Gộp hai nhánh đã code xong, đang chờ review: `feat/C-12-llm-config` (LLM config, phân loại lỗi provider) và `feat/C-19-aim-cadence-sql` (aim lặp lại). Đồng bộ trạng thái C-11 (đã merge PR #2) | Gộp C-12 + C-19; 124 test, build OK. Migration aim_cadence chưa áp lên DB thật (2026-12-17 00:19) |
| [x] | P0-02 | Gom `src/lib/agent/*` + `src/lib/agents/*` thành `src/lib/ai/`: `tutor/` (orchestrator, classify, answer, escalate, prompts), `guardrails.ts`. Planner, Evaluator, Reflector, Integrity được tạo trong task cần chúng, không tạo thư mục rỗng | src/lib/ai/{guardrails,prompts}.ts + ai/tutor/*; bỏ verifyAnswer không dùng; 124 test, build OK (2026-12-17 00:21) |
| [x] | P0-03 | Tách component lớn theo tính năng: `group-tabs.tsx` (493 dòng), `tests.tsx`, `app/student/tests/page.tsx`, `app/teacher/page.tsx` | components/learning/{class,tests}/*, teacher-overview.tsx, lib/progress/overview.ts (+test); 127 test, build OK (2026-12-17 00:25) |
| [x] | P0-04 | Đưa toàn bộ chuỗi UI hardcode (khoảng 30 file trong `components/`, `app/`, thông báo lỗi API) về `src/lib/i18n/vi.ts`. Regex, stopword và prompt LLM vẫn giữ trong code | vi.ts thêm ~15 namespace; tests/i18n-literals.test.ts chặn chuỗi mới; 128 test, build OK (2026-12-17 00:34) |
| [x] | P0-05 | Đồng bộ `schema.sql` ↔ `migrations/`: `schema.sql` cài DB mới, migration idempotent nâng cấp DB cũ, quy ước "mỗi thay đổi = 1 migration + sửa schema.sql", test kiểm tra mọi bảng/hàm trong migration đều có trong `schema.sql` | supabase/README.md + tests/migrations.test.ts; sửa tên check cadence trong schema.sql. Chưa chạy thử trên Postgres thật (Docker chưa bật) (2026-12-17 00:36) |
| [x] | P0-06 | Cập nhật `AGENTS.md` (bỏ free tiers, Human Override, cấu trúc `lib/ai`, MASTER_PLAN là nguồn trạng thái), `ROADMAP.md`/`TEAM.md` trỏ về đây | AGENTS.md (stack Pro, Human Override, luật 11–14), TEAM/ROADMAP/areas/PLATFORM_DESIGN trỏ về MASTER_PLAN (2026-12-17 00:38) |

## Phase 1 — Hoàn tất lõi M0–M5

| | ID | Việc | Kết quả |
|---|---|---|---|
| [x] | OPS-01, C-01…C-09, CP-01…CP-03 | Lõi ban đầu, release/day-1 | Đã merge vào `main` trước 13/12/2026 |
| [x] | C-11 | CI GitHub Actions + ghim Node 22 | Merge PR #2 (`bd46ebf`) |
| [x] | C-12 | `complete()` nhận `LlmConfig`, phân loại lỗi 401/402/429, đọc `usage` | Gộp ở P0-01; client.ts, classify/answer, orchestrator (2026-12-17 00:19) |
| [x] | C-13 | Kho key giáo viên: `teacher_llm_settings`, `llm_usage`, `secret-box.ts` AES-256-GCM, RLS không policy | Bảng teacher_llm_settings + llm_usage, RLS (16 kiểm tra psql đạt), secret-box AES-256-GCM (14 test), scripts/db-verify.sh (2026-12-17 00:46) |
| [x] | C-14 | `resolveLlmConfig(groupId)` 3 tầng (key GV → trial → không AI) + RPC `bump_llm_usage` | withLlm(): key GV → trial → không AI; trần trial theo lớp (LLM_TRIAL_DAILY_CAP=50) + theo GV (LLM_TRIAL_TEACHER_DAILY_CAP=150) + theo HV (LLM_STUDENT_DAILY_CAP=40); 403 không khóa key; sửa theo audit M1 (2026-12-17 00:55) |
| [x] | C-15 | API `/api/teacher/llm-settings` + `/test`, `LLM_ALLOWED_HOSTS` chống SSRF, `presets.ts` | GET/PUT/DELETE /api/teacher/llm-settings + POST /test; presets.ts + safeLlmBaseUrl (https, allowlist, không IP); key chỉ dùng lại cho cùng host; AGENTS luật 4; 10 test (2026-12-17 00:52) |
| [x] | C-16 | Trang GV "Kết nối AI" + banner khi key lỗi | Trang /teacher/ai (preset, key ô mật khẩu, model, giới hạn/ngày, kiểm tra, xóa, thống kê 7 ngày, cảnh báo) + banner dashboard khi key lỗi; QA trình duyệt local (lưu key giả → 'Key bị từ chối', banner, 360px) (2026-12-17 01:00) |
| [x] | C-17 | Chế độ không AI (trích đoạn + trích dẫn + chuyển GV) | noAiTutor (trích ≤2 đoạn nguyên văn + trích dẫn + chuyển GV, type no_ai), luyện tập trả checklist cố định theo kỹ năng (no_ai), nhãn UI; QA local với LLM_TRIAL_DAILY_CAP=0 (2026-12-17 01:06) |
| [x] | C-18 | Nợ cũ: `api/tests` theo luật 2, `skill_mastery` khớp schema, `maxDuration` | maxDuration=60 cho /api/chat và /api/practice; luật 2 ghi rõ RPC security definer tự kiểm membership (submit_test/begin_test) là đường ghi hợp lệ; skill_mastery đã khớp schema (kiểu Skill từ DB) (2026-12-17 01:07) |
| [x] | C-19 | Aim lặp lại (SQL) | Gộp ở P0-01; migration 202612130001_aim_cadence.sql, schema.sql (2026-12-17 00:19) |
| [x] | C-20 | Aim lặp lại (logic TS khớp SQL) | aimPeriods/currentAimPeriod/isValidAimSpan + computeAimProgress theo kỳ (pct/status kỳ hiện tại, periods_done/elapsed/total, streak khớp SQL); POST /api/aims nhận cadence; test SQL aim_periods; vitest alias @ (2026-12-17 01:10) |
| [x] | C-21 | Aim lặp lại (UI) | Form chọn Một lần/Mỗi ngày/Mỗi tuần + nhãn chỉ tiêu theo kỳ + kiểm tra độ dài; badge Hôm nay/Tuần này, Đạt x/y, chuỗi (nổi bật ≥3); QA trình duyệt S15/S16, số liệu UI khớp SQL group_aim_progress, 360px OK (2026-12-17 01:18) |
| [x] | CP-04 | Giao diện 360/390px cho mọi trang | CSS @media(max-width:800px): vùng chạm ≥44px, chữ form 16px; scripts/mobile-audit.js đo mọi trang ở 360/390: 0 cuộn ngang, 0 vùng chạm nhỏ, 0 ô chữ <16px; ảnh docs/checkpoints/evidence/CP-04 (2026-12-17 01:23) |
| [x] | UI-01 | Thiết kế lại giao diện đơn giản, đúng kiểu phần mềm lớp học | Một bảng màu (xanh mực + màu trạng thái), font hệ thống, menu/tab/danh sách gọn; trang chủ viết lại, bỏ thẻ café; đồng hồ thi luôn hiện khi cuộn. Quy ước ở docs/areas/04-frontend.md. Đo 22 màn hình × 5 bề rộng bằng Chrome với dữ liệu giả lập; chưa chạy với Supabase thật. 546 test (2026-12-18 13:29) |
| [x] | P1-01 | Hybrid search: cột `embedding vector`, endpoint `/embeddings` (nếu provider hỗ trợ), gộp xếp hạng FTS + vector, fallback FTS | pgvector(768) + embedding_model, match_chunks (RLS, theo model), save_chunk_embeddings (service_role), embed() qua khóa nền tảng LLM_MODEL_EMBED, RRF gộp BM25 + vector, upload embed best-effort; tắt thì giống FTS cũ. SQL test + 7 unit test (2026-12-17 01:53) |
| [~] | C-22 | Bộ eval tutor 40 case + baseline | |
| [~] | C-23 | Vòng lặp tutor agent (`search`/`answer`/`escalate`), `TUTOR_MODE` | |
| [~] | C-24 | Bộ nhớ hội thoại `tutor_messages` | |
| [~] | C-25 | Công cụ dữ liệu HV (`get_my_progress`, `get_test_review`, `suggest_practice`) | |
| [~] | C-26 | UI tutor: lịch sử, "Đã tra cứu…", card tiến độ | |
| [x] | P1-02 | Reflector: phiên phản tư 3–5 phút cuối tuần, số liệu do code tính, lưu `weekly_reflections` | Phản tư cuối tuần dạng chat (POST /api/reflection, lib/ai/reflector.ts): số liệu tuần do code tính, LLM FAST hỏi gợi mở, bỏ câu có số không có trong số liệu (trừ số HV tự viết), lượt cuối bắt buộc done; không AI dùng 3 câu cố định; upsert weekly_reflections + reflection_done 1 lần/tuần (migration 202612170101). Chưa QA trình duyệt (2026-12-17 13:14) |
| [x] | C-27 | Trợ lý GV cho câu hỏi được chuyển (soạn nháp, gom nhóm) | POST /api/escalations/assist: soạn nháp trả lời có trích dẫn (không tự gửi, GV bấm gửi qua PATCH), gom nhóm ≤50 câu open (code lọc id lạ/trùng); không AI trả đoạn trích. Chưa QA trình duyệt (2026-12-17 13:14) |
| [x] | C-28 | Soạn nháp đề từ tài liệu | GET/POST /api/tests/draft: soạn nháp ≤5 câu từ chunk tài liệu, code bỏ câu sai nguồn/sai dạng (mcq 2–6 lựa chọn, đáp án nằm trong lựa chọn), không ghi DB, đổ vào form tạo đề; không AI trả 422 NO_AI (2026-12-17 13:14) |
| [x] | C-30 | Báo cáo tuần của lớp | GET /api/reports: số liệu tuần của lớp do code tính (giờ VN, đọc theo trang vượt trần 1000 dòng) + 3–5 câu nhận xét LLM, câu có số lạ bị bỏ; cache nhận xét theo số liệu; không gửi tên HV cho LLM (2026-12-17 13:14) |
| [x] | C-31, C-32 | UI GV cho C-27/C-28/C-30 | Nút Soạn nháp/Gom nhóm câu hỏi, tab Báo cáo tuần, panel "Soạn nháp từ tài liệu" trong test-builder. Chưa QA trình duyệt (Docker tắt) (2026-12-17, 35d2506) |
| [~] | C-35, C-36 | Luyện tập thích ứng theo kỹ năng yếu + UI | C-35 xong: pickPractice (code thuần), GET /api/practice, level vào prompt, nút "Gợi ý cho bạn" (2026-12-17, 35d2506). C-36 chờ M8-13 |
| [!] | C-10 | Deploy Vercel Hobby + Supabase Free (staging + production), cron, health | Phần code xong: vercel.json (sin1, cron mỗi ngày một lần để chạy được trên Hobby), health deep có CRON_SECRET + test, DEPLOYMENT.md liệt kê biến và mục 3b (gói miễn phí, lớp 30 HV). Chờ chủ dự án: tạo Vercel Hobby + 2 project Supabase Free + SMTP + key AI miễn phí, đặt biến, chạy schema.sql, thêm biến vào .env.example (2026-12-18 11:18) |
| [ ] | REL-01 | Chạy thử thật rồi mở đăng ký (chủ dự án) | |

C-29 (gợi ý chấm tự luận) chuyển sang M7-06. C-33/C-34 (coach, cảnh báo sớm) chuyển sang M8-13.

## Phase 2 (M6) — Lớp nâng cao & học liệu theo đợt

| | ID | Việc | Kết quả |
|---|---|---|---|
| [x] | M6-01 | SQL lớp: `groups.join_mode/invite_expires_at/locked`, `memberships.status`, sửa `join_group`, **mọi policy** chỉ tính membership `active`, test RLS cho HV `pending`/`removed` | groups.join_mode/invite_expires_at/locked, memberships.status; join_group kiểm khóa/hết hạn/duyệt; is_group_student, is_teacher_of_student và mọi RPC/policy chỉ tính membership active; requireGroup + báo cáo tuần lọc active (migration 202612170601, supabase/tests/class_join_modes.sql). 4 cổng đạt; SQL test chưa chạy (Docker tắt), chưa audit (2026-12-17 22:14) |
| [x] | M6-02 | API + UI cài đặt lớp: hạn link, duyệt/tự động, khóa lớp, đổi mã (thu hồi link), duyệt danh sách chờ. QR dùng `qrcode.react` có sẵn | PATCH /api/groups (join_mode, hạn link, khóa lớp, đổi mã thu hồi link/QR), PATCH /api/groups/members (duyệt pending→active, từ chối/xóa →removed, không xóa cứng), settings-panel + danh sách chờ duyệt, join hiện chờ duyệt/khóa/hết hạn. Chưa QA trình duyệt (2026-12-17 22:22) |
| [x] | M6-03 | SQL học liệu: `materials.kind/release_at/prerequisite_id/duration_seconds`, `material_chunks.page/start_ms/end_ms`, `material_completions`, hàm `material_visible()` áp vào RLS `materials`, `material_chunks` và Storage | materials.kind/release_at/prerequisite_id/duration_seconds, material_chunks.page/start_ms/end_ms, material_completions (chỉ server ghi), material_visible() áp vào RLS materials, material_chunks, Storage và match_chunks (migration 202612170701, supabase/tests/material_drip.sql). SQL test chưa chạy (Docker tắt), chưa audit (2026-12-17 22:14) |
| [x] | M6-04 | Upload Audio (MP3/WAV), Video/Transcript: STT một lần khi upload (`/audio/transcriptions`), chunk theo timestamp. PDF ghi số trang vào chunk | Audio MP3/WAV: chuyển giọng nói 1 lần khi upload qua client.ts (/audio/transcriptions, khóa nền tảng, LLM_MODEL_STT; không có → 422 gợi ý tải phụ đề); phụ đề .vtt/.srt; chunk theo start_ms/end_ms; PDF ghi số trang; save_material nhận p_chunk_meta/p_kind/p_duration_seconds (migration 202612170901). 390 test. Chưa chạy SQL/STT thật (2026-12-17 23:10) |
| [x] | M6-05 | Retriever chỉ lấy chunk có `material_visible`. Trích dẫn ghi trang/đoạn/mốc thời gian. Test: không bao giờ trích tài liệu chưa mở | Retriever chỉ dùng client của người dùng nên RLS lọc tài liệu chưa mở (có test chặn admin client); trích dẫn có trang/mốc thời gian (lib/rag/citation.ts); POST /api/materials/complete (HV, 403 tài liệu không thấy, 423 khi đang thi) (2026-12-17 22:14) |
| [x] | M6-06 | UI drip: GV đặt Full Release / `release_at` / bài tiên quyết. HV thấy trạng thái khóa, trình phát audio, nút "Đã học xong" | PATCH /api/materials (release_at, bài tiên quyết, chặn vòng lặp createsCycle → 409), form lịch mở trong materials-panel; trang /student/materials (RPC my_materials: tài liệu khóa chỉ hiện tiêu đề + lý do, tài liệu mở có link ký, audio phát trực tiếp, nút Đã học xong) + mục nav Tài liệu (migration 202612171001). 401 test. Chưa QA trình duyệt (2026-12-17 23:17) |

## Phase 3 (M7) — Khảo thí 4 kỹ năng & khóa AI phía server

| | ID | Việc | Kết quả |
|---|---|---|---|
| [x] | M7-01 | SQL đề: `tests.shuffle_*/lockdown/violation_policy/max_violations`, `test_sections`, loại câu `gap_fill/reading/listening/speaking`, `exam_sessions` (`order_seed`), `exam_audio_plays`, RPC bắt đầu thi + lấy câu hỏi đã đảo, không lộ đáp án | tests.shuffle_*/lockdown/violation_policy/max_violations, test_sections, loại câu gap_fill/reading/listening/speaking/essay, exam_sessions (order_seed), exam_audio_plays; RPC start_exam + exam_questions đảo theo seed, không lộ đáp án; active_test_lock tính phiên thi active (migration 202612170801, supabase/tests/exams.sql). SQL test chưa chạy, chưa audit (2026-12-17 22:14) |
| [x] | M7-02 | Chấm khách quan bằng code cho `gap_fill`/`reading`, đảo câu/đáp án theo seed (khớp SQL), test | src/lib/exam/shuffle.ts: đảo theo md5(seed:id) khớp SQL exam_questions (cùng vector seed 42/7 trong shuffle.test.ts và supabase/tests/exams.sql); gradeObjectiveAttempt chấm gap_fill (điểm từng ô), reading, listening; speaking/essay chấm rubric; code thi không import lib/ai (2026-12-17 22:18) |
| [x] | M7-03 | Exam builder dạng form: section, giới hạn thời gian từng phần, đoạn văn đọc hiểu, upload audio + số lần nghe, câu nói/viết có rubric | Form tạo đề: phần thi (giờ riêng, đoạn đọc hiểu, audio MP3/WAV + số lần nghe), câu gap_fill/reading/listening/speaking (rubric), cài đặt đảo câu/lựa chọn, lockdown, xử lý vi phạm; create_test_with_questions nhận p_sections/p_settings; POST /api/tests/audio vào bucket riêng tư exam-audio (migration 202612171101). 409 test (2026-12-17 23:22) |
| [x] | M7-04 | Trang làm bài: đồng hồ từng phần, autosave, `/api/exam/audio` cấp signed URL 60 giây + tăng lượt nghe nguyên tử | Trang làm bài /student/tests/[id] cho mọi bài đã công bố: phần thi theo thứ tự, đếm giờ từng phần (client), đoạn đọc, nút nghe đếm lượt (use_exam_audio_play nguyên tử → URL ký 60 giây, không lộ đường dẫn), ô cho mọi loại câu, tự lưu (save_exam_answers, exam_sessions.draft_answers), nộp qua submit_test (gộp bản nháp, đóng phiên trong cùng transaction, chấm mọi loại câu M7 bằng learning_private.answer_share). Migration 202612171201. 452 test (2026-12-17 23:40) |
| [x] | M7-05 | Speaking: `MediaRecorder` → Storage `exam-recordings` → STT → Evaluator chấm gợi ý theo rubric (zod) | Câu nói: nút ghi âm MediaRecorder (≤ 2 phút, không có mic → chỉ ô gõ) → POST /api/exam/recording (save_exam_recording kiểm phiên/câu speaking, lưu bucket riêng tư exam-recordings, ghi lại thì thay) → STT điền vào ô trả lời (tắt/lỗi → giữ bản ghi, HV gõ); GV nghe lại ở trang chấm (URL ký 15 phút) và dùng Gợi ý chấm M7-06 trên transcript (migration 202612171401). 478 test (2026-12-17 23:54) |
| [x] | M7-06 | Writing: Evaluator gợi ý điểm + nhận xét theo rubric (thay C-29), GV duyệt điểm cuối qua `grade_attempt` | **Đã gỡ 18/12/2026 (D9, M7-08).** AI gợi ý điểm + nhận xét theo rubric cho câu tự luận/nói (evaluator.ts, 1 lần SMART, điểm kẹp [0, điểm câu] làm tròn 0.5, bài làm/rubric đưa vào như dữ liệu); POST /api/tests/evaluate chỉ GV sở hữu lớp, không ghi DB, 422 khi không có AI; nút Gợi ý chấm ở trang chấm GV. Không có nút Dùng điểm này (thang điểm câu ≠ thang 0–100 của bài). 427 test (2026-12-17 23:31) |
| [x] | M7-07 | Server hard lock: có `exam_sessions.status='active'` → `/api/chat`, `/api/practice` và mọi route AI của HV trả **423 Locked**. Có test | active_test_lock (exam_sessions active/locked) → 423 ở mọi route học tập/AI của HV; thêm khóa cho PUT /api/aims, POST /api/escalations; tests/exam-lock.test.ts quét tĩnh mọi route (route mới quên khóa → test đỏ). 411 test (2026-12-17 23:25) |
| [x] | M7-08 | Bài GV giao chỉ chấm bằng code (bỏ gợi ý chấm AI của M7-06). Bài kết thúc rồi AI mới giải thích lỗi sai và gợi ý kiến thức cần bổ sung | POST /api/test-review: câu sai lấy từ my_test_review (hết hạn + đã chấm, không có đáp án), AI giải thích theo đoạn tài liệu lớp có trích dẫn, bỏ lời giải lộ đáp án hoặc sai nguồn; tối đa 10 câu; nút ở trang bài thi của HV. Gỡ /api/tests/evaluate + evaluator. 546 test. Chưa QA trình duyệt, chưa gọi LLM thật (2026-12-18 11:07) |
| [x] | M7-09 | Đa ngôn ngữ + nút dịch lời chữa bài sang tiếng Việt (D10) | Năm ngôn ngữ (languages.ts), AI chữa bài bằng ngôn ngữ đang học kèm bản tiếng Việt từ một lần gọi, nút dịch không gọi API; tìm kiếm cho chữ viết không dấu cách. QA Chrome với LLM thật: lớp tiếng Nhật, 6 lời giải không lộ đáp án. 591 test (2026-12-18 17:09) |
| [x] | M7-10 | Nhập đề từ PDF (cả bài nghe điền từ) + file đáp án; hỏi giáo viên rồi mới dùng AI đề xuất đáp án | Tách đề PDF và ghép đáp án bằng code thuần; AI chỉ chạy khi GV đồng ý; SQL chấm nhận nhiều đáp án đúng (migration 202612181601, cần áp lên DB). Thử trên Chrome với Supabase local (2026-12-18 16:35) |

## Phase 4 (M8) — Anti-cheat chặt nhất & AI proctoring

| | ID | Việc | Kết quả |
|---|---|---|---|
| [x] | M8-01 | Consent: bảng `consents` (telemetry thi, baseline giọng/văn phong), màn hình đồng ý trước khi vào thi/luyện có thu âm | Bảng consents chỉ thêm (kind, granted, policy_version) + RPC record_consent, POST /api/consents, hasConsent (lần mới nhất, đúng CONSENT_VERSION); bài lockdown≠off: màn hình đồng ý + POST /api/exam 403 CONSENT_REQUIRED (migration 202612171501). 459 test (2026-12-17 23:45) |
| [x] | M8-02 | Web lockdown client: chặn copy/cut/paste/contextmenu/select/drag, phím DevTools/PrintScreen, ép fullscreen, bắt `visibilitychange`/`blur`/thoát fullscreen. Server áp `violation_policy` (warn/lock/submit) | Khóa web cho bài lockdown≠off: chặn copy/cut/paste/menu/chọn/kéo, phím DevTools/PrintScreen, toàn màn hình khi bấm Bắt đầu + phát hiện thoát, rời tab/blur, text_injection; gửi lô 5 giây + heartbeat 30 giây + pagehide; hiện cảnh báo/khóa/tự nộp theo kết quả server. 509 test (2026-12-18 00:36) |
| [x] | M8-03 | Dynamic forensic watermark (mã HV + IP + timestamp, đổi vị trí ngẫu nhiên) | Dấu mờ mã HV + IP + giờ VN, 3 bản, đổi vị trí mỗi 20 giây trên bài lockdown≠off (aria-hidden, không cản thao tác). 468 test (2026-12-17 23:52) |
| [x] | M8-04 | `/api/exam/telemetry` theo lô + `exam_events` (seq, heartbeat, đổi IP/thiết bị, phiên song song) | exam_events (seq duy nhất, idempotent) + record_exam_events chỉ service_role: tín hiệu server ip_change/device_change/parallel_session, áp violation_policy log/warn/lock/submit trong 1 transaction; POST /api/exam/telemetry (consent + SEB, IP/UA từ header). Audit HIGH-2: bỏ đường begin cũ, start_exam từ chối khi đã có test_starts; bài không giờ/hạn kết thúc sau 3 giờ (migration 202612171601). 509 test (2026-12-18 00:36) |
| [x] | M8-05 | Integrity score (code thuần) + `integrity_reports` + cron tính sau khi nộp + LLM viết giải thích từ tín hiệu (kiểm tra số liệu) | Điểm rủi ro code thuần (tính cả im lặng đầu/cuối bài nên chặn telemetry không ra báo cáo sạch), integrity_reports chỉ GV của lớp đọc, tính khi GV mở trang thay cron, AI giải thích từ tín hiệu có kiểm số liệu (POST /api/integrity, migration 202612181401). Chưa có FAST_READING. 543 test (2026-12-18 10:39) |
| [!] | M8-06 | Baseline văn phong + keystroke: `writing_baselines`, tín hiệu `STYLE_SHIFT`, `TEXT_INJECTION` | writing_baselines + STYLE_SHIFT + TEXT_INJECTION xong, đã vào báo cáo hậu kiểm. Nhịp gõ phím chưa làm: phải đổi văn bản đồng ý (HV phải đồng ý lại), chờ chủ dự án quyết định có cần không (2026-12-18 10:41) |
| [!] | M8-07 | Giọng nói: `READ_ALOUD` (nhịp ngừng, wpm so baseline). Interface `VOICE_MISMATCH` cho service speaker verification bên ngoài | READ_ALOUD xong: voice_baselines (chỉ số đo, cần đồng ý voice_baseline, rút lại là xóa), so với các bài thi trước của chính HV, nút cho phép ở /student/tests (migration 202612181501). 549 test. VOICE_MISMATCH chờ chủ dự án chọn dịch vụ xác minh người nói + duyệt pháp lý (2026-12-18 10:41) |
| [x] | M8-08 | SEB: `lockdown='strict'` bắt buộc header `X-SafeExamBrowser-ConfigKeyHash` hợp lệ ở mọi `/api/exam/*`, GV nhập config key | Bài lockdown=strict: header X-SafeExamBrowser-ConfigKeyHash = sha256(URL + Config Key) kiểm timing-safe ở bắt đầu/tự lưu/nghe/nộp, sai → 403 SEB_REQUIRED; key trong test_seb_keys chỉ service_role đọc (migration 202612171701); GV nhập key ở form tạo đề. 466 test. Telemetry/recording thêm khi gộp (2026-12-17 23:50) |
| [!] | M8-09 | Native wrapper: `apps/exam-desktop` (Tauri, `setContentProtected(true)`, kiosk) + cấu hình Android `FLAG_SECURE`, header ký phiên bản | Chờ chủ dự án: thiết kế ghi Tauri chỉ làm khi SEB (M8-08) không đáp ứng; cần Rust/Tauri + Android toolchain để build và kiểm, máy hiện tại không có. SEB đã phủ chế độ strict (2026-12-17 23:55) |
| [x] | M8-10 | Trung tâm hậu kiểm cho GV: danh sách theo mức rủi ro, dòng thời gian bằng chứng, quyết định `cleared/warned/invalidated` | Trang /teacher/tests/[id]/integrity: xếp theo rủi ro, dòng thời gian, quyết định cleared/warned/invalidated (chỉ ghi lại, không đổi điểm), Cho thi tiếp (resume_exam trả lại thời gian bị khóa). SQL test chạy đạt trên PGlite; chưa QA trình duyệt (2026-12-18 10:39) |
| [x] | M8-11 | `study_plan_items` + Planner (code thuần) chia lịch 4 kỹ năng theo ngày từ Weekly Aim + UI | study_plan_items (migration 202612171301), planWeek code thuần (mỗi ngày một kỹ năng, yếu nhất trước, gắn tài liệu đã mở chưa học), POST /api/plan, khung Kế hoạch tuần ở trang chủ HV; Đã xong tính từ activity_events/material_completions lúc đọc (không lưu done_at). 436 test (2026-12-17 23:35) |
| [x] | M8-12 | Content insights: chủ đề/đoạn tài liệu HV hỏi AI nhiều nhất (7 ngày), ẩn nhóm < 5 HV | GET /api/insights: top 10 đoạn tài liệu tutor trích dẫn 7 ngày (số lần + số HV, số câu chuyển GV) từ tutor_messages.citations, code thuần contentInsights, ẩn khi lớp < 5 HV; panel trong tab Báo cáo. Không đổi DB. 416 test (2026-12-17 23:28) |
| [x] | M8-13 | Cảnh báo sớm (gộp C-33/C-34): đánh dấu HV có nguy cơ trễ hạn, thông báo, cron hằng ngày | earlyWarnings code thuần (aim chậm > 25 điểm, 3 ngày không hoạt động, ≥ 2 bài quá hạn) → khung Học viên cần chú ý ở tab Tiến độ của GV. Tính khi mở trang thay cho cron; email/push chờ chủ dự án chọn nhà cung cấp. 437 test (2026-12-17 23:38) |
| [x] | M8-14 | Load test k6 1.000 HV thi đồng thời + cron retention (`exam_events` 180 ngày, ghi âm 1 năm) | k6 scripts/load/exam.k6.js (1.000 HV: bắt đầu, tự lưu, telemetry, nộp; chỉ staging) + cron /api/cron/retention 02:00 VN: run_retention chốt bài bỏ dở quá hạn từ bản tự lưu, xóa exam_events > 180 ngày, ghi âm > 1 năm qua Storage API (migration 202612181301). 519 test. Chưa chạy k6 thật (2026-12-18 00:42) |

## Phase 5 (M9) — Bạn đồng hành Mewmew & chặn spam AI

Spec đã được chủ dự án duyệt (18/12/2026). `M9-02a` (sửa) và `M9-03` (mới) duyệt ngày 19/12/2026. Làm lần lượt theo thứ tự trong bảng.
Nguyên tắc chi phí: tài liệu gốc của giáo viên dùng thẳng (0 token); nội dung AI sinh chỉ sinh một lần ở phía giáo viên, duyệt rồi dùng chung cả lớp.

| | ID | Việc | Kết quả |
|---|---|---|---|
| [x] | M9-01 | Chặn spam, câu lạc đề và prompt injection bằng code trước khi gọi LLM (0 token, không trừ lượt ngày): tin rác, gửi trùng 45 giây, cách nhau 2 giây, tạm khóa 5 phút sau 3 lần; prompt phân loại fail-closed. Không đổi DB | Bộ lọc tin rác/trùng/quá nhanh/tạm khóa (message-guard.ts), screenQuestion chặn câu lạc đề và injection bằng code: 0 token, không trừ lượt, không tính là đã học. Prompt phân loại fail-closed, đọc hiểu không bị coi là lạc đề. lc-reviewer 3 vòng, QA Chrome với LLM thật. 773 test (2026-12-19 16:08) |
| [x] | M9-02a | Mewmew: khung bạn đồng hành ở trang luyện tập và xem lại bài. Khen, an ủi, từ chối bằng câu mẫu (0 token); chỉ gọi LLM khi hỏi sâu về bài, có trích dẫn, không đưa đáp án; 423 khi đang thi. Nhớ hội thoại theo từng bài (`mewmew_messages`, giữ 30 ngày), đọc trọn bài luyện thi tới 16.000 ký tự, chặn chùm câu hỏi bằng code | Mewmew ở trang luyện tập và xem lại bài: mewmew_messages (RLS, khóa khi thi, xóa sau 30 ngày), passage.ts ghép trọn bài tới 16.000 ký tự, câu mẫu 0 token, kiểm nguồn và chặn lộ đáp án. lc-reviewer 2 vòng, QA Chrome với LLM thật. 859 test (2026-12-19 16:49) |
| [x] | M9-02b | Mewmew học từ giáo viên: `lesson_hints` gắn với lớp/tài liệu/câu hỏi; khớp bài thì hiện thẳng (0 token), hỏi tự do thì đưa vào đầu prompt. RLS ẩn mẹo của câu hỏi tới khi bài hết hạn và đã chấm | lesson_hints (RLS: mẹo câu hỏi chỉ mở sau khi bài hết hạn và đã chấm, ẩn hết khi đang thi), tab Mẹo của giáo viên, mẹo khớp bài hiện thẳng 0 token, vào đầu prompt khi hỏi. lc-reviewer + lc-security-auditor đạt, QA Chrome với LLM thật. 872 test (2026-12-19 17:20) |
| [x] | M9-02c | Mewmew nhớ học viên: `student_memory` gồm điểm yếu lặp lại theo dạng câu (code tính, 0 token) và cách giải thích ưa thích; học viên chỉ đọc/sửa của chính mình | student_memory (chỉ học viên đọc dòng của mình, server ghi), điểm yếu theo dạng câu tính bằng code mỗi ngày một lần, 3 cách giải thích, tắt được. Câu hỏi ngữ pháp không còn bị model coi là lạc đề. lc-reviewer + lc-security-auditor đạt, QA Chrome với LLM thật. 890 test (2026-12-19 17:33) |
| [~] | M9-03 | Luyện Đọc từ tài liệu lớp (0 token): bôi từ khóa và ghi chú lưu trên máy, gửi kèm khi hỏi Mewmew. Giáo viên sinh câu hỏi/từ khóa một lần từ tài liệu (kiểm nguồn C-28), duyệt rồi mở cho cả lớp; học viên làm bài 0 token, chấm bằng code | M9-03 Phần A+B xong: luyện đọc (0 token), bôi từ khóa/ghi chú, bộ câu hỏi & từ khóa dùng chung (practice_sets, RLS ẩn answers). 927 test, PGlite 20/20, build OK; chờ QA trình duyệt (2026-12-21 10:55) |

## S2 — Trải nghiệm học viên V2 (docs/STUDENT_EXPERIENCE_V2_SPEC.md)

Chủ dự án cho phép Antigravity làm S2-01 (21/12/2026).

| | ID | Việc | Kết quả |
|---|---|---|---|
| [~] | S2-01 | Migration + schema.sql: student_annotations, knowledge_concepts, concept_links (RLS, khóa khi thi, tối đa 100 vết bôi/tài liệu) và RPC student_class_overview | Bảng + RLS + trigger giới hạn + RPC; PGlite connected_data 19/19; lc-reviewer APPROVE + lc-security-auditor PASS; chờ merge sau M9-03 (2026-12-21 15:16) |
| [~] | S2-06 | Đề khác nhau mỗi lần mở: rút câu chưa làm, đảo câu và lựa chọn, làm lại (0 token, không đổi DB) | drawExam rút câu chưa gặp trước, giữ nguyên nhóm bài đọc; làm lại đề này / đề khác; chỉ chấm câu đã rút. lc-reviewer APPROVE, 998 test, build OK, đạt với Supabase local (2026-12-22 11:50) |
| [~] | S2-07 | Trang ôn luyện kiểu Study4: hai cột, bảng số câu, bôi vàng và ghi chú | Hai cột, bảng số câu, đồng hồ, đánh dấu xem lại, bôi màu và ghi chú trên máy. QA Chrome 360/390/1280 và với Supabase local (2026-12-22 11:50) |
| [~] | S2-08 | Dịch nghĩa đoạn được chọn: từ vựng đã duyệt → bản dịch đã lưu → AI | POST /api/self-learn/translate + translation_cache (migration 202612220101, cần áp lên DB thật); chỉ dịch chữ có trong câu hỏi. Đạt với Supabase local và LLM thật (2026-12-22 11:50) |
| [ ] | S2-09 | File gốc của lớp học chuyển sang Cloudflare R2 (tải lên, link tạm, xóa, chuyển file cũ) | |
| [ ] | S2-10 | Đóng góp đề và tài liệu vào kho ôn luyện: chuyển đổi, xem lại, soạn nháp câu bằng AI. | |

## AUD — Sửa lỗi từ đợt đánh giá 23/12/2026

| | ID | Việc | Kết quả |
|---|---|---|---|
| [~] | AUD-01 | Exam timer uses server time, not the student's clock | Reviewed; gates pass on the combined tree 2026-12-23 (88e661f, waiting for merge) (2026-12-23 23:30) |
| [~] | AUD-02 | Server errors are logged and reported | Reviewed; gates pass on the combined tree 2026-12-23 (88e661f, waiting for merge) (2026-12-23 23:30) |
| [~] | AUD-03 | A busy or broken teacher model falls through to the next AI tier | Reviewed; gates pass on the combined tree 2026-12-23 (88e661f, waiting for merge) (2026-12-23 23:30) |
| [~] | AUD-04 | Storage quota per teacher; self-learn attempts saved whole; mistakes filtered by language | Reviewed; gates pass on the combined tree 2026-12-23 (88e661f, waiting for merge) (2026-12-23 23:30) |
| [~] | AUD-05 | CI runs the database tests; the backup can really be restored | Reviewed; gates pass on the combined tree 2026-12-23 (a99dc70, waiting for merge) (2026-12-23 23:30) |
| [~] | AUD-06 | The browser loads only the dictionary it needs | Reviewed; gates pass on the combined tree 2026-12-23 (88e661f, waiting for merge) (2026-12-23 23:30) |
| [~] | AUD-07 | Upgrade zod and next past their security advisories | Reviewed; gates pass on the combined tree 2026-12-23 (0a7630e, waiting for merge) (2026-12-23 23:30) |
| [~] | AUD-08 | Bugs found by running the real app | Live run on local Supabase passes; not reviewed independently (88e661f, waiting for merge) (2026-12-24 00:01) |
| [~] | AUD-09 | Đợt sửa 27/12: khóa khi thi, lộ đáp án qua AI, giới hạn lạm dụng, thứ tự lưu bài thi | Migration 202612270101–202612270901, nằm trong 9ffcc57; chờ merge |
| [~] | AUD-10 | Đợt sửa 28/12: quên mật khẩu, lượt nghe khi thi, xóa đề, sửa đáp án và chấm lại, xóa tài khoản, test trình duyệt | Migration 202612280101, `e2e/exam.e2e.ts`, `scripts/delete-account.ts`; chờ merge |
| [~] | AUD-11 | Giới hạn dữ liệu giám sát mỗi phiên thi (audit 28/12, MEDIUM) | Migration 202612280201, kiểm trong `exam_telemetry.sql`; chờ merge |
| [~] | S2-11 | AI đề xuất câu hỏi theo trọng tâm tài liệu, giáo viên chọn và giao | Bốn cổng đạt; trình duyệt 22/22 với AI giả lập; AI thật thử với 1 tài liệu ngữ pháp tiếng Anh; chưa review độc lập (2026-12-24 10:02) |
| [~] | S2-12 | Kho ôn luyện TOEIC gốc theo lộ trình sách của chủ dự án (không chép đề có bản quyền) | English bank A1-B1 reviewed question by question: 489 questions, 113 recordings match their scripts and play in the browser; one shared player; no speaking or free-writing sets yet (2026-12-24 13:52) |
| [~] | S2-13 | Kho Tự học: luyện viết và nói tiếng Anh A1–B1 | 87 writing/speaking questions A1-B1, open_response type, AI comments on request; 4 gates + browser on local DB; needs review, migration then seed on production (2026-12-24 17:15) |
