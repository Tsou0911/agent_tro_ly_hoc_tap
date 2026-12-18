# LinguaCompanion — quy trình và luồng hoạt động

Tài liệu này mô tả **ai làm gì, theo thứ tự nào** (quy trình nghiệp vụ) và **hệ thống xử lý từng thao tác ra sao** (luồng kỹ thuật). Hướng dẫn thao tác trên giao diện nằm ở [USER_GUIDE.md](USER_GUIDE.md). Cách cài đặt và triển khai nằm ở [README](../README.md) và [DEPLOYMENT.md](DEPLOYMENT.md).

Ba nguyên tắc chi phối mọi luồng:

1. **Gia sư AI chỉ trả lời từ tài liệu giáo viên tải lên** và luôn ghi nguồn. Không có nguồn thì chuyển câu hỏi cho giáo viên.
2. **Điểm, tiến độ và mức thành thạo do code tính**, không do mô hình AI.
3. **Phân quyền kiểm tra ở hai lớp**: máy chủ (route handler) và cơ sở dữ liệu (RLS, RPC). Sinh viên không bao giờ nhận đáp án hay tiêu chí chấm.

---

## 1. Quy trình nghiệp vụ

### 1.1 Vòng học Plan → Do → Reflect

```mermaid
flowchart LR
  subgraph GV["Giáo viên"]
    G1["Tạo lớp<br/>(tên + ngôn ngữ)"] --> G2["Đặt mục tiêu (Aim)<br/>theo khoảng ngày"]
    G2 --> G3["Tải tài liệu<br/>PDF · DOCX · TXT · MD"]
    G3 --> G4["Soạn và công bố<br/>bài kiểm tra"]
    G4 --> G5["Mời sinh viên<br/>mã · link · QR"]
    G6["Trả lời hộp thư"]
    G7["Chấm bài tự luận"]
    G8["Theo dõi tiến độ"]
  end
  subgraph SV["Sinh viên"]
    S1["Tham gia lớp"] --> S2["PLAN<br/>Ghi mục tiêu tuần"]
    S2 --> S3["DO<br/>Hỏi gia sư · Luyện tập · Làm bài"]
    S3 --> S4["Xem tiến độ Aim<br/>và mức thành thạo"]
    S4 --> S5["REFLECT<br/>Nhật ký cuối tuần"]
    S5 -. "tuần mới" .-> S2
  end
  G5 --> S1
  S3 -- "câu hỏi thiếu nguồn" --> G6 -- "phản hồi" --> S3
  S3 -- "bài có tự luận" --> G7 -- "điểm cuối" --> S4
  S3 -- "hoạt động đã ghi nhận" --> G8
```

### 1.2 Lịch vận hành gợi ý cho một lớp

| Thời điểm | Giáo viên | Sinh viên |
|---|---|---|
| **Trước buổi đầu** | Tạo lớp, đặt Aim đầu tiên, tải 2–5 tài liệu có lớp chữ, soạn một bài kiểm tra ngắn. Thử hỏi gia sư bằng tài khoản sinh viên thử. | — |
| **Buổi đầu** | Chiếu mã QR hoặc gửi link mời. Kiểm tra danh sách thành viên. | Đăng ký tài khoản **Sinh viên**, tham gia lớp, ghi mục tiêu tuần. |
| **Trong tuần** | Mỗi ngày xem **Hộp thư** (huy hiệu số câu chờ). Chấm bài tự luận. Bổ sung tài liệu khi thấy nhiều câu bị chuyển vì thiếu nguồn. | Hỏi gia sư, luyện nghe/nói/viết, làm bài kiểm tra trước hạn. |
| **Cuối tuần** | Mở tab **Tiến độ** của lớp, nhắc sinh viên dưới 50%. | Viết nhật ký: điều làm tốt, điều còn khó, hành động tuần tới. |
| **Hết hạn Aim** | Đặt Aim mới cho giai đoạn tiếp theo. | Xem lại lịch sử nhật ký các tuần trước. |

### 1.3 Vòng đời các đối tượng chính

