/**
 * English A1 (about TOEIC 0–225). Original content; the owner's 0–450 course book gave only the lesson plan.
 * Every question lists the RIGHT option first; build-english.mjs mixes them.
 *   mcq       [sentence, right, wrong, wrong, wrong, explanation, note]
 *   responses [question, right reply, wrong, wrong, explanation, note]
 *   texts     { passage, note, qs: [[question, right, wrong, wrong, wrong, explanation]] }
 */
export const notes = [
  {
    key: "a1-sentence", topic: "Cấu trúc câu", kind: "grammar",
    title: "Khung câu cơ bản: chủ ngữ + động từ + tân ngữ", target: "Subject + Verb + Object",
    summary: "Câu tiếng Anh nào cũng cần chủ ngữ và một động từ đã chia. Động từ phải hợp với chủ ngữ.",
    body: `1. Trật tự: chủ ngữ + động từ + tân ngữ (+ nơi chốn + thời gian).
2. Động từ "to be": I am, he/she/it is, you/we/they are.
3. Hiện tại đơn (thói quen, lịch cố định): I/you/we/they + động từ nguyên mẫu; he/she/it + động từ thêm -s/-es. Riêng "have" đổi thành "has".
4. Phủ định và câu hỏi mượn "do/does". Sau do/does (và don't/doesn't), động từ trở về nguyên mẫu.
5. Hiện tại tiếp diễn (đang xảy ra lúc nói): am/is/are + V-ing. Dấu hiệu: now, at the moment, Look!`,
    examples: [["The store opens at nine every day.", "Cửa hàng mở cửa lúc chín giờ mỗi ngày."], ["Does she work on Saturdays?", "Cô ấy có làm việc vào thứ Bảy không?"], ["Look! They are painting the door.", "Nhìn kìa! Họ đang sơn cánh cửa."]],
    keywords: "s v o to be hien tai don hien tai tiep dien do does",
  },
  {
    key: "a1-pronouns", topic: "Đại từ", kind: "grammar",
    title: "Đại từ nhân xưng và từ chỉ sở hữu", target: "I / me / my / mine",
    summary: "Chọn dạng đại từ theo vị trí: trước động từ, sau động từ hoặc giới từ, trước danh từ, hay đứng một mình.",
    body: `1. Trước động từ (làm chủ ngữ): I, you, he, she, it, we, they.
2. Sau động từ hoặc giới từ (làm tân ngữ): me, you, him, her, it, us, them.
3. Trước danh từ (của ai): my, your, his, her, its, our, their.
4. Đứng một mình, thay cho "của ai + danh từ": mine, yours, his, hers, ours, theirs.
Dễ nhầm: its = của nó; it's = it is hoặc it has.`,
    examples: [["She sent me her address.", "Cô ấy đã gửi cho tôi địa chỉ của cô ấy."], ["This pen is yours, and that one is mine.", "Cây bút này của bạn, còn cây kia của tôi."]],
    keywords: "dai tu nhan xung so huu tan ngu its mine",
  },
  {
    key: "a1-nouns", topic: "Từ loại", kind: "grammar",
    title: "Danh từ số ít, số nhiều và there is / there are", target: "There is a … / There are some …",
    summary: "Danh từ đếm được phải có dạng số nhiều khi nói từ hai trở lên. Danh từ không đếm được luôn đi với động từ số ít.",
    body: `1. Số nhiều: thêm -s (chairs) hoặc -es sau s, x, ch, sh (boxes, watches). Bất quy tắc: people, children, men, women.
2. Không đếm được: water, money, paper, information. Không thêm -s.
3. There is + một vật hoặc danh từ không đếm được; there are + nhiều vật.
4. How many + danh từ số nhiều; how much + danh từ không đếm được (và để hỏi giá).`,
    examples: [["There is some coffee in the pot.", "Có một ít cà phê trong bình."], ["How many boxes are there?", "Có bao nhiêu cái hộp?"]],
    keywords: "so it so nhieu there is there are how many how much dem duoc",
  },
  {
    key: "a1-prepositions", topic: "Liên từ và giới từ", kind: "grammar",
    title: "Giới từ chỉ giờ, ngày và vị trí", target: "at / on / in",
    summary: "Với thời gian: at + giờ, on + ngày, in + tháng hoặc năm. Với vị trí: in là trong, on là trên bề mặt, at là tại một điểm.",
    body: `1. Thời gian: at 7:15, at noon; on Monday, on May 4; in May, in 2025, in the morning.
2. Vị trí: in the room, in the box; on the table, on the third floor; at the door, at the bus stop.
3. Chỉ dẫn: next to (bên cạnh), between A and B (giữa A và B), under (dưới), behind (sau), in front of (trước), across from (đối diện).`,
    examples: [["The class starts at two on Friday.", "Lớp học bắt đầu lúc hai giờ vào thứ Sáu."], ["The bank is next to the hotel.", "Ngân hàng ở cạnh khách sạn."]],
    keywords: "gioi tu at on in under between next to vi tri thoi gian",
  },
  {
    key: "a1-vocab-jobs", topic: "Từ vựng", kind: "vocab",
    title: "Nghề nghiệp và nơi chốn", target: "Jobs and places",
    summary: "Nhóm từ chỉ người và nơi chốn hay gặp nhất khi nghe câu hỏi Who và Where.",
    body: `Nghề nghiệp: receptionist (lễ tân), accountant (kế toán), mechanic (thợ sửa xe), plumber (thợ sửa ống nước), architect (kiến trúc sư), technician (kỹ thuật viên), assistant (trợ lý), manager (quản lý), driver (tài xế), nurse (y tá).
Nơi chốn: library (thư viện), pharmacy (hiệu thuốc), bakery (tiệm bánh), post office (bưu điện), parking lot (bãi đỗ xe), waiting room (phòng chờ), front desk (quầy lễ tân), cafeteria (căng tin).
Mẹo: nhiều từ chỉ người kết thúc bằng -er, -or, -ist, -ant, -ian.`,
    examples: [["The receptionist is at the front desk.", "Lễ tân đang ở quầy tiếp đón."], ["The mechanic is repairing a truck.", "Thợ máy đang sửa một chiếc xe tải."]],
    keywords: "nghe nghiep noi chon receptionist accountant mechanic plumber",
  },
  {
    key: "a1-vocab-actions", topic: "Từ vựng", kind: "vocab",
    title: "Động từ mô tả hành động trong tranh", target: "He is lifting a box.",
    summary: "Câu mô tả tranh thường có dạng is/are + V-ing. Hãy nghe kỹ động từ, vì đáp án sai hay giữ đúng đồ vật nhưng đổi hành động.",
    body: `Tay: lift (nâng), carry (mang), hold (cầm), point at (chỉ vào), wipe (lau), pour (rót), hang (treo).
Người: stand (đứng), sit (ngồi), lean against (dựa vào), wait in line (xếp hàng), wear (đang mặc, đang đeo).
Đồ vật: be on display (được trưng bày), be stacked (được xếp chồng), be parked (đang đỗ).
Lưu ý: "wear" là trạng thái đang mặc sẵn; "put on" là hành động mặc vào.`,
    examples: [["A woman is pouring some water.", "Một phụ nữ đang rót nước."], ["Some bicycles are parked near the wall.", "Vài chiếc xe đạp được dựng gần bức tường."]],
    keywords: "mo ta tranh part 1 v-ing lift carry wear",
  },
  {
    key: "a1-listening-wh", topic: "Nghe hiểu", kind: "theory",
    title: "Nghe câu hỏi Who, When, Where, What", target: "Who? When? Where? What?",
    summary: "Nghe thật rõ từ để hỏi đầu tiên, rồi chọn câu trả lời đúng loại thông tin đó.",
    body: `1. Who → người, chức vụ. When, What time → thời gian. Where → nơi chốn. Whose → của ai. How many → số lượng.
2. Câu hỏi bắt đầu bằng từ để hỏi (Wh-) thì không trả lời Yes/No.
3. Bẫy thường gặp: lặp lại một từ trong câu hỏi; dùng từ có âm gần giống (flight – light); trả lời cho từ để hỏi khác (hỏi Where mà đáp thời gian).
4. Câu hỏi Do/Are/Is/Can: thường có Yes/No, hoặc trả lời thẳng vào ý (Sure, no problem).`,
    examples: [["When does the train leave? – In ten minutes.", "Khi nào tàu chạy? – Mười phút nữa."], ["Who has the key? – Mr. Bao does.", "Ai giữ chìa khóa? – Ông Bảo."]],
    keywords: "nghe hoi dap part 2 who when where what whose",
  },
  {
    key: "a1-reading-short", topic: "Đọc hiểu", kind: "theory",
    title: "Đọc biển báo, tin nhắn và lịch ngắn", target: "Notices, messages and schedules",
    summary: "Đọc câu hỏi trước, gạch từ khóa (giờ, giá, nơi chốn), rồi tìm đúng dòng chứa thông tin đó.",
    body: `1. Xác định loại văn bản: biển báo, tin nhắn, quảng cáo hay lịch.
2. Hỏi giờ, giá, phòng: tìm con số, nhưng đọc cả dòng để biết con số đó nói về việc gì.
3. Chú ý các từ giới hạn: only, until, before, after, not, must.
4. Đáp án đúng thường nói lại bằng từ khác: "out of order" = "not working"; "heavy traffic" = "a lot of traffic".`,
    examples: [["The elevator is out of order.", "Thang máy bị hỏng."], ["Breakfast is served until 10:30.", "Bữa sáng được phục vụ đến 10 giờ 30."]],
    keywords: "doc hieu bien bao tin nhan lich quang cao",
  },
];

