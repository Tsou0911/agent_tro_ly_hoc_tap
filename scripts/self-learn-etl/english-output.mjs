/**
 * S2-13: hand-written English writing and speaking practice, A1 to B1 (no LLM, no copied material).
 * sentences items: { vi, order } = put the chunks in order (written in the right order; the last chunk ends with the
 *   punctuation and the first starts with a capital, so only one order is right) or { vi, from, accept } = rewrite `from`.
 * open items: { vi, ask, hints, model, tips }; `ask` is also recorded for speaking sets. `model` is one possible answer.
 */
const sentences = (level, items) => ({
  slug: `en-${level}-writing-sentences`, skill: "writing", part: "sentences", note: `${level}-writing`, title: "Viết · Viết câu đúng",
  description: "Sắp xếp từ thành câu và viết lại câu. Máy chấm từng câu.", minutes: 10, items,
});
const writing = (level, words, items) => ({
  slug: `en-${level}-writing-tasks`, skill: "writing", part: "open", note: `${level}-writing`, title: "Viết · Tin nhắn, email, đoạn văn",
  description: `Mỗi bài khoảng ${words} từ. Nộp xong có bài mẫu để so và nút xin AI nhận xét.`, minutes: 20, items,
});
const speaking = (level, length, items) => ({
  slug: `en-${level}-speaking-answers`, skill: "speaking", part: "open", note: `${level}-speaking`, title: "Nói · Nghe câu hỏi và trả lời",
  description: `Nghe câu hỏi rồi nói thành tiếng ${length}. Nộp xong có câu trả lời mẫu để nghe và nói theo.`, minutes: 10, items,
});