```mermaid
stateDiagram-v2
  direction LR
  state "Bài kiểm tra" as T {
    [*] --> BanNhap: Lưu (bỏ chọn công bố)
    [*] --> DaCongBo: Lưu + công bố ngay
    BanNhap --> DaCongBo: Công bố bài
  }
  state "Bài làm" as A {
    [*] --> DangLam: Bắt đầu / tiếp tục
    DangLam --> DaCham: Nộp, không có tự luận
    DangLam --> ChoCham: Nộp, có tự luận
    ChoCham --> DaCham: Giáo viên lưu điểm
    DaCham --> DaCham: Giáo viên sửa điểm
  }
  state "Câu hỏi chuyển giáo viên" as E {
    [*] --> ChoTraLoi: AI tự chuyển / SV bấm "Hỏi thêm giáo viên"
    ChoTraLoi --> DaTraLoi: Giáo viên gửi phản hồi
  }
```

| Đối tượng | Trạng thái trong DB | Ghi chú |
|---|---|---|
| Bài kiểm tra | `tests.is_published` false → true | Không có thao tác hủy công bố. Sinh viên chỉ thấy bài đã công bố. |
| Bài làm | `test_attempts.status` `submitted` → `graded` | Mỗi sinh viên **một** bài làm cho mỗi bài kiểm tra. Nộp lại bị chặn. |
| Câu hỏi chuyển giáo viên | `escalations.status` `open` → `answered` | Phản hồi một lần, kèm `answered_at`. |
| Buổi luyện | `practice_starts` (bắt đầu) → `practice_sessions` (hoàn thành) | Chỉ bản ghi hoàn thành mới tính tiến độ. |

---

## 2. Luồng hệ thống

### 2.1 Khung xử lý chung của mọi API

```mermaid
flowchart LR
  R["Request"] --> M["middleware.ts<br/>làm mới phiên"] --> S["session(role)<br/>đọc profiles.role"]
  S --> L{"Route gọi AI?"}
  L -- có --> RL["enforceRateLimit<br/>20 lượt / 60 giây / người"]
  L -- không --> Z
  RL --> Z["zod validate input"] --> G["requireGroup<br/>kiểm tra thành viên/chủ lớp"]
  G --> X["Logic: RPC hoặc truy vấn qua RLS;<br/>ghi bảng học tập bằng admin client"]
  X --> J["respond() → JSON có kiểu<br/>lỗi → thông báo tiếng Việt"]
```

- `src/middleware.ts` chặn `/teacher/**`, `/student/**`, `/join/**` và mọi `/api/**` trừ `/api/health`. Chưa đăng nhập → `/login?next=…`. Sai vai trò → về trang của vai trò đó.
- Hàm `session`, `requireGroup`, `respond` nằm trong `src/lib/api.ts`. RLS trong `supabase/schema.sql` là lớp bảo vệ thứ hai.
- Mọi lời gọi AI đi qua `src/lib/llm/client.ts`, gồm ba tầng model:

| Tầng | Model dùng (theo thứ tự thử) | Dùng cho |
|---|---|---|
| `FAST` | `LLM_MODEL_FAST` | Phân loại câu hỏi, phản hồi luyện tập, đóng vai hội thoại |
| `SMART` | `LLM_MODEL` → `LLM_MODEL_FAST` | Soạn câu trả lời có trích dẫn |
| `VISION` | `LLM_MODEL` | Đọc chữ trong ảnh đính kèm |

Mỗi biến có thể chứa nhiều model cách nhau bởi dấu phẩy. HTTP 429/503 → thử model kế tiếp. Lỗi mạng → thử lại một lần cùng model. JSON từ model được kiểm tra bằng zod, sai thì gọi lại một lần rồi trả lỗi thân thiện.

### 2.2 Đăng ký, đăng nhập, phân vai

1. `/register` gửi `full_name` và `role` (teacher | student) trong metadata. Trigger `learning_private.create_profile` tạo dòng `profiles`. Vai trò không đổi khi sửa metadata về sau.
2. Nếu bật xác nhận email, liên kết trong thư đi qua `/auth/callback` rồi chuyển hướng bằng `roleDestination` (`src/lib/auth-path.ts`).
3. Tham số `next` chỉ được chấp nhận khi trỏ vào khu vực đúng vai trò, hoặc là `/join/<mã>` với sinh viên. Mọi giá trị khác về `/teacher` hoặc `/student`.

### 2.3 Tham gia lớp bằng mã, link hoặc QR

