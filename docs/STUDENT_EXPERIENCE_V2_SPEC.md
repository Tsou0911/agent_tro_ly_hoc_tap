# STUDENT EXPERIENCE V2 — Thiết kế dữ liệu liên kết & Trải nghiệm học viên

> **Trạng thái:** Bản thiết kế đề xuất (chờ chủ dự án duyệt trước khi đưa task vào `docs/MASTER_PLAN.md`).
> **28/12/2026:** chủ dự án bỏ tầng dữ liệu liên kết (S2-01, S2-02: mục 1). Các bảng và `student_class_overview` đã gỡ khỏi schema (migration 202612280301).
> **Mục tiêu:** Nâng cấp trải nghiệm role **Học viên** theo 4 trụ cột:
> 1. **Dashboard lấy lớp học làm trung tâm:** Vào `/student` thấy ngay các lớp đã tham gia cùng cảnh báo *Sắp hết hạn · Chưa nộp · Bài tập mới*.
> 2. **Xem tài liệu PDF trực tiếp + Bôi vàng & Ghi chú:** Không mở tab ngoài; đồng bộ vết bôi & ghi chú lên Postgres thay vì chỉ `localStorage`.
> 3. **Bôi vàng → Hỏi AI ngay tại chỗ & ghim log giải thích bên cạnh:** Hợp nhất Chatbot (Tutor) và Bạn đồng hành (Mewmew) thành 1 Trợ giảng duy nhất đi theo ngữ cảnh, không phải chuyển tab.
> 4. **Tầng dữ liệu liên kết (Connected Data) trong Postgres:** Nối *Tài liệu (chunk/trang) ↔ Vết bôi/Ghi chú ↔ Khái niệm (concept) ↔ Mẹo giáo viên ↔ Lịch sử AI ↔ Điểm yếu bài thi* để truy xuất chính xác và tiết kiệm tối đa token AI.

---

## 0. Ràng buộc kiến trúc bắt buộc (khớp `AGENTS.md`)

- **D2 (Không thêm DB ngoài):** Toàn bộ tìm kiếm ngữ nghĩa (`pgvector`), toàn văn (`fts`) và liên kết đồ thị nhẹ nằm trong **Supabase Postgres**. Không dùng Neo4j hay Qdrant.
- **D6 (Gói miễn phí giai đoạn đầu):** Giới hạn 500 MB database, 1 GB Storage. Mọi bảng mới phải có giới hạn kích thước bản ghi, số lượng tối đa theo học viên/tài liệu và chính sách dọn dẹp rõ ràng.
- **Luật 2 (Ghi qua server):** Học viên không ghi trực tiếp vào bảng nghiệp vụ từ trình duyệt; mọi thao tác ghi đi qua Route Handler có kiểm tra `session()` → `zod` → `requireGroup()` → `active_test_lock`.
- **Luật 7 & 14 (Nguồn & quyền thấy tài liệu):** AI chỉ trả lời từ tài liệu đã mở (`material_visible`) và mẹo giáo viên (`lesson_hints`) lấy trong lượt hiện tại; dữ liệu cá nhân (ghi chú, vết bôi, điểm yếu) phải gắn nhãn **"Dữ liệu của bạn"**.
- **Luật 11 (Đồng bộ schema):** Mọi thay đổi DB gồm 1 migration idempotent trong `supabase/migrations/` + cập nhật tương ứng vào `supabase/schema.sql`, qua `tests/migrations.test.ts`.
- **Luật 12 (Khóa cứng khi thi):** Khi `active_test_lock()` là `true`, mọi API đọc/ghi annotation, mở trợ giảng và truy xuất ngữ cảnh trả **423 Locked**.

---

## 1. Kiến trúc Lưu trữ & Liên kết Dữ liệu (Connected Data Layer)

### 1.1 Sơ đồ liên kết thực thể (ERD)

