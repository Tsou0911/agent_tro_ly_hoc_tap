# Thiết kế nền tảng: Học & Khảo thí 4 kỹ năng + Anti-cheat

Cập nhật 16/12/2026. Người viết: Claude (tech lead). Đầu vào: brief "Nền tảng học & khảo thí ngôn ngữ độc lập tích hợp AI Companion" (16/12/2026).
Tài liệu này là **phần bổ sung** cho [ROADMAP.md](ROADMAP.md) (M0–M5) và [AGENT_DESIGN.md](AGENT_DESIGN.md). Nó không thay hai tài liệu đó.

## 0. Quyết định chính (đã chốt 17/12/2026, xem [MASTER_PLAN.md](MASTER_PLAN.md))

| # | Brief gợi ý | Quyết định | Lý do |
|---|---|---|---|
| D1 | FastAPI/NestJS + WebSocket | **Giữ Next.js route handler + Supabase.** Telemetry thi gửi bằng HTTP theo lô, không dùng WebSocket | Code, RLS và test hiện có đều dựa trên stack này. 1.000 HV × 1 lô/10 giây = khoảng 100 req/s. Serverless chịu được mức này. Supabase Realtime gói Free chỉ cho 200 kết nối đồng thời |
| D2 | Qdrant + Reranker | **pgvector trong Supabase + FTS sẵn có (hybrid)** | Không thêm hạ tầng. Lượng chunk của mỗi lớp nhỏ, khoảng vài nghìn. Chỉ xét Qdrant khi tổng số chunk > 5 triệu |
| D3 | LangGraph | **Giữ giao thức agent JSON + zod** ([AGENT_DESIGN.md](AGENT_DESIGN.md) §3) | Model miễn phí gọi tool kém ổn định. LangGraph là Python, không hợp với stack. Các "node" trong brief được làm thành các module dưới `src/lib/ai/*` |
| D4 | Tự viết Tauri/Electron + RN/Flutter | **Pha 3a: tích hợp Safe Exam Browser (SEB)** cho Windows/macOS/iOS. **Pha 3b:** chỉ tự viết wrapper Android (FLAG_SECURE) và Tauri nếu SEB không đủ | SEB là mã nguồn mở, đã có kiosk, chặn chụp màn hình, chặn app phụ. Server chỉ cần kiểm tra header `X-SafeExamBrowser-ConfigKeyHash`. Tự viết kiosk tốn vài tháng |
| D5 | Redis | **Chưa dùng.** Pha 3 dùng Upstash Redis nếu bộ đếm trong Postgres trở thành nút cổ chai | `bump_llm_usage` (C-14) đã là bộ đếm nguyên tử dùng chung |
| D6 | "Free tiers only" (AGENTS.md) | **Đã chốt 18/12/2026:** giai đoạn đầu phi thương mại, dùng Vercel Hobby + Supabase Free. Lên Pro trước khi thu tiền | Vercel Hobby **cấm dùng thương mại**. Supabase Free giới hạn 1 GB storage (file ghi âm sẽ vượt nhanh) và tạm dừng project sau 7 ngày không hoạt động. Thương mại cần Vercel Pro + Supabase Pro |
| D7 | Speaker verification, so văn phong | **Chỉ là tín hiệu tham khảo, không bao giờ tự kết luận.** Cần HV đồng ý rõ ràng | Giọng nói là dữ liệu sinh trắc, thuộc nhóm dữ liệu nhạy cảm theo luật bảo vệ dữ liệu cá nhân VN (cần tư vấn pháp lý xác nhận). Các bộ phát hiện văn bản AI hay gắn cờ nhầm người viết không phải bản ngữ, mà đó lại chính là học viên của mình |

## 1. Kiến trúc tổng thể