export const sets = [
  {
    slug: "en-a1-vocab-daily", part: "mcq", skill: "vocab", minutes: 8,
    title: "Từ vựng · Nghề nghiệp, nơi chốn, hành động", description: "Những từ cơ bản nhất ở nơi làm việc và nơi công cộng.",
    items: [
      ["A _____ answers the phone and welcomes visitors at the front desk.", "receptionist", "plumber", "mechanic", "farmer", "Người trả lời điện thoại và đón khách ở quầy là receptionist (lễ tân). Plumber là thợ sửa ống nước, mechanic là thợ máy, farmer là nông dân.", "a1-vocab-jobs"],
      ["Water is coming out of the pipe in the kitchen. We need to call a _____.", "plumber", "receptionist", "teacher", "waiter", "Ống nước bị rò thì gọi plumber (thợ sửa ống nước).", "a1-vocab-jobs"],
      ["An _____ checks the company's money and bills.", "accountant", "architect", "actor", "artist", "Người theo dõi tiền và hóa đơn của công ty là accountant (kế toán). Architect là kiến trúc sư.", "a1-vocab-jobs"],
      ["My car won't start. I'll take it to a _____.", "mechanic", "dentist", "designer", "nurse", "Xe không nổ máy thì mang đến mechanic (thợ sửa xe).", "a1-vocab-jobs"],
      ["You can borrow books from the _____.", "library", "bakery", "pharmacy", "garage", "Nơi cho mượn sách là library (thư viện). Bakery là tiệm bánh, pharmacy là hiệu thuốc, garage là chỗ để hoặc sửa xe.", "a1-vocab-jobs"],
      ["Please sit in the _____ until the doctor is ready to see you.", "waiting room", "parking lot", "swimming pool", "bus stop", "Trước khi vào gặp bác sĩ, bệnh nhân ngồi ở waiting room (phòng chờ).", "a1-vocab-jobs"],
      ["Take the elevator. My office is on the third _____.", "floor", "door", "road", "wall", "On the third floor = ở tầng ba; thang máy là gợi ý.", "a1-vocab-jobs"],
      ["The bank is _____ the post office and the café. The post office is on its left, and the café is on its right.", "between", "under", "above", "inside", "Between A and B = ở giữa A và B. Hai nơi nằm hai bên ngân hàng.", "a1-prepositions"],
      ["He is _____ a heavy box from the floor to the table.", "lifting", "wearing", "drinking", "reading", "Đưa hộp nặng từ sàn lên bàn là lift (nâng).", "a1-vocab-actions"],
      ["Mr. Hall is _____ a blue jacket and black shoes today.", "wearing", "cooking", "driving", "writing", "Wear dùng cho quần áo, giày dép đang mặc trên người.", "a1-vocab-actions"],
      ["Many people are _____ in line to buy tickets.", "standing", "sleeping", "cooking", "swimming", "Stand in line = đứng xếp hàng.", "a1-vocab-actions"],
      ["Your shoes are _____ the bed, so you can't see them from the door.", "under", "on", "above", "over", "Không nhìn thấy giày vì chúng ở dưới (under) gầm giường. On, above và over đều là ở phía trên.", "a1-prepositions"],
      ["The store is closed now. It _____ again tomorrow at 9 A.M.", "opens", "eats", "sits", "wears", "Trái nghĩa với closed là open. Lịch cố định dùng hiện tại đơn, chủ ngữ it nên động từ thêm -s.", "a1-sentence"],
      ["At this shop, you can _____ by cash or credit card.", "pay", "wear", "cook", "sleep", "Pay by cash / credit card = trả bằng tiền mặt / thẻ.", "a1-vocab-actions"],
      ["The office is closed on weekends, so nobody works there on _____.", "Sundays", "Mondays", "Tuesdays", "Wednesdays", "Weekend là thứ Bảy và Chủ nhật, nên chọn Sundays.", "a1-vocab-jobs"],
      ["The bus was full, so I _____ a taxi to the airport.", "took", "made", "did", "went", "Đi taxi nói là take a taxi, quá khứ là took. Không nói make, do hay go a taxi.", "a1-vocab-actions"],
    ],
  },
  {
    slug: "en-a1-grammar-basics", part: "mcq", skill: "grammar", minutes: 9,
    title: "Ngữ pháp · Câu cơ bản, đại từ, giới từ", description: "To be, hiện tại đơn, there is/are, đại từ và giới từ thời gian.",
    items: [
      ["Mr. Tan _____ a driver at a hotel.", "is", "are", "am", "be", "Chủ ngữ Mr. Tan là một người (he) nên dùng is.", "a1-sentence"],
      ["My colleagues _____ in the meeting room now.", "are", "is", "am", "be", "Colleagues là số nhiều (they) nên dùng are.", "a1-sentence"],
      ["Our shop _____ at eight o'clock every morning.", "opens", "open", "opening", "to open", "Every morning là thói quen → hiện tại đơn; our shop là số ít nên động từ thêm -s.", "a1-sentence"],
      ["The workers _____ lunch at noon every day.", "have", "has", "having", "to have", "The workers là số nhiều nên dùng have; has chỉ đi với he/she/it.", "a1-sentence"],
      ["_____ the new computer work well?", "Does", "Do", "Is", "Are", "Động từ chính là work nên câu hỏi mượn do/does; the new computer là số ít → Does.", "a1-sentence"],
      ["Ms. Lan doesn't _____ coffee in the evening.", "drink", "drinks", "drinking", "drank", "Sau doesn't, động từ ở nguyên mẫu: doesn't drink.", "a1-sentence"],
      ["Look! The manager _____ to the new customers.", "is talking", "are talking", "talk", "to talk", "Look! báo việc đang xảy ra → is + V-ing. The manager là số ít nên không dùng are talking hay talk.", "a1-sentence"],
      ["There _____ three chairs near the window.", "are", "is", "be", "has", "Three chairs là số nhiều → There are.", "a1-nouns"],
      ["There _____ some water in the glass.", "is", "are", "have", "be", "Water không đếm được, đi với động từ số ít → There is.", "a1-nouns"],
      ["This is Anna. _____ works in the sales department.", "She", "Her", "Hers", "Herself", "Trước động từ works cần đại từ làm chủ ngữ: She.", "a1-pronouns"],
      ["Please give _____ your phone number so that I can call you.", "me", "I", "my", "mine", "Sau động từ give cần tân ngữ: me.", "a1-pronouns"],
      ["Mr. Hung parked _____ car behind the building.", "his", "he", "him", "himself", "Trước danh từ car cần từ chỉ sở hữu: his car.", "a1-pronouns"],
      ["We love this restaurant because _____ food is fresh.", "its", "it", "it's", "they", "Trước danh từ food cần từ chỉ sở hữu: its (của nhà hàng). It's = it is, không đứng trước danh từ như vậy.", "a1-pronouns"],
      ["That is not my umbrella. _____ is blue.", "Mine", "My", "Me", "I", "Mine = my umbrella, đứng một mình làm chủ ngữ. My phải có danh từ theo sau.", "a1-pronouns"],
      ["I have two _____ in my car.", "boxes", "box", "a box", "boxing", "Sau two cần danh từ số nhiều: boxes.", "a1-nouns"],
      ["How _____ people work in your office?", "many", "much", "old", "often", "People đếm được, số nhiều → How many. How much dùng cho danh từ không đếm được.", "a1-nouns"],
      ["The train leaves _____ 7:15.", "at", "on", "in", "of", "Trước giờ cụ thể dùng at.", "a1-prepositions"],
      ["Her birthday is _____ May.", "in", "on", "at", "to", "Trước tháng dùng in. On chỉ dùng khi có ngày: on May 4.", "a1-prepositions"],
    ],
  },
  {
    slug: "en-a1-listening-responses", part: "responses", skill: "listening", minutes: 8,
    title: "Nghe · Hỏi – đáp cơ bản", description: "Nghe một câu hỏi và ba câu trả lời. Dạng bài như TOEIC Part 2, tốc độ chậm.",
    items: [
      ["Who is the new receptionist?", "Ms. Novak is.", "At the reception desk.", "Yes, it is new.", "Hỏi Who nên cần tên người: Ms. Novak. “At the reception desk.” trả lời cho Where; “Yes, it is new.” sai vì câu hỏi Who không trả lời Yes/No.", "a1-listening-wh"],
      ["Where is the printer?", "Next to the window.", "I printed it.", "On Monday morning.", "Hỏi Where nên cần vị trí. “I printed it.” chỉ lặp âm print; “On Monday morning.” trả lời cho When.", "a1-listening-wh"],
      ["When does the store open?", "At nine o'clock.", "On the corner.", "Yes, it's a big store.", "Hỏi When nên cần thời gian. “On the corner.” là nơi chốn; câu có Yes không hợp với câu hỏi When.", "a1-listening-wh"],
      ["What time is your flight?", "Half past six.", "To Singapore.", "Turn on the light.", "Hỏi What time nên cần giờ. “To Singapore.” là nơi đến; “light” chỉ có âm giống “flight”.", "a1-listening-wh"],
      ["Whose jacket is this?", "It's mine.", "It's very cold.", "In the closet.", "Whose hỏi của ai → mine (của tôi).", "a1-listening-wh"],
      ["How many chairs do we need?", "About twenty.", "They're comfortable.", "From the storage room.", "How many hỏi số lượng → about twenty.", "a1-listening-wh"],
      ["Are you ready to order?", "Yes, I'd like the soup.", "In alphabetical order.", "I'm reading it.", "Người phục vụ hỏi khách muốn gọi món chưa → gọi món súp. “order” ở câu sai có nghĩa là thứ tự; “reading” chỉ giống âm “ready”.", "a1-listening-wh"],
      ["Do you work on Saturdays?", "No, only on weekdays.", "I walked there.", "It's a hard job.", "Câu hỏi có/không về ngày làm việc → không, chỉ làm các ngày trong tuần. “walked” giống âm “work”.", "a1-listening-wh"],
      ["Where did you buy that bag?", "At the market downtown.", "Last weekend.", "It was forty dollars.", "Where → nơi chốn. “Last weekend.” trả lời When; “It was forty dollars.” trả lời How much.", "a1-listening-wh"],
      ["When is Mr. Lee's birthday?", "It's in June.", "A chocolate cake.", "He's from Korea.", "When → thời gian: in June.", "a1-listening-wh"],
      ["What does your sister do?", "She's a nurse.", "She did it yesterday.", "Yes, I have a sister.", "What does she do? hỏi nghề nghiệp → a nurse.", "a1-listening-wh"],
      ["How are you getting to the airport?", "By taxi.", "For a week.", "I'm fine, thanks.", "How + get to hỏi phương tiện → By taxi. “I'm fine, thanks.” là trả lời cho How are you?", "a1-listening-wh"],
      ["Can you open the window, please?", "Sure, no problem.", "It closes at five.", "A glass of water, please.", "Lời nhờ Can you…? → đồng ý: Sure, no problem.", "a1-listening-wh"],
      ["Is this seat free?", "Yes, please sit down.", "It's three dollars.", "I can't see it.", "Free ở đây nghĩa là còn trống → Mời ngồi. “three” giống âm “free”, “see it” giống âm “seat”.", "a1-listening-wh"],
      ["Which floor is your office on?", "The fifth.", "It's a flower.", "Yes, very often.", "Which floor hỏi tầng mấy → The fifth (tầng năm). “flower” giống âm “floor”, “often” giống âm “office”.", "a1-listening-wh"],
      ["Who called this morning?", "A man from the bank.", "At ten thirty.", "It's not very cold.", "Who → người gọi: a man from the bank. “At ten thirty.” trả lời When; “cold” giống âm “called”.", "a1-listening-wh"],
    ],
  },
  {
    slug: "en-a1-reading-notices", part: "texts", skill: "reading", minutes: 10,
    title: "Đọc · Biển báo, tin nhắn, lịch ngắn", description: "Tìm giờ, giá, địa điểm trong văn bản rất ngắn.",
    items: [
      {
        note: "a1-reading-short",
        passage: `SUNNY CAFÉ
Open every day, 7:00 A.M. – 6:00 P.M.
Breakfast until 10:30 A.M.
Free coffee with every breakfast on Fridays
No pets, please`,
        qs: [
          ["What time does the café close?", "At 6:00 P.M.", "At 7:00 A.M.", "At 10:30 A.M.", "At 10:00 P.M.", "Dòng “Open every day, 7:00 A.M. – 6:00 P.M.” cho biết giờ đóng cửa là 6 giờ chiều. 10:30 là giờ hết bữa sáng."],
          ["When is coffee free?", "With breakfast on Fridays", "With lunch on Fridays", "With breakfast every day", "After 6:00 P.M.", "“Free coffee with every breakfast on Fridays”: miễn phí khi ăn sáng, và chỉ vào thứ Sáu."],
          ["What can customers NOT bring into the café?", "Animals", "Children", "Bags", "Phones", "“No pets” = không mang thú cưng, tức là animals."],
        ],
      },
      {
        note: "a1-reading-short",
        passage: `Hi Ben,

I'm on the bus, but the traffic is very heavy. I will be about 20 minutes late. Please start the meeting without me. The reports are on my desk. Can you give them to everyone?

Thanks,
Clara`,
        qs: [
          ["Why will Clara be late?", "There is a lot of traffic.", "She is ill.", "She missed the bus.", "She forgot the meeting.", "“The traffic is very heavy” = đường rất đông xe. Clara đang ở trên xe buýt nên không phải lỡ xe."],
          ["Where are the reports?", "On Clara's desk", "On the bus", "In the meeting room", "In Ben's bag", "Clara viết: “The reports are on my desk.”"],
          ["What does Clara ask Ben to do?", "Give out the reports", "Wait for her", "Write a report", "Call the bus company", "“Can you give them to everyone?”, them = the reports. Clara bảo bắt đầu họp mà không cần chờ."],
        ],
      },
      {
        note: "a1-reading-short",
        passage: `NOTICE

The elevator in Building B is out of order today. Workers will repair it this afternoon. Please use the stairs or the elevator in Building A. The elevator in Building B will work again tomorrow morning.

Thank you,
Building Office`,
        qs: [
          ["What is the problem?", "An elevator is not working.", "The stairs are dirty.", "A building is closed.", "The office has moved.", "“Out of order” = bị hỏng, không hoạt động."],
          ["When can people use the elevator in Building B again?", "Tomorrow morning", "This afternoon", "Tonight", "Next week", "Chiều nay thợ mới sửa; “will work again tomorrow morning” là lúc dùng lại được."],
          ["What can people in Building B do today?", "Take the stairs", "Stay at home", "Call the workers", "Go to Building C", "Thông báo đề nghị “use the stairs or the elevator in Building A”."],
        ],
      },
      {
        note: "a1-reading-short",
        passage: `FOR SALE

Wooden desk: two years old, good condition
Price: $45 (with a chair: $15 more)
You must come and pick it up. I do not have a car.
Call Omar after 6 P.M.: 555-0142`,
        qs: [
          ["How much are the desk and the chair together?", "$60", "$45", "$15", "$30", "Bàn 45 đô, thêm ghế thì cộng 15 đô: 45 + 15 = 60."],
          ["What must the buyer do?", "Go and get the desk", "Pay by card", "Call in the morning", "Repair the desk", "“You must come and pick it up” = người mua phải tự đến lấy. Gọi điện thì sau 6 giờ chiều, không phải buổi sáng."],
          ["What is true about the desk?", "It is two years old.", "It is new.", "It is made of metal.", "It is broken.", "“Two years old, good condition”: đã dùng hai năm, còn tốt; bàn bằng gỗ (wooden)."],
        ],
      },
      {
        note: "a1-reading-short",
        passage: `STAFF TRAINING: Tuesday, April 8

9:00   Welcome (Room 101)
9:30   Using the new phones (Room 101)
11:00  Fire safety (Room 204)
12:00  Lunch (Cafeteria)

Please bring your staff card.`,
        qs: [
          ["Where is the fire safety class?", "In Room 204", "In Room 101", "In the cafeteria", "In Room 120", "Dòng 11:00 ghi “Fire safety (Room 204)”."],
          ["What starts at 9:30?", "A class about phones", "Lunch", "A welcome talk", "A fire safety class", "Dòng 9:30 ghi “Using the new phones”."],
          ["What should staff bring?", "Their staff card", "Their lunch", "Their phone", "A notebook", "“Please bring your staff card.” Bữa trưa có ở căng tin."],
        ],
      },
    ],
  },
];
