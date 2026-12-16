# LinguaCompanion — Thị trường và các mảng

Ai làm vai trò nào: [TEAM.md](../TEAM.md).

Nền tảng cho **giáo viên ngoại ngữ dạy lớp nhỏ**: gom lớp, tài liệu, bài kiểm tra và mục tiêu tự học vào một chỗ, kèm **gia sư AI chỉ trả lời theo tài liệu của giáo viên, có trích dẫn, không làm bài hộ**.

## Pain point (giả thuyết, kiểm chứng ở REL-01)

**Giáo viên**
| # | Pain point | Sản phẩm giải quyết bằng |
|---|---|---|
| T1 | Học viên hỏi lặp lại ngoài giờ | AI trả lời theo tài liệu, câu khó chuyển vào Hộp thư |
| T2 | Không biết học viên có tự học không | Aim theo ngày/tuần, tiến độ tính tự động |
| T3 | Dùng rời rạc Drive, Google Forms, Zalo | Một nơi cho lớp, tài liệu, bài kiểm tra, hộp thư |
| T4 | Học viên dùng chatbot chung làm hộ, lệch giáo trình | AI bám tài liệu, trích dẫn, từ chối làm hộ |
| T5 | LMS/AI tính tiền theo đầu học viên, đắt | Giáo viên tự gắn key (có loại miễn phí); hết key vẫn chạy chế độ không AI |

**Học viên**
| # | Pain point | Sản phẩm giải quyết bằng |
|---|---|---|
| S1 | Ngại hỏi, chờ lâu | Hỏi AI bất cứ lúc nào |
| S2 | Ít cơ hội luyện nghe/nói/viết | Luyện tập có phản hồi ngay |
| S3 | Thiếu mục tiêu ngắn hạn | Aim theo ngày/tuần, chuỗi ngày |
| S4 | Học trên điện thoại | Giao diện 360/390px |

## Các mảng

| Mảng | Phụ trách | Mục tiêu | Pain point |
|---|---|---|---|
| [Hạ tầng & Vận hành](01-infra-ops.md) | Codex + Bạn | Chạy 24/7, chi phí đo được theo học viên, biết lỗi trước người dùng | T5, S4 |
| [Dữ liệu](02-data.md) | Claude | Đúng, đúng người đọc, đo được việc học | T2, S3, T4 |
| [Backend](03-backend.md) | Codex | Mọi thao tác an toàn, có giới hạn | T3, T5, S1 |
| [Frontend](04-frontend.md) | Antigravity | Ít bước, dùng tốt trên điện thoại | T3, T5, S1–S4 |
| [AI](05-ai.md) | Claude | Đúng tài liệu, có trích dẫn, không làm hộ, rẻ | T1, T4, T5 |
| [Bảo mật & Pháp lý](06-security-legal.md) | Claude, Bạn duyệt | Không lộ key/đáp án/dữ liệu, đúng luật | T4, T5 |

## Kế hoạch chung: ai làm gì ở mỗi mốc

| Mốc | Claude (Dữ liệu, AI, Bảo mật) | Codex (Backend, Hạ tầng) | Antigravity (Frontend) | Bạn |
|---|---|---|---|---|
| **M0** (ngay) | Sửa `task-status.json` | — | — | Xác nhận CI, ký M0, quyết định vai trò giáo viên |
| **M1** | C-12, C-13 | Review C-19, C-18, C-20; sau đó C-14 | CP-04 | Merge spec C-12/C-13 |
| **M2** | C-17, audit C-15 | C-15 | C-16 | Tạo Vercel, Supabase, SMTP |
| **M3** | FIX-02/03, DATA-01, AI-01 | C-10, OPS-02, FIX-04 | C-21, QA trên Preview | OPS-03 |
| **M4** | LEGAL-01 | Sửa lỗi phát sinh khi chạy thử | Trang hướng dẫn key, LEGAL-01 | REL-01 |
| **M5** | C-22 … C-35 | C-34 | C-26, C-31, C-32, C-36 | Bật `TUTOR_MODE=agent` |
| **M6–M8** | SQL/RLS, integrity score | Route exam/telemetry, load test | Exam UI, watermark, trang hậu kiểm | Duyệt D1–D7 ([PLATFORM_DESIGN.md](../PLATFORM_DESIGN.md)) |

Kế hoạch chi tiết, kèm điều kiện bắt đầu của từng việc, nằm trong file của mỗi mảng.

## Chỉ số chung
**Số học viên tự học ít nhất 3 ngày mỗi tuần.**

## Kiểm chứng ở REL-01
| Giả thuyết | Coi là đúng khi |
|---|---|
| T1 | ≥ 5 câu hỏi ngoài giờ/học viên/tuần |
| T2 + S3 | ≥ 50% học viên đạt ít nhất 1 kỳ aim |
| T4 | Giáo viên tin AI này hơn chatbot chung |
| T5 | Giáo viên tự gắn key miễn phí trong ≤ 3 phút |