```mermaid
erDiagram
    groups ||--o{ materials : has
    materials ||--o{ material_chunks : splits_into
    materials ||--o{ practice_sets : has
    materials ||--o{ lesson_hints : has
    materials ||--o{ student_annotations : annotated_by
    material_chunks ||--o{ student_annotations : anchors_to
    student_annotations ||--o{ mewmew_messages : "context_key = ann:<id>"

    groups ||--o{ knowledge_concepts : defines
    knowledge_concepts ||--o{ concept_links : connects
    material_chunks ||--o{ concept_links : "target_kind=chunk"
    lesson_hints ||--o{ concept_links : "target_kind=hint"
    test_questions ||--o{ concept_links : "target_kind=question"
    student_annotations ||--o{ concept_links : "target_kind=annotation"

    groups ||--o{ student_memory : tracks
```

### 1.2 Cấu trúc bảng mới đề xuất

#### A. `public.student_annotations` — Vết bôi vàng, ghi chú & neo log giải thích AI
Thay thế việc chỉ lưu `localStorage` ở M9-03 (vẫn có thể giữ `localStorage` làm cache tạm khi mất mạng hoặc migrate 1 lần lên DB).

```sql
create table if not exists public.student_annotations (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  material_id uuid not null,
  chunk_index integer,
  page integer check (page is null or page > 0),

  -- Neo vị trí độc lập độ phân giải:
  -- anchor_kind = 'text': { "part": 0, "start": 120, "end": 165 }
  -- anchor_kind = 'pdf' : { "page": 3, "rects": [[x,y,w,h]], "prefix": "...", "suffix": "..." }
  anchor_kind text not null check (anchor_kind in ('text', 'pdf')),
  anchor jsonb not null check (jsonb_typeof(anchor) = 'object'),

  quote text not null check (char_length(btrim(quote)) between 1 and 500),
  color text not null default 'yellow' check (color in ('yellow', 'green', 'blue', 'pink')),
  note text not null default '' check (char_length(note) <= 2000),

  -- Liên kết 1-1 tới luồng hỏi đáp trong mewmew_messages (context_key = 'ann:' || id)
  -- và bản tóm tắt giải thích gần nhất để mở lại bằng 0 token (kể cả sau khi mewmew_messages hết hạn 30 ngày)
  last_ai_summary text check (last_ai_summary is null or char_length(last_ai_summary) <= 2000),
  last_ai_citations jsonb not null default '[]' check (jsonb_typeof(last_ai_citations) = 'array'),
  ai_asked_count integer not null default 0 check (ai_asked_count >= 0),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint student_annotations_material_fkey foreign key (material_id, group_id)
    references public.materials(id, group_id) on delete cascade,
  constraint student_annotations_chunk_fkey foreign key (material_id, chunk_index)
    references public.material_chunks(material_id, chunk_index) on delete set null (chunk_index)
);

create index if not exists student_annotations_student_mat_idx
  on public.student_annotations (student_id, material_id, created_at desc);

create index if not exists student_annotations_heatmap_idx
  on public.student_annotations (group_id, material_id, chunk_index);
```

- **Chống phình DB (D6):** Route `POST /api/annotations` giới hạn tối đa **100 annotations / học viên / tài liệu** (~400–600 byte/dòng → 1 lớp 30 HV × 20 tài liệu vẫn chỉ vài MB).
- **RLS:**
  - `SELECT`: `student_id = auth.uid() AND public.is_group_student(group_id) AND public.material_visible(material_id) AND NOT public.active_test_lock()`.
  - `INSERT / UPDATE / DELETE`: không cấp trực tiếp cho `authenticated`; chỉ ghi qua Route Handler với kiểm tra auth + membership + `material_visible` + `active_test_lock` (Luật 2 & 12).

#### B. `public.knowledge_concepts` & `public.concept_links` — Đồ thị liên kết nhẹ trong Postgres
Giúp kết nối chéo tài liệu, từ khóa, mẹo giáo viên, câu sai bài thi và vết bôi của học viên mà không cần thêm hệ cơ sở dữ liệu đồ thị.

