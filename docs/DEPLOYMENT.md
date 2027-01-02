# LinguaCompanion — chạy và triển khai

Cập nhật 18/12/2026. Mốc và task triển khai (C-10, M3, M4): [ROADMAP.md](ROADMAP.md). Giai đoạn đầu phi thương mại và miễn phí (D6), theo [điều khoản Vercel Hobby](https://vercel.com/legal/terms): chạy thử với một giáo viên và 3–5 học viên, rồi mở cho các lớp khoảng 30 học viên theo mục 3b. Trước khi thu tiền dưới bất kỳ hình thức nào phải chuyển sang Vercel Pro và Supabase Pro.

## 1. Chạy lại trên máy đã thiết lập

Mở Docker Desktop và 9Router ở 127.0.0.1 cổng 20128. Chạy từ thư mục gốc bằng PowerShell. [Cấu hình local](../local/supabase/config.jsonc) tách khỏi thư mục migration để không chạy bản nâng cấp trước schema. Các lệnh này dùng lại volume trên máy.

```powershell
npm.cmd exec --yes --package=supabase@3.6.0 -- supabase start --workdir local -x realtime,imgproxy,postgres-meta,studio,edge-runtime,logflare,vector,supavisor
npm.cmd run dev -- -H 127.0.0.1
```

Mở [ứng dụng](http://127.0.0.1:3000/login) và [hộp thư thử](http://127.0.0.1:54324). Xem SEED_TEACHER_EMAIL, SEED_TEACHER_PASSWORD, SEED_STUDENT_EMAIL và SEED_STUDENT_PASSWORD trong `.env.local`. Không đưa tệp này vào Git.

Chỉ dùng dữ liệu giả. 9Router chạy trên máy nhưng model có thể nhận nội dung qua Internet. Mailpit giữ thư thử. Docker Desktop đã công bố cổng 54321, 54322 và 54324 trên mọi giao diện mạng. Dùng mạng tin cậy và dừng cụm khi xong.

Trong cửa sổ PowerShell khác, chỉ chạy seed khi URL Supabase là `http://127.0.0.1:54321`. Lệnh đánh giá gọi model thật và dùng hạn mức miễn phí.

```powershell
npm.cmd run seed
npm.cmd run test:e2e   # làm một bài thi trong Chrome, tự tạo và xóa tài khoản thử
$env:RUN_LLM_TESTS = "1"
try { npm.cmd run eval:guardrails } finally { Remove-Item Env:RUN_LLM_TESTS }
npm.cmd exec --yes --package=supabase@3.6.0 -- supabase stop --workdir local
```

## 2. Nơi sửa khi có lỗi

| Luồng | Điểm kiểm tra trong repo |
|---|---|
| Đăng nhập, phân vai, mời vào lớp | `src/proxy.ts`, `src/lib/supabase/`, `src/app/auth/callback/`, `src/app/join/`, `src/lib/api.ts`. Kiểm tra vai trò từ profiles và quyền trên lớp ở máy chủ và RLS. |
| Giáo viên, học viên | `src/app/teacher/`, `src/app/student/`, `src/components/learning/`, chuỗi giao diện trong `src/lib/i18n/vi.ts`. |
| Tài liệu và hỏi đáp | `src/app/api/materials/upload/` → Storage và các đoạn văn bản. `api/chat` → `src/lib/ai/` (tutor, guardrails), `rag/`, `llm/client.ts`. Thiếu nguồn thì chuyển giáo viên qua luồng escalations. |
| Bài thi, luyện tập và tiến độ | `src/app/api/{tests,practice,aims}/`, `src/lib/progress/`, [schema.sql](../supabase/schema.sql). Đối chiếu RPC chấm bài, activity_events, skill_mastery và kết quả Aim. |

## 3. Thứ tự cấu hình

1. **Mã nguồn.** Kiểm tra `git status --short --branch` và `git log --oneline origin/main..HEAD` sau khi cập nhật tham chiếu Git. Chọn commit cần phát hành. Trong bản sao sạch dùng [Node 22.x](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) làm mốc đề xuất cho cả máy kiểm thử và Vercel. Chạy lần lượt các lệnh dưới đây, dừng khi một lệnh lỗi.

   ```powershell
   npm.cmd ci
   npm.cmd run typecheck
   npm.cmd run lint
   npm.cmd test
   npm.cmd run build
   ```

2. **Dữ liệu.** Tách Supabase thử nghiệm và Production trong hạn mức cho phép. Nếu thiếu dự án trống, dùng Supabase local cho phát triển và dành dự án thử nghiệm riêng cho Preview trước khi mở lớp. Không nối nhánh thử vào dữ liệu học viên thật. Với dự án mới, chạy `supabase/schema.sql` một lần trước đăng ký. Schema đã có preview invite và các quyền service_role. Với dự án đang dùng, sao lưu DB và tệp Storage, thử phục hồi riêng, đối chiếu lịch sử rồi chỉ áp dụng phần thiếu theo thứ tự tên file trong `supabase/migrations/` trên bản thử trước. Chạy `bash scripts/db-verify.sh` trên Supabase local trước. Kiểm tra bucket materials riêng tư, trigger profiles và quyền RPC. Database luôn đi trước code. Sau đó nạp kho Tự học (chạy lại được, thiếu bước này thì trang Tự học trống): `node --env-file=<tệp env của đúng project> scripts/self-learn-etl/seed-db.mjs`. Tệp env chỉ cần `NEXT_PUBLIC_SUPABASE_URL` và `SUPABASE_SERVICE_ROLE_KEY`, không đưa vào Git.
3. **Auth.** Bật đăng nhập email và xác nhận email. Đặt Site URL theo từng môi trường, thêm URL `https://<host>/auth/callback` và trường hợp có `?next=...` theo [quy tắc redirect](https://supabase.com/docs/guides/auth/redirect-urls). Chỉ cho phép host đã duyệt. Dùng URL Preview ổn định hoặc cập nhật khi đổi host. Cấu hình [SMTP riêng](https://supabase.com/docs/guides/auth/auth-smtp) có hạn mức miễn phí hoặc Send Email Hook vì SMTP mặc định giới hạn người nhận trong nhóm dự án. Thử hộp thư ngoài nhóm. Xác nhận việc cho phép tự đăng ký vai trò giáo viên phù hợp với lớp.
4. **AI.** Chọn dịch vụ miễn phí có địa chỉ HTTPS ổn định và yêu cầu khóa. Client tự nối `/chat/completions`. Nếu tự chạy proxy, chỉ công khai đường dẫn API cần thiết, giữ trang quản trị riêng. Kiểm tra model chính, model nhanh, JSON và ảnh hoặc OCR. Thử với tài liệu giả trước khi cho phép gửi nội dung lớp tới nhà cung cấp.
5. **Vercel.** `vercel.json` đặt function ở `sin1` (Singapore): tạo project Supabase ở `ap-southeast-1` cho gần. Import repo ở thư mục gốc, preset Next.js, install `npm ci`, build `npm run build`, giữ output mặc định. Kiểm tra nhánh Production trước khi push hoặc merge để tránh phát hành nhầm. Nhập biến theo bảng, tạo deployment mới sau khi đổi biến. Dùng cùng SHA đã kiểm thử và build với biến Production. Đối chiếu host callback sau khi có URL thật.

| Biến trên Vercel | Giá trị cần xác minh ở từng môi trường |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Cùng một dự án Supabase, được dùng ở trình duyệt. |
| `SUPABASE_SERVICE_ROLE_KEY` | Khóa của đúng dự án, chỉ máy chủ. |
| `LLM_BASE_URL`, `LLM_API_KEY` | URL dạng `https://<host>/v1` và khóa riêng của ứng dụng, chỉ máy chủ. |
| `LLM_MODEL`, `LLM_MODEL_FAST` | ID model mà khóa trên có quyền dùng trong gói miễn phí. |
| `LLM_BACKUP_<TÊN>_KEY`, `LLM_BACKUP_<TÊN>_MODEL` | Tùy chọn. Nhà cung cấp dự phòng cho key nền tảng (`GEMINI`, `GROQ`, `OPENROUTER`, `LIQUID`… theo `src/lib/llm/presets.ts`). Khi AI chính lỗi hoặc hết lượt, app thử lần lượt theo thứ tự đó. Câu hỏi và bài của học viên khi ấy được gửi tới nhà cung cấp dự phòng. Không áp dụng cho embeddings và STT. |
| `LLM_MODEL_EMBED` | Tùy chọn. Model embeddings của khóa nền tảng, hỗ trợ `dimensions: 768` (ví dụ `text-embedding-3-small`). Bật tìm kiếm lai vector + FTS. Nội dung tài liệu của **mọi** lớp được gửi tới nhà cung cấp này, kể cả lớp có key riêng, để mọi vector cùng một không gian. Đổi model thì tài liệu cũ chỉ còn tìm bằng FTS cho tới khi tải lại. Để trống thì chỉ dùng FTS. |
| `LLM_MODEL_STT` | Tùy chọn (M6-04). Model chuyển giọng nói thành văn bản của khóa nền tảng, endpoint `/audio/transcriptions` có `verbose_json` + segments (ví dụ `whisper-1`); nhà cung cấp không có endpoint này (404, như Gemini) thì app gửi audio qua `/chat/completions`, khi đó đặt model nghe được audio (ví dụ `gemini-3.5-flash-lite`). Mỗi file audio MP3/WAV (≤ 4 MiB) chỉ được chuyển **một lần** khi GV tải lên, chưa tính vào `llm_usage`. Để trống thì GV tải phụ đề `.vtt`/`.srt` thay cho audio. |
| `LLM_KEY_SECRET` | 32 byte ngẫu nhiên dạng base64 (`node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`). Mã hóa key AI của giáo viên. Mỗi môi trường một giá trị, lưu trong trình quản lý bí mật. Mất hoặc đổi biến này thì giáo viên phải nhập lại key. |
| `LLM_KEY_VERSION` | Số nguyên ≥ 1, mặc định 1. Chỉ tăng khi đổi `LLM_KEY_SECRET`. |
| `LLM_ALLOWED_HOSTS` | Host thêm cho preset "Tùy chỉnh", phân tách bằng dấu phẩy (các preset trong `src/lib/llm/presets.ts` đã được phép sẵn). Để trống nếu không cần. |
| `LLM_TRIAL_DAILY_CAP`, `LLM_TRIAL_TEACHER_DAILY_CAP`, `LLM_TRIAL_GLOBAL_DAILY_CAP` | Lượt dùng thử bằng key nền tảng mỗi ngày: theo lớp (mặc định 50), theo giáo viên (150), toàn hệ thống (1500). `LLM_TRIAL_DAILY_CAP=0` tắt dùng thử. |
| `LLM_SELF_LEARN_STUDENT_DAILY_CAP`, `LLM_SELF_LEARN_GLOBAL_DAILY_CAP` | Lượt AI ở trang Tự học mỗi ngày: mỗi học viên (mặc định 10), toàn hệ thống (500). Tính riêng, cộng thêm vào trần của lớp. |
| `LLM_STUDENT_DAILY_CAP` | Lượt AI mỗi học viên mỗi lớp mỗi ngày (mặc định 40). |
| `CRON_SECRET` | Chuỗi ngẫu nhiên dài. Vercel Cron gửi kèm khi gọi `/api/health?deep=1` (khoảng 14:00 giờ VN hằng ngày, cũng giúp project Supabase Free không bị coi là không hoạt động) và `/api/cron/retention` (khoảng 02:00 giờ VN hằng ngày, gói Hobby có thể lệch tới 59 phút: chốt bài thi bỏ dở quá hạn từ bản tự lưu, xóa `exam_events` > 180 ngày, xóa ghi âm bài nói > 1 năm). Thiếu biến này thì cả hai route trả 401. |
| `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_ENVIRONMENT` | Tùy chọn. Nhận báo lỗi server và trình duyệt ([OPS_MONITORING.md](OPS_MONITORING.md)). Để trống thì lỗi chỉ có trong log Vercel. |
| `NEXT_PUBLIC_VOICE_ENABLED` | Để trống (D8): tính năng thu giọng nói tắt. Chỉ đặt `on` sau khi có duyệt pháp lý (D7); đổi xong phải build lại. |

Chỉ dùng `SEED_TEACHER_EMAIL` và `SEED_TEACHER_PASSWORD` trong môi trường thử cục bộ với giáo viên đã xác nhận. Kiểm tra URL Supabase trước khi chạy `npm.cmd run seed` hai lần. Không commit tệp môi trường, lưu khóa trong biên bản hay seed Production.

## 3b. Cấu hình miễn phí cho lớp khoảng 30 học viên

Hạn mức tra ngày 18/12/2026, xem lại trên dashboard trước khi mở lớp.

| Phần | Hạn mức miễn phí | Cần làm |
|---|---|---|
| Email xác nhận | SMTP mặc định của Supabase chỉ gửi [2 thư/giờ](https://supabase.com/docs/guides/auth/rate-limits) | Bắt buộc có SMTP riêng. Bật xong, trần mặc định là 30 thư/giờ: tăng ở Authentication > Rate Limits, trong hạn mức của dịch vụ SMTP |
| Đăng ký cùng Wi-Fi trường | Khoảng 30 lượt đăng ký/đăng nhập mỗi 5 phút cho một IP | Tăng giới hạn này trên dashboard, hoặc cho học viên đăng ký ở nhà trước buổi học |
| AI | Tùy nhà cung cấp, tính theo phút, theo ngày và theo tài khoản (không theo số key) | Mỗi giáo viên nhập key miễn phí của mình ở `/teacher/ai`. Key nền tảng chỉ để dùng thử |
| Storage | [1 GB](https://supabase.com/docs/guides/platform/billing-on-supabase) cho toàn hệ thống, mỗi tệp tối đa 4 MiB (khoảng 250 tệp cỡ tối đa). Mỗi giáo viên tối đa 100 MB cho mọi lớp (tài liệu và audio đề thi), mỗi tệp tính ít nhất 64 KiB. Chỉ máy chủ được tải tệp lên | Ưu tiên PDF có chữ và phụ đề `.vtt`/`.srt`, hạn chế audio. Giữ giọng nói tắt (D8). Đổi trần: sửa một hằng số trong `public.storage_quota_left()` bằng migration mới |
| Database | 500 MB cho mỗi project, tạm dừng sau khoảng một tuần ít hoạt động | Cron hằng ngày giúp giữ project hoạt động nhưng Supabase không bảo đảm. Tự sao lưu bằng `supabase db dump` hằng tuần |
| Băng thông Supabase | 5 GB/tháng, tính chung cả tổ chức | Audio tốn nhiều nhất: 30 học viên mở một tệp 4 MiB là khoảng 120 MB |
| Vercel Hobby | [1 triệu lượt gọi và 4 giờ Active CPU](https://vercel.com/docs/plans/hobby) mỗi tháng. Vượt thì có thể bị tạm ngưng | Xem mục Usage sau bài thi có giám sát đầu tiên, vì loại bài này gọi server nhiều nhất |

Giá trị khởi đầu cho biến AI (chia đều để vài học viên không dùng hết phần của cả lớp):

```
LLM_STUDENT_DAILY_CAP=10
LLM_TRIAL_DAILY_CAP=300
LLM_TRIAL_TEACHER_DAILY_CAP=300
LLM_TRIAL_GLOBAL_DAILY_CAP=400
```

- 30 học viên × 10 lượt = 300 lượt/lớp/ngày. Giáo viên cũng đặt "giới hạn/ngày" ở `/teacher/ai` là 300, vì mặc định 100 chỉ đủ khoảng 3 lượt mỗi học viên.
- Một lượt có thể gọi model nhiều lần. Đặt `LLM_TRIAL_GLOBAL_DAILY_CAP` thấp hơn hẳn số request/ngày của key nền tảng.
- Cả lớp hỏi cùng lúc có thể vượt trần mỗi phút. Khi đó app báo AI đang bận và học viên thử lại, key không bị khóa. `LLM_MODEL` và `LLM_MODEL_FAST` nhận nhiều model cách nhau bằng dấu phẩy, hết lượt model này thì chuyển sang model sau.
- Gói AI miễn phí có thể dùng nội dung gửi lên để huấn luyện. Báo trước cho học viên (và phụ huynh nếu học viên chưa đủ tuổi tự đồng ý), không đưa thông tin cá nhân vào tài liệu hay câu hỏi.

## 4. Biên bản nghiệm thu

Ghi SHA, URL, thời điểm, thiết bị, người thử, kết quả và liên kết lỗi đã che thông tin cá nhân. Dùng hai giáo viên, một học viên trong lớp và một ngoài lớp. Xem thêm [ca kiểm thử RPC](SCHEMA_V2_NOTES.md).

- [ ] Khách nhận 200 và `status=ok` từ `/api/health`, 401 từ `/api/groups`. Đăng ký từ link mời, xác nhận email, quay về đúng lớp. Quên mật khẩu: nhận được email, đặt mật khẩu mới, mật khẩu cũ không còn dùng được. Vào bằng mã, link và QR không tạo thành viên trùng.
- [ ] Tải PDF và DOCX có chữ, thử sát giới hạn 4 MiB và vượt giới hạn. Thành viên đọc được, người ngoài không tải được tệp riêng hoặc xem tiến độ lớp.
- [ ] Hỏi có nguồn trả trích dẫn đúng tệp và đoạn. Thiếu nguồn chuyển giáo viên và nhận được phản hồi. Hỏi ngoài môn bị từ chối. Yêu cầu làm hộ chỉ nhận gợi ý.
- [ ] Học viên không thấy đề nháp, đáp án hoặc rubric trong phản hồi. Tải lại không đặt lại giờ. Nộp muộn hoặc hai lần bị chặn. Kiểm tra điểm tự động, bài tự luận chờ chấm và giáo viên khác không chấm được.
- [ ] Kiểm tra ghi bài qua RPC `begin_test`, `submit_test`, `grade_attempt` trong `api/tests` với quyền thực tế (RPC `security definer` tự kiểm tra thành viên, đúng luật 2 trong AGENTS.md).
- [ ] `/api/health?deep=1` trả 401 khi thiếu `CRON_SECRET`, 200 `db=ok` khi có. Trang "Kết nối AI": lưu key thử, nút kiểm tra báo đúng trạng thái. Đặt `LLM_TRIAL_DAILY_CAP=0` trên Preview để thấy chế độ không AI.
- [ ] Thử nghe, viết, nói, ảnh, từ chối micro và nhập chữ thay thế. Kiểm tra mỗi lần hoàn tất chỉ ghi một hoạt động tương ứng. Đối chiếu cập nhật skill_mastery ở `api/practice` vì ghi chú schema cũ mô tả khác. Với mục tiêu một bài đạt và hai lần nghe, một bài đạt và một lần nghe phải cho 75%.
- [ ] Thử lỗi AI trên môi trường thử, kiểm tra thông báo tiếng Việt và khả năng tiếp tục làm bài. Hạn mức hiện lưu trong bộ nhớ từng instance ở `src/lib/rate-limit.ts`. Đặt trần sử dụng tại nhà cung cấp và kiểm thử giới hạn dùng chung trước khi mở rộng.

## 5. Phát hành và khôi phục

**Dừng phát hành** nếu còn lỗi phân quyền, lộ đáp án, sai điểm, mất bài, lỗi xác nhận email hoặc AI không hoạt động từ Preview. Ghi lại SHA và URL bản ổn định, phiên bản SQL, bản sao lưu và người quyết định khôi phục.

Sau khi phát hành, kiểm tra ngay, sau buổi học đầu và sau 24 giờ. Xem lỗi 5xx, 401/403 bất thường, 429, thời gian phản hồi AI, lỗi email và dung lượng Storage trong dashboard tương ứng. Tránh ghi nội dung bài làm, tài liệu và khóa vào log.

Nếu có lỗi nghiêm trọng, ngừng nhận lớp mới và hạn chế truy cập phần bị ảnh hưởng. Quay về deployment tương thích gần nhất trên Vercel. Nếu là lần đầu, tạm ngừng truy cập cho tới khi sửa xong. Việc đổi deployment không khôi phục DB hay Storage. Giữ lại bài nộp mới, thử bản sửa SQL hoặc phục hồi trên bản sao trước khi thay đổi dữ liệu thật. Chạy lại mục 4 và chỉ mở lại khi giáo viên xác nhận dữ liệu đúng.
