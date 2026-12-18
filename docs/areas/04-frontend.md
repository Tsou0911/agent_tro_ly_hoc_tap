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

## Quy ước giao diện (UI-01)
Giao diện là phần mềm lớp học: gọn, dễ đọc, nội dung là chính.
- **Màu:** chỉ dùng biến trong `:root` của `src/app/globals.css`, không viết mã màu trong component. Một màu nhấn (xanh mực) cho nút, link, mục đang chọn. Xanh lá, vàng, đỏ chỉ để báo trạng thái, qua `data-tone="ok|warn|bad"`, luôn kèm chữ.
- **Chữ:** font hệ thống; một `h1` mỗi trang (1.5rem), `h2` cho khung, `h3` cho mục con.
- **Khung:** `learn-box` viền mảnh, bo 0.5rem. Không bóng đổ, gradient, thẻ nghiêng hay hiệu ứng nhấc lên. Danh sách dùng hàng có kẻ (`learn-item`), không dùng lưới thẻ.
- **Tab** (chọn lớp, bộ lọc, `role="tab"`): `class-tabs`, gạch chân, tự xuống dòng. **Số liệu:** một dải `dl.learn-box.learn-stats`.
- **Điện thoại:** menu là hàng biểu tượng kèm chữ dưới thanh đầu; vùng chạm ≥ 44px, chữ ô nhập ≥ 16px, không cuộn ngang từ 320px.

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