```mermaid
flowchart LR
  subgraph Client
    W[Web Next.js<br/>học + Web Exam fallback]
    SEB[Exam client<br/>SEB / Tauri / Android]
  end
  subgraph Vercel["Next.js route handlers"]
    API[/api/* : session → zod → requireGroup/]
    EXAM[/api/exam/* : start, answer, telemetry, submit/]
    AI[src/lib/ai<br/>Planner · Tutor · Evaluator · Reflector · Integrity]
    LLM[src/lib/llm/client.ts<br/>key GV → trial → no-AI]
    CRON[/api/cron/* : coach, risk, retention/]
  end
  subgraph Supabase
    PG[(Postgres + RLS<br/>pgvector + FTS)]
    ST[(Storage<br/>PDF, audio đề, ghi âm)]
    AUTH[Auth]
  end
  STT[STT: Whisper qua endpoint<br/>OpenAI-compatible]
  W --> API --> PG
  SEB --> EXAM --> PG
  API --> AI --> LLM
  AI --> PG
  EXAM -->|bài nói| ST --> STT
  CRON --> AI
  W --> AUTH
```

**Ranh giới cứng giữa chế độ học và chế độ thi:**
- `exam_sessions` đang `active` của một HV làm `/api/chat`, `/api/practice` và mọi route AI của HV trả về **423 Locked** (khóa từ server, không dựa vào client).
- Route thi không import `src/lib/ai/*`. Câu hỏi thi được lấy qua RPC không trả `correct_answer`/`rubric` (luật 3, như `list_test_questions` hiện có).
- Khóa này chỉ chặn **tài khoản này trong app này**. Nó không chặn ChatGPT trên điện thoại khác. Phần đó do lớp lockdown (§3.1) và lớp phát hiện (§3.2) xử lý.

**Luồng audio:**
- Bài **nghe** của đề: file nằm trong Storage riêng tư. Mỗi lượt nghe, route `/api/exam/audio` cấp signed URL hạn 60 giây và tăng `plays_used` một cách nguyên tử. Hết lượt thì trả 403.
- Bài **nói** khi thi: dùng `MediaRecorder` (webm/opus) → upload lên `exam-recordings/{session}/{question}` → chạy STT phía server (endpoint `/audio/transcriptions` tương thích OpenAI, ví dụ Whisper qua Groq) → Evaluator chấm theo rubric và ra **điểm gợi ý**. GV chốt điểm.
- **Luyện** nói hằng ngày: giữ Web Speech API (luật 9). Chỉ lưu bản ghi khi HV đồng ý cho làm baseline (§3.2).

**Model routing** (đã có `LLM_MODEL` / `LLM_MODEL_FAST`): dùng model nhanh cho phân loại, Q&A, tóm tắt, gợi ý dàn ý. Dùng model chất lượng cho phản tư tuần, chấm Writing/Speaking và viết giải thích rủi ro. Semantic cache: chưa làm ở Pha 1–2. Chỉ thêm khi log cho thấy > 20% câu hỏi trùng nhau.

## 2. Schema cốt lõi (phần thêm vào `supabase/schema.sql`)

Các bảng đã có và giữ nguyên: `profiles`, `groups`, `memberships`, `aims`, `materials`, `material_chunks`, `tests`, `test_questions`, `test_attempts`, `escalations`, `practice_sessions`, `activity_events`, `skill_mastery`, `weekly_reflections`, `learning_private.test_starts`.
Mọi bảng mới đều bật RLS. Bảng nào ghi "chỉ route ghi" thì không có policy insert/update cho `authenticated` (luật 2).

### 2.1 Lớp học: link, QR, duyệt, khóa

QR đã có (`qrcode.react` trong `groups.tsx`). Phần thêm:

```sql
alter table groups
  add column join_mode text not null default 'auto' check (join_mode in ('auto','approval')),
  add column invite_expires_at timestamptz,          -- null = không hết hạn
  add column locked boolean not null default false;  -- khóa: không nhận thêm thành viên
alter table memberships
  add column status text not null default 'active' check (status in ('pending','active','removed'));
```
- `join_group` kiểm tra `locked`, `invite_expires_at` và đặt `status` theo `join_mode`. Thu hồi link bằng cách đổi `join_code`.
- Mọi policy hiện dùng `memberships` phải thêm điều kiện `status = 'active'`. Đây là **thay đổi rủi ro nhất** của mục này. Cần test RLS cho HV ở trạng thái `pending`.