export const A1 = {
  notes: [
    {
      key: "a1-writing", kind: "sentence_pattern", topic: "Kỹ năng viết", title: "Viết câu đơn và tin nhắn ngắn", target: "Short messages",
      summary: "Mỗi câu cần chủ ngữ và động từ. Tin nhắn ngắn gồm lời chào, điều muốn nói và lời kết.",
      body: "1. Viết hoa chữ đầu câu, tên riêng và từ I. Cuối câu có dấu chấm hoặc dấu hỏi.\n2. Trật tự: chủ ngữ + động từ + phần còn lại + thời gian.\n3. Tin nhắn: Hi + tên → nói việc chính → nhờ hoặc hẹn → tên bạn.\n4. Viết câu ngắn. Mỗi câu một ý, nối bằng and, but, because.",
      examples: [["Hi Nam, I am at the bus stop.", "Chào Nam, mình đang ở trạm xe buýt."], ["See you at six!", "Hẹn gặp bạn lúc sáu giờ!"]], keywords: "writing viet cau tin nhan message a1",
    },
    {
      key: "a1-speaking", kind: "sentence_pattern", topic: "Kỹ năng nói", title: "Trả lời câu hỏi về bản thân", target: "Answering simple questions",
      summary: "Trả lời thẳng vào câu hỏi trước, rồi thêm một chi tiết.",
      body: "1. Nghe từ để hỏi: What (cái gì), Where (ở đâu), When / What time (khi nào), Who (ai), How (thế nào).\n2. Trả lời bằng câu đủ: I live in Hue, không chỉ nói Hue.\n3. Thêm một chi tiết: I live in Hue with my parents.\n4. Chưa nghe kịp thì nói: Sorry, can you say that again?",
      examples: [["I'm a student. I study in Da Nang.", "Tôi là sinh viên. Tôi học ở Đà Nẵng."], ["Sorry, can you say that again?", "Xin lỗi, bạn nói lại được không?"]], keywords: "speaking noi tra loi gioi thieu ban than a1",
    },
  ],
  sets: [
    sentences("a1", [
      { vi: "Tôi làm việc ở một khách sạn.", order: ["I", "work", "at", "a hotel."], why: "Chủ ngữ (I) + động từ (work) + nơi chốn (at a hotel)." },
      { vi: "Anh trai tôi không thích cà phê.", order: ["My brother", "does not", "like", "coffee."], why: "Phủ định hiện tại đơn với ngôi thứ ba số ít: does not + động từ nguyên mẫu." },
      { vi: "Bạn sống ở đâu?", order: ["Where", "do", "you", "live?"], why: "Câu hỏi: từ để hỏi + do/does + chủ ngữ + động từ nguyên mẫu." },
      { vi: "Có hai cái ghế trong phòng.", order: ["There", "are", "two chairs", "in the room."], why: "There are + danh từ số nhiều + nơi chốn." },
      { vi: "Cô ấy đang đọc sách.", order: ["She", "is", "reading", "a book."], why: "Hiện tại tiếp diễn: am/is/are + V-ing." },
      { vi: "Cửa hàng mở cửa lúc tám giờ.", order: ["The shop", "opens", "at", "eight o'clock."], why: "Lịch cố định dùng hiện tại đơn; trước giờ dùng at." },
      { vi: "Bạn giúp tôi được không?", order: ["Can", "you", "help", "me?"], why: "Lời nhờ: Can + chủ ngữ + động từ nguyên mẫu + tân ngữ." },
      { vi: "Văn phòng của tôi ở cạnh ngân hàng.", order: ["My office", "is", "next to", "the bank."], why: "Vị trí: be + next to + nơi chốn." },
      { vi: "Viết lại thành câu phủ định.", from: "She works on Sundays.", accept: ["She does not work on Sundays."], why: "Dùng does not (doesn't); động từ works trở về nguyên mẫu work." },
      { vi: "Viết lại thành câu hỏi có/không.", from: "They live in Hue.", accept: ["Do they live in Hue?", "Do they live in Huế?"], why: "Chủ ngữ they nên mượn Do, đặt trước chủ ngữ." },
      { vi: "Viết lại, đổi chủ ngữ I thành He.", from: "I have a new phone.", accept: ["He has a new phone."], why: "Với he/she/it, have đổi thành has." },
      { vi: "Viết lại ở số nhiều, bắt đầu bằng These.", from: "This is an old box.", accept: ["These are old boxes."], why: "These đi với are; box thêm -es; số nhiều không dùng a/an." },
      { vi: "Viết lại để nói việc đang xảy ra, kết thúc bằng now.", from: "Tom cooks dinner.", accept: ["Tom is cooking dinner now.", "Tom's cooking dinner now."], why: "Việc đang xảy ra: is + V-ing → is cooking." },
      { vi: "Đặt câu hỏi cho câu trả lời này, bắt đầu bằng What time, giữ lại the train.", from: "The train leaves at seven.", accept: ["What time does the train leave?"], why: "What time + does + chủ ngữ + động từ nguyên mẫu (leave, không còn -s)." },
    ]),
    writing("a1", "20–30", [
      { vi: "Bạn sẽ đến trễ buổi hẹn với Nam. Viết tin nhắn: bạn đang ở đâu, vì sao trễ, mấy giờ bạn đến.", hints: ["I'm sorry", "I'm on the bus", "traffic"], model: "Hi Nam, I'm sorry, but I will be late. I'm on the bus now, and the traffic is very bad. I will be there at half past six. See you soon!", tips: "Đã có lời xin lỗi, lý do và giờ đến chưa? Sau will dùng động từ nguyên mẫu." },
      { vi: "Bạn mới vào một nhóm học tiếng Anh. Viết vài câu giới thiệu: tên, nơi ở, công việc hoặc việc học, sở thích.", hints: ["My name is", "I live in", "In my free time"], model: "Hello everyone! My name is Linh, and I live in Can Tho. I am a student. In my free time, I like cooking and listening to music. Nice to meet you!", tips: "Đủ bốn ý chưa? Sau like có thể dùng V-ing. Tên người và tên thành phố viết hoa." },
      { vi: "Mời một người bạn đi ăn trưa. Viết tin nhắn: ngày, giờ, nơi gặp, và hỏi bạn ấy có đi được không.", hints: ["Would you like to", "on Saturday", "Can you come?"], model: "Hi Mai, would you like to have lunch with me on Saturday? There is a new noodle shop near my house. We can meet there at twelve. Can you come?", tips: "On + ngày, at + giờ. Câu hỏi kết thúc bằng dấu hỏi." },
      { vi: "Viết vài câu tả căn phòng của bạn: có những gì, chúng ở đâu, bạn thích gì trong phòng.", hints: ["There is", "There are", "next to"], model: "My room is small but nice. There is a bed next to the window, and there are two chairs near the desk. I like the window because I can see the park.", tips: "There is + số ít, There are + số nhiều. Danh từ đếm được số ít cần a/an." },
      { vi: "Bạn vừa nhận được quà sinh nhật. Viết lời cảm ơn: món quà là gì, bạn thích nó ở điểm nào, bạn sẽ dùng nó khi nào.", hints: ["Thank you for", "I love", "every day"], model: "Dear Aunt Hoa, thank you for the blue bag. I love the color, and it is very big. I will take it to school every day. I hope to see you soon!", tips: "Thank you for + danh từ. Có nói rõ món quà và lý do bạn thích chưa?" },
    ]),
    speaking("a1", "1–2 câu", [
      { ask: "What's your name, and where are you from?", hints: ["My name is", "I'm from"], model: "My name is Linh. I'm from Can Tho, in the south of Vietnam.", tips: "Trả lời cả hai ý: tên và quê quán." },
      { ask: "What do you do?", hints: ["I'm a", "I work at"], model: "I'm a nurse. I work at a small hospital near my house.", tips: "What do you do? hỏi nghề nghiệp. Trước tên nghề cần a hoặc an." },
      { ask: "What time do you usually get up?", hints: ["I usually", "at six"], model: "I usually get up at six o'clock. On Sundays, I get up at eight.", tips: "At + giờ, on + ngày. Usually đứng trước động từ thường." },
      { ask: "What do you like to eat for breakfast?", hints: ["I like", "with"], model: "I like bread and eggs for breakfast. I drink a cup of coffee, too.", tips: "Nói món ăn trước, sau đó thêm đồ uống hoặc lý do." },
      { ask: "Who do you live with?", hints: ["I live with", "There are"], model: "I live with my parents and my sister. There are four people in my family.", tips: "Bạn sống một mình thì nói: I live alone." },
      { ask: "Good evening. What would you like to drink?", hints: ["I'd like", "please"], model: "I'd like a glass of orange juice, please.", tips: "Gọi món lịch sự: I'd like …, please. Hạn chế nói I want." },
      { ask: "How do you go to work or school?", hints: ["by bus", "It takes"], model: "I go to school by bus. It takes about twenty minutes.", tips: "By + phương tiện, không có a/the: by bus. Đi bộ là on foot, hoặc I walk." },
      { ask: "What's the weather like today?", hints: ["It's", "hot", "raining"], model: "It's hot and sunny today. I don't need a jacket.", tips: "Nói thời tiết bắt đầu bằng It's, kèm tính từ." },
      { ask: "What are you going to do this weekend?", hints: ["I'm going to", "with my friends"], model: "I'm going to visit my grandmother. We're going to cook lunch together.", tips: "Dự định: be going to + động từ nguyên mẫu." },
      { ask: "Can you tell me about your best friend?", hints: ["His name is", "Her name is", "friendly"], model: "My best friend is Huy. He is tall and friendly, and he works at a bank.", tips: "Giữ đúng he/his cho nam, she/her cho nữ. Động từ sau he/she thêm -s." },
    ]),
  ],
};

