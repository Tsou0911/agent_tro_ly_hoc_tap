/**
 * English A2 (about TOEIC 225–450). Same format as english-a1.mjs: the RIGHT option always comes first.
 *   conversation / talk { lines: [[voice, text]], note, qs: [[question, right, wrong, wrong, wrong, explanation]] }
 */
export const notes = [
  {
    key: "a2-nouns", topic: "Từ loại", kind: "grammar",
    title: "Danh từ: đuôi từ và vị trí trong câu", target: "-tion, -ment, -ness, -ity, -er",
    summary: "Nhìn đuôi từ để nhận ra danh từ, rồi nhìn từ đứng trước và sau chỗ trống để biết câu có cần danh từ hay không.",
    body: `1. Đuôi thường gặp: -tion/-sion (decision), -ment (agreement), -ness (kindness), -ity (quality), -ance/-ence (absence), -er/-or/-ant (chỉ người: participant).
2. Danh từ đứng ở:
- Sau a/an/the, this/that, my/your/his…: your application
- Sau tính từ: an important decision
- Sau giới từ: for the delivery
- Đầu câu, trước động từ, làm chủ ngữ
3. Danh từ dễ nhầm là tính từ vì đuôi -al: approval (sự chấp thuận), proposal (đề xuất), arrival (sự đến).
4. Danh từ đếm được số ít phải có a/an/the hoặc từ sở hữu. Không có thì chọn dạng số nhiều.`,
    examples: [["We need the director's approval.", "Chúng tôi cần sự chấp thuận của giám đốc."], ["The delivery was late.", "Đợt giao hàng bị trễ."]],
    keywords: "danh tu noun duoi tu tion ment ness ity al approval vi tri",
  },
  {
    key: "a2-adj-adv", topic: "Từ loại", kind: "grammar",
    title: "Tính từ hay trạng từ?", target: "careful / carefully",
    summary: "Tính từ tả danh từ. Trạng từ tả động từ, tính từ hoặc cả câu. Phần lớn trạng từ là tính từ + -ly.",
    body: `1. Tính từ đứng trước danh từ (a delicious meal) hoặc sau be, become, seem, look, feel, smell, sound, taste (The soup smells wonderful).
2. Trạng từ đứng:
- Trước hoặc sau động từ: He easily solved it / He solved it easily
- Trước tính từ hoặc trạng từ khác: nearly full, very carefully
- Đầu câu, trước dấu phẩy: Luckily, …
3. Ngoại lệ có đuôi -ly nhưng là tính từ: friendly, daily, costly.
4. hard (chăm chỉ, vất vả) vừa là tính từ vừa là trạng từ; hardly nghĩa là "hầu như không". Tương tự: late (trễ), lately (gần đây).`,
    examples: [["She drives carefully.", "Cô ấy lái xe cẩn thận."], ["The rooms are nearly the same size.", "Các phòng gần như cùng kích thước."]],
    keywords: "tinh tu trang tu adjective adverb ly hard hardly late lately friendly",
  },
  {
    key: "a2-tenses", topic: "Động từ và thì", kind: "grammar",
    title: "Chọn thì theo dấu hiệu thời gian", target: "yesterday / since / next month / now",
    summary: "Tìm từ chỉ thời gian trong câu trước, sau đó mới chọn thì. Kiểm tra lại động từ có hợp với chủ ngữ không.",
    body: `1. Quá khứ đơn: yesterday, last week, in 2019, two days ago.
2. Hiện tại hoàn thành (have/has + V3): since + mốc bắt đầu, for + khoảng thời gian (khi việc còn kéo dài), already, yet.
3. Tương lai: tomorrow, next month, soon.
4. Hiện tại tiếp diễn: now, at the moment.
5. Quá khứ tiếp diễn: việc đang diễn ra thì việc khác xen vào (when + quá khứ đơn).
6. Hòa hợp chủ ngữ: Each of the rooms has…; The list of guests is… (chủ ngữ là list, không phải guests).`,
    examples: [["She has worked here since 2020.", "Cô ấy làm ở đây từ năm 2020."], ["We were eating when the phone rang.", "Chúng tôi đang ăn thì điện thoại reo."]],
    keywords: "thi tense since for yesterday next hoa hop chu ngu each list of",
  },
  {
    key: "a2-passive", topic: "Động từ và thì", kind: "grammar",
    title: "Câu bị động", target: "be + V3",
    summary: "Dùng bị động khi chủ ngữ không tự làm mà nhận hành động. Công thức luôn có be + V3.",
    body: `1. Hiện tại: is/are + V3. Quá khứ: was/were + V3. Tương lai: will be + V3. Sau can/must: be + V3. Sau need to: be + V3.
2. Dấu hiệu:
- Chủ ngữ là đồ vật, sự việc: The bridge was built…
- Sau chỗ trống không có tân ngữ, mà có by + người làm hoặc trạng ngữ thời gian, nơi chốn.
3. Nếu ngay sau chỗ trống là tân ngữ thì thường cần thể chủ động: The company built the bridge.
4. Dấu hiệu chỉ để đoán nhanh. Luôn dịch lại để xem ai làm việc đó.`,
    examples: [["The rooms are cleaned every day.", "Các phòng được dọn mỗi ngày."], ["The form must be signed today.", "Mẫu đơn phải được ký hôm nay."]],
    keywords: "bi dong passive be v3 by",
  },
  {
    key: "a2-verb-forms", topic: "Động từ và thì", kind: "grammar",
    title: "Động từ theo sau: V nguyên mẫu, to V hay V-ing", target: "must wear / want to sign / enjoy working",
    summary: "Mỗi câu chỉ có một động từ chính. Động từ đi sau nó có dạng do từ đứng trước quyết định.",
    body: `1. V nguyên mẫu: sau can, will, must, should; sau please; đầu câu mệnh lệnh.
2. to V: sau want, plan, decide, hope, need, agree; sau be asked, be allowed; sau tính từ (It is easy to use).
3. V-ing: sau enjoy, finish, avoid, suggest; sau giới từ (for helping, before leaving).
4. Cách làm: tìm động từ chính đã chia thì. Nếu câu đã có, chỗ trống thường cần to V, V-ing hoặc V3.`,
    examples: [["We plan to open a new shop.", "Chúng tôi dự định mở một cửa hàng mới."], ["Thank you for waiting.", "Cảm ơn bạn đã chờ."]],
    keywords: "to v v-ing nguyen mau want plan enjoy modal please",
  },
  {
    key: "a2-pronouns", topic: "Đại từ", kind: "grammar",
    title: "Đại từ phản thân, đại từ quan hệ và từ chỉ lượng", target: "himself / which / each / others",
    summary: "Ba nhóm đại từ hay hỏi: -self, who/which/whose, và each/both/few/others.",
    body: `1. Phản thân (myself, himself, itself, themselves): khi người làm và người nhận là một; "by + -self" = tự mình, không ai giúp.
2. Quan hệ: người + who + động từ; vật + which; whose + danh từ (của người/vật đó); that thay được who/which trong mệnh đề không có dấu phẩy.
3. Lượng: each/every đi với động từ số ít, nhưng chỉ nói each of the…, không nói every of; both of + động từ số nhiều; a few + danh từ đếm được số nhiều; a little + danh từ không đếm được.
4. Some …, others … = một số thì…, số khác thì…`,
    examples: [["He repaired the bike by himself.", "Anh ấy tự sửa chiếc xe đạp."], ["The man who called is a client.", "Người đàn ông gọi điện là khách hàng."]],
    keywords: "phan than himself who which whose each both few little others",
  },
  {
    key: "a2-connectors", topic: "Liên từ và giới từ", kind: "grammar",
    title: "Liên từ: nguyên nhân, nhượng bộ, mục đích, cặp đôi", target: "because / although / so that / either … or",
    summary: "Xem sau chỗ trống là mệnh đề (có chủ ngữ + động từ) hay cụm danh từ, rồi mới xét nghĩa.",
    body: `1. Vì: because, since, as + mệnh đề; because of, due to, thanks to + danh từ.
2. Mặc dù: although, though, even though + mệnh đề; despite, in spite of + danh từ/V-ing.
3. Để: so that + mệnh đề (thường có can/will); to, in order to + V nguyên mẫu.
4. Điều kiện: if (nếu), unless (trừ khi = nếu không).
5. Cặp đôi: both … and; either … or; neither … nor; not only … but also.
6. Thời gian: when, while, before, after, until, as soon as + mệnh đề; during + danh từ.
7. Trạng từ nối however (tuy nhiên), therefore (vì vậy): đứng sau dấu chấm hoặc chấm phẩy, có dấu phẩy theo sau.`,
    examples: [["Although it was late, they kept working.", "Mặc dù đã muộn, họ vẫn làm việc."], ["Speak slowly so that I can understand.", "Hãy nói chậm để tôi hiểu được."]],
    keywords: "lien tu because although despite so that unless either neither both not only however during while",
  },
  {
    key: "a2-prepositions", topic: "Liên từ và giới từ", kind: "grammar",
    title: "Giới từ hay nhầm: for/since, by/until và cụm cố định", target: "for ten years / by Friday",
    summary: "Phân biệt các cặp giới từ thời gian và thuộc các cụm tính từ, động từ đi kèm giới từ.",
    body: `1. for + khoảng thời gian (for ten years); since + mốc bắt đầu (since 2015).
2. by + hạn chót (xong trước hoặc đúng lúc đó); until + thời điểm mà việc kéo dài tới.
3. during + danh từ (during the exam); while + mệnh đề.
4. Cụm nên thuộc: responsible for, different from, sorry for, interested in, good at, ready for, instead of, according to.
5. with + thứ có, thứ dùng: someone with good computer skills.`,
    examples: [["Please reply by Monday.", "Vui lòng trả lời trước hoặc trong thứ Hai."], ["The shop stays open until ten.", "Cửa hàng mở đến mười giờ."]],
    keywords: "gioi tu for since by until during responsible for different from instead of",
  },
  {
    key: "a2-conditionals", topic: "Cấu trúc câu", kind: "grammar",
    title: "Câu điều kiện và unless", target: "If + hiện tại, will + V",
    summary: "Mệnh đề if không dùng will. Loại 1 nói việc có thể xảy ra, loại 2 nói việc không có thật ở hiện tại.",
    body: `1. Luôn đúng: If + hiện tại đơn, hiện tại đơn. (If you press this button, the machine stops.)
2. Loại 1, có thể xảy ra: If + hiện tại đơn, will/can + V.
3. Loại 2, không có thật ở hiện tại: If + quá khứ đơn, would/could + V. Văn viết trang trọng dùng "were" cho mọi ngôi.
4. Unless = if … not. Sau unless dùng dạng khẳng định và hiện tại đơn: Unless you hurry, you will be late.`,
    examples: [["If it rains, we will stay inside.", "Nếu trời mưa, chúng tôi sẽ ở trong nhà."], ["If I had a car, I would drive to work.", "Nếu có ô tô, tôi đã lái xe đi làm (thực ra tôi không có)."]],
    keywords: "cau dieu kien if unless would loai 1 loai 2",
  },
  {
    key: "a2-comparison", topic: "Cấu trúc câu", kind: "grammar",
    title: "So sánh, too/enough và câu hỏi gián tiếp", target: "faster than / as large as / too heavy to lift",
    summary: "Các khuôn câu cố định: thấy than, as … as, to V hoặc từ để hỏi giữa câu là biết cần dạng nào.",
    body: `1. So sánh hơn: tính từ ngắn + -er + than; more + tính từ dài + than. Không dùng cả more và -er.
2. So sánh nhất: the + -est / the most …
3. Bằng nhau: as + tính từ nguyên dạng + as.
4. too + tính từ + to V: quá … nên không thể; tính từ + enough + to V: đủ … để. Enough đứng sau tính từ, trước danh từ.
5. Câu hỏi gián tiếp giữ trật tự câu kể: He asked me where the room was (không đảo was the room).`,
    examples: [["This bag is lighter than mine.", "Cái túi này nhẹ hơn túi của tôi."], ["The room is big enough for ten people.", "Căn phòng đủ rộng cho mười người."]],
    keywords: "so sanh hon nhat as as too enough cau hoi gian tiep",
  },
  {
    key: "a2-vocab-office", topic: "Từ vựng", kind: "vocab",
    title: "Từ vựng công sở, mua bán và đi lại", target: "deadline, receipt, discount, boarding pass",
    summary: "Những từ xuất hiện nhiều nhất trong thông báo, email và hội thoại công việc ở mức này.",
    body: `Công việc: deadline (hạn chót), agenda (chương trình họp), attend (tham dự), represent (đại diện), hire (tuyển), application (đơn xin), on vacation (đang nghỉ phép).
Mua bán: receipt (biên lai), discount (giảm giá), out of stock (hết hàng), order (đơn hàng), deliver (giao), refund (hoàn tiền), rent (tiền thuê).
Đi lại: boarding pass (thẻ lên máy bay), shuttle (xe đưa đón), reservation (đặt chỗ), gate (cổng ra máy bay).
Dễ nhầm: receipt (biên lai) và recipe (công thức nấu ăn); out of stock (hết hàng) và out of order (bị hỏng).`,
    examples: [["This model is out of stock.", "Mẫu này đã hết hàng."], ["The deadline is June 30.", "Hạn chót là ngày 30 tháng 6."]],
    keywords: "tu vung cong so deadline receipt recipe discount agenda shuttle stock",
  },
  {
    key: "a2-listening-responses", topic: "Nghe hiểu", kind: "theory",
    title: "Nghe hỏi – đáp: Why, How, Yes/No, lựa chọn và câu gián tiếp", target: "Why? How? Isn't it? A or B?",
    summary: "Ở mức này, câu đúng thường không trả lời thẳng. Hãy hỏi: câu nào nói tiếp được cuộc trò chuyện?",
    body: `1. Why → lý do, không cần chữ because. Riêng Why don't we/you…? là lời rủ, đề nghị → đồng ý hoặc từ chối.
2. How long → khoảng thời gian; how often → tần suất; how much → giá, lượng; how was → nhận xét.
3. Câu hỏi đuôi và phủ định (Isn't…?, …, isn't it?): đúng sự thật thì Yes, không đúng thì No. Bỏ qua chữ "not" trong câu hỏi.
4. Lựa chọn A or B: thường chọn một, hoặc "Either is fine"; gần như không trả lời Yes/No.
5. Câu kể: chọn câu phản hồi hợp lý, chẳng hạn đề nghị giúp hoặc hỏi lại.
6. Trả lời gián tiếp hay đúng: "I'll check", "The elevator is broken".`,
    examples: [["Why don't we take a taxi? – Good idea.", "Sao mình không đi taxi nhỉ? – Ý hay đó."], ["Isn't the shop open? – No, it opens at ten.", "Cửa hàng không mở à? – Không, mười giờ mới mở."]],
    keywords: "nghe part 2 why how yes no cau hoi duoi lua chon or gian tiep",
  },
  {
    key: "a2-listening-conversations", topic: "Nghe hiểu", kind: "theory",
    title: "Nghe hội thoại: đọc câu hỏi trước", target: "Where are the speakers? What will the man do next?",
    summary: "Ba câu hỏi thường đi theo thứ tự hội thoại: chủ đề hoặc địa điểm, chi tiết, rồi việc làm tiếp theo.",
    body: `1. Trước khi nghe, đọc nhanh câu hỏi và gạch: hỏi người nam hay nữ, hỏi khi nào, vì sao, làm gì tiếp.
2. Câu đầu thường cho biết địa điểm, chủ đề (reservation → khách sạn, nhà hàng).
3. Cẩn thận khi người nói sửa thông tin: "Actually, it's three" thì đáp án là số sau, không phải số đầu.
4. Việc làm tiếp theo thường nằm ở câu cuối: I'll…, Let me…, Could you…
5. Đáp án đúng hay nói lại bằng từ khác: "I'll call them" → "Make a phone call".`,
    examples: [["Actually, I'm leaving on Friday.", "Thật ra tôi đi vào thứ Sáu."], ["I'll e-mail them to you tonight.", "Tối nay tôi sẽ gửi email cho bạn."]],
    keywords: "nghe hoi thoai part 3 chu de chi tiet viec tiep theo",
  },
  {
    key: "a2-listening-talks", topic: "Nghe hiểu", kind: "theory",
    title: "Nghe bài nói ngắn: thông báo, tin nhắn thoại, hướng dẫn", target: "Attention, passengers…",
    summary: "Nhận ra loại bài nói ngay câu đầu, vì mỗi loại có thứ tự thông tin gần như cố định.",
    body: `1. Tin nhắn thoại: ai gọi → vì sao gọi → nhờ làm gì (thường là gọi lại).
2. Thông báo ở sân bay, cửa hàng: Attention… → có gì thay đổi → người nghe cần làm gì.
3. Hướng dẫn viên: chào, giới thiệu → lịch trình (first, then, at the end) → điều không được làm.
4. Thông báo trong cuộc họp: có gì mới → khi nào → ai phải tham gia.
5. Nếu có hai con số hoặc hai cổng, nghe chữ "not" và "instead of" để biết số nào mới đúng.`,
    examples: [["Please go to Gate 14, not Gate 9.", "Vui lòng đến cổng 14, không phải cổng 9."], ["Please call me back this afternoon.", "Vui lòng gọi lại cho tôi chiều nay."]],
    keywords: "nghe bai noi ngan part 4 thong bao tin nhan thoai huong dan vien",
  },
  {
    key: "a2-reading-gaps", topic: "Đọc hiểu", kind: "theory",
    title: "Điền từ vào đoạn văn", target: "Text completion",
    summary: "Ba chỗ trống đầu hỏi ngữ pháp hoặc từ vựng, một chỗ hỏi cả câu. Phải đọc câu trước và câu sau, không chỉ câu có chỗ trống.",
    body: `1. Đọc lướt cả đoạn để biết ai viết cho ai, về việc gì.
2. Bốn lựa chọn cùng gốc từ → câu hỏi từ loại hoặc dạng động từ, xem vị trí là đủ.
3. Hỏi thì: tìm mốc thời gian ở câu khác trong đoạn.
4. Hỏi từ nối: xem hai câu bổ sung (also), trái ngược (however) hay kết quả (therefore).
5. Chọn cả câu: câu đúng phải nối được với câu liền trước và liền sau. Xem các từ như it, them, this chỉ vật gì.`,
    examples: [["Ask for a pass. Show it at the entrance.", "Hãy xin một thẻ vào cửa. Đưa nó ra ở lối vào. (it = a pass)"], ["The price is low. Also, delivery is free.", "Giá thấp. Ngoài ra còn được giao hàng miễn phí."]],
    keywords: "dien tu doan van part 6 tu noi chen cau",
  },
  {
    key: "a2-reading-texts", topic: "Đọc hiểu", kind: "theory",
    title: "Đọc lướt, đọc quét và bốn dạng câu hỏi", target: "Skimming and scanning",
    summary: "Đọc lướt để biết ý chính, đọc quét để tìm chi tiết. Biết dạng câu hỏi thì biết nên đọc kiểu nào.",
    body: `1. Ý chính (Why was the e-mail written? What is the article about?): đọc tiêu đề, câu đầu và câu cuối.
2. Chi tiết (When…? How much…?): quét tìm tên, số, ngày; đọc trọn câu chứa nó.
3. Suy luận (most likely, probably): ghép hai thông tin trong bài, không dùng hiểu biết bên ngoài.
4. Ý của người viết trong tin nhắn (What does … mean when she writes…): đọc tin nhắn ngay trước đó.
5. Đáp án sai hay lấy đúng một con số trong bài nhưng nói về việc khác. Hãy kiểm tra con số đó gắn với điều gì.`,
    examples: [["Please reply by Friday.", "Vui lòng trả lời muộn nhất vào thứ Sáu."], ["Members can join yoga classes for free.", "Hội viên được tham gia lớp yoga miễn phí."]],
    keywords: "doc hieu part 7 skimming scanning y chinh chi tiet suy luan",
  },
];