### 2.2 Học liệu: phát hành nhỏ giọt

```sql
alter table materials
  add column kind text not null default 'document' check (kind in ('document','audio','video','transcript')),
  add column release_at timestamptz,                         -- null = mở ngay (Full Release)
  add column prerequisite_id uuid references materials(id),  -- mở khi HV hoàn thành bài trước
  add column duration_seconds integer;                       -- audio/video
alter table material_chunks
  add column page integer, add column start_ms integer, add column end_ms integer,  -- trích nguồn theo trang / mốc thời gian
  add column embedding vector(768);                          -- D2, null khi endpoint không hỗ trợ embeddings
create table material_completions (
  material_id uuid, student_id uuid, completed_at timestamptz not null default now(),
  primary key (material_id, student_id));                    -- chỉ route ghi
create function material_visible(p_material uuid, p_uid uuid) returns boolean ...  -- security definer, stable
```
- **Quan trọng:** policy SELECT của `materials`, `material_chunks` và Storage, cùng **retriever của tutor**, đều phải đi qua `material_visible`. Nếu không, AI sẽ trích dẫn tài liệu chưa mở khóa. Phải có test cho trường hợp này.
- Video/audio: chỉ lấy transcript (GV tải lên, hoặc chạy STT một lần khi upload) rồi chunk theo `start_ms`/`end_ms`.

### 2.3 Plan → Do → Reflect

`aims` (GV đặt) và `weekly_reflections.plan_goals` (HV đặt) đã có. Phần thêm là lịch theo ngày:

```sql
create table study_plan_items (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null, student_id uuid not null,
  week_start date not null, day date not null,
  skill text not null check (skill in ('listening','speaking','reading','writing')),
  material_id uuid references materials(id), test_id uuid references tests(id),
  minutes integer not null check (minutes between 5 and 240),
  done_at timestamptz,                 -- đánh dấu bằng code từ activity_events, không do LLM
  created_at timestamptz not null default now());
```
- **Planner là code thuần** (`src/lib/progress/planner.ts`): lấy học liệu/bài tập đã mở khóa trong tuần, số phút HV cam kết và kỹ năng yếu (`skill_mastery`), rồi chia vòng tròn 4 kỹ năng cho các ngày. LLM chỉ viết câu mô tả (không bắt buộc). Lý do: luật 6, dễ test, không tốn token.
- **Reflect:** phiên chat 3–5 phút. Số liệu (% aim, lỗi lặp lại theo kỹ năng) do code tính rồi đưa vào prompt. LLM hỏi gợi mở và đề xuất `next_week_action`. Kết quả lưu vào `weekly_reflections` như hiện tại.
- **Lỗi lặp lại:** thêm `practice_sessions.ai_feedback.errors[] = {skill, category, example}` (JSON, zod) để code đếm theo `category`.

### 2.4 Đề thi 4 kỹ năng

```sql
alter table tests
  add column shuffle_questions boolean not null default false,
  add column shuffle_options  boolean not null default false,
  add column lockdown text not null default 'off' check (lockdown in ('off','web','strict')),  -- strict = bắt buộc SEB/native
  add column violation_policy text not null default 'warn' check (violation_policy in ('log','warn','lock','submit')),
  add column max_violations integer not null default 3;
create table test_sections (                       -- giới hạn thời gian từng phần
  id uuid primary key default gen_random_uuid(), test_id uuid not null references tests(id) on delete cascade,
  order_index integer not null, title text not null, time_limit_mins integer,
  passage text, audio_path text, max_plays integer check (max_plays between 1 and 5));
alter table test_questions
  add column section_id uuid references test_sections(id) on delete cascade,
  drop constraint ..., add check (question_type in
    ('mcq','short_answer','gap_fill','reading','listening','speaking','essay'));
```
- `reading` dùng `passage` của section. `listening` dùng `audio_path` + `max_plays`. `gap_fill` dùng `correct_answer` dạng JSON mảng đáp án theo từng ô, chấm bằng code. `speaking`/`essay` để `correct_answer` null và chấm bằng rubric.
- Thứ tự đảo được sinh và lưu **phía server** trong `exam_sessions.order_seed`. Client không tự đảo. MCQ chấm theo text của đáp án như hiện tại, nên đảo đáp án không ảnh hưởng chấm.