export const A2 = {
  notes: [
    {
      key: "a2-writing", kind: "sentence_pattern", topic: "Kỹ năng viết", title: "Viết email ngắn có mở đầu và kết thúc", target: "Short emails",
      summary: "Email ngắn gồm lời chào, lý do viết, chi tiết, lời đề nghị và lời kết.",
      body: "1. Lời chào: Dear Ms. Lan (lịch sự), Hi Tom (bạn bè).\n2. Câu đầu nêu lý do: I am writing to… / Thank you for…\n3. Chi tiết: ngày, giờ, nơi chốn, số lượng.\n4. Đề nghị: Could you please…?\n5. Kết: Best regards + tên (lịch sự), See you soon + tên (bạn bè).\n6. Nối ý bằng because, so, but, then.",
      examples: [["I am writing to ask about the English class.", "Tôi viết thư để hỏi về lớp tiếng Anh."], ["Could you please send me the price list?", "Bạn vui lòng gửi cho tôi bảng giá được không?"]], keywords: "writing email viet thu a2",
    },
    {
      key: "a2-speaking", kind: "sentence_pattern", topic: "Kỹ năng nói", title: "Trả lời rồi thêm lý do hoặc ví dụ", target: "Answer + reason",
      summary: "Trả lời trực tiếp, sau đó thêm lý do (because) hoặc chi tiết để đủ 2–3 câu.",
      body: "1. Câu 1: trả lời thẳng câu hỏi, dùng đúng thì của câu hỏi (did → quá khứ).\n2. Câu 2: lý do hoặc chi tiết: because…, for example…\n3. Lời nhờ hoặc đề nghị: đồng ý (Sure, no problem) hoặc từ chối lịch sự kèm lý do (I'm sorry, but…).\n4. Cần thời gian nghĩ thì nói: Let me think.",
      examples: [["I went to the beach because it was very hot.", "Tôi đi biển vì trời rất nóng."], ["I'm sorry, but I have to work late.", "Xin lỗi, nhưng tôi phải làm việc muộn."]], keywords: "speaking noi ly do because a2",
    },
  ],
  sets: [
    sentences("a2", [
      { vi: "Hôm qua tôi đã gửi cho cô ấy một email.", order: ["I", "sent", "her", "an email", "yesterday."], why: "Send + người nhận + vật: sent her an email." },
      { vi: "Cái bàn này rẻ hơn cái kia.", order: ["This desk", "is", "cheaper", "than", "that one."], why: "So sánh hơn của tính từ ngắn: cheaper than." },
      { vi: "Nếu trời mưa, chúng tôi sẽ ở nhà.", order: ["If", "it rains,", "we", "will stay", "at home."], why: "Điều kiện loại 1: If + hiện tại đơn, will + động từ nguyên mẫu." },
      { vi: "Bản báo cáo do Lan viết.", order: ["The report", "was written", "by", "Lan."], why: "Bị động quá khứ: was + V3 + by + người làm." },
      { vi: "Bạn đã sống ở đây bao lâu rồi?", order: ["How long", "have", "you", "lived", "here?"], why: "Việc kéo dài tới hiện tại: How long + have + chủ ngữ + V3." },
      { vi: "Tôi đang học tiếng Anh để tìm một công việc tốt hơn.", order: ["I", "am learning", "English", "to find", "a better job."], why: "Chỉ mục đích: to + động từ nguyên mẫu." },
      { vi: "Người phụ nữ gọi điện sáng nay là sếp của tôi.", order: ["The woman", "who", "called", "this morning", "is", "my boss."], why: "Mệnh đề who called this morning đứng ngay sau the woman để nói rõ là ai." },
      { vi: "Trà nóng quá, không uống được.", order: ["The tea", "is", "too hot", "to drink."], why: "Too + tính từ + to V = quá … nên không thể." },
      { vi: "Viết lại ở thể bị động, bắt đầu bằng The rooms.", from: "They clean the rooms every day.", accept: ["The rooms are cleaned every day.", "The rooms are cleaned by them every day.", "The rooms are cleaned every day by them."], why: "Hiện tại đơn bị động: are + V3 (cleaned)." },
      { vi: "Viết lại dùng more expensive, bắt đầu bằng The blue bag.", from: "The red bag is cheaper than the blue bag.", accept: ["The blue bag is more expensive than the red bag.", "The blue bag is more expensive than the red one."], why: "Đổi chủ ngữ và dùng từ trái nghĩa: cheaper ↔ more expensive." },
      { vi: "Nối hai câu bằng because, bắt đầu bằng He went.", from: "He was tired. He went to bed early.", accept: ["He went to bed early because he was tired."], why: "Kết quả + because + nguyên nhân." },
      { vi: "Hỏi lại lịch sự hơn, bắt đầu bằng Could you tell me how much.", from: "How much is this ticket?", accept: ["Could you tell me how much this ticket is?", "Could you tell me how much this ticket is, please?", "Could you tell me how much this ticket costs?", "Could you tell me how much this ticket costs, please?"], why: "Câu hỏi gián tiếp giữ trật tự chủ ngữ + động từ: how much this ticket is." },
      { vi: "Viết lại lời khuyên dùng should, bắt đầu bằng You.", from: "It is a good idea to see a doctor.", accept: ["You should see a doctor."], why: "Lời khuyên: should + động từ nguyên mẫu." },
      { vi: "Viết lại dùng since, bắt đầu bằng I have.", from: "I started working here in 2020.", accept: ["I have worked here since 2020.", "I have been working here since 2020."], why: "Việc bắt đầu trong quá khứ và còn tiếp tục: have + V3 + since + mốc thời gian." },
    ]),
    writing("a2", "40–60", [
      { vi: "Bạn muốn đăng ký một lớp tiếng Anh buổi tối. Viết email cho trung tâm: vì sao bạn viết, hỏi giờ học, học phí và ngày bắt đầu.", hints: ["I am writing to ask about", "How much", "Could you please"], model: "Dear Sir or Madam,\nI am writing to ask about your evening English classes. I work until five, so I can only study after six. What time do the classes start, and how much do they cost? Could you please tell me when the next course begins?\nBest regards,\nTuan", tips: "Có lời chào và lời kết chưa? Đã hỏi đủ giờ, học phí, ngày bắt đầu chưa? Câu hỏi có do/does hoặc be đứng trước chủ ngữ." },
      { vi: "Kể về một ngày cuối tuần vui của bạn: bạn đi đâu, đi với ai, đã làm gì, cảm thấy thế nào.", hints: ["Last weekend", "First", "After that"], model: "Last weekend, I went to Vung Tau with two friends. We got up early and took the bus. First, we swam in the sea. After that, we had seafood for lunch and walked along the beach. I was tired in the evening, but I was very happy.", tips: "Mọi động từ đã ở quá khứ chưa (went, took, had)? Có từ nối thứ tự như first, after that chưa?" },
      { vi: "Bạn không đi làm được hôm nay. Viết email cho quản lý: lý do, khi nào bạn quay lại, ai sẽ làm giúp việc của bạn.", hints: ["I'm afraid", "I will be back", "can help with"], model: "Dear Ms. Hoang,\nI'm afraid I can't come to work today because I have a fever. I saw the doctor this morning, and I need to rest. I will be back on Thursday. Minh can help with my orders, and I can answer emails at home.\nBest regards,\nTrang", tips: "Lý do rõ ràng, có ngày quay lại, giọng lịch sự. Because + mệnh đề, because of + danh từ." },
      { vi: "Một người bạn nước ngoài sắp đến thành phố của bạn. Viết email gợi ý: nên đi đâu, ăn gì, đi lại bằng gì.", hints: ["You should", "Don't miss", "The best way"], model: "Hi Emma,\nI'm so happy that you are coming to Hue! You should visit the old city in the morning because it is cooler then. Don't miss the beef noodle soup near the market. The best way to travel is by bicycle. Tell me when you arrive, and I will meet you.\nSee you soon,\nLan", tips: "Should + động từ nguyên mẫu; có lý do cho ít nhất một gợi ý." },
      { vi: "Bạn mua một đôi giày trên mạng nhưng nhận sai cỡ. Viết email cho cửa hàng: bạn mua gì, vấn đề là gì, bạn muốn họ làm gì.", hints: ["I ordered", "the wrong size", "Could you please"], model: "Hello,\nLast week, I ordered a pair of black shoes from your website. They arrived yesterday, but they are the wrong size. I asked for size 38, and you sent me size 40. Could you please send me the right size? I can return the other pair this week.\nThank you,\nHa", tips: "Kể sự việc bằng quá khứ đơn, yêu cầu bằng Could you please, giọng bình tĩnh." },
    ]),
    speaking("a2", "2–3 câu", [
      { ask: "What did you do last weekend?", hints: ["I went", "with", "It was"], model: "I went to the cinema with my cousin on Saturday. We saw a funny film. It was great, but the tickets were expensive.", tips: "Câu hỏi có did nên trả lời bằng quá khứ: went, saw, was." },
      { ask: "Which do you like better, the city or the countryside? Why?", hints: ["I like", "better because", "but"], model: "I like the countryside better because it is quiet and the air is clean. But I live in the city for my job.", tips: "Chọn một bên trước, rồi nêu lý do bằng because." },
      { ask: "Excuse me. How can I get to the nearest bank?", hints: ["Go straight", "Turn left", "next to"], model: "Go straight along this street and turn left at the traffic lights. The bank is next to the post office. It takes about five minutes on foot.", tips: "Chỉ đường bằng câu mệnh lệnh: Go straight, Turn left." },
      { ask: "We're having a party on Friday evening. Would you like to come?", hints: ["I'd love to", "What time", "I'm sorry, but"], model: "I'd love to, thank you! What time does it start? I can bring some fruit or drinks.", tips: "Nhận lời: I'd love to. Từ chối: I'm sorry, but + lý do." },
      { ask: "Tell me about a meal you cook well.", hints: ["I can cook", "First", "It tastes"], model: "I can cook fried rice very well. First, I fry some eggs and vegetables, and then I add the rice. It tastes good, and it only takes fifteen minutes.", tips: "Kể các bước bằng first, then. Taste + tính từ: tastes good." },
      { ask: "Could you work this Sunday? One of our staff is ill.", hints: ["Sure", "I'm afraid", "I can"], model: "I'm afraid I can't work this Sunday because it's my mother's birthday. But I can come in on Monday evening if you need help.", tips: "Từ chối lịch sự: I'm afraid I can't + lý do, rồi đề nghị cách khác." },
      { ask: "What do you usually do to stay healthy?", hints: ["I try to", "twice a week", "instead of"], model: "I go running twice a week, and I try to eat a lot of vegetables. I also drink water instead of soft drinks.", tips: "Tần suất: twice a week, every morning. Instead of + danh từ hoặc V-ing." },
      { ask: "Hello, this is City Dental Clinic. How can I help you?", hints: ["I'd like to make an appointment", "Is … possible?"], model: "Hello. I'd like to make an appointment, please. One of my teeth hurts. Is tomorrow afternoon possible?", tips: "Nói mục đích trước: I'd like to make an appointment, rồi đến vấn đề và thời gian." },
      { ask: "What was your favorite subject at school, and why?", hints: ["My favorite subject was", "because", "teacher"], model: "My favorite subject was history because I loved the stories. My teacher was very kind, and she showed us a lot of old photos.", tips: "Kể về thời đi học đã qua nên dùng quá khứ. Bạn còn đi học thì dùng hiện tại: is." },
      { ask: "What are your plans for your next holiday?", hints: ["I'm going to", "I'd like to", "for a week"], model: "I'm going to visit Da Lat with my family for four days. We're going to stay in a small hotel near the lake. I'd like to see the flower gardens.", tips: "Kế hoạch đã định: be going to. Mong muốn: I'd like to." },
    ]),
  ],
};

