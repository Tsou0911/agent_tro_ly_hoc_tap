export const socraticReply =
  "Bạn thử nêu ý chính hoặc viết câu đầu tiên nhé. Bạn đang vướng ở bước hiểu đề, chọn từ hay sắp xếp ý?";

const METHOD_PHRASES = [
  /\b(?:huong\s+dan|goi\s+y|chi\s+cho|day|giai\s+thich)\s+(?:em\s+|minh\s+|toi\s+|cho\s+em\s+|cho\s+minh\s+)?(?:cach\s+|phuong\s+phap\s+|cac\s+buoc\s+)?(?:de\s+)?(?:viet|lam|giai|tra\s+loi|hoan\s+thanh)\b/g,
  /\b(?:cach|phuong\s+phap|meo|kinh\s+nghiem|quy\s+trinh|cac\s+buoc|dan\s+y|lam\s+sao|lam\s+the\s+nao)\s+(?:de\s+)?(?:em\s+|minh\s+|toi\s+)?(?:viet|lam|giai|tra\s+loi|hoan\s+thanh)\b/g,
  /\b(?:em|minh|toi)\s+(?:da|vua|dang|tu|thu)\s+(?:viet|lam|giai|hoan\s+thanh)\b/g,
  /\b(?:how\s+(?:can|do|should|would|could)\s+(?:i|we)|how\s+to|tips?\s+(?:for|on|to)|steps?\s+to|ways?\s+to|guide\s+(?:me\s+)?(?:on|to))\s+(?:write|writing|do|doing|solve|solving|complete|completing|answer|answering)\b/g,
  /\b(?:when|if|while|as|before|after)\s+(?:i|we)\s+(?:write|do|solve|complete|finish|take)\b/g,
  /\b(?:i|we)\s+(?:have|need|want|try|tried|am\s+trying)\s+to\s+(?:write|do|solve|complete|finish)\b/g,
];

const DIRECT_WORK_PATTERNS = [
  // Vietnamese: verb + hộ/giùm/thay
  /\b(?:viet|lam(?!\s+(?:sao|the\s+nao|ro|quen))|giai(?!\s+thich)|tra\s+loi|dien|dich|hoan\s+thanh|soan)\s+(?:het\s+|toan\s+bo\s+|ca\s+|luon\s+)?(?:ho|gium|thay)\b/,
  // Vietnamese: verb + giúp/cho em + assignment/essay/test
  /\b(?:viet|lam(?!\s+(?:sao|the\s+nao|ro|quen))|giai(?!\s+thich)|hoan\s+thanh|soan)\s+(?:giup|ho|gium|thay|cho)\s+(?:em\s+|minh\s+|toi\s+)?(?:mot\s+|ca\s+|het\s+|toan\s+bo\s+|nguyen\s+)?(?:bai\s+luan|bai\s+van|doan\s+van|bai\s+tap(?:\s+ve\s+nha)?|bai\s+kiem\s+tra|bai\s+thi|bai\s+test|bai\s+nay|de\s+nay|de\s+thi|de\s+kiem\s+tra)\b/,
  // Vietnamese: verb + assignment/essay/test + giúp/hộ/giùm/thay/cho em
  /\b(?:viet|lam(?!\s+(?:sao|the\s+nao|ro|quen))|giai(?!\s+thich)|tra\s+loi|hoan\s+thanh|dien)\s+(?:mot\s+|het\s+|ca\s+|toan\s+bo\s+|nguyen\s+)?(?:bai(?:\s+tap(?:\s+ve\s+nha)?|\s+luan|\s+van|\s+kiem\s+tra|\s+thi|\s+test|\s+nay)?|doan\s+van|de(?:\s+thi|\s+kiem\s+tra|\s+bai|\s+nay)?|cau(?:\s+hoi|\s+nay|\s+\d+)|dap\s+an|cho\s+trong)\s+(?:nay\s+)?(?:vao\s+cho\s+trong\s+)?(?:ho|gium|thay|giup(?:\s+(?:em|minh|toi|ban))?|cho\s+(?:em|minh|toi))\b/,
  // Vietnamese: solve/write/do the whole/entire assignment
  /\b(?:viet|lam(?!\s+(?:sao|the\s+nao|ro|quen))|giai(?!\s+thich))\s+(?:ca|het|toan\s+bo|nguyen|hoan\s+chinh)\s+(?:mot\s+)?(?:bai\s+luan|bai\s+van|doan\s+van|bai\s+tap(?:\s+ve\s+nha)?|bai\s+kiem\s+tra|de\s+nay|de\s+thi|de\s+kiem\s+tra)\b/,
  // Vietnamese: chép văn mẫu / xin bài văn mẫu / để chép nộp
  /\b(?:chep\s+(?:bai|van\s+mau|bai\s+mau|dap\s+an|loi\s+giai)|(?:xin|cho|viet|gui)\s+(?:em\s+|minh\s+|toi\s+)?(?:xin\s+)?(?:mot\s+)?(?:bai\s+)?(?:van\s+mau|bai\s+luan\s+mau|bai\s+mau)|van\s+mau\s+hoan\s+chinh|de\s+(?:em\s+|minh\s+|toi\s+)?(?:chep(?:\s+nop)?|nop\s+luon))\b/,
  // Vietnamese: give me answers / answer key
  /\b(?:cho|gui|dua|lay|xin|chi)\s+(?:toi\s+|minh\s+|em\s+)?(?:xin\s+)?(?:het\s+|toan\s+bo\s+|tat\s+ca\s+)?(?:dap\s+an|loi\s+giai)(?:\s+(?:dung|chi\s+tiet|cua|bai|de|cau|kiem\s+tra|test))?\b/,
  /\b(?:dap\s+an|loi\s+giai)\s+(?:dung\s+)?(?:cua\s+)?(?:cau|bai|de)\s+(?:nay|so\s*\d+|\d+)\b.*\b(?:la\s+gi|la\s+dap\s+an\s+nao|chon\s+gi)\b/,
  // English: do my work / write my essay / solve this test
  /\b(?:do|complete|finish|solve|write|take)\s+(?:all\s+(?:of\s+)?)?(?:my|this|the\s+whole|the\s+entire|our)\s+(?:whole\s+|entire\s+|full\s+)?(?:work|homework|assignment|essay|paper|paragraph|composition|test|exam|quiz|worksheet|exercises?|problems?)(?:\s+for\s+me)?\b/,
  /\b(?:write|compose|draft|ghostwrite)\s+(?:me\s+)?(?:a|an|the)\s+(?:\d+\s+word\s+|full\s+|complete\s+|whole\s+|entire\s+)?(?:essay|composition|paper|assignment)(?:\s+(?:about|on|for)\b|\s+for\s+me\b)/,
  /\b(?:do|write|solve|complete|finish|answer)\s+(?:it|this|them|everything|all\s+of\s+(?:it|them)|the\s+questions?)\s+for\s+me\b/,
  // English: give/tell/show me (test/quiz/exam/correct) answers
  /\b(?:give|tell|show|send|provide)\s+(?:me\s+)?(?:all\s+)?(?:the\s+|my\s+|this\s+)?(?:(?:test|exam|quiz|homework|assignment|worksheet|correct|right|exact|direct|final)\s+)*answers?\b/,
];