```mermaid
sequenceDiagram
  actor GV as Giáo viên
  actor SV as Sinh viên
  participant W as Next.js
  participant DB as Supabase (RPC + RLS)
  GV->>W: POST /api/groups {name, language}
  W->>DB: insert groups (mã 6 ký tự viết hoa)
  GV-->>SV: link /join/MÃ hoặc ảnh QR
  SV->>W: mở /join/MÃ
  alt chưa đăng nhập
    W-->>SV: nút Đăng nhập / Đăng ký (giữ ?next=/join/MÃ)
  end
  W->>DB: rpc preview_group_invite(MÃ)
  DB-->>W: chỉ {name, language}
  SV->>W: bấm Tham gia lớp → POST /api/groups {join_code}
  W->>DB: rpc join_group(MÃ)
  DB-->>W: group_id (đã là thành viên thì không tạo trùng)
```

Mã được chuẩn hóa ở cả app và SQL: bỏ khoảng trắng, 6 ký tự → viết hoa, 8 ký tự (lớp tạo bởi seed) → viết thường. Tài khoản giáo viên mở link mời chỉ thấy thông báo lời mời dành cho sinh viên và không tham gia được.

### 2.4 Tải tài liệu và lập chỉ mục

```mermaid
flowchart LR
  U["Giáo viên chọn tệp<br/>≤ 4 MiB"] --> P["POST /api/materials/upload<br/>session('teacher')"]
  P --> X["rag/parser.ts<br/>trích chữ PDF · DOCX · TXT · MD"]
  X --> C["Chia đoạn theo câu"]
  C --> ST["Storage riêng tư<br/>materials/&lt;group_id&gt;/…"]
  ST --> RPC["rpc save_material<br/>tài liệu + các đoạn trong 1 giao dịch"]
  RPC -- lỗi --> RM["Xóa tệp vừa tải"]
  RPC -- ok --> IDX["material_chunks<br/>có cột tsvector tìm kiếm"]
```

PDF chỉ chứa ảnh (scan) không có chữ để trích, nên gia sư không dùng được. Xóa tài liệu (`DELETE`) xóa cả tệp Storage và các đoạn.

### 2.5 Gia sư AI — luồng quyết định

`POST /api/chat` → `src/lib/ai/tutor/orchestrator.ts`:

```mermaid
flowchart TD
  Q["Câu hỏi (+ ảnh tùy chọn)"] --> D1{"Regex 'làm hộ'?"}
  D1 -- có --> REF["refused<br/>từ chối + gợi ý từng bước"]
  D1 -- không --> IMG{"Có ảnh?"}
  IMG -- có --> V["VISION đọc chữ trong ảnh"]
  V -- "không có model ảnh / hết lượt<br/>422 OCR_REQUIRED" --> OCR["Trình duyệt chạy Tesseract<br/>gửi lại ocr_text"]
  OCR --> D2
  V --> D2{"Regex 'làm hộ'<br/>trên câu hỏi + chữ trong ảnh?"}
  IMG -- không --> D2
  D2 -- có --> REF
  D2 -- không --> CL["classify (FAST, zod)<br/>in_materials · in_scope_no_source ·<br/>out_of_scope · do_my_work · practice_request"]
  CL -- do_my_work --> REF
  CL -- out_of_scope --> OFF["offtopic<br/>từ chối lịch sự"]
  CL -- practice_request --> PR["Tìm đoạn → trả lời nếu có nguồn,<br/>không thì hướng sang Phòng luyện tập"]
  CL -- còn lại --> RET["retrieve: xếp hạng BM25 + cụm từ<br/>tối đa 5 đoạn của lớp"]
  RET -- "0 đoạn" --> ESC["escalated<br/>tạo escalations (open)"]
  RET --> ANS["SMART soạn câu trả lời"]
  ANS --> VER{"verifier: trích dẫn<br/>khớp đúng tệp + đoạn?"}
  VER -- không --> ESC
  VER -- có --> OK["answer + [Nguồn: tệp - Đoạn n]"]
```

Sau mọi kết quả, route ghi một dòng `activity_events` loại `doc_question` (kèm `response_type`, số trích dẫn, mã escalation nếu có) bằng admin client.

### 2.6 Hộp thư giải đáp

