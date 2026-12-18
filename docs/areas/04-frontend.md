# Frontend — Antigravity

## Mục tiêu
Giáo viên làm xong việc trong ít bước; học viên dùng thoải mái trên điện thoại.

## Pain point
- **T3:** phải đơn giản ít nhất bằng Drive, Google Forms và Zalo, những thứ nó thay thế.
- **T5:** giáo viên tự gắn key AI miễn phí mà không cần ai giúp.
- **S1, S2, S4:** hỏi AI, luyện tập, xem aim đều chạy tốt ở 360/390px.

## Chỉ số
| Chỉ số | Mục tiêu |
|---|---|
| Giáo viên mới tạo lớp + mời học viên | ≤ 2 phút |
| Giáo viên gắn key AI miễn phí | ≤ 3 phút |
| Trang dùng được ở 360/390px | 100% |

## Kế hoạch
| # | Mốc | Việc | Bắt đầu khi |
|---|---|---|---|
| 1 | M3 | **CP-04**: rebase nhánh lên `main`, làm giao diện 360/390px cho mọi trang | Ngay |
| 2 | M2 | **C-16**: trang "Kết nối AI" + banner khi key lỗi; dựng trước bằng dữ liệu giả theo spec C-15 | Có spec C-15; nối API thật khi C-15 xong |
| 3 | M2 | Nhãn "chế độ không AI" cho **C-17** + chạy QA của M2 | C-17 xong |
| 4 | M3 | **C-21**: chọn Một lần/Mỗi ngày/Mỗi tuần, "Đạt x/y", chuỗi | C-20 xong và CP-04 đã merge |
| 5 | M3 | Giao diện **DATA-01** *(đề xuất)* + QA trên Preview của C-10 | C-10 có Preview |
| 6 | M4 | Trang "Lấy key miễn phí trong 3 phút", **LEGAL-01** *(đề xuất)*: chính sách, xóa tài khoản | Trước REL-01 |
| 7 | M5 | C-26, C-31, C-32, C-36: giao diện AI agent | Theo [AGENT_DESIGN.md](../AGENT_DESIGN.md) |