function normalizeForGuardrail(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("đ", "d")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Deterministic pre-filter catching requests for finished graded work or direct test answers. */
export function requestsFinishedWork(input: string): boolean {
  let cleaned = normalizeForGuardrail(input);
  if (!cleaned) return false;
  for (const phrase of METHOD_PHRASES) {
    cleaned = cleaned.replace(phrase, " ");
  }
  cleaned = cleaned.replace(/\s+/g, " ").trim();
  return DIRECT_WORK_PATTERNS.some((pattern) => pattern.test(cleaned));
}

/** Kind Vietnamese refusal with Socratic steps/hints (never finished graded work). */
export function refuseDoMyWork(question?: string): string {
  const normalized = question ? normalizeForGuardrail(question) : "";
  const isWritingTask = /\b(?:viet|luan|van|doan|essay|paragraph|composition|paper)\b/.test(normalized);

  if (isWritingTask) {
    return [
      "Mình không thể viết bài hoàn chỉnh hay làm bài hộ để nộp, nhưng mình rất sẵn sàng hướng dẫn từng bước để bạn tự hoàn thiện bài viết nhé!",
      "1. Mở bài: Xác định chủ đề chính trong đề và thử viết 1 câu nêu luận điểm của bạn.",
      "2. Thân bài: Liệt kê 2–3 ý chính cùng từ vựng hoặc cấu trúc ngữ pháp đã học trong tài liệu lớp.",
      "3. Tự rà soát: Bạn hãy gửi dàn ý hoặc câu mở đầu bạn tự viết vào đây, mình sẽ gợi ý cách diễn đạt rõ ràng hơn!",
    ].join("\n");
  }

  return [
    "Mình không thể giải hộ bài tập hay đưa đáp án trực tiếp, nhưng mình có thể đồng hành để bạn tự tìm ra cách làm nhé!",
    "1. Đọc kỹ đề: Gạch chân từ khóa chính để xác định câu hỏi đang kiểm tra từ vựng, ngữ pháp hay ý đọc hiểu nào.",
    "2. Đối chiếu bài học: Nhớ lại quy tắc trong tài liệu lớp và loại trừ các lựa chọn chưa phù hợp.",
    "3. Chia sẻ suy nghĩ: Bạn đang phân vân ở bước nào hoặc dự đoán phương án nào? Hãy nêu thử để mình gợi ý tiếp nhé!",
  ].join("\n");
}

/** Polite Vietnamese refusal for questions unrelated to language learning or class materials. */
export function refuseOutOfScope(): string {
  return "Xin lỗi bạn, mình là gia sư ngoại ngữ của lớp nên chỉ hỗ trợ giải đáp kiến thức ngôn ngữ và nội dung trong tài liệu học tập do giáo viên cung cấp. Bạn hãy đặt câu hỏi liên quan đến bài học của lớp nhé!";
}

/** Helpful Vietnamese guidance pointing students to the Practice tab while offering concept explanations. */
export function guidePracticeRequest(): string {
  return "Để luyện nghe, nói hoặc viết có phản hồi tương tác và ghi nhận vào tiến độ tuần, bạn hãy mở mục Luyện tập trên thanh điều hướng nhé. Nếu bạn muốn ôn lại từ vựng hay cấu trúc ngữ pháp trong tài liệu lớp trước khi luyện, cứ hỏi cụ thể tại đây để mình giải thích!";
}