### 2.5 Phiên thi và log chống gian lận

```sql
create table exam_sessions (                          -- thay learning_private.test_starts cho đề có lockdown
  id uuid primary key default gen_random_uuid(),
  test_id uuid not null, student_id uuid not null,
  status text not null check (status in ('active','locked','submitted','expired')),
  client_kind text not null check (client_kind in ('web','seb','native')),
  order_seed bigint not null, started_at timestamptz not null, deadline timestamptz,
  ip inet, user_agent text, device_hash text,          -- lần đầu
  last_seq integer not null default 0, last_heartbeat_at timestamptz,
  violations integer not null default 0,
  unique (test_id, student_id));                       -- chỉ route ghi, GV của lớp đọc
create table exam_audio_plays (session_id uuid, section_id uuid, plays_used integer not null default 0,
  primary key (session_id, section_id));
create table exam_events (                             -- telemetry, chỉ route ghi
  id bigint generated always as identity primary key,
  session_id uuid not null, seq integer not null,
  type text not null,            -- blur, focus, visibility_hidden, fullscreen_exit, paste_blocked, copy_blocked,
                                 -- key_blocked, answer_saved, typing_stats, heartbeat, ip_change, device_change
  client_ts timestamptz, server_ts timestamptz not null default now(),
  question_id uuid, value jsonb not null default '{}',
  unique (session_id, seq));
create table integrity_reports (
  session_id uuid primary key references exam_sessions(id) on delete cascade,
  score integer not null, level text not null check (level in ('low','medium','high')),
  signals jsonb not null,        -- [{code, points, evidence}] do code tính
  explanation text,              -- LLM viết lại từ signals, không thêm dữ kiện mới
  teacher_decision text check (teacher_decision in ('cleared','warned','invalidated')),
  decided_at timestamptz, decided_by uuid);
create table writing_baselines (   -- đặc trưng văn phong, không lưu lại toàn văn
  student_id uuid, group_id uuid, source_id uuid, features jsonb not null, created_at timestamptz default now());
```
- Lưu trữ: `exam_events` xóa sau 180 ngày, file ghi âm sau 1 năm (cron retention). `integrity_reports` giữ cùng thời hạn với `test_attempts`.
- Mã hóa: Supabase mã hóa sẵn dữ liệu lưu trữ (at rest) và TLS khi truyền. Mã hóa ở tầng app cho ghi âm (AES-GCM, dùng lại `secret-box.ts` của C-13) chỉ làm khi hợp đồng yêu cầu (Pha 3).
- Ẩn danh hóa thống kê: các RPC thống kê cấp hệ thống chỉ trả số tổng hợp và bỏ nhóm có < 5 HV (k-anonymity đơn giản).

### 2.6 Dashboard GV

- **Early warning:** code đánh dấu HV có nguy cơ khi `% aim < % thời gian đã trôi qua − 25 điểm`, hoặc không có hoạt động 3 ngày, hoặc có ≥ 2 bài trễ hạn (tái dùng C-33).
- **Content insights:** dùng `activity_events(doc_question).metadata.cited_chunk_ids` → đếm số lần mỗi chunk/material được hỏi trong 7 ngày. Thêm `escalations` chưa trả lời gom theo chủ đề (C-27).
- **Biểu đồ 4 kỹ năng:** `skill_mastery` theo HV và trung bình lớp. Đã có component `SkillMastery`.

