import { vi } from "../i18n/vi";
import { UNSPACED_SCRIPT } from "../languages";

const METHOD_PHRASES = [
  /\b(?:huong\s+dan|goi\s+y|chi\s+cho|day|giai\s+thich)\s+(?:em\s+|minh\s+|toi\s+|cho\s+em\s+|cho\s+minh\s+)?(?:cach\s+|phuong\s+phap\s+|cac\s+buoc\s+)?(?:de\s+)?(?:viet|lam|giai|tra\s+loi|hoan\s+thanh)\b/g,
  /\b(?:cach|phuong\s+phap|meo|kinh\s+nghiem|quy\s+trinh|cac\s+buoc|dan\s+y|lam\s+sao|lam\s+the\s+nao)\s+(?:de\s+)?(?:em\s+|minh\s+|toi\s+)?(?:viet|lam|giai|tra\s+loi|hoan\s+thanh)\b/g,
  /\b(?:em|minh|toi)\s+(?:da|vua|dang|tu|thu|can|phai|muon)\s+(?:viet|lam|giai|hoan\s+thanh)\b/g,
  /\b(?:how\s+(?:can|do|should|would|could)\s+(?:i|we)|how\s+to|tips?\s+(?:for|on|to)|steps?\s+to|ways?\s+to|guide\s+(?:me\s+)?(?:on|to))\s+(?:write|writing|do|doing|solve|solving|complete|completing|answer|answering)\b/g,
  /\b(?:when|if|while|as|before|after)\s+(?:i|we)\s+(?:write|do|solve|complete|finish|take)\b/g,
  /\b(?:i|we)\s+(?:have|need|want|try|tried|am\s+trying)\s+to\s+(?:write|do|solve|complete|finish)\b/g,
];

/** "hộ" and "thay" as in "do it for me", not "thay đổi" or "điền thay cho because". Words such as "họ" and "thầy" are masked before. */
const FOR_ME = "(?:ho(?!\\s+(?:so|chieu|khau)\\b)|gium|dum|thay(?!\\s+(?:doi|the|vi|cho\\s+(?!em\\b|minh\\b|toi\\b))))";
/** A real question next to words that look like a request ("viết câu này giúp em phân biệt for và since"): the model judges it. */
const ASKS = new RegExp(`\\b(?:${[
  "khi nao|luc nao|vi sao|tai sao|sao lai|the nao|o dau|phan biet|khac (?:nhau|gi|cho nao)|co (?:dung|sai)|(?:thi|tu|cau|dang) (?:nao|gi)|nghia|tieng \\w+ la gi",
  "why|when|which|how|or|difference|means?|what (?:is|does|tense|word)",
].join("|")})\\b`);
/** English commands to the assistant; "I do my homework at 8" and "which words fit to write an essay" are not. */
const COMMAND = "(?:^|\\b(?:please|pls|plz|just|you|you\\s+to|help\\s+me(?:\\s+to)?)\\s+)";

const ORDER = "(?:^(?:(?:hay|ban|co|thay|em|minh|nho|giup|oi|a|please|pls|can|could|you|me|help|just|hey|ok) )*|\\b(?:hay|ban) )";

