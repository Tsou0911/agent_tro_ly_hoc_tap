# Browser QA — S2-05 (`Mewmew` 2-trong-1 + `AssistantDrawer` + Khóa thi 423)

- **Ngày chạy:** 2026-12-21
- **Môi trường:** Local (`http://localhost:3000` + Supabase Docker local `http://127.0.0.1:54321`, Mailpit `http://localhost:54324`)
- **Commit / Branch đang chạy:** `6d376b8` (`feat/S2-01-connected-data` + working-tree UI của `S2-03`/`S2-04`/`S2-05`)
- **Dữ liệu kiểm thử:** Tài khoản giả dùng một lần (`Cô Minh QA`, `Học viên QA`, lớp `English S2 QA`, tài liệu `cafe-notes.txt`, đề thi `Quiz S2 Lock` 30 phút). Không chứa email/key/mật khẩu trong ảnh hay báo cáo.
- **Kết luận tổng thể (Verdict):** **FAIL** *(Toàn bộ thành phần riêng của `S2-05` gồm `AssistantDrawer`, `Mewmew` 2-trong-1 và tự ẩn/khóa khi đang thi đều **PASS** trên cả 3 kích thước `360×800`, `390×844`, `1280×800`, nhưng luồng vào `/student` không có `?group=` bị **HTTP 500** do lỗi ranh giới RSC/Client của `S2-03`).*

## Bảng kết quả theo kịch bản

| Kịch bản | Nội dung kiểm tra | 360×800 | 390×844 | 1280×800 | Leak / Console / Net | Kết quả | Bằng chứng |
|---|---|---|---|---|---|---|---|
| `S205-0` (`/student` entry) | Vào trang chủ học viên `/student` (không có `?group=`) | HTTP 500 | HTTP 500 | HTTP 500 | 1 RSC Error / HTTP 500 | **FAIL** | `docs/checkpoints/evidence/S2-05/student-home-500-1280.png` |
| `S205-1` (`assistant-drawer`) | Nút nổi `.assistant-fab` (`Trợ giảng AI`) trên `/student/materials?group=...`, `/student/tests?group=...`, `/student?group=...`; mở/đóng `aside.assistant-drawer[role="dialog"]` bằng nút `Thu gọn` & phím `Escape`; không tràn ngang | PASS (`44px` cao, `360px` rộng) | PASS (`44px` cao, `390.4px` rộng) | PASS (`40px` cao desktop, `1280px` rộng) | Clean / `0` / `0` | **PASS** | `drawer-360.png`, `drawer-390.png`, `drawer-1280.png` |
| `S205-2` (`mewmew-2in1`) | Khung `aside.mewmew` 2 tab (`role="tablist"`): *Theo bài đang học* (gợi ý nhanh + cài đặt trí nhớ `Mewmew nhớ gì về bạn`) & *Tra cứu lớp & Hỏi GV* (hỏi tài liệu lớp + đính kèm ảnh + chuyển câu hỏi GV) trên `/student/materials?group=...` & `/student/practice?group=...` | PASS (`44px` tab, không tràn) | PASS (`44px` tab, không tràn) | PASS (`40.1px` tab desktop, không tràn) | Clean / `0` / `0` | **PASS** | `mewmew-360.png`, `mewmew-390.png`, `mewmew-1280.png` |
| `S205-3` (`exam-lock`) | Bắt đầu làm bài thi `Quiz S2 Lock` (chưa nộp) → `active_test_lock() = true`: `.assistant-fab` tự ẩn (`0` phần tử) trên mọi trang học; `aside.mewmew` ẩn tab/khung chat và hiện thông báo khóa `role="status"`; tài liệu ở trạng thái `Đang khóa` | PASS | PASS | PASS | Clean / `0` / `0` | **PASS** | `locked-360.png`, `locked-390.png`, `locked-1280.png` |
| `S205-4` (`leak-check`) | Quét HTML & phản hồi mạng không chứa `api_key`, `key_ciphertext`, `service_role`, `question_keys`, `sk-` | PASS | PASS | PASS | Clean (`0` match) | **PASS** | Đã kiểm trên toàn bộ trang đã mở |

## Chi tiết lỗi cần sửa (Reproduction — không tự sửa code trong bước QA)

### 1. [BLOCKER / S2-03 → chặn luồng vào `/student`] HTTP 500 trên `GET /student` (không có `?group=`)
- **Các bước tái hiện:**
  1. Đăng nhập bằng tài khoản học viên (`role = student`).
  2. Mở `http://localhost:3000/student` (hoặc bấm mục **Tuần học** trên thanh điều hướng trái khi URL không có `?group=`).
- **Kỳ vọng (Expected):** Trang hiển thị Dashboard danh sách lớp học (`StudentClassesOverview`) với HTTP 200.
- **Thực tế (Actual):** Trả về **HTTP 500** (`Chưa thể tải trang`) kèm lỗi Next.js RSC:
  `Error: Attempted to call computeClassSummaries() from the server but computeClassSummaries is on the client. It's not possible to invoke a client function from the server, it can only be rendered as a Component or passed to props of a Client Component. The above error occurred in the <StudentPage> component.`
- **Nguyên nhân gốc:** `src/app/student/page.tsx` (Server Component) gọi hàm thuần `computeClassSummaries()` được export từ `src/components/learning/student-dashboard.tsx` (có `"use client"` ở dòng 1). Cần tách `computeClassSummaries` và các kiểu dữ liệu thuần sang một file không có `"use client"` (hoặc tính bên trong `StudentClassesOverview`).

### 2. [MINOR UX / S2-04 + S2-05] Hiện đồng thời 2 khung Trợ giảng khi đang mở khung đọc tài liệu
- Trên `/student/materials?group=...`, khi học viên bấm **Mở học & ghi chú**, khung `Mewmew` 2-trong-1 đã hiển thị trực tiếp bên cạnh bài đọc (có sẵn tab *Tra cứu lớp & Hỏi GV*), nhưng nút nổi `.assistant-fab` (`✨ Trợ giảng AI`) ở góc phải dưới vẫn hiển thị song song (khác với `/student/practice` vốn ẩn `AssistantDrawer` vì đã có `Mewmew`).
