import { vi } from "../i18n/vi";

export const socraticReply = vi.ai.socraticReply;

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
    return vi.ai.refuseWriting.join("\n");
  }

  return vi.ai.refuseWork.join("\n");
}

/** Polite Vietnamese refusal for questions unrelated to language learning or class materials. */
export function refuseOutOfScope(): string {
  return vi.ai.outOfScope;
}

/** Helpful Vietnamese guidance pointing students to the Practice tab while offering concept explanations. */
export function guidePracticeRequest(): string {
  return vi.ai.practiceGuide;
}