export const B1 = {
  notes: [
    {
      key: "b1-writing", kind: "sentence_pattern", topic: "Kỹ năng viết", title: "Viết email công việc và đoạn nêu ý kiến", target: "Emails and opinion paragraphs",
      summary: "Mỗi đoạn một ý chính, có lý do và ví dụ, nối bằng từ nối phù hợp. Email công việc nêu mục đích ngay câu đầu.",
      body: "1. Đoạn ý kiến: câu nêu ý kiến → lý do 1 + ví dụ → lý do 2 → câu kết.\n2. Từ nối: first of all, in addition, however, for example, as a result, for these reasons.\n3. Email công việc: mục đích → chi tiết → đề nghị cụ thể (có hạn) → lời kết.\n4. Giọng lịch sự: I would like to…, I would be grateful if you could…\n5. Đọc lại một lượt: thì của động từ, số ít/số nhiều, mạo từ.",
      examples: [["In my opinion, working from home has two main advantages.", "Theo tôi, làm việc tại nhà có hai lợi ích chính."], ["I would be grateful if you could reply by Friday.", "Tôi rất cảm ơn nếu bạn trả lời trước thứ Sáu."]], keywords: "writing email cong viec y kien opinion paragraph b1",
    },
    {
      key: "b1-speaking", kind: "sentence_pattern", topic: "Kỹ năng nói", title: "Nêu ý kiến, lý do và ví dụ", target: "Opinion, reason, example",
      summary: "Trả lời khoảng 30 giây theo ba bước: ý kiến, lý do, ví dụ của chính bạn.",
      body: "1. Ý kiến: I think…, In my opinion…, It depends on…\n2. Lý do: The main reason is that…, because…\n3. Ví dụ: For example, last year I…\n4. Kết: So I would say…\n5. Tình huống có vấn đề: xin lỗi → giải thích ngắn → đưa giải pháp và thời gian.",
      examples: [["The main reason is that it saves time.", "Lý do chính là nó tiết kiệm thời gian."], ["I'm sorry about that. I'll send it to you this afternoon.", "Tôi xin lỗi về việc đó. Chiều nay tôi sẽ gửi cho bạn."]], keywords: "speaking noi y kien opinion vi du b1",
    },
  ],
  sets: [
    sentences("b1", [
      { vi: "Khách sạn nơi chúng tôi ở rất yên tĩnh.", order: ["The hotel", "where", "we", "stayed", "was", "very quiet."], why: "Where thay cho nơi chốn và đứng ngay sau the hotel." },
      { vi: "Cô ấy hỏi tôi có làm việc được vào thứ Bảy không.", order: ["She", "asked me", "if", "I", "could", "work", "on Saturday."], why: "Câu hỏi gián tiếp có/không: asked + người + if + chủ ngữ + động từ." },
      { vi: "Cuộc họp bị hoãn vì giám đốc bị ốm.", order: ["The meeting", "was postponed", "because", "the director", "was ill."], why: "Kết quả ở thể bị động (was postponed) + because + nguyên nhân." },
      { vi: "Lúc chúng tôi đến nơi thì phim đã bắt đầu rồi.", order: ["By the time", "we arrived,", "the film", "had already", "started."], why: "Việc xảy ra trước một việc khác trong quá khứ dùng had + V3." },
      { vi: "Tôi thà đi tàu còn hơn lái xe.", order: ["I", "would rather", "take the train", "than", "drive."], why: "Would rather + động từ nguyên mẫu + than + động từ nguyên mẫu." },
      { vi: "Anh ấy quen với việc dậy sớm.", order: ["He", "is used to", "getting up", "early."], why: "Be used to + V-ing = quen với việc gì." },
      { vi: "Bạn nên nhờ người sửa cái máy in.", order: ["You", "should", "have", "the printer", "repaired."], why: "Nhờ người khác làm: have + vật + V3." },
      { vi: "Bạn càng luyện tập thì việc đó càng dễ hơn.", order: ["The more", "you practice,", "the easier", "it becomes."], why: "The + so sánh hơn …, the + so sánh hơn … = càng … càng …" },
      { vi: "Viết lại thành câu tường thuật (lùi thì), bắt đầu bằng Lan said.", from: "\"I am busy,\" said Lan.", accept: ["Lan said that she was busy.", "Lan said she was busy."], why: "Tường thuật: I → she, am → was." },
      { vi: "Viết lại bằng câu điều kiện loại 2, bắt đầu bằng If I had.", from: "I don't have a car, so I can't visit you.", accept: ["If I had a car, I could visit you.", "If I had a car, I would visit you.", "If I had a car, I would be able to visit you.", "If I had a car, I'd visit you.", "If I had a car, I'd be able to visit you."], why: "Điều trái với hiện tại: If + quá khứ đơn, could/would + động từ nguyên mẫu." },
      { vi: "Viết lại ở thể bị động, bắt đầu bằng My bike.", from: "Someone has stolen my bike.", accept: ["My bike has been stolen.", "My bike has been stolen by someone.", "My bike's been stolen."], why: "Hiện tại hoàn thành bị động: has been + V3 (stolen)." },
      { vi: "Nối hai câu, bắt đầu bằng Although the phone.", from: "The phone was expensive. We bought it.", accept: ["Although the phone was expensive, we bought it.", "Although it was expensive, we bought the phone.", "Although the phone was expensive, we still bought it."], why: "Although + mệnh đề, mệnh đề. Không dùng thêm but." },
      { vi: "Viết lại dùng haven't, bắt đầu bằng I haven't.", from: "I last saw him two years ago.", accept: ["I haven't seen him for two years.", "I haven't seen him in two years.", "I haven't seen him for 2 years.", "I haven't seen him in 2 years."], why: "Lần cuối … cách đây hai năm = đã không … trong hai năm: haven't + V3 + for." },
      { vi: "Viết lại dùng such … that, bắt đầu bằng It was.", from: "The film was so boring that we left.", accept: ["It was such a boring film that we left."], why: "Such + a + tính từ + danh từ + that. So thì đi với tính từ đứng một mình." },
    ]),
    writing("b1", "70–90", [
      { vi: "Công ty hỏi ý kiến nhân viên về việc làm ở nhà hai ngày một tuần. Viết một đoạn nêu ý kiến của bạn, hai lý do và một ví dụ.", hints: ["In my opinion", "In addition", "For example"], model: "In my opinion, working from home two days a week is a good idea. First of all, people save a lot of time because they do not have to travel. For example, I spend two hours on the bus every day. In addition, it is easier to finish difficult tasks at home, where nobody interrupts you. Of course, some meetings are better in person, so three days at the office are still useful. For these reasons, I support this plan.", tips: "Câu đầu nêu rõ ý kiến; mỗi lý do có giải thích hoặc ví dụ; có từ nối và câu kết." },
      { vi: "Bạn phải dời cuộc họp với khách hàng. Viết email: xin lỗi, nêu lý do, đề xuất hai thời gian mới, nhờ khách trả lời trước một ngày cụ thể.", hints: ["I am writing to", "Would … suit you?", "I would be grateful if"], model: "Dear Mr. Evans,\nI am writing to ask if we could move our meeting on Tuesday. I am very sorry, but our director has to be in Hanoi that day, and I would like her to join us. Would Wednesday at 10 a.m. or Thursday at 2 p.m. suit you? I would be grateful if you could let me know by Monday morning. The place and the agenda will stay the same.\nBest regards,\nThu Pham", tips: "Đủ bốn ý; đề xuất có ngày và giờ cụ thể; dùng by + hạn chót." },
      { vi: "Bạn ở một khách sạn và không hài lòng. Viết email phàn nàn: bạn ở khi nào, hai vấn đề, khách sạn đã phản hồi ra sao, bạn muốn gì.", hints: ["I stayed at", "Unfortunately", "I would like"], model: "Dear Manager,\nI stayed at your hotel from 3 to 5 May. Unfortunately, I had two problems. The air conditioner in my room did not work, and there was loud music until midnight. I told the front desk on the first evening, but nobody came to repair the machine. As a result, I slept very badly. I would like a refund for one night. I hope to hear from you soon.\nYours faithfully,\nQuang Do", tips: "Kể sự việc theo thứ tự bằng quá khứ; nêu yêu cầu cụ thể; giữ giọng lịch sự." },
      { vi: "Viết một đoạn kể về một kỹ năng bạn đã học được: vì sao bạn học, điều gì khó, bạn đã vượt qua thế nào, bây giờ nó giúp gì cho bạn.", hints: ["I decided to", "At first", "Thanks to"], model: "Two years ago, I decided to learn how to swim because I was afraid of water. At first, it was very hard. I could not breathe correctly, and I wanted to give up. However, my teacher was patient, and I practiced three times a week. After two months, I could swim fifty meters. Thanks to swimming, I feel healthier and sleep better. It also taught me that small steps lead to big changes.", tips: "Chuyện đã qua dùng quá khứ, kết quả bây giờ dùng hiện tại; có however, after, thanks to." },
      { vi: "Bạn muốn ứng tuyển công việc bán thời gian ở một hiệu sách. Viết email: bạn thấy tin ở đâu, kinh nghiệm hoặc điểm mạnh, giờ bạn làm được, đề nghị phỏng vấn.", hints: ["I would like to apply for", "I have experience in", "I am available"], model: "Dear Ms. Collins,\nI would like to apply for the part-time job at your bookshop, which I saw on your website. I am a second-year student, and I have worked in a small café for a year, so I have experience in helping customers. I also read a lot and enjoy recommending books. I am available on weekday evenings and all day on Saturday. I would be happy to come for an interview at any time next week.\nYours sincerely,\nNgoc Le", tips: "Tên công việc và nơi thấy tin ở câu đầu; kinh nghiệm liên quan tới việc; giờ làm rõ ràng." },
    ]),
    speaking("b1", "3–4 câu (khoảng 30 giây)", [
      { ask: "Do you think children should have mobile phones? Why or why not?", hints: ["I think", "The main reason is", "However"], model: "I think children should have a phone when they are about twelve. The main reason is safety, because parents can call them after school. However, there should be rules. For example, my sister can't use her phone during meals or after nine in the evening.", tips: "Ý kiến → lý do → ví dụ. Mỗi phần một câu là đủ." },
      { ask: "Tell me about a problem you had at work or school. How did you solve it?", hints: ["Once", "The problem was", "In the end"], model: "Once, I lost a file one day before a presentation. The problem was that I hadn't saved a copy. I called my teammate, and luckily she had an older version. We worked until ten and finished it. Since then, I have always saved my work online.", tips: "Kể theo thứ tự: vấn đề → việc đã làm → kết quả. Dùng quá khứ." },
      { vi: "Bạn là nhân viên cửa hàng. Nghe khách hỏi rồi trả lời thành tiếng.", ask: "My order was supposed to arrive yesterday, but it still isn't here. What happened?", hints: ["I'm very sorry", "Let me check", "You will receive"], model: "I'm very sorry about that. Let me check your order. It seems that our truck broke down yesterday, so several deliveries are late. You will receive your package before noon tomorrow, and we won't charge you for delivery.", tips: "Bạn là nhân viên cửa hàng: xin lỗi → giải thích ngắn → giải pháp có thời gian." },
      { ask: "Would you rather work for a large company or a small one?", hints: ["I would rather", "because", "On the other hand"], model: "I would rather work for a small company because you can learn many different things. In my last job, I helped with sales, design and customer service. On the other hand, large companies often pay more. But for me, experience is more important right now.", tips: "Would rather + động từ nguyên mẫu. Nêu cả mặt trái rồi chốt lại." },
      { ask: "Describe a place in your country that visitors should see.", hints: ["One place", "It is famous for", "The best time"], model: "One place visitors should see is Hoi An. It is an old town that is famous for its yellow houses and colorful lanterns. You can walk along the river or take a cooking class. The best time to go is from February to April, when it isn't too hot.", tips: "Tên nơi → nổi tiếng vì gì → làm được gì → khi nào nên đi." },
      { ask: "Why should we hire you for this job?", hints: ["I have experience in", "I'm good at", "I'd like to"], model: "I have two years of experience in customer service, so I know how to stay calm with difficult customers. I'm also good at organizing my time. In addition, I'd like to grow with a company like yours, and I learn new systems quickly.", tips: "Nêu 2–3 điểm mạnh, mỗi điểm kèm bằng chứng. Good at + V-ing." },
      { ask: "How has technology changed the way people learn languages?", hints: ["In the past", "Nowadays", "For instance"], model: "In the past, people mostly learned from books and teachers. Nowadays, they can practice anywhere with their phones. For instance, I listen to short podcasts on the bus. I still think we need real conversations, but technology makes practice much easier.", tips: "So sánh in the past (quá khứ) và nowadays (hiện tại)." },
      { ask: "Your colleague wants to give up learning English. What would you say to them?", hints: ["I know how you feel", "Why don't you", "If I were you"], model: "I know how you feel, because I wanted to stop last year, too. Why don't you try studying for just ten minutes a day? If I were you, I would watch films you like with English subtitles. You've already made good progress, so please don't stop now.", tips: "Thông cảm trước, rồi khuyên: Why don't you…?, If I were you, I would…" },
      { ask: "What is the best advice you have ever received?", hints: ["The best advice", "She told me to", "It helped me"], model: "The best advice came from my grandmother. She told me to listen more than I speak. At first, I didn't understand it, but it helped me a lot at work. Now I ask more questions, and people trust me more.", tips: "Tường thuật lời khuyên: told me to + động từ nguyên mẫu. Nêu tác dụng của lời khuyên." },
      { ask: "Should shops stop giving customers free plastic bags?", hints: ["In my opinion", "As a result", "It depends on"], model: "In my opinion, they should stop. Plastic bags stay in rivers and oceans for hundreds of years. If people have to pay for them, they will bring their own bags. As a result, there will be less waste. Shops could also sell cheap cloth bags for people who forget.", tips: "Ý kiến → lý do → kết quả bằng điều kiện loại 1: If + hiện tại, will." },
    ]),
  ],
};
