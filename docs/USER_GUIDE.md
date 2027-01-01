# Hướng dẫn sử dụng LinguaCompanion

LinguaCompanion giúp giáo viên tổ chức lớp ngoại ngữ và giúp học viên tự học theo chu trình **Lên kế hoạch → Luyện tập → Nhìn lại**. Trợ giảng AI chỉ trả lời dựa trên tài liệu giáo viên tải lên và luôn ghi rõ nguồn.

- [Phần A — Giáo viên](#phần-a--giáo-viên)
- [Phần B — Học viên](#phần-b--học-viên)
- [Phần C — Câu hỏi thường gặp](#phần-c--câu-hỏi-thường-gặp)

Muốn biết hệ thống xử lý bên trong ra sao, xem [WORKFLOW.md](WORKFLOW.md).

---

## Bắt đầu: tạo tài khoản

1. Mở trang web của lớp, chọn **Tạo tài khoản**.
2. Nhập họ tên, email, mật khẩu và chọn vai trò **Giáo viên** hoặc **Học viên**. Vai trò không đổi được sau khi đăng ký, nên chọn đúng ngay từ đầu.
3. Nếu hệ thống yêu cầu, mở email xác nhận **bằng chính trình duyệt đã dùng để đăng ký**.
4. Sau khi đăng nhập, bạn được đưa thẳng tới trang của vai trò mình.

> Nên dùng Chrome hoặc Edge bản mới. Micro, camera và giọng đọc cần trang chạy trên HTTPS (hoặc localhost) và bạn cho phép quyền truy cập.

---

## Phần A — Giáo viên

Thanh bên trái có bốn mục: **Lớp học**, **Bài kiểm tra**, **Hộp thư**, **Kết nối AI**. Số màu cạnh **Hộp thư** là số câu hỏi đang chờ bạn trả lời.

### A1. Tạo lớp và mời học viên

1. Vào **Lớp học** → nhập **Tên lớp** (ví dụ "Tiếng Anh giao tiếp A2") và chọn **Ngôn ngữ học** (Anh, Trung, Nhật, Hàn hoặc Đức) → **Tạo lớp**.
2. Lớp mới hiện kèm mã 8 ký tự. Chọn một cách mời:
   - **Sao chép link mời** rồi gửi qua Zalo, email, nhóm lớp.
   - **Xem mã QR** để chiếu lên màn hình, hoặc **Tải ảnh QR (PNG)** để in.
   - Đọc mã lớp để học viên tự nhập.
3. Bấm tên lớp để mở trang quản lý với tám thẻ: **Thành viên · Mục tiêu · Tài liệu · Bài kiểm tra · Câu hỏi · Mẹo · Tiến độ · Báo cáo tuần**.
4. Thẻ **Thành viên** liệt kê người đã tham gia. **Xóa khỏi lớp** để gỡ một học viên.
5. Khung **Cài đặt tham gia lớp** (cũng ở thẻ Thành viên): chọn **Giáo viên duyệt từng người** nếu muốn tự duyệt (tên hiện ở mục **Chờ duyệt**), đặt hạn cho link mời, **Khóa lớp** khi đã đủ người, hoặc **Đổi mã lớp** khi mã bị lộ (link và QR cũ hết tác dụng).

### A2. Đặt mục tiêu (Aim)

Aim là chỉ tiêu cả lớp cần đạt trong một khoảng ngày. Tiến độ được hệ thống tự tính từ hoạt động thật của học viên.

1. Thẻ **Mục tiêu** → điền **Tên mục tiêu**, mô tả, ngày **Bắt đầu** và **Kết thúc**. Ô **Lặp lại** cho phép đặt mục tiêu một lần, mỗi ngày hoặc mỗi tuần.
2. Điền chỉ tiêu, để 0 cho chỉ tiêu không dùng (cần ít nhất một chỉ tiêu lớn hơn 0):

   | Ô | Ý nghĩa |
   |---|---|
   | **Số bài kiểm tra** + **Điểm đạt / 100** | Số bài kiểm tra cần đạt từ ngưỡng điểm trở lên, đã được chấm |
   | **Bài nghe** | Số lượt luyện nghe hoàn thành |
   | **Bài viết** | Số lượt luyện viết hoàn thành |
   | **Phút nói** | Tổng số phút nói vào micro trong luyện nói |

3. **Lưu mục tiêu**.

Cách tính: mỗi chỉ tiêu đóng góp tối đa 100%, rồi lấy trung bình. Ví dụ Aim "1 bài ≥ 70 điểm + 2 bài nghe": học viên có một bài 80 điểm và một bài nghe đạt **75%**. Ngày tính theo giờ Việt Nam, gồm cả ngày bắt đầu và kết thúc.

### A3. Tải tài liệu cho trợ giảng AI

1. Thẻ **Tài liệu** → chọn tệp **PDF, DOCX, TXT, MD**, audio **MP3/WAV** hoặc phụ đề **VTT/SRT**, tối đa **4 MiB** mỗi tệp.
2. Hệ thống trích chữ và chia thành các đoạn đánh số. Học viên sẽ thấy trích dẫn dạng `[Nguồn: bai-hoc.pdf - Đoạn 2]`.
3. **Lịch mở cho học viên**: chọn thời điểm mở, hoặc bắt học xong một bài khác trước. Học viên và AI chỉ thấy tài liệu đã mở.
4. **Bộ luyện đọc (câu hỏi & từ khóa)**: bấm **Sinh 5 câu hỏi bằng AI** hoặc **Sinh từ khóa bằng AI**, đọc lại và sửa, **Lưu nháp**, rồi **Mở cho lớp**. AI chỉ chạy một lần, cả lớp dùng chung.
5. **Xóa** để gỡ tài liệu. Trợ giảng sẽ không dùng nội dung đó nữa.
6. Thẻ **Mẹo**: ghi cách nhớ hoặc lưu ý của bạn (tối đa 500 ký tự), gắn vào cả lớp, một tài liệu hoặc một câu hỏi. Mewmew dùng mẹo này khi giải thích. Học viên đọc được nguyên văn nên đừng ghi đáp án.

Mẹo để trợ giảng trả lời tốt:

- Dùng PDF có thể bôi đen chữ. PDF chụp/scan không có chữ nên trợ giảng không đọc được — hãy chuyển sang DOCX trước.
- Mỗi tệp nên xoay quanh một chủ đề, có tiêu đề rõ ràng.
- Thấy nhiều câu hỏi bị chuyển vào **Hộp thư** vì "không tìm thấy tài liệu"? Đó là dấu hiệu nên bổ sung tài liệu về chủ đề đó.

### A4. Soạn, công bố và chấm bài kiểm tra

**Soạn đề** (mục **Bài kiểm tra** hoặc thẻ **Bài kiểm tra** của lớp → **Tạo bài kiểm tra mới**):

1. Nhập **Tên bài kiểm tra**, **Hướng dẫn làm bài**. Tùy chọn **Hạn nộp** và **Thời gian làm (phút)**.
2. Với mỗi câu chọn **Loại câu hỏi** và **Điểm tối đa**:
   - **Trắc nghiệm**: nhập các lựa chọn, mỗi dòng một đáp án. **Đáp án đúng** phải gõ giống hệt một lựa chọn.
   - **Trả lời ngắn**: nhập **Đáp án đúng**. Hệ thống bỏ qua chữ hoa/thường và khoảng trắng hai đầu.
   - **Tự luận**: nhập **Tiêu chí chấm** để tự bạn dùng khi chấm.
   Ngoài ra có câu điền chỗ trống, đọc hiểu, nghe và nói; **Thêm phần thi** để gắn bài đọc hoặc audio cho một nhóm câu.
3. **Thêm câu hỏi** / **Xóa câu** tùy ý. Muốn nhanh hơn, mở hai khung phía trên biểu mẫu: nhập đề từ tệp PDF (kèm PDF đáp án nếu có), hoặc để AI đề xuất câu hỏi từ tài liệu lớp. Luôn đọc lại trước khi lưu.
4. Giữ chọn **Công bố cho học viên ngay**, hoặc bỏ chọn để lưu bản nháp rồi bấm **Công bố bài** sau. Đã công bố thì không thu hồi được, hãy soát đề kỹ trước.
5. **Lưu bài kiểm tra**.

**Thời gian làm bài**: hạn của mỗi học viên là thời điểm sớm hơn giữa **Hạn nộp** và *lúc mở đề lần đầu + Thời gian làm*. Học viên tải lại trang không được cộng thêm giờ.

**Cài đặt phòng thi** (tùy chọn): đảo câu hỏi, đảo lựa chọn, và **Chế độ khóa**. Chọn **Khóa trên trình duyệt** để chặn sao chép, dán và ghi lại mỗi lần học viên rời trang; học viên phải đồng ý trước khi vào thi.

**Chấm bài**:

- Bài chỉ có trắc nghiệm và trả lời ngắn: chấm tự động ngay khi nộp.
- Bài có tự luận: hiện **Chờ chấm**. Mở bài nộp, đọc câu trả lời cạnh tiêu chí chấm, nhập **Điểm toàn bài (thang 100)** → **Lưu điểm**. Có thể sửa điểm sau đó.
- Chỉ bài **Đã chấm** mới được tính vào Aim.

Học viên **không bao giờ** thấy đáp án hay tiêu chí chấm.

**Sai đáp án sau khi công bố:** ở trang **Bài kiểm tra**, mở **Xem đề và hướng dẫn chấm** → **Sửa đáp án**. Mọi bài đã nộp được chấm lại ngay; điểm bạn đã nhập tay giữ nguyên. **Xóa bài kiểm tra** chỉ dùng được khi chưa có học viên nào bắt đầu làm.

**Hậu kiểm** (chỉ với đề có giám sát): bấm **Hậu kiểm** dưới tên đề. Bài rủi ro cao xếp trước; **Xem dòng thời gian** cho biết từng lần rời trang. Chọn quyết định rồi **Lưu quyết định**: chỉ bạn quyết định, hệ thống không tự đổi điểm. Bài bị khóa giữa chừng thì bấm **Cho thi tiếp**.

### A5. Trả lời Hộp thư

Câu hỏi đến Hộp thư theo hai đường: trợ giảng AI tự chuyển khi tài liệu không có câu trả lời, hoặc học viên bấm **Hỏi thêm giáo viên**.

1. Vào **Hộp thư**, chọn lớp. Câu **Chờ trả lời** nằm trên.
2. Mở **Trao đổi với trợ giảng** để xem lý do AI chuyển hoặc câu trả lời AI đã đưa.
3. Nhập **Phản hồi của giáo viên**, hoặc bấm **Soạn nháp** để AI viết sẵn từ tài liệu lớp rồi bạn sửa → **Gửi phản hồi**. Học viên thấy câu trả lời trong trang Trợ giảng AI.

### A6. Theo dõi tiến độ

- Trang **Lớp học** có ba chỉ số: số lớp, **Câu hỏi chờ trả lời** và **Bài nộp trễ** (học viên chưa nộp bài đã quá hạn).
- Thẻ **Tiến độ** của lớp hiển thị % Aim của từng học viên cùng số liệu thực tế (bài đạt, lượt nghe, lượt viết, phút nói).
- Khung **Học viên cần chú ý** (thẻ **Tiến độ**) nêu bạn nào chậm tiến độ, lâu không học hoặc có bài quá hạn.
- Thẻ **Báo cáo tuần**: **Tạo báo cáo** cho số liệu cả tuần kèm nhận xét của AI; **Xem thống kê** cho biết tài liệu nào được hỏi nhiều (ẩn khi lớp có dưới 5 học viên).
- Nhật ký tuần của học viên là riêng tư, giáo viên không đọc được.

### A7. Kết nối AI (không bắt buộc)

Không có key, mỗi lớp dùng tối đa 50 lượt AI thử mỗi ngày. Cần nhiều hơn: mục **Kết nối AI** → chọn nhà cung cấp → dán API key, nhập tên model và số lượt tối đa mỗi lớp mỗi ngày → **Lưu và kiểm tra**. Key được mã hóa và không hiện lại.

---

## Phần B — Học viên

Thanh bên trái có ba mục: **Tổng quan · Tự học · Lớp học**. Bấm tên lớp để vào lớp; trong lớp có bốn mục: **Tổng quan tuần · Tài liệu · Luyện tập · Bài kiểm tra**. Nút **Trợ giảng AI** ở góc màn hình mở được ở hầu hết các trang.

### B1. Tham gia lớp

Chọn một trong ba cách:

- **Mở link mời** giáo viên gửi. Nếu chưa đăng nhập, bấm **Đăng nhập** hoặc **Tạo tài khoản** ngay trên trang đó; xong sẽ quay lại đúng lời mời. Kiểm tra tên lớp rồi bấm **Tham gia lớp**.
- **Nhập mã**: trang **Tổng quan** → **Quét mã QR / Nhập mã lớp** (đã có lớp thì bấm **Tham gia lớp mới**) → nhập **Mã lớp** → **Tham gia lớp**. Viết hoa hay thường đều được.
- **Quét QR**: cũng ở khung đó, bấm **Mở camera**, hoặc chọn **Hoặc tải ảnh có mã QR**.

Tham gia lại cùng lớp không tạo bản trùng. Nếu lớp cần duyệt, bạn chờ giáo viên bấm **Duyệt** rồi mới vào được.

### B2. Lên kế hoạch tuần (Plan)

Mục **Tổng quan tuần** của lớp → khung **Nhật ký tuần** → phần **Plan** → ghi **Mục tiêu cá nhân, mỗi dòng một mục** (ví dụ "Kể lại một đoạn hội thoại bằng lời của mình") → **Lưu nhật ký**.

Cùng trang có:

- **Mục tiêu của lớp** (Aim) và % hoàn thành của bạn.
- **Kế hoạch tuần này**: nhập số phút mỗi ngày → **Lập kế hoạch**. Hệ thống chia kỹ năng theo ngày, ưu tiên kỹ năng yếu; việc làm xong tự được đánh dấu.
- **Thành thạo kỹ năng**: mức từng kỹ năng, tăng dần sau mỗi lượt luyện tập.

### B3. Hỏi Trợ giảng AI

1. Bấm nút **Trợ giảng AI** → **Tra cứu lớp & Hỏi GV**, nhập **Câu hỏi về tài liệu** → **Gửi câu hỏi**.
2. Có thể **Đính kèm ảnh** (JPG, PNG, WEBP) như ảnh chụp trang sách. Nếu máy chủ không đọc được ảnh, trình duyệt tự đọc chữ trong ảnh; lần đầu sẽ mất thêm thời gian tải dữ liệu.
3. Kết quả có bốn dạng:

   | Bạn nhận được | Nghĩa là |
   |---|---|
   | Câu trả lời kèm `[Nguồn: tệp - Đoạn n]` | Lấy từ tài liệu lớp. Mở tài liệu đó để đọc thêm. |
   | "Đã tự động chuyển giáo viên" | Tài liệu chưa có câu trả lời. Giáo viên sẽ phản hồi trong Hộp thư. |
   | Lời từ chối kèm gợi ý từng bước | Bạn đang nhờ làm hộ bài. Trợ giảng chỉ hướng dẫn cách làm. |
   | Lời từ chối lịch sự | Câu hỏi nằm ngoài nội dung môn học. |

4. Chưa hài lòng với câu trả lời? Bấm **Hỏi thêm giáo viên**.
5. Có thể hỏi tiếp theo câu trước, ví dụ "cho thêm ví dụ", "giải thích ý 2". Trợ giảng nhớ tối đa 6 lượt gần nhất. Lịch sử trò chuyện còn nguyên khi bạn tải lại trang.
6. Trợ giảng cũng trả lời được câu hỏi về việc học của chính bạn, ví dụ "tuần này mình còn thiếu gì?" hay "vì sao câu 3 bài kiểm tra tuần trước mình sai?" (chỉ sau hạn nộp của bài đó). Phần lấy từ dữ liệu của bạn có nhãn **Dữ liệu của bạn**. Trợ giảng không bao giờ nói thẳng đáp án đúng. Thẻ **Luyện ngay** mở trang Luyện tập với kỹ năng và chủ đề đã chọn sẵn. Dòng **Đã tra cứu** cho biết trợ giảng đã tìm những gì trong tài liệu.

**Riêng tư:** giáo viên không đọc được lịch sử trò chuyện của bạn với trợ giảng. Giáo viên chỉ thấy những câu được chuyển vào Hộp thư.

Hỏi tốt hơn bằng cách dùng đúng từ, cụm từ có trong tài liệu, ví dụ "Đoạn hội thoại dùng cách nào để đưa ra lời đề nghị?". Mỗi người có tối đa khoảng 20 lượt hỏi AI mỗi phút.

### B4. Đọc tài liệu và hỏi Mewmew

1. Mục **Tài liệu** → **Mở học & ghi chú**.
2. Chọn chữ bằng chuột, hoặc gõ vào **Gõ từ cần đánh dấu** → **Đánh dấu**, để bôi vàng. Dấu bôi và ghi chú lưu trên máy của bạn, đổi máy sẽ không thấy.
3. Bấm vào chỗ đã bôi để hỏi **Mewmew** về đúng đoạn đó. Mewmew trả lời từ tài liệu lớp và mẹo của giáo viên, không làm hộ bài.
4. Trả lời các **Câu hỏi luyện đọc** nếu có → **Xong bài đọc** để chấm ngay.
5. **Đánh dấu đã học xong** để mở bài tiếp theo.

### B5. Luyện tập

Vào **Luyện tập**, chọn chế độ:

- **Đọc** → đọc tài liệu lớp hoặc dán bài đọc riêng, như mục B4.
- **Nghe** → **Phát đoạn nghe** (có **Nghe lại**). Ghi ý chính bằng lời của bạn → **Hoàn thành và xem phản hồi**.
- **Nói nhập vai** → **Bắt đầu hội thoại** → gõ vào **Lời thoại của bạn** (hoặc **Dùng micro** nếu quản trị viên đã bật thu giọng nói) → **Gửi lời thoại**. AI đáp 1–2 câu, có nút **Nghe câu trả lời**. Kết thúc bằng **Hoàn thành và xem phản hồi**. *Phút nói chỉ được tính khi micro nhận được lời thoại.*
- **Viết** → viết theo đề trong **Bài viết của bạn** → **Hoàn thành và xem phản hồi**.

Mỗi lần hoàn thành được ghi một lượt vào **Lượt luyện gần đây** và tính vào Aim. Trình duyệt không hỗ trợ giọng nói thì bạn vẫn luyện được bằng cách gõ chữ.

### B6. Làm bài kiểm tra

1. Vào **Bài kiểm tra**, chọn bài → **Bắt đầu làm bài**. Bài có giám sát thì đọc kỹ phần dữ liệu được ghi lại và bấm **Tôi đồng ý** trước. Đồng hồ bắt đầu chạy từ lần mở đầu tiên, tải lại trang không dừng đồng hồ.
2. Trả lời từng câu → **Nộp bài**. Nếu còn câu bỏ trống, hệ thống hỏi lại; chọn **Tiếp tục làm bài** để quay lại.
3. Mỗi bài chỉ nộp **một lần**. Sau hạn nút hiện **Đã hết hạn nộp**.
4. Bài không có tự luận có điểm ngay. Bài có tự luận hiện điểm tạm và **Chờ chấm** cho tới khi giáo viên chấm.

5. Trong lúc thi, Trợ giảng, Mewmew, Luyện tập và Tự học đều tạm khóa. Câu trả lời tự lưu.
6. Khi bài đã hết hạn và đã chấm, mở lại bài để xem các câu sai. AI giải thích từ tài liệu lớp, không nói thẳng đáp án.

### B7. Nhìn lại cuối tuần (Reflect)

Mục **Tổng quan tuần** → phần **Reflect** → điền **Điều đã làm tốt**, **Điều còn khó**, **Hành động cho tuần tới** → **Lưu nhật ký**. Lưu nhiều lần trong tuần chỉ cập nhật cùng một bản. Nhật ký các tuần trước hiện ngay bên dưới. Chỉ bạn đọc được nhật ký của mình. Không biết viết gì thì chọn **Phản tư cùng AI**: trả lời vài câu hỏi, hệ thống điền nhật ký giúp bạn.

### B8. Tự học (không cần vào lớp)

1. Mục **Tự học** → chọn ngôn ngữ (Anh, Trung, Nhật, Hàn, Đức) → **Ngữ pháp** hoặc **Từ vựng**.
2. **Ngữ pháp**: chọn cấp độ → chủ điểm → bài học. Đọc bài rồi **Làm bài tập** → **Nộp bài & chấm ngay**. Mỗi câu có **Xem giải thích đáp án**.
3. **Từ vựng**: chọn nhóm (cấp độ, TOEIC, IELTS, chủ đề) → **Học … từ bằng thẻ**. Nhớ nghĩa trước, **Xem nghĩa**, rồi chọn **Chưa nhớ** hoặc **Đã nhớ**.
4. **Mở phần ôn tập** mỗi ngày: câu sai và từ sắp quên tự xuất hiện ở đây.

### B9. Hồ sơ

Bấm tên của bạn ở góc dưới menu để sửa họ tên hoặc đặt biệt danh. Giáo viên luôn thấy tên thật. Ô chọn ngôn ngữ giao diện nằm ngay dưới đó.

---

## Phần C — Câu hỏi thường gặp

| Vấn đề | Cách xử lý |
|---|---|
| Đăng ký xong nhưng không vào được | Mở email xác nhận bằng cùng trình duyệt đã đăng ký, rồi đăng nhập lại. |
| Chọn nhầm vai trò | Vai trò không đổi được. Tạo tài khoản mới bằng email khác, hoặc nhờ quản trị viên. |
| "Mã lớp không tồn tại" hoặc "Mã lớp gồm 6 hoặc 8 chữ cái, chữ số" | Mã gồm 6 hoặc 8 chữ/số, không dấu, không ký tự đặc biệt. Hỏi lại giáo viên mã đúng. |
| Mở link mời bằng tài khoản giáo viên | Link mời chỉ dành cho tài khoản học viên. |
| Trợ giảng luôn chuyển giáo viên | Lớp chưa có tài liệu, hoặc tài liệu là PDF scan. Giáo viên tải bản có chữ. |
| Không bật được micro / camera | Cho phép quyền trong trình duyệt, dùng trang HTTPS. Có thể gõ chữ hoặc tải ảnh QR thay thế. |
| Không nghe được giọng đọc | Trình duyệt thiếu giọng cho ngôn ngữ đó. Thử Chrome/Edge hoặc cài thêm giọng đọc trong hệ điều hành. |
| "Bạn gửi quá nhiều yêu cầu" | Đợi khoảng một phút rồi thử lại. |
| AI báo bận hoặc lỗi kết nối | Dịch vụ AI tạm hết lượt. Bài kiểm tra, tiến độ và nhật ký vẫn dùng bình thường. Báo giáo viên nếu kéo dài. |
| Tiến độ Aim không tăng | Kiểm tra hoạt động nằm trong khoảng ngày của Aim, bài kiểm tra đã được chấm và đạt ngưỡng, và luyện nói có dùng micro. |