## 3. Anti-cheat và guardrails

### 3.1 Lớp khóa môi trường (phòng ngừa)

| Lớp | Web fallback (`lockdown=web`) | SEB / native (`lockdown=strict`) |
|---|---|---|
| Chụp/quay màn hình | **Không chặn được.** Chỉ có watermark răn đe | Windows/macOS: SEB, hoặc Tauri `setContentProtected(true)` / Electron `setContentProtection(true)`. Android: `FLAG_SECURE`. iOS: không chặn được ảnh chụp, chỉ phát hiện (`userDidTakeScreenshotNotification`, `UIScreen.isCaptured`) rồi ghi event. macOS bản mới có công cụ capture vượt qua được, nên **không coi là tuyệt đối** |
| Chuyển app, Alt+Tab, màn hình 2 | Phát hiện bằng `visibilitychange`, `blur` và thoát fullscreen | SEB kiosk chặn. Ctrl+Alt+Del không chặn được, chỉ phát hiện |
| Clipboard, chuột phải, chọn chữ, kéo thả | Chặn sự kiện `copy/cut/paste/contextmenu/dragstart/selectstart` + CSS `user-select:none`, và ghi event mỗi lần bị chặn | Như web + SEB tắt clipboard ở mức OS |
| DevTools / PrintScreen | Chặn phím F12, Ctrl+Shift+I/J/C, Ctrl+U, PrintScreen (best-effort) và ghi `key_blocked` | SEB tắt |
| AI companion | 423 từ server (§1) | Như web |
| Watermark | Lớp phủ bán trong suốt, đổi vị trí ngẫu nhiên mỗi 20–40 giây, gồm **mã HV + IP + giờ** (chủ dự án chốt 17/12/2026). IP là của chính HV nên không lộ dữ liệu người khác. `session_id` vẫn lưu ở server để truy vết | Như web |

Server kiểm tra `lockdown=strict`: mỗi request `/api/exam/*` phải có header SEB hợp lệ, tức hash của (URL + config key) khớp giá trị GV đã cấu hình. Nếu không hợp lệ, trả 403 với thông báo "Hãy mở bằng ứng dụng thi". Wrapper native riêng dùng một header ký bằng khóa build-time. Khóa này có thể bị trích ra, nên chỉ dùng như một rào cản.

### 3.2 Luồng client → server

```mermaid
sequenceDiagram
  participant C as Exam client
  participant R as /api/exam/*
  participant DB as Postgres
  participant J as Cron risk (mỗi 5')
  C->>R: POST start {test_id}
  R->>DB: kiểm membership, published, chưa có session → tạo exam_sessions (ip, ua, device_hash, order_seed)
  R-->>C: câu hỏi đã đảo (không có đáp án), deadline
  loop mỗi 10 giây + sendBeacon khi ẩn tab
    C->>R: POST telemetry {session_id, events[seq..]}
    R->>DB: insert exam_events (unique seq), so IP/UA với lần đầu, cập nhật heartbeat, violations
    R-->>C: {status, warnings_left}  (lock/submit theo violation_policy)
  end
  C->>R: POST answer (autosave từng câu)
  C->>R: POST submit
  R->>DB: chấm objective bằng code, status=submitted
  J->>DB: tính integrity_reports cho session đã nộp
  J->>J: LLM (model chất lượng) viết explanation từ signals
```

Nguyên tắc tin cậy:
- **Mọi dữ liệu từ client đều có thể bị giả mạo.** Tín hiệu do server tự quan sát (IP, UA, khoảng trống heartbeat, `seq` bị thiếu, nhiều phiên song song, thời gian giữa các lần lưu đáp án) có trọng số cao hơn event do client tự báo.
- Mất heartbeat > 30 giây khi phiên còn `active` cũng là một tín hiệu: client có thể đã chặn script gửi telemetry.
- Các thao tác `lock`/`submit` tự động chỉ làm **theo cấu hình GV**. Thao tác `lock` có thể mở lại: GV bấm "Cho tiếp tục" và hệ thống ghi lại ai mở, lúc nào.