| Nguồn | Cách tạo | Nội dung giáo viên thấy |
|---|---|---|
| Tự động | Orchestrator gọi `escalateToTeacher` khi thiếu nguồn | Câu hỏi + lý do AI chuyển |
| Thủ công | Sinh viên bấm **Hỏi thêm giáo viên** dưới một câu trả lời (`POST /api/escalations`) | Câu hỏi + câu trả lời AI đã đưa |

Giáo viên trả lời bằng `PATCH /api/escalations` (chỉ chủ lớp). Thanh điều hướng giáo viên hiển thị số câu `open`.

### 2.7 Bài kiểm tra

```mermaid
sequenceDiagram
  actor GV as Giáo viên
  actor SV as Sinh viên
  participant API as /api/tests
  participant DB as RPC SQL
  GV->>API: POST đề (mcq · short_answer · essay)
  API->>DB: create_test_with_questions
  GV->>API: PATCH {is_published: true}
  SV->>API: POST {action: begin}
  API->>DB: begin_test → hạn = min(due_date, lần mở đầu + time_limit)
  API->>DB: list_test_questions → KHÔNG có correct_answer, rubric
  SV->>API: PUT {answers}
  API->>DB: submit_test → chấm khách quan, ghi activity test_completed
  alt có câu tự luận
    DB-->>SV: điểm tạm, trạng thái Chờ chấm
    GV->>API: PATCH {id, teacher_score 0–100}
    API->>DB: grade_attempt → graded
  else chỉ câu khách quan
    DB-->>SV: graded ngay
  end
```

Quy tắc chấm (trong SQL, có bản TypeScript đối chiếu ở `src/lib/tests/grading.ts`):

- **Trắc nghiệm**: khớp chính xác chuỗi lựa chọn.
- **Trả lời ngắn**: không phân biệt hoa thường, bỏ khoảng trắng hai đầu.
- **Điểm tạm** = điểm khách quan đạt được ÷ tổng điểm mọi câu × 100, làm tròn 2 chữ số. Điểm giáo viên nhập (nếu có) thay thế điểm tạm.
- Tải lại trang không đặt lại đồng hồ. Nộp sau hạn hoặc nộp lần hai bị từ chối.

### 2.8 Luyện tập

| Chế độ | Giao diện | Máy chủ |
|---|---|---|
| **Nghe** | Đọc to đoạn trích tài liệu bằng giọng đọc của trình duyệt. Sinh viên ghi lại ý chính. | `complete` → phản hồi (FAST) |
| **Nói nhập vai** | **Bắt đầu hội thoại** → nói qua micro hoặc gõ → AI đáp 1–2 câu. | `begin` → `begin_practice`; mỗi lượt `roleplay` (FAST); cuối cùng `complete` |
| **Viết** | Viết theo đề, nộp để nhận nhận xét. | `complete` → phản hồi (FAST) |

Khi `complete`:

1. Chặn yêu cầu "làm hộ" bằng regex → trả gợi ý, không ghi nhận.
2. Gọi model lấy nhận xét, rồi ghi `practice_sessions` bằng admin client. `id` là UUID do trình duyệt sinh, nên gửi lại cùng buổi trả về kết quả cũ thay vì ghi trùng.
3. Trigger `log_practice_completion` ghi `activity_events` (`listening_done` · `speaking_done` · `writing_done`).
4. Cập nhật `skill_mastery` bằng `src/lib/progress/mastery.ts`: khởi điểm 0,25; mỗi lần hoàn thành tăng theo bước 0,06–0,14 tùy thời lượng, giới hạn 0,05–0,98.

Giọng nói dùng Web Speech API. Trình duyệt thiếu nhận diện giọng nói → ô nhập chữ thay thế. **Phút nói chỉ được tính khi micro nhận được lời thoại.**

### 2.9 Mục tiêu (Aim) và tiến độ

```mermaid
flowchart LR
  E["activity_events<br/>test_attempts · practice_sessions"] --> F["Lọc theo khoảng ngày Aim<br/>(giờ Việt Nam, gồm 2 đầu mút)"]
  F --> C1["Bài kiểm tra đạt<br/>đã chấm, điểm ≥ ngưỡng"]
  F --> C2["Số bài nghe"]
  F --> C3["Số bài viết"]
  F --> C4["Phút nói"]
  C1 & C2 & C3 & C4 --> P["Mỗi chỉ tiêu > 0:<br/>min(thực tế ÷ chỉ tiêu, 100%)"]
  P --> AVG["Tiến độ = trung bình cộng"]
```