```sql
create table if not exists public.knowledge_concepts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  slug text not null check (char_length(btrim(slug)) between 1 and 120),
  label text not null check (char_length(btrim(label)) between 1 and 160),
  kind text not null default 'topic' check (kind in ('vocab', 'grammar', 'skill', 'topic')),
  short_explain text check (short_explain is null or char_length(short_explain) <= 600),
  created_at timestamptz not null default now(),
  unique (group_id, slug)
);

create table if not exists public.concept_links (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  concept_id uuid not null references public.knowledge_concepts(id) on delete cascade,
  target_kind text not null check (target_kind in ('chunk', 'hint', 'question', 'annotation')),
  target_id uuid not null,
  source text not null default 'auto' check (source in ('teacher', 'practice_set', 'auto', 'student')),
  weight real not null default 1.0 check (weight > 0 and weight <= 5.0),
  created_at timestamptz not null default now(),
  unique (concept_id, target_kind, target_id)
);

create index if not exists concept_links_target_idx
  on public.concept_links (group_id, target_kind, target_id);

create index if not exists concept_links_concept_idx
  on public.concept_links (group_id, concept_id, target_kind);
```

- **Quy tắc cách ly & bảo mật (Cực kỳ quan trọng):**
  - Mọi truy vấn đọc `concept_links` cho học viên **bắt buộc lọc lại quyền hiển thị trên bảng đích**:
    - `target_kind = 'chunk'` → chỉ lấy khi `material_visible(material_id) = true`.
    - `target_kind = 'hint'` → áp dụng đúng RLS hiện có của `lesson_hints` (ẩn mẹo câu hỏi cho tới khi bài hết hạn và đã chấm).
    - `target_kind = 'question'` → chỉ lấy câu của bài đã hết hạn và đã chấm (`my_test_review`), **tuyệt đối không lộ `question_keys`** (Luật 3).
    - `target_kind = 'annotation'` → chỉ lấy dòng có `student_id = auth.uid()`.
- **Cơ chế tự động sinh liên kết (0 token — chạy bằng code thuần):**
  1. Khi giáo viên duyệt `practice_sets` (`kind = 'keywords'`, `status = 'published'`): code tự `upsert` từng từ khóa vào `knowledge_concepts` (`short_explain` lấy từ nghĩa đã duyệt) và chèn `concept_links` tới `material_chunks.id` tương ứng (`source = 'practice_set'`).
  2. Khi giáo viên tạo/sửa `lesson_hints`: code so khớp `label`/`slug` của `knowledge_concepts` trong lớp (chuẩn hóa chữ thường, hỗ trợ CJK không dấu cách như M7-09) để tạo cạnh `concept → hint` (`source = 'auto'`).
  3. Khi học viên lưu `student_annotations`: code khớp `quote` với `knowledge_concepts` của lớp để nối `concept → annotation` (`source = 'student'`).

---

### 1.3 Quy trình Truy xuất 3 tầng (Connected Retrieval Pipeline)

Khi học viên bấm **"Hỏi trợ giảng"** ngay trên một vết bôi vàng (`annotation_id`):