export const sets = [
  {
    slug: "en-a2-grammar-word-forms", part: "mcq", skill: "grammar", minutes: 10,
    title: "Ngữ pháp · Từ loại", description: "Chọn danh từ, tính từ, trạng từ hay động từ. Dạng bài như TOEIC Part 5.",
    items: [
      ["The _____ of the new product surprised everyone.", "success", "succeed", "successful", "successfully", "Sau the và trước of cần danh từ: success (sự thành công). Succeed là động từ, successful là tính từ, successfully là trạng từ.", "a2-nouns"],
      ["We received your _____ last Friday and will reply soon.", "application", "apply", "applicable", "applied", "Sau your cần danh từ: application (đơn xin).", "a2-nouns"],
      ["The hotel offers a _____ breakfast to all guests.", "delicious", "deliciously", "deliciousness", "more deliciously", "Giữa a và danh từ breakfast cần tính từ: delicious.", "a2-adj-adv"],
      ["Please read the instructions _____ before you use the machine.", "carefully", "careful", "care", "caring", "Từ cần điền tả cách đọc (động từ read) nên là trạng từ: carefully.", "a2-adj-adv"],
      ["The nurse at this clinic is very _____.", "friendly", "friend", "friendship", "friends", "Sau is very cần tính từ. Friendly có đuôi -ly nhưng là tính từ; friend và friendship là danh từ.", "a2-adj-adv"],
      ["Sales increased _____ in the second half of the year.", "quickly", "quick", "quickness", "quicken", "Tả động từ increased cần trạng từ: quickly. Quicken là động từ.", "a2-adj-adv"],
      ["Ms. Ortega gave a short _____ about the company's history.", "presentation", "presented", "presentable", "presents", "Sau a short (mạo từ + tính từ) cần danh từ số ít: presentation (bài thuyết trình). Presents không đi với a.", "a2-nouns"],
      ["The manager's _____ is necessary before we order the desks.", "approval", "approve", "approved", "approves", "Sau sở hữu cách manager's và trước is cần danh từ: approval (sự chấp thuận). Đuôi -al ở đây là danh từ.", "a2-nouns"],
      ["This chair is more _____ than the old one.", "comfortable", "comfort", "comfortably", "comforts", "Sau is more … than cần tính từ: comfortable.", "a2-adj-adv"],
      ["The technician solved the problem _____.", "easily", "easy", "ease", "eased", "Tả cách giải quyết (động từ solved) nên cần trạng từ: easily.", "a2-adj-adv"],
      ["We are looking for an _____ driver with a clean record.", "experienced", "experience", "experiences", "experiencing", "Trước danh từ driver cần tính từ: experienced (có kinh nghiệm).", "a2-adj-adv"],
      ["The company is famous for the _____ of its service.", "reliability", "reliable", "reliably", "rely", "Sau the và trước of cần danh từ: reliability (sự đáng tin cậy).", "a2-nouns"],
      ["The two offices are _____ the same size.", "nearly", "near", "nearness", "nearing", "Bổ nghĩa cho the same cần trạng từ nearly (gần như). Near nghĩa là gần về khoảng cách.", "a2-adj-adv"],
      ["Unfortunately, the _____ of the goods was two days late.", "delivery", "deliver", "delivered", "delivers", "Sau the và trước of cần danh từ làm chủ ngữ của was: delivery (việc giao hàng).", "a2-nouns"],
      ["It is _____ to book a table before you come on a weekend.", "necessary", "necessarily", "necessity", "necessitate", "Khuôn It is + tính từ + to V: necessary. Necessity là danh từ, phải có mạo từ (a necessity).", "a2-adj-adv"],
      ["The manager made an important _____ about the budget.", "decision", "decide", "decisive", "decisively", "Sau an important cần danh từ. Make a decision = ra quyết định.", "a2-nouns"],
      ["_____, the lost suitcase was found at the airport.", "Luckily", "Lucky", "Luck", "Luckier", "Đứng đầu câu, trước dấu phẩy, bổ nghĩa cho cả câu → trạng từ Luckily.", "a2-adj-adv"],
      ["All _____ must wear a name badge during the conference.", "participants", "participate", "participation", "participating", "Người đeo thẻ tên là người tham dự: participants. Participation (sự tham gia) là danh từ nhưng không chỉ người.", "a2-nouns"],
      ["The soup smells _____.", "wonderful", "wonderfully", "wonder", "wonders", "Sau smell, look, taste, feel dùng tính từ để tả chủ ngữ: wonderful.", "a2-adj-adv"],
      ["Our team worked _____ to finish the design before the deadline.", "hard", "hardly", "harden", "hardness", "Work hard = làm việc chăm chỉ. Hardly nghĩa là hầu như không, trái với ý của câu.", "a2-adj-adv"],
    ],
  },
  {
    slug: "en-a2-grammar-verbs", part: "mcq", skill: "grammar", minutes: 10,
    title: "Ngữ pháp · Động từ: thì, bị động, to V và V-ing", description: "Chọn dạng động từ theo dấu hiệu trong câu. Dạng bài như TOEIC Part 5.",
    items: [
      ["Ms. Park _____ the report yesterday afternoon.", "finished", "finishes", "has finished", "will finish", "Yesterday afternoon → quá khứ đơn. Hiện tại hoàn thành không đi với mốc quá khứ cụ thể.", "a2-tenses"],
      ["The packages _____ to the customers every morning.", "are delivered", "deliver", "is delivered", "delivering", "Gói hàng được giao → bị động; packages là số nhiều → are delivered.", "a2-passive"],
      ["The new bridge _____ in 2019.", "was built", "built", "has built", "is building", "Cây cầu được xây, năm 2019 là quá khứ → was built.", "a2-passive"],
      ["We _____ our new office next month.", "will open", "opened", "have opened", "opening", "Next month → tương lai: will open.", "a2-tenses"],
      ["Employees must _____ a helmet in this area.", "wear", "wearing", "to wear", "wore", "Sau must dùng động từ nguyên mẫu: wear.", "a2-verb-forms"],
      ["Please _____ the door when you leave.", "lock", "locks", "locking", "locked", "Sau please là câu yêu cầu, dùng động từ nguyên mẫu: lock.", "a2-verb-forms"],
      ["The manager wants _____ the contract today.", "to sign", "signing", "sign", "signed", "Want + to V: wants to sign.", "a2-verb-forms"],
      ["Thank you for _____ us with the event.", "helping", "help", "to help", "helped", "Sau giới từ for dùng V-ing: helping.", "a2-verb-forms"],
      ["Mr. Ito _____ for this company since 2015.", "has worked", "works", "worked", "is working", "Since 2015: bắt đầu trong quá khứ và còn kéo dài → hiện tại hoàn thành: has worked.", "a2-tenses"],
      ["The staff _____ the room when the director arrived.", "were preparing", "are preparing", "prepare", "have prepared", "Việc đang diễn ra trong quá khứ thì việc khác xen vào (when … arrived) → were preparing.", "a2-tenses"],
      ["The documents on this table need to be _____ today.", "signed", "sign", "signing", "to sign", "Tài liệu được ký: need to be + V3 → signed.", "a2-passive"],
      ["The two designers enjoy _____ together.", "working", "work", "to work", "worked", "Enjoy + V-ing: enjoy working.", "a2-verb-forms"],
      ["All the tickets were _____ within an hour.", "sold", "sell", "selling", "sells", "Vé được bán: were + V3 → sold.", "a2-passive"],
      ["Each of the rooms _____ a desk and a lamp.", "has", "have", "having", "to have", "Chủ ngữ là Each (mỗi phòng), số ít → has.", "a2-tenses"],
      ["The list of guests _____ at the front desk.", "is", "are", "be", "being", "Chủ ngữ chính là the list (số ít), không phải guests → is.", "a2-tenses"],
      ["The company plans _____ more drivers this summer.", "to hire", "hiring", "hire", "hired", "Plan + to V: plans to hire.", "a2-verb-forms"],
      ["The workshop _____ by Dr. Silva next Tuesday.", "will be led", "will lead", "led", "was led", "Có by + người làm nên là bị động; next Tuesday là tương lai → will be led.", "a2-passive"],
      ["I _____ to a supplier right now, so please call me back later.", "am speaking", "speak", "spoke", "have spoken", "Right now → hiện tại tiếp diễn: am speaking.", "a2-tenses"],
      ["All visitors are asked _____ off their phones.", "to turn", "turn", "turning", "turned", "Be asked + to V: are asked to turn off.", "a2-verb-forms"],
      ["The sign says that smoking _____ here.", "is not allowed", "does not allow", "not allowing", "has not allowed", "Việc hút thuốc không được cho phép → bị động: is not allowed.", "a2-passive"],
    ],
  },
  {
    slug: "en-a2-grammar-pronouns", part: "mcq", skill: "grammar", minutes: 6,
    title: "Ngữ pháp · Đại từ", description: "Đại từ phản thân, quan hệ, sở hữu và từ chỉ lượng.",
    items: [
      ["Nobody helped Mr. Adams. He wrote the speech by _____.", "himself", "him", "his", "he's", "Không ai giúp → tự mình: by himself.", "a2-pronouns"],
      ["Ms. Reyes needs the photos, so please send them to _____ today.", "her", "she", "hers", "herself", "Sau giới từ to cần tân ngữ: her. Herself chỉ dùng khi chính cô ấy là người gửi.", "a2-pronouns"],
      ["Our office is on the second floor, and _____ is on the fourth.", "theirs", "their", "them", "they", "Theirs = their office, đứng một mình làm chủ ngữ. They phải đi với are.", "a2-pronouns"],
      ["The engineers checked the machines _____ because the technician was away.", "themselves", "them", "their", "theirs", "Chính các kỹ sư tự kiểm tra → themselves (nhấn mạnh chủ ngữ).", "a2-pronouns"],
      ["The company moved _____ main office to Da Nang.", "its", "it", "itself", "it's", "Trước cụm danh từ main office cần từ sở hữu: its. It's = it is.", "a2-pronouns"],
      ["_____ of the two rooms has a projector.", "Each", "Every", "Both", "All", "Động từ has là số ít → Each of. Both of phải đi với have; không nói every of; all không dùng cho hai vật.", "a2-pronouns"],
      ["The woman _____ called this morning wants to change her order.", "who", "which", "whose", "whom", "Thay cho người và làm chủ ngữ của called → who.", "a2-pronouns"],
      ["The printer _____ we bought last week is already broken.", "which", "who", "whose", "where", "Thay cho vật (the printer), là tân ngữ của bought → which.", "a2-pronouns"],
      ["If you have any questions, please contact Mr. Cole or _____.", "me", "I", "my", "mine", "Tân ngữ của contact: Mr. Cole or me.", "a2-pronouns"],
      ["Only a _____ employees came to work during the storm.", "few", "little", "much", "any", "Employees đếm được, số nhiều → a few. A little dùng cho danh từ không đếm được.", "a2-pronouns"],
      ["Some guests came by car, and _____ took the train.", "others", "other", "every", "each other", "Some …, others … = một số, số khác. Other và every phải có danh từ theo sau.", "a2-pronouns"],
      ["Mr. Park and I wrote the report, so please send your comments to _____.", "us", "we", "our", "ours", "Mr. Park and I = we; sau giới từ to dùng tân ngữ us.", "a2-pronouns"],
    ],
  },
  {
    slug: "en-a2-grammar-connectors", part: "mcq", skill: "grammar", minutes: 11,
    title: "Ngữ pháp · Liên từ và giới từ", description: "Nối ý đúng quan hệ và chọn đúng giới từ. Dạng bài như TOEIC Part 5.",
    items: [
      ["The flight was delayed _____ the bad weather.", "because of", "because", "although", "so", "The bad weather là cụm danh từ → because of. Because và although phải có mệnh đề theo sau.", "a2-connectors"],
      ["_____ it was raining hard, the workers did not stop working.", "Although", "Because", "Despite", "So", "Trời mưa to nhưng công nhân vẫn không nghỉ → nhượng bộ; sau chỗ trống là mệnh đề → Although. Despite chỉ đi với danh từ hoặc V-ing.", "a2-connectors"],
      ["_____ the high price, many people bought the phone.", "Despite", "Although", "Because", "Even though", "The high price là cụm danh từ và ý trái ngược → Despite. Although và even though cần mệnh đề.", "a2-connectors"],
      ["Please speak clearly _____ everyone can hear you.", "so that", "despite", "due to", "in order to", "Chỉ mục đích, theo sau là mệnh đề (everyone can hear) → so that. In order to đi với động từ nguyên mẫu.", "a2-connectors"],
      ["You can pay _____ by cash or by card.", "either", "both", "neither", "not only", "Thấy or → either … or … (hoặc … hoặc …).", "a2-connectors"],
      ["_____ the manager and the assistant speak French.", "Both", "Either", "Neither", "Not only", "Thấy and → both … and … (cả … và …).", "a2-connectors"],
      ["The store sells not only clothes _____ shoes.", "but also", "and", "or", "nor", "Not only … but also … (không chỉ … mà còn …).", "a2-connectors"],
      ["We will cancel the tour _____ at least ten people sign up.", "unless", "if", "because", "as", "Hủy tour trừ khi có ít nhất mười người đăng ký → unless. Dùng if thì nghĩa bị ngược.", "a2-connectors"],
      ["_____ you need a receipt, please ask the cashier.", "If", "Unless", "Despite", "So", "Nếu cần biên lai thì hỏi thu ngân → If. Unless (trừ khi) làm câu vô lý.", "a2-connectors"],
      ["The meeting will start _____ 9 A.M. and end at noon.", "at", "on", "in", "of", "Trước giờ cụ thể dùng at.", "a2-prepositions"],
      ["The office is closed _____ Sundays.", "on", "at", "in", "to", "Trước thứ trong tuần dùng on.", "a2-prepositions"],
      ["Ms. Cho has lived here _____ ten years.", "for", "since", "from", "at", "Ten years là khoảng thời gian → for. Since đi với mốc bắt đầu, ví dụ since 2015.", "a2-prepositions"],
      ["Please send the form _____ Friday at the latest.", "by", "until", "since", "during", "At the latest báo hạn chót → by Friday. Until dùng cho việc kéo dài tới lúc đó, còn gửi là việc xảy ra một lần.", "a2-prepositions"],
      ["The café stays open _____ midnight.", "until", "by", "on", "of", "Stay open là trạng thái kéo dài tới nửa đêm → until. By dùng cho hạn chót.", "a2-prepositions"],
      ["He turned off the lights _____ he left the room.", "before", "during", "despite", "because of", "Sau chỗ trống là mệnh đề he left the room → before. During, despite và because of đi với danh từ.", "a2-connectors"],
      ["No one may use a phone _____ the exam.", "during", "while", "when", "as", "The exam là danh từ → during. While, when và as cần mệnh đề.", "a2-prepositions"],
      ["The company is looking for someone _____ good computer skills.", "with", "by", "at", "from", "Someone with good skills = người có kỹ năng tốt.", "a2-prepositions"],
      ["This model is different _____ the one on the website.", "from", "of", "by", "with", "Cụm cố định: different from (khác với).", "a2-prepositions"],
      ["The budget was small; _____, the team did a great job.", "however", "because", "although", "so that", "Hai câu trái ý, ngăn bằng dấu chấm phẩy và có dấu phẩy theo sau → trạng từ nối however. Although không đứng như vậy.", "a2-connectors"],
      ["He missed the bus, _____ he was late for work.", "so", "but", "or", "although", "Lỡ xe buýt dẫn tới đi làm trễ → kết quả: so.", "a2-connectors"],
      ["Ms. Dinh is responsible _____ training new staff.", "for", "of", "with", "to", "Cụm cố định: responsible for (chịu trách nhiệm về).", "a2-prepositions"],
      ["We walked to the station _____ taking a taxi.", "instead of", "because", "although", "so", "Đi bộ thay vì đi taxi; sau chỗ trống là V-ing → instead of.", "a2-prepositions"],
    ],
  },
  {
    slug: "en-a2-grammar-structures", part: "mcq", skill: "grammar", minutes: 6,
    title: "Ngữ pháp · Câu điều kiện và so sánh", description: "If, unless, so sánh, too/enough và câu hỏi gián tiếp.",
    items: [
      ["If it _____ tomorrow, we will move the event inside.", "rains", "will rain", "rained", "raining", "Điều kiện loại 1: mệnh đề if dùng hiện tại đơn, không dùng will → rains.", "a2-conditionals"],
      ["If I _____ more time, I would learn another language.", "had", "have", "will have", "having", "Mệnh đề chính có would → loại 2, mệnh đề if dùng quá khứ đơn: had.", "a2-conditionals"],
      ["This printer is _____ than the old one.", "faster", "fast", "fastest", "more fast", "Có than → so sánh hơn. Fast là tính từ ngắn nên thêm -er: faster.", "a2-comparison"],
      ["It is _____ hotel I have ever stayed in.", "the cheapest", "cheaper", "cheap", "the cheaper", "I have ever stayed in → so sánh nhất: the cheapest.", "a2-comparison"],
      ["The new room is as _____ as the old one.", "large", "larger", "largest", "more large", "Giữa as … as dùng tính từ nguyên dạng: large.", "a2-comparison"],
      ["This box is _____ heavy for one person to lift.", "too", "enough", "such", "much", "Too + tính từ + (for ai) + to V = quá nặng, một người không nhấc nổi. Enough phải đứng sau tính từ.", "a2-comparison"],
      ["If you press this button, the machine _____.", "stops", "stopped", "stopping", "to stop", "Sự việc luôn đúng: cả hai mệnh đề dùng hiện tại đơn → stops.", "a2-conditionals"],
      ["Unless you _____ now, you will miss the train.", "leave", "will leave", "left", "leaving", "Sau unless dùng hiện tại đơn như sau if → leave.", "a2-conditionals"],
      ["The hall is not big _____ for 300 people.", "enough", "too", "so", "very", "Enough đứng sau tính từ: big enough (đủ rộng).", "a2-comparison"],
      ["There were _____ visitors this year than last year.", "more", "most", "many", "much", "Có than → so sánh hơn về số lượng: more visitors.", "a2-comparison"],
      ["The guest asked me where _____.", "the elevator was", "was the elevator", "is the elevator", "the elevator", "Câu hỏi gián tiếp giữ trật tự chủ ngữ + động từ: where the elevator was.", "a2-comparison"],
      ["The _____ way to get there is by train.", "fastest", "most fast", "more faster", "fastly", "The + so sánh nhất của tính từ ngắn: the fastest. Không có từ fastly; more và -er không dùng cùng lúc.", "a2-comparison"],
    ],
  },
  {
    slug: "en-a2-vocab-office", part: "mcq", skill: "vocab", minutes: 8,
    title: "Từ vựng · Công sở, mua bán, đi lại", description: "Chọn từ đúng nghĩa trong câu.",
    items: [
      ["Please _____ the form and return it to the front desk.", "fill out", "turn off", "put on", "grow up", "Fill out a form = điền mẫu đơn. Turn off = tắt, put on = mặc vào, grow up = lớn lên.", "a2-vocab-office"],
      ["The meeting has been _____ to next week because the manager is ill.", "moved", "cooked", "spent", "worn", "Cuộc họp được dời sang tuần sau → moved.", "a2-vocab-office"],
      ["The shop gives a 10% _____ to students.", "discount", "account", "receipt", "salary", "Giảm 10% cho sinh viên → discount. Account là tài khoản.", "a2-vocab-office"],
      ["Keep your _____. You will need it if you want to return the shoes.", "receipt", "recipe", "reason", "reception", "Muốn trả hàng cần receipt (biên lai). Recipe là công thức nấu ăn.", "a2-vocab-office"],
      ["We don't have this shirt in medium. It is out of _____.", "stock", "order", "time", "work", "Out of stock = hết hàng. Out of order = bị hỏng (máy móc).", "a2-vocab-office"],
      ["The _____ for applications is June 30. We cannot accept any after that day.", "deadline", "delivery", "decoration", "direction", "Ngày cuối cùng nhận đơn → deadline (hạn chót).", "a2-vocab-office"],
      ["Mr. Vu will _____ our company at the trade fair next week.", "represent", "repair", "refund", "rewrite", "Thay mặt công ty tại hội chợ → represent (đại diện).", "a2-vocab-office"],
      ["The factory _____ twenty new workers last month because it had more orders.", "hired", "borrowed", "cooked", "printed", "Nhiều đơn hàng hơn nên tuyển thêm người → hired.", "a2-vocab-office"],
      ["Passengers must show their _____ before they get on the plane.", "boarding pass", "business card", "menu", "invoice", "Lên máy bay phải có boarding pass (thẻ lên máy bay).", "a2-vocab-office"],
      ["The _____ in this area is very high, so we are looking for a cheaper office.", "rent", "rest", "ride", "roof", "Muốn tìm văn phòng rẻ hơn vì rent (tiền thuê) cao.", "a2-vocab-office"],
      ["Could you _____ these boxes to the warehouse?", "deliver", "attend", "reply", "discuss", "Deliver something to a place = giao hàng đến nơi nào đó.", "a2-vocab-office"],
      ["The machine is broken, so a technician will come to _____ it.", "repair", "order", "wear", "invite", "Máy hỏng thì kỹ thuật viên đến repair (sửa).", "a2-vocab-office"],
      ["All staff should _____ the safety meeting on Monday.", "attend", "intend", "pretend", "spend", "Attend a meeting = tham dự cuộc họp. Intend = dự định, pretend = giả vờ.", "a2-vocab-office"],
      ["An _____ is a list of things to discuss in a meeting.", "agenda", "address", "accident", "invoice", "Danh sách việc cần bàn trong cuộc họp là agenda.", "a2-vocab-office"],
      ["Ms. Kim is on _____ this week. She will be back from the beach on Monday.", "vacation", "schedule", "duty", "sale", "Cô ấy đang ở biển → on vacation (đi nghỉ). On duty = đang trực, on schedule = đúng tiến độ.", "a2-vocab-office"],
      ["The hotel has a free _____ that takes guests to the airport.", "shuttle", "elevator", "suitcase", "pilot", "Xe đưa đón khách ra sân bay là shuttle.", "a2-vocab-office"],
    ],
  },
  {
    slug: "en-a2-listening-responses", part: "responses", skill: "listening", minutes: 10,
    title: "Nghe · Hỏi – đáp nơi làm việc", description: "Why, How, câu hỏi đuôi, lựa chọn và câu trả lời gián tiếp. Dạng bài như TOEIC Part 2.",
    items: [
      ["Why is the office so quiet today?", "Most people are at a conference.", "It's on the second floor.", "Quite a lot, thanks.", "Hỏi lý do: vắng vì mọi người đi hội nghị, không cần chữ because. “quite” chỉ giống âm “quiet”.", "a2-listening-responses"],
      ["Why did you take the stairs?", "The elevator is broken.", "Please take a seat.", "About fifty.", "Lý do đi thang bộ là thang máy hỏng. “Please take a seat.” chỉ lặp từ take.", "a2-listening-responses"],
      ["How long will the repairs take?", "Around two hours.", "The pair on the left.", "By calling a technician.", "How long → khoảng thời gian. “pair” giống âm “repairs”.", "a2-listening-responses"],
      ["How often do you visit the factory?", "Once a month.", "By bus.", "It's off the highway.", "How often → tần suất. “By bus.” trả lời cho How do you get there?", "a2-listening-responses"],
      ["How was the training session?", "Very useful, actually.", "In Room 12.", "The train was late.", "How was …? xin nhận xét → rất hữu ích. “train” giống âm “training”.", "a2-listening-responses"],
      ["How much does this lamp cost?", "It's on sale for thirty dollars.", "The coast is beautiful.", "Yes, very much.", "How much … cost → giá tiền. “coast” giống âm “cost”.", "a2-listening-responses"],
      ["Can you help me move this table?", "Sure, where do you want it?", "The movie starts at eight.", "It's made of wood.", "Lời nhờ → đồng ý và hỏi lại chỗ đặt. “movie” giống âm “move”.", "a2-listening-responses"],
      ["Could I borrow your calculator?", "Of course, here you are.", "I borrowed two books.", "She's good at math.", "Xin mượn → đồng ý và đưa: here you are.", "a2-listening-responses"],
      ["Would you like to join us for lunch?", "Thanks, but I've already eaten.", "He joined last year.", "The launch is in May.", "Lời mời → từ chối lịch sự kèm lý do. “launch” (lễ ra mắt) giống âm “lunch”.", "a2-listening-responses"],
      ["Isn't the meeting at three?", "No, it was moved to four.", "Three new members.", "Nice to meet you, too.", "Hỏi để xác nhận giờ họp → không, đã dời sang bốn giờ.", "a2-listening-responses"],
      ["You've met Mr. Sato, haven't you?", "Yes, we worked together last year.", "I haven't read it.", "The meat was very good.", "Câu hỏi đuôi về việc đã gặp ông Sato → đã gặp, từng làm chung. “meat” giống âm “met”.", "a2-listening-responses"],
      ["The printer is out of paper, isn't it?", "Yes, I'll get some more.", "The newspaper is on the table.", "We went out last night.", "Máy in hết giấy → đúng, để tôi lấy thêm. “newspaper” chỉ lặp từ paper.", "a2-listening-responses"],
      ["Would you prefer a window seat or an aisle seat?", "An aisle seat, please.", "The window is closed.", "Yes, I'd like that.", "Câu hỏi lựa chọn → chọn một trong hai. Trả lời Yes là không hợp vì không biết chọn cái nào.", "a2-listening-responses"],
      ["Should I e-mail the file or print it?", "E-mail is fine.", "The mail comes at noon.", "It's a color printer.", "Lựa chọn → gửi email là được. “The mail comes at noon.” nói về thư giấy.", "a2-listening-responses"],
      ["Is the report finished, or do you need more time?", "I need one more day.", "He's a reporter.", "My watch is broken.", "Lựa chọn giữa đã xong và cần thêm thời gian → cần thêm một ngày.", "a2-listening-responses"],
      ["I can't find my access card.", "Did you check your desk?", "By credit card.", "It's easy to understand.", "Câu kể nêu vấn đề → hỏi lại để giúp. “By credit card.” chỉ lặp từ card.", "a2-listening-responses"],
      ["The air conditioner is making a strange noise.", "I'll call maintenance.", "The boys are outside.", "It's an old song.", "Máy lạnh kêu lạ → sẽ gọi bộ phận bảo trì. “boys” giống âm “noise”.", "a2-listening-responses"],
      ["Let's take a short break.", "Good idea. I need some coffee.", "It's already broken.", "He's not very short.", "Lời rủ nghỉ giải lao → đồng ý. “broken” giống âm “break”.", "a2-listening-responses"],
      ["What do you think of the new logo?", "It looks very modern.", "We can go at noon.", "On the low shelf.", "Hỏi ý kiến → nhận xét trông hiện đại. “low” giống âm “logo”.", "a2-listening-responses"],
      ["Which of these designs do you like best?", "The one with the green background.", "She's a designer.", "At least three.", "Which → chỉ ra một mẫu: the one with…", "a2-listening-responses"],
      ["Why don't we meet in the lobby at ten?", "That works for me.", "Because I was busy.", "It's an expensive hobby.", "Why don't we…? là lời đề nghị, không hỏi lý do → đồng ý: That works for me.", "a2-listening-responses"],
      ["Do you know where Ms. Blake's office is?", "Down the hall on the right.", "She's a dentist.", "At ten thirty.", "Thực chất là hỏi Where → chỉ đường.", "a2-listening-responses"],
      ["Who should I give this form to?", "The clerk at window three.", "For two weeks.", "It's from Tokyo.", "Who → người nhận: nhân viên ở quầy số ba. “from” giống âm “form”.", "a2-listening-responses"],
      ["When will the new laptops arrive?", "They should be here by Thursday.", "On top of the cabinet.", "A faster model.", "When → thời gian: trước hoặc trong thứ Năm. “top” giống âm “laptops”.", "a2-listening-responses"],
    ],
  },
  {
    slug: "en-a2-listening-conversations", part: "conversation", skill: "listening", minutes: 12,
    title: "Nghe · Hội thoại ngắn", description: "Hội thoại hai người, ba câu hỏi mỗi đoạn. Dạng bài như TOEIC Part 3.",
    items: [
      {
        note: "a2-listening-conversations",
        lines: [["W", "Good evening. I have a reservation under the name Fischer."], ["M", "Welcome, Ms. Fischer. You're staying for two nights, right?"], ["W", "Actually, it's three. I'm leaving on Friday."], ["M", "You're right, I'm sorry. Here is your key. You're in Room 508."], ["W", "Thank you. Where can I have breakfast?"], ["M", "In the restaurant on the first floor, from six thirty to ten."]],
        qs: [
          ["Where are the speakers?", "At a hotel", "At a restaurant", "At an airport", "At a train station", "Đặt phòng (reservation), ở lại mấy đêm, nhận chìa khóa phòng → khách sạn. Nhà hàng chỉ được nhắc tới ở câu cuối."],
          ["How many nights will the woman stay?", "Three", "Two", "Five", "Six", "Người nam nói hai đêm, nhưng người nữ sửa lại: “Actually, it's three.”"],
          ["What does the woman ask about?", "The place for breakfast", "The price of the room", "The way to her room", "The time of a train", "Cô hỏi: “Where can I have breakfast?”"],
        ],
      },
      {
        note: "a2-listening-conversations",
        lines: [["M", "Hi, Nina. Are you coming to the sales meeting this afternoon?"], ["W", "I'd like to, but I have a dentist appointment at two."], ["M", "That's too bad. We're going to talk about the spring catalog."], ["W", "Could you send me your notes after the meeting?"], ["M", "Sure. I'll e-mail them to you tonight."]],
        qs: [
          ["Why can't the woman go to the meeting?", "She has to see a dentist.", "She has to meet a client.", "She is leaving on a trip.", "She has to finish a catalog.", "Cô nói: “I have a dentist appointment at two.”"],
          ["What will people talk about at the meeting?", "A catalog", "A budget", "A new office", "A training course", "Người nam nói: “We're going to talk about the spring catalog.”"],
          ["What will the man do tonight?", "Send an e-mail", "Visit a dentist", "Print some notes", "Call a client", "“I'll e-mail them to you tonight.” → gửi email ghi chép cuộc họp."],
        ],
      },
      {
        note: "a2-listening-conversations",
        lines: [["W", "Hello, this is Green Street Furniture. How can I help you?"], ["M", "Hi. I ordered a bookcase last week. It was supposed to come yesterday, but it didn't."], ["W", "Let me check. I'm sorry, our delivery truck broke down. We can bring it tomorrow morning."], ["M", "I work in the mornings. Is the afternoon possible?"], ["W", "Yes. Our driver can be there at four o'clock."]],
        qs: [
          ["Why is the man calling?", "His order has not arrived.", "He wants to return a bookcase.", "He wants to buy a truck.", "He lost his receipt.", "Kệ sách đáng lẽ đến hôm qua nhưng chưa đến."],
          ["What caused the problem?", "A truck broke down.", "The address was wrong.", "The item was sold out.", "A driver was ill.", "Người nữ nói: “our delivery truck broke down”."],
          ["When will the bookcase probably arrive?", "Tomorrow afternoon", "Tomorrow morning", "This afternoon", "Next week", "Cửa hàng đề nghị sáng mai, nhưng người nam xin buổi chiều và được hẹn bốn giờ."],
        ],
      },
      {
        note: "a2-listening-conversations",
        lines: [["M", "The copy machine isn't working again. I have to make thirty copies before my ten o'clock class."], ["W", "There's another one on the third floor, next to the library."], ["M", "Do I need a code to use it?"], ["W", "Yes, it's the same as your staff number."], ["M", "Great, thanks. I'd better hurry."]],
        qs: [
          ["What is the man's problem?", "A machine is not working.", "He forgot his staff number.", "He can't find his classroom.", "He is late for work.", "Câu đầu: “The copy machine isn't working again.”"],
          ["Where is the other machine?", "Near the library", "In the lobby", "In his classroom", "On the tenth floor", "“On the third floor, next to the library.” Số mười là giờ học, không phải tầng."],
          ["What does the man need to use the other machine?", "His staff number", "A key", "A library card", "Some coins", "Mã dùng máy giống với staff number của anh ấy."],
        ],
      },
      {
        note: "a2-listening-conversations",
        lines: [["W", "The clients from Osaka arrive on Thursday. Did you book a restaurant for dinner?"], ["M", "Not yet. I was thinking about the seafood place by the river."], ["W", "One of them doesn't eat fish. How about the Italian restaurant on Main Street?"], ["M", "Good idea. I'll call them now. For how many people?"], ["W", "Six, including you and me."]],
        qs: [
          ["What are the speakers discussing?", "Dinner with some clients", "A trip to Osaka", "A cooking class", "The price of a menu", "Họ chọn nhà hàng để ăn tối với khách từ Osaka."],
          ["Why doesn't the woman want the seafood restaurant?", "One guest does not eat fish.", "It is too expensive.", "It is too far away.", "It is closed on Thursday.", "Cô nói: “One of them doesn't eat fish.”"],
          ["What will the man do next?", "Make a phone call", "Cook dinner", "Meet the clients", "Walk to the river", "“I'll call them now.” → gọi điện cho nhà hàng."],
        ],
      },
      {
        note: "a2-listening-conversations",
        lines: [["M", "Welcome to the team, Sofia. I'm Daniel from human resources."], ["W", "Nice to meet you. Where will I be working?"], ["M", "At the desk near the window. But first, we need to take a photo for your staff card."], ["W", "OK. Do I also get a key to the building?"], ["M", "No, your staff card opens the doors. It will be ready after lunch."]],
        qs: [
          ["Who most likely is the woman?", "A new employee", "A photographer", "A customer", "A window cleaner", "“Welcome to the team” và hỏi chỗ làm việc → nhân viên mới."],
          ["What will the woman do first?", "Have her photo taken", "Clean her desk", "Eat lunch", "Open a door", "“But first, we need to take a photo for your staff card.”"],
          ["What does the man say about the staff card?", "It opens the doors.", "It costs money.", "It is on her desk.", "It was lost.", "“Your staff card opens the doors.” Thẻ sau bữa trưa mới có, nên chưa ở trên bàn."],
        ],
      },
      {
        note: "a2-listening-conversations",
        lines: [["W", "Excuse me, does this bus go to the science museum?"], ["M", "No, you need the number twelve. It stops across the street."], ["W", "How long does it take?"], ["M", "About fifteen minutes. But the museum closes at five today, and it's already four thirty."], ["W", "Oh, then I'll go tomorrow morning instead."]],
        qs: [
          ["Where does the woman want to go?", "To a museum", "To a station", "To a school", "To a store", "Cô hỏi xe có đến the science museum không."],
          ["Which bus does the woman need?", "Number 12", "Number 4", "Number 5", "Number 15", "“You need the number twelve.” Mười lăm là số phút đi xe, năm là giờ đóng cửa."],
          ["Why does the woman change her plan?", "The museum will close soon.", "The bus is full.", "The ticket is expensive.", "She feels ill.", "Đã bốn giờ rưỡi, bảo tàng đóng cửa lúc năm giờ, đi xe mất mười lăm phút nên cô để sáng mai."],
        ],
      },
    ],
  },
  {
    slug: "en-a2-listening-talks", part: "talk", skill: "listening", minutes: 11,
    title: "Nghe · Thông báo và tin nhắn thoại", description: "Bài nói ngắn của một người, ba câu hỏi mỗi bài. Dạng bài như TOEIC Part 4.",
    items: [
      {
        note: "a2-listening-talks",
        lines: [["W", "Attention, shoppers. Fresh Basket will close in thirty minutes. Please take your items to the front of the store to pay. Today only, all bread and cakes are half price. And don't forget, tomorrow is a holiday, so we will open at ten instead of eight. Thank you for shopping with us."]],
        qs: [
          ["Where is the announcement being made?", "In a grocery store", "In a bank", "In a train station", "In a library", "Lời gọi “shoppers”, trả tiền và bánh giảm giá → cửa hàng thực phẩm."],
          ["What is half price today?", "Bread and cakes", "Fruit and vegetables", "Milk and eggs", "All items", "“Today only, all bread and cakes are half price.”"],
          ["What time will the store open tomorrow?", "At 10:00", "At 8:00", "At 9:00", "At 12:00", "“We will open at ten instead of eight” → mười giờ, không phải tám giờ."],
        ],
      },
      {
        note: "a2-listening-talks",
        lines: [["W", "Hello, Mr. Grant. This is Julia from Bright Smile Dental Clinic. You have an appointment with Dr. Lopez on Wednesday at three. I'm sorry, but the doctor has to be at the hospital that day. Could you come on Thursday at the same time? Please call me back at 555-0178. Thank you."]],
        qs: [
          ["Why is the speaker calling?", "To change an appointment", "To ask about a bill", "To order some medicine", "To offer a job", "Bác sĩ bận hôm đó nên cô xin dời lịch hẹn sang thứ Năm."],
          ["When does the speaker want Mr. Grant to come?", "On Thursday at 3:00", "On Wednesday at 3:00", "On Thursday at 5:00", "On Friday at 3:00", "“Thursday at the same time”, tức vẫn ba giờ. Thứ Tư là lịch cũ."],
          ["What is Mr. Grant asked to do?", "Return the call", "Go to the hospital", "Send an e-mail", "Bring a form", "“Please call me back.” Người đến bệnh viện là bác sĩ."],
        ],
      },
      {
        note: "a2-listening-talks",
        lines: [["W", "Good morning, everyone, and welcome to the Hillside Chocolate Factory. My name is Emma, and I'll be your guide today. The tour takes about one hour. First, we'll watch a short film about how chocolate is made. Then, we'll walk through the factory. Please don't take pictures inside the factory. At the end, everyone will get a small box of chocolates as a gift."]],
        qs: [
          ["Who is the speaker?", "A tour guide", "A film actor", "A customer", "A photographer", "“I'll be your guide today.”"],
          ["What will the listeners do first?", "Watch a film", "Taste some chocolate", "Walk through the factory", "Take pictures", "“First, we'll watch a short film.” Đi tham quan là bước sau; chụp ảnh thì không được phép."],
          ["What will the listeners get at the end?", "A free gift", "A photo", "A ticket", "A map", "Mỗi người được tặng một hộp sô-cô-la nhỏ (as a gift)."],
        ],
      },
      {
        note: "a2-listening-talks",
        lines: [["W", "Before we finish, I have one more thing to tell you. Next Monday, we're starting to use a new computer system for customer orders. It's much faster than the old one. There will be a training class this Friday at two in Room 6. Everyone in the sales department must come. If you can't come, please tell me by Wednesday."]],
        qs: [
          ["What will change next Monday?", "The system for orders", "The office hours", "The sales manager", "The meeting room", "“Next Monday, we're starting to use a new computer system for customer orders.”"],
          ["When is the training class?", "On Friday", "On Monday", "On Wednesday", "On Thursday", "“A training class this Friday at two.” Thứ Tư là hạn báo vắng, thứ Hai là ngày dùng hệ thống mới."],
          ["What should people do if they cannot come to the class?", "Tell the speaker", "Watch a video", "Call a customer", "Go to Room 2", "“If you can't come, please tell me by Wednesday.” Lớp ở phòng 6; số hai là giờ học."],
        ],
      },
      {
        note: "a2-listening-talks",
        lines: [["W", "Attention, passengers on Flight 207 to Manila. Because of heavy fog, your flight will leave one hour late, at six forty-five. The gate has also changed. Please go to Gate 14, not Gate 9. Passengers with young children can board first. We are sorry for the delay."]],
        qs: [
          ["Why is the flight late?", "The weather is bad.", "The plane needs repairs.", "The crew is late.", "A passenger is missing.", "“Because of heavy fog” (sương mù dày) → thời tiết xấu."],
          ["Which gate should the passengers go to?", "Gate 14", "Gate 9", "Gate 20", "Gate 7", "“Please go to Gate 14, not Gate 9.”"],
          ["Who can get on the plane first?", "People with young children", "People with large bags", "People with business class tickets", "People who arrived early", "“Passengers with young children can board first.”"],
        ],
      },
      {
        note: "a2-listening-talks",
        lines: [["W", "Good morning. This is Laura Finch with your traffic report. There are long delays on Highway 8 this morning because workers are repairing the road. Drivers should take River Road instead. The work will finish on Saturday. If you're going to the city center, the train is your best choice today. I'll be back with the weather after this song."]],
        qs: [
          ["Why are there delays on Highway 8?", "Workers are repairing the road.", "There was an accident.", "It is raining hard.", "There is a parade.", "“Because workers are repairing the road.”"],
          ["What does the speaker say about the train?", "It is the best way to the city center.", "It is late today.", "It is expensive.", "It does not run on Saturday.", "“If you're going to the city center, the train is your best choice today.” Thứ Bảy là ngày sửa đường xong."],
          ["What will the listeners hear next?", "A song", "A weather report", "The news", "An advertisement", "Thời tiết sẽ có “after this song”, nên ngay sau đây là một bài hát."],
        ],
      },
    ],
  },
  {
    slug: "en-a2-reading-gaps", part: "gaps", skill: "reading", minutes: 12,
    title: "Đọc · Điền từ vào đoạn văn", description: "Email, thông báo, quảng cáo ngắn có bốn chỗ trống. Dạng bài như TOEIC Part 6.",
    items: [
      {
        note: "a2-reading-gaps",
        passage: `To: All staff
From: Mira Santos, Office Manager
Subject: New coffee machine

Dear all,

We now have a new coffee machine in the kitchen on the second floor. It is very easy (1) ______. Just choose a drink and press the green button. (2) ______, please clean the machine after you use it. There is a small cloth next to the sink. If the machine (3) ______ working, do not try to repair it yourself. (4) ______

Thank you,
Mira Santos`,
        qs: [
          ["(1)", "to use", "using", "used", "uses", "It is easy + to V: easy to use (dễ sử dụng)."],
          ["(2)", "Also", "Although", "Because", "Than", "Câu này thêm một yêu cầu nữa, có dấu phẩy theo sau → Also (ngoài ra). Although và because cần nối hai mệnh đề."],
          ["(3)", "stops", "stopping", "to stop", "stop", "Mệnh đề if cần động từ đã chia; the machine là số ít → stops."],
          ["(4)", "Please call me at extension 22 instead.", "The old building was sold last year.", "Many people prefer tea to coffee.", "The second floor is quite large.", "Câu trước dặn đừng tự sửa, nên câu tiếp nói phải làm gì thay vào đó: gọi cho người quản lý (instead)."],
        ],
      },
      {
        note: "a2-reading-gaps",
        passage: `NOTICE TO GUESTS

The swimming pool (1) ______ from Monday to Wednesday next week. During this time, our team will paint the walls and repair the lights. We are sorry (2) ______ any trouble this may cause. Guests can use the pool at the Lakeview Hotel, (3) ______ is only five minutes away on foot. (4) ______ Show it at the entrance, and you can swim for free.

Hotel Management`,
        qs: [
          ["(1)", "will be closed", "was closed", "has closed", "closing", "Next week → tương lai, và hồ bơi được đóng → will be closed."],
          ["(2)", "for", "at", "by", "to", "Sorry for + danh từ: xin lỗi vì điều gì."],
          ["(3)", "which", "who", "where", "whose", "Thay cho the Lakeview Hotel và làm chủ ngữ của is → which. Where không làm chủ ngữ được."],
          ["(4)", "Please ask the front desk for a free pass.", "The new paint is light blue.", "Breakfast ends at ten o'clock.", "The lake is very cold in winter.", "Câu sau có “Show it at the entrance”: it phải là một vật để đưa ra, tức là a free pass."],
        ],
      },
      {
        note: "a2-reading-gaps",
        passage: `Dear Ms. Howard,

Thank you for (1) ______ to Blue Door Books. We have sent you the three books that you (2) ______ on May 4. They should arrive in two or three days. Unfortunately, one more book from your list, Garden Birds, is out of stock at the moment. We will send it to you (3) ______ we receive more copies. (4) ______

Best wishes,
Blue Door Books`,
        qs: [
          ["(1)", "writing", "write", "written", "wrote", "Sau giới từ for dùng V-ing: writing."],
          ["(2)", "ordered", "order", "have ordered", "are ordering", "On May 4 là mốc quá khứ → quá khứ đơn: ordered."],
          ["(3)", "as soon as", "because of", "during", "despite", "Sau chỗ trống là mệnh đề we receive… → as soon as (ngay khi). Ba lựa chọn kia đi với danh từ."],
          ["(4)", "You do not have to pay extra for this.", "Our shop was painted last week.", "Birds are easy to see in spring.", "Please return all three books today.", "Câu trước hứa gửi cuốn còn thiếu sau, nên câu hợp lý là khách không phải trả thêm tiền cho việc đó."],
        ],
      },
      {
        note: "a2-reading-gaps",
        passage: `Are you looking for a new hobby? Come to the Riverside Art School! Our classes are perfect for beginners, and you do not need any (1) ______. All of our teachers are (2) ______ artists. Classes take place every Tuesday evening and cost (3) ______ than you think: only $12 for two hours. (4) ______ So you do not need to bring anything. We hope to see you soon!`,
        qs: [
          ["(1)", "experience", "experienced", "experiencing", "experimental", "Sau any cần danh từ: experience (kinh nghiệm)."],
          ["(2)", "professional", "profession", "professionally", "professions", "Trước danh từ artists cần tính từ: professional (chuyên nghiệp)."],
          ["(3)", "less", "least", "little", "fewer", "Có than → so sánh hơn. Nói về tiền (cost) dùng less; fewer dùng cho danh từ đếm được."],
          ["(4)", "Paper and paint are included in the price.", "The river is open to small boats.", "Our teachers come to work by bus.", "The school was closed in 2010.", "Câu sau nói “So you do not need to bring anything” → vì giấy và màu đã có trong học phí."],
        ],
      },
      {
        note: "a2-reading-gaps",
        passage: `MEMO

To: Sales team
From: Peter Lang

Our customer Mr. Ono (1) ______ our office this coming Thursday. He would like to see our new products (2) ______ he places an order. Please make sure that the showroom is clean and tidy. Elena has (3) ______ to show him the products, so she needs all the price lists by Wednesday. (4) ______ You can leave them on her desk.`,
        qs: [
          ["(1)", "will visit", "visited", "has visited", "visiting", "This coming Thursday → tương lai: will visit."],
          ["(2)", "before", "so", "despite", "during", "Xem sản phẩm trước khi đặt hàng → before + mệnh đề."],
          ["(3)", "agreed", "agreeing", "agree", "agrees", "Has + V3: has agreed (đã đồng ý)."],
          ["(4)", "Please print copies for her as soon as you can.", "Mr. Ono lives in Kyoto with his family.", "The showroom was built ten years ago.", "Elena started working here last spring.", "Câu sau “You can leave them on her desk”: them là các bản in bảng giá (copies)."],
        ],
      },
    ],
  },
  {
    slug: "en-a2-reading-texts", part: "texts", skill: "reading", minutes: 16,
    title: "Đọc · Email, quảng cáo, bài báo ngắn", description: "Đọc hiểu văn bản ngắn, ba câu hỏi mỗi bài. Dạng bài như TOEIC Part 7.",
    items: [
      {
        note: "a2-reading-texts",
        passage: `From: Karen Wolfe, Human Resources
To: Tuan Le
Subject: Your interview

Dear Mr. Le,

Thank you for applying for the job of sales assistant at Wolfe Shoes. We enjoyed reading your application and would like to meet you.

Please come to our store at 18 King Street on Monday, March 3, at 10:00 A.M. The interview will take about 30 minutes. After that, you will spend an hour in the store with one of our assistants, so please wear comfortable shoes.

Please answer this e-mail by Friday to tell us if you can come.

Karen Wolfe`,
        qs: [
          ["Why did Ms. Wolfe write the e-mail?", "To invite Mr. Le to an interview", "To sell Mr. Le some shoes", "To tell Mr. Le that he got the job", "To ask for Mr. Le's address", "Tiêu đề “Your interview” và câu “would like to meet you” cho thấy đây là lời mời phỏng vấn; anh ấy chưa được nhận."],
          ["How long will the interview take?", "About 30 minutes", "About one hour", "About 10 minutes", "About 90 minutes", "“The interview will take about 30 minutes.” Một giờ là thời gian ở cửa hàng sau đó."],
          ["What should Mr. Le do by Friday?", "Reply to the e-mail", "Visit the store", "Buy new shoes", "Send his application", "“Please answer this e-mail by Friday.”"],
        ],
      },
      {
        note: "a2-reading-texts",
        passage: `Rosa (8:05): Good morning, Jim. Are you at the office yet?
Jim (8:06): Almost. I'm parking the car. Why?
Rosa (8:07): I left the key to the meeting room at home, and our guests arrive at nine.
Jim (8:08): Don't worry. The security guard has another key. I'll ask him.
Rosa (8:09): You're a lifesaver! I'll bring some cakes for everyone.
Jim (8:10): Chocolate, please!`,
        qs: [
          ["What is Rosa's problem?", "She does not have a key with her.", "She is lost.", "She cannot find her phone.", "Her guests came too early.", "“I left the key to the meeting room at home.”"],
          ["What will Jim do?", "Talk to the security guard", "Drive to Rosa's home", "Buy some cakes", "Meet the guests at the airport", "“The security guard has another key. I'll ask him.” Người mua bánh là Rosa."],
          ["At 8:09, what does Rosa most likely mean when she writes, “You're a lifesaver!”?", "She is thankful for Jim's help.", "She thinks Jim works at a hospital.", "She is angry that Jim is late.", "She wants Jim to drive carefully.", "Jim vừa đề nghị giúp lấy chìa khóa nên Rosa cảm ơn: “cứu tinh của tôi”."],
        ],
      },
      {
        note: "a2-reading-texts",
        passage: `CITY FIT GYM: SPRING OFFER
Join in April and get your first month free!

• Price: $30 a month ($20 for students)
• Open 24 hours, Monday to Saturday; 8 A.M. – 8 P.M. on Sunday
• Free yoga class for members every Wednesday evening
• Personal trainer: $25 an hour

To join, bring a photo ID to our front desk at 77 Hill Road. Students must also show a student card.`,
        qs: [
          ["How much do students usually pay each month?", "$20", "$30", "$25", "$10", "“$30 a month ($20 for students)”. 25 đô là giá một giờ với huấn luyện viên."],
          ["What can members do for free every week?", "Take a yoga class", "Work with a trainer", "Park their cars", "Have a photo taken", "“Free yoga class for members every Wednesday evening.” Huấn luyện viên riêng phải trả tiền."],
          ["What must every new member bring?", "A photo ID", "A student card", "$30 in cash", "Sports shoes", "Ai cũng cần photo ID; chỉ sinh viên mới cần thêm thẻ sinh viên."],
        ],
      },
      {
        note: "a2-reading-texts",
        passage: `WESTBROOK LIBRARY
New rules from September 1

1. You can now borrow up to eight books at a time (before: five).
2. You can keep books for three weeks.
3. If you return a book late, you pay 20 cents a day for each book.
4. DVDs and magazines cannot leave the library.
5. Food is not allowed, but you may drink water from a closed bottle.

Questions? Ask at the desk or call 555-0119.`,
        qs: [
          ["Who is this notice for?", "People who use the library", "People who write books", "People who sell magazines", "People who work in a restaurant", "Thông báo nói quy định mượn sách, dành cho người dùng thư viện."],
          ["How many books could people borrow at a time in August?", "Five", "Eight", "Three", "Twenty", "Quy định mới bắt đầu từ 1 tháng 9. Tháng 8 vẫn theo mức cũ: “before: five”."],
          ["What can visitors do in the library?", "Drink water", "Eat lunch", "Take a DVD home", "Keep a book for eight weeks", "“You may drink water from a closed bottle.” Không được ăn, DVD không mang ra ngoài, sách chỉ giữ ba tuần."],
        ],
      },
      {
        note: "a2-reading-texts",
        passage: `Small Bakery Grows Fast

When Linh Tran opened her bakery five years ago, she worked alone in a very small kitchen. Today, Morning Star Bakery has three shops and 25 employees.

Ms. Tran says the reason is simple: she listens to her customers. “People asked for bread with less sugar, so we made it. Now it is our most popular product,” she says.

Next year, Ms. Tran will not open another shop. Instead, she plans to start a baking school for young people who cannot find work.`,
        qs: [
          ["What is the article mainly about?", "The success of a business", "How to make bread at home", "A cooking competition", "The price of sugar", "Tiêu đề “Small Bakery Grows Fast” và số cửa hàng tăng lên cho thấy bài nói về một tiệm bánh thành công."],
          ["What does the bakery sell the most?", "Bread with less sugar", "Chocolate cakes", "Fruit pies", "Birthday cakes", "“Bread with less sugar … is our most popular product.”"],
          ["What does Ms. Tran plan to do next year?", "Start a school", "Open a fourth shop", "Sell her bakery", "Move to a bigger kitchen", "“She plans to start a baking school.” Bài nói rõ cô sẽ không mở thêm cửa hàng."],
        ],
      },
      {
        note: "a2-reading-texts",
        passage: `BUS 40: CITY CENTER TO AIRPORT

Leaves City Center | Arrives at Airport
6:00 A.M. | 6:50 A.M.
8:00 A.M. | 8:50 A.M.
10:00 A.M.* | 10:50 A.M.
1:00 P.M. | 1:50 P.M.

* Not on Sundays
Tickets: $5 at the station, $6 on the bus`,
        qs: [
          ["How long does the trip take?", "50 minutes", "60 minutes", "40 minutes", "10 minutes", "Từ 6:00 đến 6:50 là 50 phút; các chuyến khác cũng vậy."],
          ["Which bus does NOT run on Sundays?", "The 10:00 A.M. bus", "The 6:00 A.M. bus", "The 8:00 A.M. bus", "The 1:00 P.M. bus", "Dấu * ở chuyến 10:00 A.M. nghĩa là “Not on Sundays”."],
          ["How can passengers pay less?", "By buying a ticket at the station", "By traveling on Sunday", "By buying a ticket on the bus", "By taking an early bus", "Vé ở bến 5 đô, trên xe 6 đô."],
        ],
      },
      {
        note: "a2-reading-texts",
        passage: `Dear Customer Service,

On June 2, I bought a kettle from your website (order number 5531). It arrived quickly, but when I opened the box, the lid was broken. I am sending a photo with this e-mail.

I do not want my money back because I like the kettle very much. Could you please send me a new lid? I would like to have it before June 20 because I am moving to a new home on that day.

Thank you,
Paulo Reis`,
        qs: [
          ["Why did Paulo Reis write the e-mail?", "Part of his order was broken.", "His order arrived late.", "He received the wrong item.", "He wants to cancel his order.", "“When I opened the box, the lid was broken.” Hàng đến nhanh và đúng món."],
          ["What does Paulo Reis ask for?", "A new lid", "His money back", "A different kettle", "A photo", "“Could you please send me a new lid?” Ông nói rõ không cần hoàn tiền."],
          ["What will Paulo Reis do on June 20?", "Move to a new home", "Buy a kettle", "Visit the store", "Go on vacation", "“I am moving to a new home on that day.” Ngày mua ấm là 2 tháng 6."],
        ],
      },
    ],
  },
];