Tính trong SQL (`calculate_aim_progress`, `group_aim_progress`) và có bản thuần TypeScript được kiểm thử ở `src/lib/progress/aims.ts`.

Ví dụ: chỉ tiêu 1 bài kiểm tra ≥ 70 và 2 bài nghe. Sinh viên có 1 bài 80 điểm đã chấm và 1 bài nghe → (100% + 50%) ÷ 2 = **75%**. Bài tự luận chưa chấm và bài dưới ngưỡng không được tính.

### 2.10 Nhật ký tuần

`PUT /api/aims` lưu `weekly_reflections` theo khóa (lớp, sinh viên, thứ Hai đầu tuần theo giờ Việt Nam). Lưu lần hai cập nhật cùng bản ghi. Nhật ký chỉ sinh viên đó đọc được.

---

## 3. Bản đồ thao tác → API → dữ liệu

| Thao tác | Vai trò | API | Bảng / RPC | Sự kiện ghi nhận |
|---|---|---|---|---|
| Tạo lớp | GV | `POST /api/groups` | `groups` | — |
| Tham gia lớp | SV | `POST /api/groups` `{join_code}` | `join_group` → `memberships` | — |
| Xóa thành viên | GV | `DELETE /api/groups` | `memberships` | — |
| Đặt Aim | GV | `POST /api/aims` | `aims` | — |
| Xem tiến độ | GV, SV | `GET /api/aims?group_id=` | `group_aim_progress` | — |
| Lưu nhật ký tuần | SV | `PUT /api/aims` | `weekly_reflections` | — |
| Tải / xóa tài liệu | GV | `POST` / `DELETE /api/materials/upload` | Storage + `save_material` | — |
| Hỏi gia sư | SV | `POST /api/chat` | `material_chunks`, `escalations` | `doc_question` |
| Gửi câu hỏi cho GV | SV | `POST /api/escalations` | `escalations` | — |
| Trả lời câu hỏi | GV | `PATCH /api/escalations` | `escalations` | — |
| Soạn đề | GV | `POST /api/tests` | `create_test_with_questions` | — |
| Công bố / chấm | GV | `PATCH /api/tests` | `tests`, `grade_attempt` | — |
| Bắt đầu / nộp bài | SV | `POST` / `PUT /api/tests` | `begin_test`, `submit_test` | `test_completed` |
| Luyện tập | SV | `POST /api/practice` | `begin_practice`, `practice_sessions`, `skill_mastery` | `*_done` |
| Kiểm tra máy chủ | Khách | `GET /api/health` | — | — |

---

## 4. Giới hạn và xử lý lỗi

| Tình huống | Hành vi |
|---|---|
| Quá 20 yêu cầu AI / phút / người | HTTP 429 kèm thông báo chờ. Bộ đếm nằm trong bộ nhớ từng instance máy chủ. |
| Tất cả model bận hoặc chưa cấu hình | HTTP 503, thông báo tiếng Việt. Bài kiểm tra và tiến độ vẫn hoạt động vì không cần AI. |
| Ảnh không đọc được bằng model | Tự chuyển sang OCR Tesseract trong trình duyệt (tải dữ liệu ngôn ngữ ở lần đầu). |
| Tệp vượt 4 MiB | HTTP 413 "Tài liệu vượt quá 4 MiB." |
| Gửi lại cùng một buổi luyện | Trả kết quả đã lưu, không tạo bản ghi mới. |
| Sai vai trò hoặc ngoài lớp | 401/403 từ route, RLS trả rỗng nếu truy vấn trực tiếp. |

## 5. Khi sửa hoặc mở rộng

- Thêm bảng hoặc quyền: sửa `supabase/schema.sql` (nguồn sự thật) và thêm migration trong `supabase/migrations/`.
- Thêm route: theo khung ở mục 2.1, rate-limit nếu gọi AI, ghi hoạt động học vào `activity_events`.
- Thêm chuỗi giao diện: chỉ qua `src/lib/i18n/vi.ts`.
- Kiểm tra trước khi hoàn tất: `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd test`. Kiểm thử gia sư với model thật: xem [DEPLOYMENT.md](DEPLOYMENT.md).