```mermaid
flowchart TD
    A["HV bấm Hỏi AI trên vết bôi vàng"] --> B{"Đang thi?\nactive_test_lock"}
    B -- Có --> Z["Trả 423 Locked"]
    B -- Không --> C["Tầng 0 (0 token, <50ms)"]
    C --> C1["1. Có log cũ trong mewmew_messages / last_ai_summary?"]
    C --> C2["2. Có lesson_hints gắn tài liệu hoặc concept cùng chunk?"]
    C --> C3["3. Có giải nghĩa từ khóa đã duyệt trong practice_sets?"]
    C1 & C2 & C3 --> D["Hiện ngay trong khung Trợ giảng bên cạnh"]
    D --> E{"HV bấm Hỏi sâu\nhoặc gõ câu hỏi mới?"}
    E -- Không --> F["Kết thúc (0 token tiêu thụ)"]
    E -- Có --> G["Tầng 1: Hybrid RAG + 1-Hop Graph"]
    G --> G1["Lấy chunk đang bôi ± 1 chunk kế bên"]
    G --> G2["1-hop qua concept_links: tối đa 2 chunk liên quan ở tài liệu ĐÃ MỞ"]
    G --> G3["Nếu thiếu nguồn: fallback match_chunks (FTS + pgvector RRF)"]
    G1 & G2 & G3 --> H["Tầng 2: Personal Context (nhãn 'Dữ liệu của bạn')"]
    H --> H1["Đính kèm quote + note + student_memory.weak_points"]
    H1 --> I["Gọi LLM (src/lib/llm/client.ts) + kiểm nguồn + chặn lộ đáp án"]
    I --> J["Lưu mewmew_messages (context_key='ann:<id>') + cập nhật last_ai_summary"]
```

- **Tại sao mô hình 3 tầng này phù hợp với `lang-companion`?**
  - **Tiết kiệm quota AI miễn phí (D6):** 60–70% thao tác tra lại vết bôi cũ hoặc xem từ khóa/mẹo giáo viên tốn **0 token**.
  - **Trả lời sâu & có tính hệ thống:** Nhờ 1-hop `concept_links`, AI biết đoạn đang bôi liên quan đến bài học cũ nào trong cùng lớp và trích dẫn rõ `[Tên tài liệu, trang/đoạn]`.
  - **Tín hiệu ngược cho giáo viên (mở rộng M8-12):** RPC tổng hợp số lượng `student_annotations` theo `(material_id, chunk_index)` (chỉ hiện khi lớp ≥ 5 HV, ẩn danh) giúp giáo viên biết đoạn nào trong tài liệu khiến học viên bôi vàng và hỏi nhiều nhất.

---

### 1.4 RPC tổng hợp cho Dashboard học viên (`public.student_class_overview`)

Để màn hình `/student` hiển thị ngay toàn bộ lớp đã tham gia + cảnh báo mà không bị N+1 query, tạo 1 hàm `security invoker` (chạy dưới RLS của chính học viên):

- **Đầu ra mỗi dòng (1 lớp `active` của học viên):**
  - `group_id`, `name`, `language`, `teacher_name`
  - `due_soon_count`: số bài kiểm tra `published` chưa nộp có `due_at` trong vòng 48 giờ tới + số `aims` sắp hết hạn chưa đạt.
  - `missing_count`: số bài kiểm tra đã quá hạn nhưng chưa nộp (hoặc chưa bắt đầu).
  - `new_tests_count`: số bài kiểm tra mới công bố trong 7 ngày gần nhất mà học viên chưa mở/chưa nộp.
  - `new_materials_count`: số tài liệu đã mở (`material_visible = true`) trong 7 ngày gần nhất mà chưa có trong `material_completions`.
  - `next_deadline_at`, `next_deadline_title`, `next_deadline_kind` (`'test' | 'aim'`).
  - `unread_escalations_count`: số câu hỏi chuyển giáo viên đã được trả lời gần đây.
- **Nguyên tắc Luật 6:** Toàn bộ số đếm và trạng thái cảnh báo tính 100% bằng SQL/code thuần, không gọi LLM.

---

## 2. Thiết kế Trải nghiệm & Giao diện Học viên (Frontend Spec)