### 3.3 Thuật toán Integrity Risk Score (code thuần, `src/lib/integrity/score.ts`)

Mỗi tín hiệu có điểm và mức trần riêng. Tổng điểm quy ra mức: **0–24 Low, 25–49 Medium, ≥ 50 High**. Nếu có một tín hiệu loại "cứng" (★) thì mức tối thiểu là Medium.

| Mã | Điều kiện | Điểm | Trần | Nguồn |
|---|---|---|---|---|
| `FOCUS_LOSS` | mỗi lần blur/hidden ≥ 2 giây | 4 | 24 | client |
| `FOCUS_TIME` | tổng thời gian rời > 60 giây | 15 | 15 | client |
| `FULLSCREEN_EXIT` | mỗi lần | 8 | 16 | client |
| `BLOCKED_ACTION` | paste/copy/phím bị chặn | 3 | 15 | client |
| `HEARTBEAT_GAP` | khoảng trống > 30 giây, hoặc `seq` thiếu | 10 | 30 | server |
| `IP_CHANGE` | IP khác lần đầu (khác /24) | 15 | 15 | server |
| `DEVICE_CHANGE` ★ | `device_hash`/UA khác lần đầu | 30 | 30 | server |
| `PARALLEL_SESSION` ★ | 2 nơi gửi telemetry xen kẽ trong cùng phiên | 30 | 30 | server |
| `FAST_READING` | câu đọc hiểu trả lời **đúng** trong thời gian < số từ đoạn văn / 600 wpm | 5 | 20 | server |
| `TEXT_INJECTION` | ô writing tăng ≥ 40 ký tự trong một input event khi paste đã bị chặn | 15 | 30 | client |
| `STYLE_SHIFT` | khoảng cách đặc trưng văn phong > 2,5 độ lệch chuẩn so với baseline (cần ≥ 3 mẫu) | 20 | 20 | server |
| `READ_ALOUD` | bài nói: phương sai khoảng ngừng rất thấp + wpm > baseline × 1,5 | 15 | 15 | server |
| `VOICE_MISMATCH` (Pha 3) | điểm speaker verification dưới ngưỡng | 25 | 25 | server |

- **Đặc trưng văn phong** (code, không gọi LLM): độ dài câu trung bình và phương sai, type-token ratio, tỷ lệ từ thuộc các bậc từ vựng, tỷ lệ mệnh đề phụ, tỷ lệ lỗi chính tả, và keystroke (thời gian giữa các phím, số lần xóa/100 ký tự, các khoảng ngừng). Baseline lấy từ bài writing luyện tập và bài thi trước. Không gọi "AI detector" bên ngoài làm bằng chứng (lý do ở D7).
- **Không có baseline thì không chấm tín hiệu đó**, và báo cáo ghi rõ "chưa đủ dữ liệu".
- Trọng số trên là **giá trị khởi đầu**. Sau đợt thi thử đầu tiên phải hiệu chỉnh: mục tiêu là < 5% bài bị High mà GV quyết định `cleared`.
- **Đầu ra cho GV:** mức + điểm + danh sách tín hiệu kèm bằng chứng (dòng thời gian event, câu hỏi liên quan, số liệu so với baseline) + đoạn giải thích của LLM. Prompt của LLM chỉ nhận `signals`, và đoạn viết ra bị kiểm tra: con số nào không có trong `signals` thì bỏ câu đó (cùng cách với C-30). **AI không bao giờ tự hủy bài.** Chỉ GV đặt `teacher_decision`.

### 3.4 Guardrails liêm chính khi học

