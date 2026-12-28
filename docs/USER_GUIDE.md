# Hướng dẫn sử dụng LinguaCompanion

LinguaCompanion giúp giáo viên tổ chức lớp ngoại ngữ và giúp sinh viên tự học theo chu trình **Lên kế hoạch → Luyện tập → Nhìn lại**. Gia sư AI chỉ trả lời dựa trên tài liệu giáo viên tải lên và luôn ghi rõ nguồn.

- [Phần A — Giáo viên](#phần-a--giáo-viên)
- [Phần B — Sinh viên](#phần-b--sinh-viên)
- [Phần C — Câu hỏi thường gặp](#phần-c--câu-hỏi-thường-gặp)

Muốn biết hệ thống xử lý bên trong ra sao, xem [WORKFLOW.md](WORKFLOW.md).

---

## Bắt đầu: tạo tài khoản

1. Mở trang web của lớp, chọn **Tạo tài khoản**.
2. Nhập họ tên, email, mật khẩu và chọn vai trò **Giáo viên** hoặc **Sinh viên**. Vai trò không đổi được sau khi đăng ký, nên chọn đúng ngay từ đầu.
3. Nếu hệ thống yêu cầu, mở email xác nhận **bằng chính trình duyệt đã dùng để đăng ký**.
4. Sau khi đăng nhập, bạn được đưa thẳng tới trang của vai trò mình.

> Nên dùng Chrome hoặc Edge bản mới. Micro, camera và giọng đọc cần trang chạy trên HTTPS (hoặc localhost) và bạn cho phép quyền truy cập.

---

## Phần A — Giáo viên

Thanh bên trái có ba mục: **Lớp học**, **Bài kiểm tra**, **Hộp thư**. Số màu cạnh **Hộp thư** là số câu hỏi đang chờ bạn trả lời.

### A1. Tạo lớp và mời sinh viên

1. Vào **Lớp học** → nhập **Tên lớp** (ví dụ "Tiếng Anh giao tiếp A2") và **Ngôn ngữ học** (ví dụ "English") → **Tạo lớp**.
2. Lớp mới hiện kèm mã 6 ký tự. Chọn một cách mời:
   - **Sao chép link mời** rồi gửi qua Zalo, email, nhóm lớp.
   - **Xem mã QR** để chiếu lên màn hình, hoặc **Tải ảnh QR (PNG)** để in.
   - Đọc mã lớp để sinh viên tự nhập.
3. Bấm tên lớp để mở trang quản lý với sáu thẻ: **Thành viên · Mục tiêu · Tài liệu · Bài kiểm tra · Câu hỏi · Tiến độ**.
4. Thẻ **Thành viên** liệt kê người đã tham gia. **Xóa khỏi lớp** để gỡ một sinh viên.

### A2. Đặt mục tiêu (Aim)

Aim là chỉ tiêu cả lớp cần đạt trong một khoảng ngày. Tiến độ được hệ thống tự tính từ hoạt động thật của sinh viên.

1. Thẻ **Mục tiêu** → điền **Tên mục tiêu**, mô tả, ngày **Bắt đầu** và **Kết thúc**.
2. Điền chỉ tiêu, để 0 cho chỉ tiêu không dùng (cần ít nhất một chỉ tiêu lớn hơn 0):

   | Ô | Ý nghĩa |
   |---|---|
   | **Số bài kiểm tra** + **Điểm đạt / 100** | Số bài kiểm tra cần đạt từ ngưỡng điểm trở lên, đã được chấm |
   | **Bài nghe** | Số lượt luyện nghe hoàn thành |
   | **Bài viết** | Số lượt luyện viết hoàn thành |
   | **Phút nói** | Tổng số phút nói vào micro trong luyện nói |

3. **Lưu mục tiêu**.

Cách tính: mỗi chỉ tiêu đóng góp tối đa 100%, rồi lấy trung bình. Ví dụ Aim "1 bài ≥ 70 điểm + 2 bài nghe": sinh viên có một bài 80 điểm và một bài nghe đạt **75%**. Ngày tính theo giờ Việt Nam, gồm cả ngày bắt đầu và kết thúc.

### A3. Tải tài liệu cho gia sư AI

1. Thẻ **Tài liệu** → chọn tệp **PDF, DOCX, TXT hoặc MD**, tối đa **4 MiB** mỗi tệp.
2. Hệ thống trích chữ và chia thành các đoạn đánh số. Sinh viên sẽ thấy trích dẫn dạng `[Nguồn: bai-hoc.pdf - Đoạn 2]`.
3. **Xóa** để gỡ tài liệu. Gia sư sẽ không dùng nội dung đó nữa.

Mẹo để gia sư trả lời tốt:

- Dùng PDF có thể bôi đen chữ. PDF chụp/scan không có chữ nên gia sư không đọc được — hãy chuyển sang DOCX trước.
- Mỗi tệp nên xoay quanh một chủ đề, có tiêu đề rõ ràng.
- Thấy nhiều câu hỏi bị chuyển vào **Hộp thư** vì "không tìm thấy tài liệu"? Đó là dấu hiệu nên bổ sung tài liệu về chủ đề đó.

### A4. Soạn, công bố và chấm bài kiểm tra

**Soạn đề** (mục **Bài kiểm tra** hoặc thẻ **Bài kiểm tra** của lớp → **Tạo bài kiểm tra mới**):

1. Nhập **Tên bài kiểm tra**, **Hướng dẫn làm bài**. Tùy chọn **Hạn nộp** và **Thời gian làm (phút)**.
2. Với mỗi câu chọn **Loại câu hỏi** và **Điểm tối đa**:
   - **Trắc nghiệm**: nhập các lựa chọn, mỗi dòng một đáp án. **Đáp án đúng** phải gõ giống hệt một lựa chọn.
   - **Trả lời ngắn**: nhập **Đáp án đúng**. Hệ thống bỏ qua chữ hoa/thường và khoảng trắng hai đầu.
   - **Tự luận**: nhập **Tiêu chí chấm** để tự bạn dùng khi chấm.
3. **Thêm câu hỏi** / **Xóa câu** tùy ý.
4. Giữ chọn **Công bố cho sinh viên ngay**, hoặc bỏ chọn để lưu bản nháp rồi bấm **Công bố bài** sau. Đã công bố thì không thu hồi được, hãy soát đề kỹ trước.
5. **Lưu bài kiểm tra**.

**Thời gian làm bài**: hạn của mỗi sinh viên là thời điểm sớm hơn giữa **Hạn nộp** và *lúc mở đề lần đầu + Thời gian làm*. Sinh viên tải lại trang không được cộng thêm giờ.

**Chấm bài**:

- Bài chỉ có trắc nghiệm và trả lời ngắn: chấm tự động ngay khi nộp.
- Bài có tự luận: hiện **Chờ chấm**. Mở bài nộp, đọc câu trả lời cạnh tiêu chí chấm, nhập **Điểm toàn bài (thang 100)** → **Lưu điểm**. Có thể sửa điểm sau đó.
- Chỉ bài **Đã chấm** mới được tính vào Aim.

Sinh viên **không bao giờ** thấy đáp án hay tiêu chí chấm.

**Sai đáp án sau khi công bố:** ở trang **Bài kiểm tra**, mở **Xem đề và hướng dẫn chấm** → **Sửa đáp án**. Mọi bài đã nộp được chấm lại ngay; điểm bạn đã nhập tay giữ nguyên. **Xóa bài kiểm tra** chỉ dùng được khi chưa có sinh viên nào bắt đầu làm.

### A5. Trả lời Hộp thư

Câu hỏi đến Hộp thư theo hai đường: gia sư AI tự chuyển khi tài liệu không có câu trả lời, hoặc sinh viên bấm **Hỏi thêm giáo viên**.

1. Vào **Hộp thư**, chọn lớp. Câu **Chờ trả lời** nằm trên.
2. Mở **Trao đổi với trợ giảng** để xem lý do AI chuyển hoặc câu trả lời AI đã đưa.
3. Nhập **Phản hồi của giáo viên** → **Gửi phản hồi**. Sinh viên thấy câu trả lời trong trang Gia sư AI.

### A6. Theo dõi tiến độ

- Trang **Lớp học** có bốn chỉ số: số lớp, số sinh viên, **Câu hỏi chờ trả lời** và **Bài nộp trễ** (sinh viên chưa nộp bài đã quá hạn).
- Thẻ **Tiến độ** của lớp hiển thị % Aim của từng sinh viên cùng số liệu thực tế (bài đạt, lượt nghe, lượt viết, phút nói).
- Nhật ký tuần của sinh viên là riêng tư, giáo viên không đọc được.

---

## Phần B — Sinh viên

Thanh bên trái có bốn mục: **Tuần học · Gia sư AI · Luyện tập · Bài kiểm tra**. Nếu bạn học nhiều lớp, chọn lớp ở hàng thẻ phía trên mỗi trang.

### B1. Tham gia lớp

Chọn một trong ba cách:

- **Mở link mời** giáo viên gửi. Nếu chưa đăng nhập, bấm **Đăng nhập** hoặc **Tạo tài khoản** ngay trên trang đó; xong sẽ quay lại đúng lời mời. Kiểm tra tên lớp rồi bấm **Tham gia lớp**.
- **Nhập mã**: trang **Tuần học** → ô **Mã lớp** → **Tham gia lớp**. Viết hoa hay thường đều được.
- **Quét QR**: trang **Tuần học** → **Quét mã QR / Nhập mã lớp** để dùng camera, hoặc **Hoặc tải ảnh có mã QR**.

Tham gia lại cùng lớp không tạo bản trùng.

### B2. Lên kế hoạch tuần (Plan)

Trang **Tuần học** → khung nhật ký tuần → phần **Plan** → ghi **Mục tiêu cá nhân, mỗi dòng một mục** (ví dụ "Kể lại một đoạn hội thoại bằng lời của mình") → **Lưu nhật ký**.

Cùng trang có:

- **Mục tiêu của lớp** (Aim) và % hoàn thành của bạn.
- **Thành thạo kỹ năng**: mức từng kỹ năng, tăng dần sau mỗi lượt luyện tập.

### B3. Hỏi Gia sư AI

1. Vào **Gia sư AI**, nhập **Câu hỏi về tài liệu** → **Gửi câu hỏi**.
2. Có thể **Đính kèm ảnh** (JPG, PNG, WEBP) như ảnh chụp trang sách. Nếu máy chủ không đọc được ảnh, trình duyệt tự đọc chữ trong ảnh; lần đầu sẽ mất thêm thời gian tải dữ liệu.
3. Kết quả có bốn dạng:

   | Bạn nhận được | Nghĩa là |
   |---|---|
   | Câu trả lời kèm `[Nguồn: tệp - Đoạn n]` | Lấy từ tài liệu lớp. Mở tài liệu đó để đọc thêm. |
   | "Đã tự động chuyển giáo viên" | Tài liệu chưa có câu trả lời. Giáo viên sẽ phản hồi trong Hộp thư. |
   | Lời từ chối kèm gợi ý từng bước | Bạn đang nhờ làm hộ bài. Gia sư chỉ hướng dẫn cách làm. |
   | Lời từ chối lịch sự | Câu hỏi nằm ngoài nội dung môn học. |

4. Chưa hài lòng với câu trả lời? Bấm **Hỏi thêm giáo viên**.
5. Có thể hỏi tiếp theo câu trước, ví dụ "cho thêm ví dụ", "giải thích ý 2". Gia sư nhớ tối đa 6 lượt gần nhất. Lịch sử trò chuyện còn nguyên khi bạn tải lại trang.
6. Gia sư cũng trả lời được câu hỏi về việc học của chính bạn, ví dụ "tuần này mình còn thiếu gì?" hay "vì sao câu 3 bài kiểm tra tuần trước mình sai?" (chỉ sau hạn nộp của bài đó). Phần lấy từ dữ liệu của bạn có nhãn **Dữ liệu của bạn**. Gia sư không bao giờ nói thẳng đáp án đúng. Thẻ **Luyện ngay** mở trang Luyện tập với kỹ năng và chủ đề đã chọn sẵn. Dòng **Đã tra cứu** cho biết gia sư đã tìm những gì trong tài liệu.

**Riêng tư:** giáo viên không đọc được lịch sử trò chuyện của bạn với gia sư. Giáo viên chỉ thấy những câu được chuyển vào Hộp thư.

Hỏi tốt hơn bằng cách dùng đúng từ, cụm từ có trong tài liệu, ví dụ "Đoạn hội thoại dùng cách nào để đưa ra lời đề nghị?". Mỗi người có tối đa khoảng 20 lượt hỏi AI mỗi phút.

### B4. Luyện tập

Vào **Luyện tập**, chọn chế độ:

- **Nghe** → **Phát đoạn nghe** (có **Nghe lại**). Ghi ý chính bằng lời của bạn → **Hoàn thành và xem phản hồi**.
- **Nói nhập vai** → **Bắt đầu hội thoại** → **Dùng micro** hoặc gõ vào **Lời thoại của bạn** → **Gửi lời thoại**. AI đáp 1–2 câu, có nút **Nghe câu trả lời**. Kết thúc bằng **Hoàn thành và xem phản hồi**. *Phút nói chỉ được tính khi micro nhận được lời thoại.*
- **Viết** → viết theo đề trong **Bài viết của bạn** → **Hoàn thành và xem phản hồi**.

Mỗi lần hoàn thành được ghi một lượt vào **Lượt luyện gần đây** và tính vào Aim. Trình duyệt không hỗ trợ giọng nói thì bạn vẫn luyện được bằng cách gõ chữ.

### B5. Làm bài kiểm tra

1. Vào **Bài kiểm tra**, chọn bài → **Bắt đầu / tiếp tục**. Đồng hồ bắt đầu chạy từ lần mở đầu tiên, tải lại trang không dừng đồng hồ.
2. Trả lời từng câu → **Nộp bài**. Nếu còn câu bỏ trống, hệ thống hỏi lại; chọn **Tiếp tục làm bài** để quay lại.
3. Mỗi bài chỉ nộp **một lần**. Sau hạn nút hiện **Đã hết hạn nộp**.
4. Bài không có tự luận có điểm ngay. Bài có tự luận hiện điểm tạm và **Chờ chấm** cho tới khi giáo viên chấm.

### B6. Nhìn lại cuối tuần (Reflect)

Trang **Tuần học** → phần **Reflect** → điền **Điều đã làm tốt**, **Điều còn khó**, **Hành động cho tuần tới** → **Lưu nhật ký**. Lưu nhiều lần trong tuần chỉ cập nhật cùng một bản. Nhật ký các tuần trước hiện ngay bên dưới. Chỉ bạn đọc được nhật ký của mình.

---

## Phần C — Câu hỏi thường gặp

| Vấn đề | Cách xử lý |
|---|---|
| Đăng ký xong nhưng không vào được | Mở email xác nhận bằng cùng trình duyệt đã đăng ký, rồi đăng nhập lại. |
| Chọn nhầm vai trò | Vai trò không đổi được. Tạo tài khoản mới bằng email khác, hoặc nhờ quản trị viên. |
| "Mã lớp không tồn tại" hoặc "Mã lớp gồm 6 hoặc 8 chữ cái, chữ số" | Mã gồm 6 hoặc 8 chữ/số, không dấu, không ký tự đặc biệt. Hỏi lại giáo viên mã đúng. |
| Mở link mời bằng tài khoản giáo viên | Link mời chỉ dành cho tài khoản sinh viên. |
| Gia sư luôn chuyển giáo viên | Lớp chưa có tài liệu, hoặc tài liệu là PDF scan. Giáo viên tải bản có chữ. |
| Không bật được micro / camera | Cho phép quyền trong trình duyệt, dùng trang HTTPS. Có thể gõ chữ hoặc tải ảnh QR thay thế. |
| Không nghe được giọng đọc | Trình duyệt thiếu giọng cho ngôn ngữ đó. Thử Chrome/Edge hoặc cài thêm giọng đọc trong hệ điều hành. |
| "Bạn gửi quá nhiều yêu cầu" | Đợi khoảng một phút rồi thử lại. |
| AI báo bận hoặc lỗi kết nối | Dịch vụ AI tạm hết lượt. Bài kiểm tra, tiến độ và nhật ký vẫn dùng bình thường. Báo giáo viên nếu kéo dài. |
| Tiến độ Aim không tăng | Kiểm tra hoạt động nằm trong khoảng ngày của Aim, bài kiểm tra đã được chấm và đạt ngưỡng, và luyện nói có dùng micro. |