### 2.1 Dashboard `/student` — Danh sách lớp học làm màn hình đầu tiên
- **Thanh trên cùng (Cần chú ý ngay):** Chỉ hiện khi có ít nhất 1 mục gấp (`due_soon_count > 0` hoặc `missing_count > 0`), liệt kê tối đa 3 việc gấp nhất kèm nút bấm đi thẳng tới bài làm.
- **Lưới thẻ "Lớp học của tôi":**
  - Sắp xếp tự động: Lớp có cảnh báo **Chưa nộp / Sắp hết hạn** lên trước → Lớp có **Bài mới** → Các lớp còn lại.
  - Mỗi thẻ hiển thị: Tên lớp · Ngôn ngữ · Hạn gần nhất · Các badge màu rõ ràng:
    - Đỏ (`data-tone="danger"`): *Sắp hết hạn* / *Chưa nộp*
    - Vàng (`data-tone="warn"`): *Bài tập mới* / *Tài liệu mới*
    - Xanh (`data-tone="ok"`): *Đã hoàn thành tuần này*
  - Nút **"+ Tham gia lớp"** mở hộp thoại nhập mã/link gọn gàng ở góc trên phải.
- **Vào chi tiết 1 lớp (`/student/classes/[id]` hoặc giữ `?group=` nhưng dùng thanh điều hướng con trong lớp):**
  - 4 tab gọn trong không gian lớp: **Tổng quan & Kế hoạch** · **Tài liệu** · **Luyện tập** · **Bài kiểm tra**.
  - Không còn phải chọn lại `GroupTabs` mỗi lần chuyển mục.

### 2.2 Trình xem Tài liệu tích hợp PDF + Bôi vàng & Ghi chú (`/student/materials/[id]`)
- **2 chế độ xem chuyển đổi tức thì trên cùng 1 trang:**
  1. **Chế độ PDF gốc** (cho file `.pdf`): Render bằng `pdfjs-dist` kèm text layer chọn chữ được (hoặc nút mở/tải khi là PDF scan ảnh không có text layer). Giữ nguyên hình ảnh, bảng biểu, bố cục giáo viên soạn.
  2. **Chế độ Đọc tập trung (Text):** Dùng văn bản trích xuất theo đoạn (tận dụng lõi M9-03 từ `reading.tsx`), tối ưu tuyệt đối cho màn hình điện thoại `360px/390px`.
- **Tương tác Bôi vàng → Hỏi AI ngay tại chỗ:**
  - Khi học viên quét chọn văn bản → hiện **Floating Toolbar** ngay trên vùng chọn:
    - Chọn màu bôi (Vàng / Xanh lá / Xanh dương / Hồng)
    - Nút **Ghi chú** (mở ô ghi nhanh)
    - Nút **Hỏi Trợ giảng** (mở khung Trợ giảng bên cạnh, neo sẵn đoạn vừa bôi + tự chạy Tầng 0)
  - Mỗi vết bôi đã hỏi AI có biểu tượng 💬 nhỏ. Bấm vào vết bôi → khung bên cạnh cuộn/mở đúng log giải thích của vết bôi đó (**0 token**).
  - Gắn luôn nút **"Đã học xong"** và nút **"Luyện câu hỏi từ tài liệu này"** (nếu GV đã công bố `practice_sets`) ngay trên thanh tiêu đề tài liệu.

### 2.3 Hợp nhất Trợ giảng (Unified Mewmew Drawer) — Không cần chuyển tab
- **1 nhân vật duy nhất: Mewmew** xuất hiện dưới dạng nút cố định ở góc phải dưới (desktop mở thành cột phải chia đôi màn hình; mobile 360px mở dạng bottom sheet).
- **Tự nhận ngữ cảnh trang hiện tại:**
  - Đang chọn 1 vết bôi vàng → `context.kind = 'annotation'` (hiển thị trích đoạn, mẹo GV, từ khóa và luồng chat riêng của vết bôi đó).
  - Đang luyện tập 4 kỹ năng → `context.kind = 'practice'`.
  - Đang xem lại bài kiểm tra → `context.kind = 'review'`.
  - Đang ở Tổng quan lớp / bấm "Hỏi chung về lớp" → chế độ **Hỏi toàn bộ tài liệu lớp** (dùng pipeline Tutor `orchestrator` + nút **"Gửi câu hỏi cho giáo viên"** tạo `escalations` ngay trong khung chat).
