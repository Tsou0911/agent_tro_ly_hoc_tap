# Hạ tầng & Vận hành — Claude + Bạn

## Mục tiêu
Chạy 24/7 trên Vercel Hobby + Supabase Free (quyết định D6, giai đoạn đầu phi thương mại), không phụ thuộc máy cá nhân, vẫn chạy local được, và đội biết có lỗi trước khi người dùng báo.

## Pain point
- **T5:** chi phí hạ tầng phải đo được theo học viên/tháng để định giá.
- **S4:** web phải nhẹ và ổn định trên điện thoại. Web sập giữa buổi học thì giáo viên bỏ dùng.

## Chỉ số
| Chỉ số | Mục tiêu |
|---|---|
| Uptime | ≥ 99%/tháng |
| Từ lúc lỗi xảy ra tới lúc đội biết | ≤ 15 phút |
| Chi phí hạ tầng | Báo cáo hằng tháng theo học viên hoạt động |
| Khôi phục DB | Đã diễn tập, ≤ 1 giờ |

## Kế hoạch
| # | Mốc | Việc | Ai | Bắt đầu khi |
|---|---|---|---|---|
| 1 | M0 | Sửa `task-status.json`, xác nhận CI xanh, ký M0, tag `m0`; bật branch protection cho `main` | Claude + Bạn | Ngay |
| 2 | M3 | Tạo Vercel, 2 project Supabase (staging, production), SMTP | Bạn | Có thể làm sớm, song song M1–M2 |
| 3 | M3 | **C-10**: `vercel.json`, cron keep-alive, health kiểm tra DB, `.env.example` | Claude | Xong M2 và CP-04 |
| 4 | M3 | **OPS-02** *(đề xuất)*: báo lỗi (Sentry gói miễn phí) + cảnh báo uptime | Claude + Bạn | Cùng C-10 |
| 5 | M3 | **OPS-03** *(đề xuất)*: diễn tập sao lưu production, khôi phục lên staging | Bạn + Claude | Sau C-10 |
| 6 | M4 | Theo dõi 24 giờ chạy thử: lỗi 5xx, 429, giới hạn gói miễn phí (Storage, băng thông, function) | Bạn | REL-01 |
