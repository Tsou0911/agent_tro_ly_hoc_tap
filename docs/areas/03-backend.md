# Backend — Claude

## Mục tiêu
Mọi thao tác đi qua một đường an toàn: kiểm tra đăng nhập → kiểm tra dữ liệu vào → kiểm tra quyền → xử lý → trả JSON. Route gọi AI có giới hạn lượt.

## Pain point
- **T3:** gom lớp, tài liệu, bài kiểm tra, hộp thư, aim vào một API.
- **T5:** giới hạn lượt và chọn đúng key giữ chi phí AI trong tầm kiểm soát.
- **S1:** chat ổn định, lỗi AI được báo rõ bằng tiếng Việt.

## Chỉ số
| Chỉ số | Mục tiêu |
|---|---|
| Lỗi 5xx | < 1% request |
| Logic thuần có test | 100% |
| Route AI có rate limit theo ngày | 100% |

## Kế hoạch
| # | Mốc | Việc | Bắt đầu khi |
|---|---|---|---|
| 1 | M3 | Review **C-19** (SQL aim lặp lại của Claude) | Ngay |
| 2 | M3 | **C-18**: sửa `api/tests`, `skill_mastery`, `maxDuration` | Claude viết spec, làm được ngay |
| 3 | M1 | **C-14**: `resolveLlmConfig` 3 tầng, giới hạn lượt theo ngày (thay rate limit trong bộ nhớ), ghi token | C-12 + C-13 xong |
| 4 | M3 | **C-20**: logic aim theo kỳ, khớp SQL | C-19 merge (chen vào lúc chờ C-12/C-13) |
| 5 | M2 | **C-15**: API cài key + nút kiểm tra + danh sách host được phép | C-14 xong |
| 6 | M3 | **FIX-04** *(đề xuất)*: `.strict()`, `discriminatedUnion`, chặn upload thiếu `content-length` | Bất cứ lúc nào rảnh |
| 7 | M3 | Route cho **FIX-02**, **DATA-01** | Claude xong phần SQL |
| 8 | M3 | **C-10**: deploy (xem [Hạ tầng](01-infra-ops.md)) | Xong M2 và CP-04 |