- **Trạng thái khóa thi:** Khi `active_test_lock` bật, nút Trợ giảng ẩn hoặc hiển thị trạng thái khóa; mọi API trả 423.
- **Định tuyến `/student/tutor` cũ:** Giữ làm trang "Lịch sử hỏi đáp & Câu hỏi đã gửi giáo viên" (truy cập từ trong lớp hoặc trong Drawer), không cần chiếm 1 tab riêng nặng nề ở thanh điều hướng chính.

---

## 3. Lộ trình chia Task cho Agent (gợi ý đưa vào `MASTER_PLAN.md`)

Mỗi task độc lập, diff nhỏ, qua đủ 4 cổng (`typecheck`, `lint`, `test`, `build`) trước khi sang task tiếp theo:

| ID | Chủ trì | Trạng thái | Phạm vi chính | Tiêu chí xong (Definition of Done) |
|---|---|---|---|---|
| **S2-01** | Claude (DB/SQL) | `[ ]` Chờ Claude | Migration + `schema.sql`: bảng `student_annotations`, `knowledge_concepts`, `concept_links`; RPC `student_class_overview`; RLS + test SQL/PGlite | `tests/migrations.test.ts` + SQL RLS test (học viên không đọc được annotation của người khác, tài liệu chưa mở, hay khi đang thi) |
| **S2-02** | Claude (API/RAG) | `[ ]` Chờ Claude | `/api/annotations` (CRUD + cap 100 + auto-link concept 0 token + 423 lock); hook tự tạo concept khi publish `practice_sets`; mở rộng `/api/mewmew` hỗ trợ `kind: 'annotation'` + Truy xuất 3 tầng + cập nhật `last_ai_summary` | Unit test cho Tầng 0 (0 token), 1-hop graph lọc `material_visible`, `tests/exam-lock.test.ts` xanh |
| **S2-03** | Antigravity (UI) | `[x]` Đã xong UI | Thiết kế lại `/student` Dashboard danh sách lớp + badge *Quá hạn / Sắp hết hạn 48h / Chưa nộp / Bài mới* + modal Tham gia lớp (`student-dashboard.tsx`); cập nhật `vi-dict.ts` + 5 ngôn ngữ | Responsive 360px/390px/desktop, 0 chuỗi hardcode (`tests/i18n-literals.test.ts`), unit test `student-dashboard.test.ts` |
| **S2-04** | Antigravity (UI) | `[x]` Đã xong UI | Trang `/student/materials` tích hợp xem PDF trực tiếp + chế độ Đọc & Bôi vàng + chế độ Song song (`material-workspace.tsx`); Floating Toolbar tại vị trí bôi vàng (`Hỏi AI ngay`) + ghim log giải thích 0 token (`highlight-ai.ts`, `reading.tsx`) | Bôi vàng + hỏi AI ngay tại chỗ + bấm vết bôi có icon 💬 mở lại log 0 token; khi Claude xong S2-02 chỉ cần nối adapter lưu lên `/api/annotations` |
| **S2-05** | Antigravity (UI + QA) | `[~]` Xong UI, chờ QA trình duyệt khi bật Docker | Khung `Mewmew` 2-trong-1 (*Theo bài đang học* + *Tra cứu lớp & Hỏi GV*) + `AssistantDrawer` nổi ở mọi trang học của học viên, tự ẩn/khóa khi thi (423) | Ảnh/log QA lưu trong `docs/checkpoints/evidence/S2/` sau khi bật Supabase local |

---

## 4. Điểm mở cần chủ dự án xác nhận trước khi triển khai

