# Dữ liệu — Claude

## Mục tiêu
Dữ liệu đúng, mỗi dòng chỉ người được phép mới đọc hoặc ghi được, và đo được việc học của học viên.

## Pain point
- **T2:** giáo viên cần biết học viên có tự học không (`activity_events`, tiến độ aim).
- **S3:** tiến độ theo kỳ và chuỗi ngày phải đúng, nếu sai học viên mất động lực.
- **T4:** học viên không bao giờ thấy đáp án.

## Chỉ số
| Chỉ số | Mục tiêu |
|---|---|
| Bảng có RLS | 100% |
| Tiến độ aim SQL khớp TS | 100% trên bộ test chung |
| Đường khai khống dữ liệu học tập | 0 |

## Kế hoạch
| # | Mốc | Việc | Bắt đầu khi |
|---|---|---|---|
| 1 | M3 | **C-19**: sửa theo review của `lc-reviewer`, rồi merge | Đang chờ review |
| 2 | M1 | **C-13**: bảng key mã hóa + bảng đếm lượt, RLS, test trên Supabase local | Merge spec C-13 (không làm song song với C-19) |
| 3 | M1 | Review phần SQL của **C-14** (RPC `bump_llm_usage`) | Claude xong C-14 |
| 4 | M3 | **FIX-02** *(đề xuất)*: RPC `complete_practice`, chặn khai khống thời gian | Sau M1 |
| 5 | M3 | **FIX-03** *(đề xuất)*: thu hồi quyền INSERT `escalations`, tạo qua server | Cùng FIX-02 |
| 6 | M3 | **DATA-01** *(đề xuất)*: RPC thống kê người dùng hoạt động, lượt AI, token, tỉ lệ chuyển GV | Sau C-14 (đã có dữ liệu token) |
| 7 | M4 | **LEGAL-01** (phần DB) *(đề xuất)*: xóa tài khoản và dữ liệu liên quan | Trước REL-01 |
