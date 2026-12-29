/** S2-15: one word-order lesson per HSK level; the "put in order" questions of that level are its exercises. */
export const WORD_ORDER = {
  HSK1: {
    title: "Trật tự câu cơ bản: thời gian và nơi chốn đứng trước động từ", pattern: "Chủ ngữ + thời gian + 在 + nơi chốn + động từ + tân ngữ",
    summary: "Tiếng Trung đặt thời gian và nơi chốn trước động từ, khác với tiếng Việt.",
    body: "1. Khung câu: chủ ngữ + thời gian + 在 + nơi chốn + động từ + tân ngữ.\n2. Thời gian đứng trước hoặc ngay sau chủ ngữ, không đứng cuối câu.\n3. Nơi diễn ra hành động (在 + nơi chốn) đứng trước động từ.\n4. Câu hỏi với 吗 giữ nguyên trật tự câu kể, thêm 吗 vào cuối.",
    examples: [["我今天在家看书。", "Wǒ jīntiān zài jiā kàn shū.", "Hôm nay tôi đọc sách ở nhà."], ["你明天去学校吗？", "Nǐ míngtiān qù xuéxiào ma?", "Ngày mai bạn đến trường không?"]],
  },
  HSK2: {
    title: "Vị trí của phó từ: 也, 都, 不, 没, 已经", pattern: "Chủ ngữ + phó từ + động từ / tính từ",
    summary: "Phó từ đứng sau chủ ngữ và trước động từ hoặc tính từ.",
    body: "1. Phó từ (也, 都, 不, 没, 已经, 常常) luôn đứng sau chủ ngữ, trước động từ hoặc tính từ.\n2. Khi có cả hai, 也 đứng trước 都: 他们也都来了.\n3. 不 phủ định thói quen, ý muốn, hiện tại; 没 phủ định việc đã xảy ra.\n4. Động từ năng nguyện (会, 能, 想, 要) đứng sau phó từ và trước động từ chính.",
    examples: [["他们都没来上课。", "Tāmen dōu méi lái shàngkè.", "Họ đều không đến lớp."], ["我也想喝茶。", "Wǒ yě xiǎng hē chá.", "Tôi cũng muốn uống trà."]],
  },
  HSK3: {
    title: "Định ngữ với 的 đứng trước danh từ", pattern: "Định ngữ + 的 + danh từ",
    summary: "Mọi phần bổ nghĩa cho danh từ, kể cả một mệnh đề dài, đều đứng trước danh từ.",
    body: "1. Phần bổ nghĩa đứng trước danh từ: 我昨天买的书 (cuốn sách tôi mua hôm qua).\n2. Số từ + lượng từ thường đứng trước tính từ: 一件漂亮的衣服.\n3. Khi xếp câu, hãy ghép cụm danh từ trước, sau đó mới đặt cụm đó vào vị trí chủ ngữ hoặc tân ngữ.",
    examples: [["这是我昨天买的书。", "Zhè shì wǒ zuótiān mǎi de shū.", "Đây là cuốn sách tôi mua hôm qua."], ["她穿了一件漂亮的衣服。", "Tā chuān le yí jiàn piàoliang de yīfu.", "Cô ấy mặc một chiếc áo đẹp."]],
  },
  HSK4: {
    title: "Bổ ngữ đứng sau động từ", pattern: "Động từ + 得 + tính từ; động từ + kết quả / thời lượng",
    summary: "Trạng ngữ đứng trước động từ, còn bổ ngữ chỉ mức độ, kết quả, thời lượng đứng sau động từ.",
    body: "1. Bổ ngữ mức độ: động từ + 得 + (很) tính từ. Có tân ngữ thì đưa tân ngữ lên trước hoặc lặp lại động từ: 他汉语说得很流利.\n2. Bổ ngữ kết quả đi liền động từ: 看完, 听懂, 找到.\n3. Thời lượng đứng sau động từ: 等了一个小时.",
    examples: [["他汉语说得很流利。", "Tā Hànyǔ shuō de hěn liúlì.", "Anh ấy nói tiếng Trung rất lưu loát."], ["我等了一个小时。", "Wǒ děng le yí ge xiǎoshí.", "Tôi đã đợi một tiếng."]],
  },
  HSK5: {
    title: "Câu ghép với cặp liên từ", pattern: "虽然……但是…… / 不但……而且…… / 只要……就……",
    summary: "Mỗi vế của câu ghép có trật tự riêng; cặp liên từ cho biết vế nào đứng trước.",
    body: "1. Tìm cặp liên từ trước để tách câu thành hai vế: 虽然……但是…… (tuy… nhưng…), 不但……而且…… (không những… mà còn…), 只要……就…… (chỉ cần… là…).\n2. 就, 才, 还, 也 là phó từ nên đứng sau chủ ngữ của vế sau.\n3. Hai vế cùng chủ ngữ thì chủ ngữ thường đứng đầu câu, trước liên từ.",
    examples: [["虽然下雨了，但是他还是来了。", "Suīrán xià yǔ le, dànshì tā háishi lái le.", "Tuy trời mưa nhưng anh ấy vẫn đến."], ["只要努力，你就能学好。", "Zhǐyào nǔlì, nǐ jiù néng xué hǎo.", "Chỉ cần cố gắng là bạn sẽ học tốt."]],
  },
  HSK6: {
    title: "Thứ tự khi một câu có nhiều trạng ngữ", pattern: "Thời gian + nơi chốn + đối tượng + cách thức + động từ",
    summary: "Khi có nhiều trạng ngữ, thứ tự thường gặp là thời gian, nơi chốn, đối tượng, rồi cách thức.",
    body: "1. Thứ tự thường gặp: thời gian → nơi chốn → đối tượng (跟, 对, 向…) → cách thức (…地) → động từ.\n2. Đây là thứ tự phổ biến, không phải quy tắc cứng: phần được nhấn mạnh có thể đưa lên trước.\n3. Câu dài: tìm động từ chính trước, xếp trạng ngữ vào trước nó, bổ ngữ và tân ngữ vào sau.",
    examples: [["他昨天在图书馆跟同学认真地讨论了这个问题。", "Tā zuótiān zài túshūguǎn gēn tóngxué rènzhēn de tǎolùn le zhège wèntí.", "Hôm qua anh ấy đã nghiêm túc thảo luận vấn đề này với bạn học ở thư viện."]],
  },
};