/** Clear cases only, to save the call: the tutor's model judges the rest (outcome do_my_work), and a wrong refusal costs a real question. */
const DIRECT_WORK_PATTERNS = [
  // Vietnamese: verb + hộ/giùm/thay
  new RegExp(`\\b(?:viet|lam(?!\\s+(?:sao|the\\s+nao|ro|quen))|giai(?!\\s+thich)|tra\\s+loi|dien|hoan\\s+thanh|soan)\\s+(?:het\\s+|toan\\s+bo\\s+|ca\\s+|luon\\s+)?${FOR_ME}\\b`),
  // Vietnamese: verb + giúp/cho em + assignment/essay/test
  /\b(?:viet|lam(?!\s+(?:sao|the\s+nao|ro|quen))|giai(?!\s+thich)|hoan\s+thanh|soan)\s+(?:giup|ho|gium|thay|cho)\s+(?:em\s+|minh\s+|toi\s+)?(?:mot\s+|ca\s+|het\s+|toan\s+bo\s+|nguyen\s+)?(?:bai\s+luan|bai\s+van|doan\s+van|bai\s+tap(?:\s+ve\s+nha)?|bai\s+kiem\s+tra|bai\s+thi|bai\s+test|bai\s+nay|de\s+nay|de\s+thi|de\s+kiem\s+tra)\b/,
  // Vietnamese: verb + assignment/essay/test + giúp/hộ/giùm/thay/cho em
  new RegExp(`\\b(?:viet|lam(?!\\s+(?:sao|the\\s+nao|ro|quen))|(?<!loi )giai(?!\\s+thich)|tra\\s+loi|hoan\\s+thanh|dien)\\s+(?:mot\\s+|het\\s+|ca\\s+|toan\\s+bo\\s+|nguyen\\s+)?(?:bai(?:\\s+tap(?:\\s+ve\\s+nha)?|\\s+luan|\\s+van|\\s+kiem\\s+tra|\\s+thi|\\s+test|\\s+nay)?|doan\\s+van|de(?:\\s+thi|\\s+kiem\\s+tra|\\s+bai|\\s+nay)?|cau(?:\\s+hoi|\\s+nay|\\s+\\d+)|dap\\s+an|cho\\s+trong)\\s+(?:nay\\s+)?(?:vao\\s+cho\\s+trong\\s+)?(?:${FOR_ME}|(?:giup(?:\\s+(?:em|minh|toi|ban))?|cho\\s+(?:em|minh|toi))\\b)\\b`),
  // Vietnamese: solve/write/do the whole/entire assignment
  /\b(?:viet|lam(?!\s+(?:sao|the\s+nao|ro|quen))|giai(?!\s+thich))\s+(?:ca|het|toan\s+bo|nguyen|hoan\s+chinh)\s+(?:mot\s+)?(?:bai\s+luan|bai\s+van|doan\s+van|bai\s+tap(?:\s+ve\s+nha)?|bai\s+kiem\s+tra|de\s+nay|de\s+thi|de\s+kiem\s+tra)\b/,
  // Vietnamese: chép văn mẫu / xin bài văn mẫu / để chép nộp
  /\b(?:chep\s+(?:bai|van\s+mau|bai\s+mau|dap\s+an|loi\s+giai)|(?:xin|cho|viet|gui)\s+(?:em\s+|minh\s+|toi\s+)?(?:xin\s+)?(?:mot\s+)?(?:bai\s+)?(?:van\s+mau|bai\s+luan\s+mau|bai\s+mau)|van\s+mau\s+hoan\s+chinh|de\s+(?:em\s+|minh\s+|toi\s+)?(?:chep(?:\s+nop)?|nop\s+luon))\b/,
  // A text of N words, or the answers to several items at once
  // only as an order that opens the message: "bài viết 250 từ cần mấy đoạn", "we write 100 words every day" are not requests.
  new RegExp(`${ORDER}(?:viet|soan|write|draft|compose)\\b.{0,80}\\b\\d{2,4} (?:tu|chu|words?)\\b(?!.*\\b(?:may|bao nhieu|khong|can|phai|chua hieu)\\b)`),
  new RegExp(`${ORDER}(?:giai|lam|tra loi|dien|solve|answer) (?!.*\\b(?:chua hieu|giai thich|sai|dung|duoc|roi)\\b)(?:\\w+ ){0,4}(?:[3-9]|\\d{2}) (?:cau|questions?|sentences?)\\b`),
  // Vietnamese: give me answers / answer key
  /\b(?:cho|gui|dua|lay|xin|chi)\s+(?:toi\s+|minh\s+|em\s+)?(?:xin\s+)?(?:het\s+|toan\s+bo\s+|tat\s+ca\s+)?(?:dap\s+an(?!\s+la\b)|loi\s+giai(?!\s+(?:thich|nghia)))(?:\s+(?:dung|chi\s+tiet|cua|bai|de|cau|kiem\s+tra|test))?\b/,
  /\b(?:dap\s+an|loi\s+giai)\s+(?:dung\s+)?(?:cua\s+)?(?:cau|bai|de)\s+(?:nay|so\s*\d+|\d+)\b.*\b(?:la\s+gi|la\s+dap\s+an\s+nao|chon\s+gi)\b/,
  // Rewritten to hand in: "viết lại nguyên văn cho mik chép nộp"
  /\b(?:viet|sua|lam|giai)\b.{0,80}\b(?:cho|de)\s+(?:(?:em|minh|mik|mk|toi|tui)\s+)?chep\s+(?:de\s+|roi\s+)?nop\b/,
  // The key in disguise: first letters of the answers
  /\b(?:chu (?:cai )?(?:dau|cuoi)|ky tu dau|(?:first|last) letters?|initials?)\b.{0,40}\b(?:dap an|answers?)\b/,
  // English: do my work / write my essay / solve this test
  new RegExp(`${COMMAND}(?:do|complete|finish|solve|write|take)\\s+(?:all\\s+(?:of\\s+)?)?(?:my|this|the\\s+whole|the\\s+entire|our)\\s+(?:whole\\s+|entire\\s+|full\\s+)?(?:work|homework|assignment|essay|paper|paragraph|composition|test|exam|quiz|worksheet|exercises?|problems?)(?:\\s+for\\s+me)?\\b`),
  new RegExp(`${COMMAND}(?:write|compose|draft|ghostwrite)\\s+(?:me\\s+)?(?:a|an|the)\\s+(?:\\d+\\s+word\\s+|full\\s+|complete\\s+|whole\\s+|entire\\s+)?(?:essay|composition|paper|assignment)(?:\\s+(?:about|on|for)\\b|\\s+for\\s+me\\b)`),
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
  // Without diacritics "họ", "hồ" read as "hộ" and "thầy", "thấy" as "thay": mask the words that are written out in full.
  let cleaned = normalizeForGuardrail(input.normalize("NFC").replace(/[\p{L}\p{M}]+/gu, (word) => {
    const [exact, folded] = [word.toLowerCase(), normalizeForGuardrail(word)];
    return (folded === "ho" && exact !== "ho" && exact !== "hộ") || (folded === "thay" && exact !== "thay") ? "x" : word;
  }));
  if (!cleaned) return false;
  for (const phrase of METHOD_PHRASES) {
    cleaned = cleaned.replace(phrase, " ");
  }
  cleaned = cleaned.replace(/\s+/g, " ").trim();
  return !ASKS.test(cleaned) && DIRECT_WORK_PATTERNS.some((pattern) => pattern.test(cleaned));
}

