# Bảo mật & Pháp lý — Claude (Bạn duyệt)

## Mục tiêu
Không lộ key AI, đáp án hay dữ liệu học viên; tuân thủ luật dữ liệu cá nhân trước khi mở công khai.

## Pain point
- **T5:** giáo viên chỉ dám gắn key trả phí khi tin key không bị lộ.
- **T4:** đáp án lộ thì bài kiểm tra mất giá trị.

## Chỉ số
| Chỉ số | Mục tiêu |
|---|---|
| BLOCKER/HIGH trong audit mỗi mốc | 0 |
| Key xuất hiện trong Network/HTML/log | 0 |

## Kế hoạch
| # | Mốc | Việc | Ai | Bắt đầu khi |
|---|---|---|---|---|
| 1 | M0 | Quyết định: ai đăng ký cũng tự chọn vai trò giáo viên, giữ hay phải duyệt | Bạn | Ngay |
| 2 | M1 | Audit riêng **C-13** (kho key, RLS không policy) | Claude | C-13 xong |
| 3 | M2 | Audit riêng **C-15** (SSRF khi giáo viên nhập địa chỉ AI); kiểm tra key không lộ ở Network/HTML/log | Claude | C-15 xong |
| 4 | M3 | Đóng 3 lỗi MEDIUM của audit M0: **FIX-02**, **FIX-03**, **C-14** | Claude + Codex | Theo kế hoạch Dữ liệu/Backend |
| 5 | M4 | **LEGAL-01** *(đề xuất)*: chính sách quyền riêng tư (Nghị định 13/2023), điều khoản, sự đồng ý khi đăng ký | Claude soạn, Bạn duyệt | Trước REL-01 |
| 6 | Mỗi mốc | Audit toàn bộ thay đổi so với tag trước | Claude | Khi chạy checkpoint |