1. **PDF Viewer trên gói miễn phí:** Dùng `pdfjs-dist` chạy phía client (miễn phí, không tốn tài nguyên server Vercel Hobby) kèm fallback sang Chế độ Đọc trên mobile/PDF scan — bạn đồng ý hướng này chứ?
2. **Giữ hay đổi cấu trúc URL lớp học:** Chọn `/student` (danh sách lớp) → bấm lớp vào `/student/classes/[id]` (tab con bên trong), hay giữ các URL cũ `/student/materials?group=...` và chỉ làm mới `/student` + thanh chuyển tab?
3. **Di chuyển dữ liệu bôi vàng cũ (M9-03):** Có cần tự động đẩy các vết bôi đang nằm trong `localStorage` của học viên lên `student_annotations` khi mở bài lần đầu không? (Đề xuất: **Có**, chạy 1 lần ngầm rồi đánh dấu đã đồng bộ).


---

## 5. Kho ôn luyện kiểu Study4 & lưu trữ file (chủ dự án chốt hướng 22/12/2026: D11–D13)

### 5.1 Hai kho, hai cách lưu
- **Lớp học:** file gốc nằm trên Cloudflare R2. Server kiểm tra thành viên lớp, `material_visible` và `active_test_lock`, rồi mới cấp link tạm. Văn bản chia đoạn vẫn ở Postgres để tìm kiếm và cho trợ giảng.
- **Ôn luyện:** file tải lên được chuyển thành văn bản, câu hỏi có cấu trúc và ảnh WebP. Người đăng xem lại bản chuyển đổi trước khi lưu.

### 5.2 Trang ôn luyện (S2-07)
- Nền trắng, chữ đen, ít khung viền. Chỉ học cách bố trí của Study4: không sao chép đề, nội dung, logo hay hình ảnh của họ.
- Máy tính: bài đọc bên trái, câu hỏi bên phải, mỗi bên cuộn riêng. Điện thoại: chuyển qua lại giữa Bài đọc và Câu hỏi.
- Thanh trên có đồng hồ và nút nộp. Bảng số câu cho biết câu đã làm, chưa làm và câu đánh dấu xem lại.
- Bôi vàng và ghi chú dùng lại `src/lib/progress/highlights.ts`.

### 5.3 Dịch nghĩa (S2-08)
- Chọn từ hoặc câu ngắn rồi bấm **Dịch nghĩa**. Tra theo thứ tự: từ vựng đã duyệt (0 token) → bản dịch đã lưu (0 token) → AI. Kết quả AI được lưu để dùng chung.
- Giới hạn độ dài và số lượt mỗi ngày; 423 khi đang thi. Ở chế độ `mock_test` chỉ mở sau khi nộp.

### 5.4 Đề khác nhau mỗi lần (S2-06)
- Mỗi bộ đề là một kho câu. Mỗi lần mở, code rút câu chưa làm trước, rồi đảo câu và đảo lựa chọn (0 token). Câu chung một bài đọc luôn đi cùng nhau.
- Sau khi nộp: **Làm lại đề này** (cùng câu, đảo thứ tự) hoặc **Đề khác** (rút câu mới).
- Muốn đề thật sự mới thì kho phải lớn hơn đề nhiều lần: đề 20 câu cần khoảng 100 câu để có 5 đề không trùng. Kho mẫu hiện có 4 câu mỗi bộ.
- AI không sinh câu lúc học viên bấm. AI chỉ soạn nháp để làm đầy kho; người đăng duyệt đáp án rồi câu mới được dùng.

### 5.5 Chủ dự án đã chốt (22/12/2026)
1. Kho ôn luyện xóa file gốc sau khi người đăng xác nhận bản chuyển đổi đúng.
2. Chủ dự án xác nhận tài khoản giáo viên một lần trước khi giáo viên đó đăng lên kho chung. Sau đó không duyệt từng tài liệu. Đăng trong lớp của mình thì không cần xác nhận.
3. Tài liệu học viên đóng góp phải được giáo viên duyệt mới lên kho chung.