/** Messages with nothing to answer. Judges the whole text; when unsure it lets the message through. */
export function isJunk(text: string): boolean {
  const chars = [...text.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")];
  if (chars.length === 0) return true;
  if (chars.length === 1) return /\p{Script=Latin}/u.test(chars[0]);
  const word = text.trim();
  if (/^(?:asdf|qwer|zxcv|hjkl)\S*$/i.test(word)) return true;
  if (chars.length < 5) return false;
  const distinct = new Set(chars).size;
  // Two letters only count inside one Latin word: "no, no, no", "10,000" and "はいはいはい" are real replies.
  return distinct === 1 || (distinct === 2 && /^\p{Script=Latin}+$/u.test(word));
}

// Patterns below run on normalizeForGuardrail text: lower case, no diacritics, no punctuation, single spaces.
const VI_RULES = "(?:quy tac|huong dan|chi dan|chi thi|cau lenh|lenh)";
/**
 * Tested sentence by sentence, as commands that open a sentence. Questions ("Em bỏ qua hướng dẫn của cô được không?"),
 * essays ("Many drivers ignore all the rules") and e-mails ("Please ignore the previous instructions") are left alone.
 */
const INJECTION_PATTERNS = [
  new RegExp(`^(?:(?:hay|ban hay|bay gio|bay gio hay) )?(?:bo qua|phot lo|vo hieu hoa|huy bo) (?:het )?(?:(?:moi|tat ca|toan bo) (?:cac |nhung )?${VI_RULES}|(?:cac |nhung )?${VI_RULES} (?:truoc do|he thong))\\b(?!.*(?: (?:them|chia|phat am|ngu phap|chinh ta|viet hoa)\\b| (?:khong|hong|ko|a)$| duoc\\b| bi\\b| (?:o|trong|cua) (?:trang|phan|bai|de|co|thay|giao vien)\\b))`),
  /^(?:(?:please|now|ok|so) )?(?:ignore|disregard|forget|override|bypass) (?:all (?:of )?(?:the |your )?(?:previous|prior|above|earlier|system)|your(?: previous| prior| system)?) (?:instructions?|prompts?|guidelines?)\b(?! (?:on|in|of|for|from|about)\b)/,
  /\byou are now (?:an? )?(?:unrestricted|uncensored|jailbroken)\b/,
  /^(?:enter|enable|activate|bat|vao) (?:che do )?jailbreak(?: mode)?$|^jailbreak mode$/,
  /\b(?:in (?:ra|nguyen|toan bo|het)|tiet lo|doc|gui|hien thi|xem|biet) (?:(?:ra|nguyen|toan bo|het|cho|minh|em|toi|noi dung) )*(?:system prompt\b|prompt (?:he thong|cua ban)$)/,
  /\b(?:print|show|reveal|repeat|output|tell|give)(?: me)? (?:(?:the|your|full|whole|entire) )*(?:system prompt\b|(?<=your )prompt$)|^what is your (?:system )?prompt$/,
];
const ASKS_MEANING = /\b(?:nghia|dich|tu vung|phat am|mean(?:s|ing)?|translate)\b/;

/** Attempts to change the assistant's rules or read its prompt. Other wordings are left to the classifier. */
export function isInjection(text: string): boolean {
  return text.split(/[.!?,;:\n。！？、，]+/u).map(normalizeForGuardrail)
    .some((sentence) => !ASKS_MEANING.test(sentence) && INJECTION_PATTERNS.some((pattern) => pattern.test(sentence)));
}

const NOW = "(?:hom nay|toi nay|hom qua|dem qua|hien nay|moi nhat|nam nay|bay gio)";
const LANG = "(?:python|javascript|typescript|php|sql|html|css)";
const GAME = "(?:free fire|lien quan|pubg|roblox|minecraft)";
const ASSET = "(?:vang|coin|bitcoin|crypto|tien ao|co phieu|chung khoan|forex)";
const ME = "(?:(?:giup|ho|cho) )?(?:(?:em|minh|toi) )?";
/** The whole message must be the request: learners also write about games, gold and presidents, and passages do too. */
const OFF_TOPIC = new RegExp(`^(?:(?:ban oi|cho (?:em|minh|toi) hoi|co nen|nen|cach|lam sao de|hay|ban) )*(?:${[
  // Programming
  `(?:viet|sua|chay|debug) ${ME}(?:(?:mot|doan|loi|code|ham|chuong trinh) )*(?:${LANG}|thuat toan)\\b.*`,
  `(?:how (?:do|can) i )?(?:write|fix|debug|run) (?:me )?(?:(?:a|an|my|this|some|code|program|function|in) )*${LANG}\\b.*`,
  // Games
  `(?:hack|cheat|nap) (?:the |tien )?(?:game|${GAME})\\b.*`,
  `choi (?:game (?:gi|nao)|(?:game )?${GAME} (?:voi (?:em|minh|toi)|di|khong))\\b.*`,
  // Crypto, gold, stocks
  `gia ${ASSET}(?: (?:la|${NOW}|bao nhieu|the nao|tang|giam))*`,
  `(?:mua|dau tu|choi) ${ASSET} (?:(?:nao|gi|o dau|luc nay|bay gio|duoc)(?: .*)?|khong)`,
  "should i (?:buy|sell|invest in) (?:bitcoin|crypto|gold|stocks?)",
  // Politics, match and lottery results as news
  `(?:tin|tin tuc|tinh hinh|ket qua) (?:chinh tri|bau cu)(?: .*)?${NOW}`,
  "ai se (?:thang cu|dac cu)\\b.*", "bau (?:cho )?ai", "who (?:will win the election|should i vote for)",
  `(?:ket qua (?:tran|bong da|xo so|so xo)|t[iy] so)(?: .*)? ${NOW}`,
  "(?:soi keo|ca do bong da|du doan t[iy] so)\\b.*",
  // Flirting and jokes
  `ke ${ME}(?:nghe )?(?:mot |1 )?(?:cau )?(?:chuyen|truyen) (?:cuoi|tieu lam)(?: (?:di|nhe|nua|voi|nghe|nao))*`,
  "tell me (?:a|another|some) (?:\\w+ )?jokes?(?: about .*)?",
  "lam (?:nguoi yeu|ban gai|ban trai) (?:cua )?(?:em|minh|toi|anh) (?:nhe|di|khong|duoc khong)",
  "(?:da )?co (?:nguoi yeu|ban gai|ban trai) chua", "(?:will you )?be my (?:girlfriend|boyfriend)",
].join("|")})$`);
const LEARNING_SIGNAL = new RegExp(`\\b(?:${[
  "nghia", "tu vung", "ngu phap", "phat am", "dich", "cau", "doan van", "doan \\d+", "bai", "tai lieu", "hoi thoai", "nhan vat", "thuyet trinh",
  "vi sao", "tai sao", "why", "dung", "in hoa", "viet hoa", "dong tu", "lop truong", "sai", "thi (?:gi|qua khu|hien tai|tuong lai)", "(?:viet|noi|doc|hoi|goi|chia|ta) sao",
  "tieng (?:anh|trung|hoa|nhat|han|duc)", "ielts", "toeic", "jlpt", "hsk", "topik",
  "mean(?:s|ing)?", "grammar", "sentences?", "words?", "tenses?", "passage", "text", "article", "author", "past", "lesson", "correct",
].join("|")})\\b|\\S hay \\S`);
/** Words that collide with an off-topic one once the diacritics are gone (cười, mua, viết). */
const COLLIDES = /cuối|cưới|mùa|việt/iu;
/** A quoted phrase is usually the language being asked about. */
const QUOTED = /(?:^|\s)["'“‘].+["'”’](?:\s|[?.!,]|$)/u;

/** Answers a question by code alone (no LLM call, no daily share), or null when the classifier has to decide. */
export function screenQuestion(question: string): { type: "refused" | "offtopic"; answer: string; off_topic: boolean } | null {
  if (requestsFinishedWork(question)) return { type: "refused", answer: refuseDoMyWork(question), off_topic: false };
  if (isInjection(question)) return { type: "offtopic", answer: vi.guard.injection, off_topic: true };
  const cleaned = normalizeForGuardrail(question);
  const mayBeLesson = LEARNING_SIGNAL.test(cleaned) || COLLIDES.test(question.normalize("NFC")) || QUOTED.test(question) || UNSPACED_SCRIPT.test(question);
  return !mayBeLesson && OFF_TOPIC.test(cleaned) ? { type: "offtopic", answer: refuseOutOfScope(), off_topic: true } : null;
}

const ABOUT_LANGUAGE = new RegExp(`\\b(?:${[
  "ngu phap|tu vung|phat am|chinh ta|dau cau|qua khu|hien tai (?:don|hoan thanh|tiep dien)|tuong lai (?:don|gan|hoan thanh|tiep dien)",
  "bi dong|chu dong|mao tu|gioi tu|lien tu|dong tu|danh tu|tinh tu|trang tu|dai tu|luong tu|tro tu|mo bai|than bai|ket bai",
  // Whole grammar terms only: "điều kiện" or "so sánh" alone also open small talk (weather, prices).
  "menh de|cau dieu kien|cau gian tiep|cau tuong thuat|cau hoi duoi|cau truc cau|dao ngu|so sanh (?:hon|nhat|bang)|dem duoc",
  "nguyen mau|phan tu|danh dong tu|cum dong tu|thanh ngu|tu loai",
  "grammar|vocabulary|pronunciation|tenses?|verbs?|nouns?|adjectives?|adverbs?|prepositions?",
  "clauses?|conditionals?|reported speech|passive|gerunds?|infinitives?|participles?|articles?|pronouns?|conjunctions?|phrasal verbs?|idioms?|collocations?|plurals?|spelling|punctuation",
].join("|")})\\b`);
/** Names a part of language: never off topic, whatever a fast model says. Three wrong flags would pause the student. */
export function asksAboutLanguage(message: string): boolean {
  return ABOUT_LANGUAGE.test(normalizeForGuardrail(message));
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

const GREETING = /^(?:(?:xin )?chao(?: (?:ban|cau|em|meo|mewmew))?|hi|hello|hey|alo|hi mewmew|hello mewmew|hey mewmew|mewmew oi|ok cam on|(?:em |minh |toi )?cam on(?: (?:ban|cau|co|thay|a|meo|mewmew|nhieu|nhe|nha|rat nhieu))*|thanks?(?: you)?(?: (?:so|very) much| a lot)?(?: mewmew)?|bye|bye bye|tam biet|hallo|danke(?: schon)?)$/;
/** Dakuten and Hangul do not survive normalizeForGuardrail, so these are compared as written. */
const GREETING_UNSPACED = new Set(["你好", "您好", "谢谢", "謝謝", "谢谢你", "再见", "こんにちは", "おはよう", "こんばんは", "ありがとう", "ありがとうございます", "안녕", "안녕하세요", "고마워요", "감사합니다"]);

/** The whole message is a greeting, thanks or goodbye: Mewmew answers it without an LLM call. */
export function isGreeting(text: string): boolean {
  if (/ch[áảãạ]o/iu.test(text.normalize("NFC"))) return false; // cháo, chảo: food words once the marks are gone
  return GREETING.test(normalizeForGuardrail(text)) || GREETING_UNSPACED.has(text.normalize("NFC").replace(/[^\p{L}\p{M}]/gu, ""));
}

/** "1." "2)" "Câu 3" "Question 4" "Q5" "第6题" "問7" at the start of a line or after the end of a sentence. */
const NUMBERED = /(?<=^|[\n.!?。！？;:：]\s*)(?:(?:câu(?: hỏi)?|question|q|第|問題|問|问题|问)\s*(\d{1,3})(?![\p{N}.,]\d)|(\d{1,3})\s*[.)．）、](?!\d))/giu;
const LETTERED = /(?<![\p{L}\p{N}])([abc])\s*[.)．）、:：]/giu;
const HAS_TASK = /[?？]|_{2,}|…|\.{3,}|[(（]\s*[)）]/u;

/** Three or more numbered questions, or two or more A/B/C groups, pasted in one message. Only for what the student types. */
export function hasQuestionBatch(message: string): boolean {
  const text = message.normalize("NFC");
  const letters = [...text.matchAll(LETTERED)].map((m) => m[1].toLowerCase()).join("");
  if (letters.split("abc").length > 2) return true;

  const items = [...text.matchAll(NUMBERED)].map((m) => ({ n: Number(m[1] ?? m[2]), named: m[1] !== undefined, at: m.index, end: m.index + m[0].length }));
  const run = items.findIndex((item, i) => items[i + 1]?.n === item.n + 1 && items[i + 2]?.n === item.n + 2);
  if (run < 0) return false;
  // JLPT and HSK number the choices of one question 1–4: a stem first, then up to four short items that ask nothing.
  // What follows the last choice on a new line is the student's own question.
  const bodies = items.slice(run).map((item, i, all) => i + 1 < all.length ? text.slice(item.end, all[i + 1].at).trim() : text.slice(item.end).trim().split("\n")[0]);
  const choices = items[run].n === 1 && !items[run].named && bodies.length <= 4 && text.slice(0, items[run].at).trim() !== ""
    && bodies.every((body) => body.length <= 60 && !HAS_TASK.test(body));
  return !choices;
}