Phần lớn đã có: `requestsFinishedWork` (regex) → `refuseDoMyWork` → `socraticReply`. Phần thêm:
- Các route Writing: chế độ `outline` (chỉ gợi ý câu hỏi định hướng và khung ý, schema zod **không có** trường "bài mẫu") và `feedback` (chỉ chạy khi có bản nháp của HV ≥ 50 từ, trả về lỗi theo vị trí + gợi ý sửa, không trả bài viết lại hoàn chỉnh).
- Speaking: chỉ nhận xét sau khi HV đã nói. Không sinh sẵn "bài nói mẫu" cho đúng đề đang được giao.
- Kiểm tra đầu ra: nếu phản hồi `feedback` chứa đoạn văn dài hơn 2 câu mà không có trong nháp của HV thì cắt bớt và ghi event `guardrail_trim`.
- Eval: mở rộng bộ C-22 thêm 10 case làm hộ cho writing/speaking. Ngưỡng lọt: 0.

## 4. Lộ trình

| Pha | Mốc | Nội dung | Điều kiện ra |
|---|---|---|---|
| **Pha 1: MVP chạy thật** | M0–M4 (đang làm) + **M6** | M0–M4 theo [ROADMAP.md](ROADMAP.md). M6: §2.1 lớp (duyệt, hạn link, khóa) · §2.2 drip release theo `release_at` (chưa làm prerequisite) · §2.4 đảo câu, `lockdown=web` · §2.5 `exam_sessions` + `exam_events` + telemetry · §3.1 cột web · §3.3 các tín hiệu từ client/server (chưa làm STYLE/READ/VOICE) · trang hậu kiểm cho GV | Thi thử 30 HV, đủ event, không mất bài nộp. Audit không có HIGH. GV đọc được báo cáo rủi ro và ra quyết định |
| **Pha 2: 4 kỹ năng + phản tư sâu** | M5 (agent) + **M7** | Câu `gap_fill`/`reading`/`listening` (giới hạn lượt nghe)/`speaking` (ghi âm + STT + gợi ý chấm) · section có giới hạn thời gian · audio/video transcript với `start_ms` · pgvector hybrid · planner theo ngày + reflect chat · lỗi lặp lại · prerequisite drip · baseline văn phong + `STYLE_SHIFT`, `READ_ALOUD` · early warning + content insights · eval RAG (faithfulness, kiểu RAGAS: LLM-judge chấm từng câu khẳng định với chunk đã trích) | Faithfulness ≥ 0,9 trên bộ eval. Làm hộ lọt 0. Tỷ lệ hoàn thành Weekly Aim đo được theo tuần |
| **Pha 3: Lockdown cấp OS + scale** | **M8** | SEB + `lockdown=strict` (D4) · wrapper Android FLAG_SECURE · Tauri chỉ khi SEB không đáp ứng · `VOICE_MISMATCH` (service Python riêng, có consent) · mã hóa ghi âm tầng app · load test 1.000 HV thi đồng thời (k6: start + telemetry 10 giây + autosave + submit) · pooling Supavisor, index `exam_events(session_id, seq)`, nâng gói Supabase/Vercel (D6) · Upstash nếu cần | k6: p95 telemetry < 300 ms, 0 lỗi submit ở 1.000 HV. Chụp màn hình trên Windows/Android ra màu đen. DPIA và văn bản đồng ý đã được pháp lý duyệt |

**KPI theo dõi từ Pha 1:** % hoàn thành Weekly Aim, % nộp đúng hạn, thay đổi `skill_mastery` theo tuần, % câu tutor bị chuyển GV, tỷ lệ báo cáo High bị GV `cleared` (cảnh báo nhầm), p95 độ trễ tutor, số token mỗi HV mỗi tuần.

**Lộ trình thực thi và trạng thái:** [MASTER_PLAN.md](MASTER_PLAN.md) (Phase 0–4, M6–M8). Bảng trên là thiết kế gốc. Khi khác nhau, MASTER_PLAN được ưu tiên. Watermark hiển thị mã HV + IP + thời gian theo yêu cầu chủ dự án.
