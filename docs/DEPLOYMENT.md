# LinguaCompanion — kế hoạch đưa lớp đầu tiên lên mạng

**Đánh giá ngày 12/12/2026 — có thể chuẩn bị Preview, chưa đủ bằng chứng để mở lớp thật.** Mục tiêu đề xuất là thử với một giáo viên và 3–5 học viên, trong phạm vi cá nhân phi thương mại phù hợp với [điều khoản Vercel Hobby](https://vercel.com/legal/terms). Nếu mục đích sử dụng khác, xác minh điều kiện gói miễn phí trước khi chọn nơi chạy.

## Kết quả ngày 1 trên máy ngày 12/12/2026

Nhánh `release/day-1` từ `c7b884b` đã qua các kiểm tra local. Mục 1 bên dưới ghi nhận hiện trạng trước khi thực hiện. CP-04, C-10 và dịch vụ triển khai thật vẫn chưa nghiệm thu.

- Bản sao sạch với Node 22.24.0 và npm ci đã qua typecheck, lint, 110 test và production build. Bài đánh giá trực tuyến chạy riêng.
- Đã thử schema và cả hai migration trên Supabase Docker mới. Migration xem trước dùng cùng hàm chuẩn hóa mã như join_group. Xác minh hàm này tồn tại trước khi nâng cấp DB cũ.
- Mailpit nhận thư cho giáo viên và học viên. Hai liên kết xác nhận đều qua callback, về trang giáo viên hoặc đúng lời mời. Học viên xem trước lớp bằng mã viết hoa có khoảng trắng rồi tham gia thành công.
- Seed hai lần giữ nguyên một lớp English Café, một Aim, một tài liệu và hai đoạn. Hai tài khoản đã xác nhận và dữ liệu vẫn còn sau khi khởi động lại.
- Định tuyến đạt 10/10 câu trong bài, 10/10 ngoài môn và 10/10 yêu cầu làm hộ. Bộ lọc cục bộ xử lý trước, model phân loại phần còn lại. Qua API chat đã kiểm tra trả lời có trích dẫn đúng tệp và chỉ số đoạn, chuyển giáo viên khi thiếu nguồn, từ chối ngoài môn và từ chối làm hộ.

### Chạy lại trên máy đã thiết lập

Mở Docker Desktop và 9Router ở 127.0.0.1 cổng 20128. Chạy từ thư mục gốc bằng PowerShell. [Cấu hình local](../local/supabase/config.jsonc) tách khỏi thư mục migration để không chạy bản nâng cấp trước schema. Các lệnh này dùng lại volume trên máy.

```powershell
npm.cmd exec --yes --package=supabase@3.6.0 -- supabase start --workdir local -x realtime,imgproxy,postgres-meta,studio,edge-runtime,logflare,vector,supavisor
npm.cmd run dev -- -H 127.0.0.1
```

Mở [ứng dụng](http://127.0.0.1:3000/login) và [hộp thư thử](http://127.0.0.1:54324). Xem SEED_TEACHER_EMAIL, SEED_TEACHER_PASSWORD, SEED_STUDENT_EMAIL và SEED_STUDENT_PASSWORD trong `.env.local`. Bản trước thay đổi nằm ở `.env.day1-backup`. Không đưa các tệp này vào Git.

Chỉ dùng dữ liệu giả. 9Router chạy trên máy nhưng model có thể nhận nội dung qua Internet. Mailpit giữ thư thử. Docker Desktop đã công bố cổng 54321, 54322 và 54324 trên mọi giao diện mạng. Dùng mạng tin cậy và dừng cụm khi xong.

Trong cửa sổ PowerShell khác, chỉ chạy seed khi URL Supabase là `http://127.0.0.1:54321`. Lệnh đánh giá gọi model thật và dùng hạn mức miễn phí.

```powershell
npm.cmd run seed
$env:RUN_LLM_TESTS = "1"
try { npm.cmd run eval:guardrails } finally { Remove-Item Env:RUN_LLM_TESTS }
npm.cmd exec --yes --package=supabase@3.6.0 -- supabase stop --workdir local
```

## 1. Hiện trạng đã kiểm tra

| Phạm vi | Kết quả trên máy tại HEAD `3a9e746` |
|---|---|
| Git | Khi bắt đầu, `main` đi trước bản tham chiếu `origin/main` tại máy 13 commit. Có sửa đổi chưa commit ở `docs/SCHEMA_V2_NOTES.md` và migration `202611260001`. Cần chốt phiên bản SQL cùng mã nguồn. |
| Chất lượng | Node 26.13.1, npm 11.20.0, dùng bộ thư viện đã cài. Typecheck, lint, 109 test trong 11 file và build đều qua. Lệnh `next lint` có cảnh báo sắp ngừng hỗ trợ. |
| Bản production chạy cục bộ | Không có phiên đăng nhập. `/login` và `/api/health` trả 200, `/teacher` và `/student` trả 307 về đăng nhập, `/api/groups` trả 401. Health chỉ trả JSON tĩnh. |
| Cấu hình | Có đủ 7 biến chạy ứng dụng trong `.env.local`. URL AI trỏ về máy cá nhân. Chưa kiểm chứng khóa, dịch vụ từ xa, email, dữ liệu hay cấu hình Vercel. |
| Công việc còn mở | Theo [trạng thái dự án](../.agents/task-status.json), C-09 (seed và kiểm thử gia sư), CP-04 (di động), C-10 (triển khai) còn pending. Đã có script seed và health. Cần nghiệm thu C-09 và CP-04 trước C-10. |

## 2. Kiến trúc và nơi sửa khi có lỗi

```mermaid
flowchart TD
  B["Trình duyệt giáo viên / học viên"] --> W["Next.js trên Vercel"]
  B --> A["Supabase Auth và email xác nhận"]
  A --> C["/auth/callback"] --> W
  W --> R["Route handlers và trang phía máy chủ"]
  R --> D["Supabase Postgres, RPC và RLS"]
  R --> S["Storage riêng tư · materials"]
  R --> T["Gia sư và truy xuất tài liệu"]
  T --> D
  T --> L["LLM client phía máy chủ"] --> P["API HTTPS tương thích OpenAI"]
```

| Luồng | Điểm kiểm tra trong repo |
|---|---|
| Đăng nhập, phân vai, mời vào lớp | `src/middleware.ts`, `src/lib/supabase/`, `src/app/auth/callback/`, `src/app/join/`, `src/lib/api.ts`. Kiểm tra vai trò từ profiles và quyền trên lớp ở máy chủ và RLS. |
| Giáo viên, học viên | `src/app/teacher/`, `src/app/student/`, `src/components/learning/`, chuỗi giao diện trong `src/lib/i18n/vi.ts`. |
| Tài liệu và hỏi đáp | `src/app/api/materials/upload/` → Storage và các đoạn văn bản. `api/chat` → `src/lib/agents/`, `agent/`, `rag/`, `verifier/`, `llm/client.ts`. Thiếu nguồn thì chuyển giáo viên qua luồng escalations. |
| Bài thi, luyện tập và tiến độ | `src/app/api/{tests,practice,aims}/`, `src/lib/progress/`, [schema.sql](../supabase/schema.sql). Đối chiếu RPC chấm bài, activity_events, skill_mastery và kết quả Aim. |

## 3. Kế hoạch dự kiến cho một người triển khai

Thời gian dưới đây tính theo ngày làm việc khi có quyền quản trị và dịch vụ miễn phí phù hợp. Thời gian xác minh tên miền email hoặc chờ cấp quyền có thể kéo dài lịch.

| Mốc | Người phụ trách và việc cần làm | Điều kiện chuyển bước |
|---|---|---|
| Ngày 1 sáng | Lập trình viên chốt mã nguồn, kiểm tra hai thay đổi đang có, tạo nhánh phát hành và chạy lại trên bản sao sạch. | Ghi SHA, bốn lệnh kiểm tra đều qua trên Node đã chọn cho Vercel. |
| Ngày 1 chiều | Quản trị viên tạo Supabase thử nghiệm, cấu hình email và endpoint AI. Lập trình viên chạy C-09 theo mục 4–5. | Seed hai lần không trùng lớp, xác nhận email thành công, gia sư qua cả bốn tình huống. |
| Ngày 2 sáng | Lập trình viên và giáo viên chạy CP-04 trên điện thoại và máy tính, sửa rồi thử lại các lỗi cản trở học tập. | Tham gia lớp, tải tài liệu, làm bài và luyện tập được ở chiều rộng 360 và 390 px. Có kết quả thử quyền camera và micro. |
| Ngày 2 chiều | Sau C-09 và CP-04, người triển khai bắt đầu C-10. Đẩy nhánh đã duyệt, tạo Vercel Preview trỏ vào Supabase thử nghiệm. | Preview đúng SHA. Toàn bộ mục 5 đạt trên HTTPS, kể cả khi máy lập trình viên tắt. |
| Ngày 3 | Quản trị viên chuẩn bị Production riêng. Phát hành đúng phiên bản đã duyệt, thử lại với tài khoản kiểm tra rồi mời một lớp. | Giáo viên xác nhận điểm, tài liệu và phản hồi AI đúng. Theo dõi 24 giờ trước khi mở rộng. |

## 4. Thứ tự cấu hình

1. **Mã nguồn.** Kiểm tra `git status --short --branch` và `git log --oneline origin/main..HEAD` sau khi cập nhật tham chiếu Git. Chọn commit cần phát hành. Trong bản sao sạch dùng [Node 22.x](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) làm mốc đề xuất cho cả máy kiểm thử và Vercel. Chạy lần lượt các lệnh dưới đây, dừng khi một lệnh lỗi.

   ```powershell
   npm.cmd ci
   npm.cmd run typecheck
   npm.cmd run lint
   npm.cmd test
   npm.cmd run build
   ```

2. **Dữ liệu.** Tách Supabase thử nghiệm và Production trong hạn mức cho phép. Nếu thiếu dự án trống, dùng Supabase local cho phát triển và dành dự án thử nghiệm riêng cho Preview trước khi mở lớp. Không nối nhánh thử vào dữ liệu học viên thật. Với dự án mới, chạy `supabase/schema.sql` một lần trước đăng ký. Schema đã có preview invite và các quyền service_role. Với dự án đang dùng, sao lưu DB và tệp Storage, thử phục hồi riêng, đối chiếu lịch sử rồi chỉ áp dụng phần thiếu theo thứ tự `202611260001` → `202611260002` trên bản thử trước. Kiểm tra bucket materials riêng tư, trigger profiles và quyền RPC.
3. **Auth.** Bật đăng nhập email và xác nhận email. Đặt Site URL theo từng môi trường, thêm URL `https://<host>/auth/callback` và trường hợp có `?next=...` theo [quy tắc redirect](https://supabase.com/docs/guides/auth/redirect-urls). Chỉ cho phép host đã duyệt. Dùng URL Preview ổn định hoặc cập nhật khi đổi host. Cấu hình [SMTP riêng](https://supabase.com/docs/guides/auth/auth-smtp) có hạn mức miễn phí hoặc Send Email Hook vì SMTP mặc định giới hạn người nhận trong nhóm dự án. Thử hộp thư ngoài nhóm. Xác nhận việc cho phép tự đăng ký vai trò giáo viên phù hợp với lớp.
4. **AI.** Chọn dịch vụ miễn phí có địa chỉ HTTPS ổn định và yêu cầu khóa. Client tự nối `/chat/completions`. Nếu tự chạy proxy, chỉ công khai đường dẫn API cần thiết, giữ trang quản trị riêng. Kiểm tra model chính, model nhanh, JSON và ảnh hoặc OCR. Thử với tài liệu giả trước khi cho phép gửi nội dung lớp tới nhà cung cấp.
5. **Vercel.** Import repo ở thư mục gốc, preset Next.js, install `npm ci`, build `npm run build`, giữ output mặc định. Kiểm tra nhánh Production trước khi push hoặc merge để tránh phát hành nhầm. Nhập biến theo bảng, tạo deployment mới sau khi đổi biến. Dùng cùng SHA đã kiểm thử và build với biến Production. Đối chiếu host callback sau khi có URL thật.

| Biến trên Vercel | Giá trị cần xác minh ở từng môi trường |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Cùng một dự án Supabase, được dùng ở trình duyệt. |
| `SUPABASE_SERVICE_ROLE_KEY` | Khóa của đúng dự án, chỉ máy chủ. |
| `LLM_BASE_URL`, `LLM_API_KEY` | URL dạng `https://<host>/v1` và khóa riêng của ứng dụng, chỉ máy chủ. |
| `LLM_MODEL`, `LLM_MODEL_FAST` | ID model mà khóa trên có quyền dùng trong gói miễn phí. |

Chỉ dùng `SEED_TEACHER_EMAIL` và `SEED_TEACHER_PASSWORD` trong môi trường thử cục bộ với giáo viên đã xác nhận. Kiểm tra URL Supabase trước khi chạy `npm.cmd run seed` hai lần. Không commit tệp môi trường, lưu khóa trong biên bản hay seed Production.

## 5. Biên bản nghiệm thu

Ghi SHA, URL, thời điểm, thiết bị, người thử, kết quả và liên kết lỗi đã che thông tin cá nhân. Dùng hai giáo viên, một học viên trong lớp và một ngoài lớp. Xem thêm [ca kiểm thử RPC](SCHEMA_V2_NOTES.md).

- [ ] Khách nhận 200 và `status=ok` từ `/api/health`, 401 từ `/api/groups`. Đăng ký từ link mời, xác nhận email, quay về đúng lớp. Vào bằng mã, link và QR không tạo thành viên trùng.
- [ ] Tải PDF và DOCX có chữ, thử sát giới hạn 4 MiB và vượt giới hạn. Thành viên đọc được, người ngoài không tải được tệp riêng hoặc xem tiến độ lớp.
- [ ] Hỏi có nguồn trả trích dẫn đúng tệp và đoạn. Thiếu nguồn chuyển giáo viên và nhận được phản hồi. Hỏi ngoài môn bị từ chối. Yêu cầu làm hộ chỉ nhận gợi ý.
- [ ] Học viên không thấy đề nháp, đáp án hoặc rubric trong phản hồi. Tải lại không đặt lại giờ. Nộp muộn hoặc hai lần bị chặn. Kiểm tra điểm tự động, bài tự luận chờ chấm và giáo viên khác không chấm được.
- [ ] Kiểm tra ghi bài qua RPC `begin_test`, `submit_test`, `grade_attempt` trong `api/tests` với quyền thực tế. Route hiện gọi bằng phiên người dùng. Đối chiếu quy tắc ghi qua admin trong AGENTS.md và xử lý chênh lệch trước phát hành, giữ kiểm tra thành viên và quyền bên trong SQL.
- [ ] Thử nghe, viết, nói, ảnh, từ chối micro và nhập chữ thay thế. Kiểm tra mỗi lần hoàn tất chỉ ghi một hoạt động tương ứng. Đối chiếu cập nhật skill_mastery ở `api/practice` vì ghi chú schema cũ mô tả khác. Với mục tiêu một bài đạt và hai lần nghe, một bài đạt và một lần nghe phải cho 75%.
- [ ] Thử lỗi AI trên môi trường thử, kiểm tra thông báo tiếng Việt và khả năng tiếp tục làm bài. Hạn mức hiện lưu trong bộ nhớ từng instance ở `src/lib/rate-limit.ts`. Đặt trần sử dụng tại nhà cung cấp và kiểm thử giới hạn dùng chung trước khi mở rộng.

## 6. Phát hành và khôi phục

**Dừng phát hành** nếu còn lỗi phân quyền, lộ đáp án, sai điểm, mất bài, lỗi xác nhận email hoặc AI không hoạt động từ Preview. Ghi lại SHA và URL bản ổn định, phiên bản SQL, bản sao lưu và người quyết định khôi phục.

Sau khi phát hành, kiểm tra ngay, sau buổi học đầu và sau 24 giờ. Xem lỗi 5xx, 401/403 bất thường, 429, thời gian phản hồi AI, lỗi email và dung lượng Storage trong dashboard tương ứng. Tránh ghi nội dung bài làm, tài liệu và khóa vào log.

Nếu có lỗi nghiêm trọng, ngừng nhận lớp mới và hạn chế truy cập phần bị ảnh hưởng. Quay về deployment tương thích gần nhất trên Vercel. Nếu là lần đầu, tạm ngừng truy cập cho tới khi sửa xong. Việc đổi deployment không khôi phục DB hay Storage. Giữ lại bài nộp mới, thử bản sửa SQL hoặc phục hồi trên bản sao trước khi thay đổi dữ liệu thật. Chạy lại mục 5 và chỉ mở lại khi giáo viên xác nhận dữ liệu đúng.
