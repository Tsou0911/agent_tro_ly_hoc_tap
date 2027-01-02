/**
 * M7-10: turns the text of an exercise PDF (and its answer key) into builder questions. Pure code, no LLM.
 * It never guesses: an answer that cannot be matched to exactly one question stays "" for the teacher.
 * shortcut: needs numbered questions and a text layer; add an LLM/OCR pass if teachers often upload scans or free layouts.
 */
export type ImportedKind = "mcq" | "short_answer" | "essay" | "gap_fill" | "reading" | "listening";
export type ImportedSection = { title: string; passage: string; listening: boolean };
export type ImportedQuestion = {
  kind: ImportedKind;
  /** Index in `sections`. */
  section: number;
  prompt: string;
  options: string[];
  /** One per blank for gap_fill, one otherwise, none for essay. "" = not known yet. */
  answers: string[];
};
export type ImportedTest = { sections: ImportedSection[]; questions: ImportedQuestion[] };

// Limits of the builder form and POST /api/tests.
export const MAX_IMPORTED = 50;
const MAX_SECTIONS = 20;
const MAX_PROMPT = 2000;
const MAX_PASSAGE = 20_000;
const MAX_ANSWER = 200;

const BLANK = "____"; // countBlanks() in exam/answers.ts shows one input per run of 3+ underscores
const KEY_WORD = "(?:ĐÁP ÁN(?: THAM KHẢO)?|BẢNG ĐÁP ÁN|ANSWER KEYS?|ANSWERS|KEYS?|LÖSUNG(?:EN)?|LÖSUNGSSCHLÜSSEL|答案|参考答案|解答|정답)";
// Alone on its line, with the name of the test ("ĐÁP ÁN ĐỀ SỐ 1"), or followed by the answers ("ĐÁP ÁN: 1.B 2.A").
const KEY_HEADING = new RegExp(`^[ \\t]*${KEY_WORD}[ \\t]*(?:[:：]?[ \\t]*$|[ \\t:–-]*(?:MÃ ĐỀ|ĐỀ|BÀI|PHẦN|TEST|UNIT|EXERCISE|PART)(?![\\p{L}])[^\\n?]{0,40}$|[:：]?[ \\t]*(?=1[ \\t]*[.):–-][ \\t]*[^\\s\\d_.…]))`, "imu");
const INLINE_KEY = new RegExp(`^${KEY_WORD}\\s*[:：]?\\s*(?=\\d)`, "iu");
/** "Đáp án: B" printed under (or at the end of) a question. */
const OWN_WORD = "(?:Đáp án(?: đúng)?|Correct answer|Answer|Key|Lösung|答案|정답)\\s*[:：]\\s*";
// The word comes first in the lookahead: scanning for the colon at every space is quadratic on a long line.
const OWN_ANSWER = new RegExp(`^(?:(.*\\S)\\s+(?=${OWN_WORD}\\(?[A-H]\\)?\\s*\\.?$))?${OWN_WORD}(\\S.*)$`, "iu");
const EXPLANATIONS = /^[ \t]*(?:HƯỚNG DẪN GIẢI|LỜI GIẢI|GIẢI THÍCH|EXPLANATIONS?|TAPESCRIPTS?|TRANSCRIPTS?|AUDIO ?SCRIPTS?)/imu;
const HEADING = /^(?:(?:PART|SECTION|PHẦN|BÀI(?: TẬP)?|EXERCISE|TASK|ACTIVITY|TEIL|AUFGABE|ÜBUNG|ABSCHNITT|PASSAGE|パート|問題)\s*(?:\d{1,2}|[IVX]{1,4}|[A-H])(?![\p{L}\p{N}])|第\s*[一二三四五六七八九十\d]+\s*部分|[IVX]{1,4}\s*[.)]\s+\S|(?:LISTENING|READING|WRITING|GRAMMAR|VOCABULARY|(?:PHẦN )?(?:NGHE|ĐỌC|VIẾT)(?: HIỂU)?|HÖREN|LESEN|SCHREIBEN|听力|阅读|写作|聴解|読解|듣기|읽기|쓰기)\s*:?$)/iu;
// Capitalised on purpose: a wrapped line such as "complete the work" is not an instruction.
const INSTRUCTION = /^(?:(?:Listen|Read|Choose|Mark the letter|Complete|Fill|Circle|Rewrite|Match|Put|Write|Find|Nghe|Đọc|Chọn|Điền|Hoàn thành|Viết|Sắp xếp|Hören|Hör|Lesen|Lies|Ergänzen|Wählen|Schreiben)\s+\S|Questions?\s+\d+\s*[-–]\s*\d+|听|聞|다음)/u;
const LISTENING = /listen|nghe|hören|hörverstehen|\bhör\b|听|聴|聞|듣/iu;
const ESSAY = /\b(?:write|essay|paragraph|schreib\w*)\b|viết|写一|作文|쓰세요/iu;
const PAGE_NOISE = /^(?:(?:Trang|Page|Seite)\s*\d+(?:\s*(?:\/|of|von)\s*\d+)?|[-–]?\s*\d{1,3}\s*[-–]?|\d+\s*\/\s*\d+)$/iu;

const LABEL = "(?:Question|Câu(?: hỏi)?|Frage|Q|問|문제?)";
const LABELLED = new RegExp(`^${LABEL}\\s*(\\d{1,3})(?!\\d|\\s*[-–]\\s*\\d)\\s*[.):：、．]?\\s*(.*)$`, "iu");
const NUMBERED = /^(\d{1,3})\s*[.)：、．]\s*(?!\d)(.*)$/u;

const clean = (text: string) => text.normalize("NFC").replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ").replace(/ *\n */g, "\n").trim();
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

const normaliseBlanks = (text: string) => clean(clean(text)
  .replace(/(?:_ ?){2,}|(?:\. ?){4,}|(?:… ?){2,}/g, ` ${BLANK} `)
  .replace(/[^\S\n]+/g, " ")
  .replace(/____ ?(\(\d{1,3}\))(?: ?____)?/g, `$1 ${BLANK}`));

/** "Name: (1) ____ … (2)": the numbered blanks in sequence, each rewritten as "(n) ____". */
function numberedBlanks(text: string) {
  const numbers: number[] = [];
  let drawn = false;
  const marked = text.replace(/(?:\((\d{1,3})\)|(?<![\p{L}\p{N}])(\d{1,3})[.)]?)\s*____|\((\d{1,3})\)/gu, (match, a, b, bare) => {
    const n = Number(a ?? b ?? bare);
    if (numbers.length && n !== numbers[numbers.length - 1] + 1) return match;
    numbers.push(n);
    drawn ||= bare === undefined;
    return `(${n}) ${BLANK}`;
  });
  return drawn || numbers.length > 1 ? { numbers, text: marked } : { numbers: [], text };
}
const countBlanks = (text: string) => text.split(BLANK).length - 1;

const CIRCLED = "①②③④⑤⑥⑦⑧";
/** "… A. x B. y" (or a) b), (A) (B), ①②) → prompt and options; no options unless the letters run from A. */
function splitOptions(body: string): { prompt: string; options: string[] } {
  let chain: { start: number; end: number; style: string }[] = [];
  for (const match of body.matchAll(/(?<=^|\s)\(?([A-Ha-h])\s?[.)．、](?!m\.)\s*|([①-⑧])\s*/gu)) {
    const mark = match[1] ?? match[2];
    const style = match[2] ? "circled" : mark === mark.toUpperCase() ? "upper" : "lower";
    const index = match[2] ? CIRCLED.indexOf(mark) : mark.toUpperCase().charCodeAt(0) - 65;
    const entry = { start: match.index, end: match.index + match[0].length, style };
    if (index === 0 && chain.length < 2) chain = [entry];
    else if (index === chain.length && index > 0 && chain[0].style === style) chain.push(entry);
  }
  const options = chain.map((mark, i) => oneLine(body.slice(mark.end, chain[i + 1]?.start)));
  return options.length >= 2 && options.every(Boolean) ? { prompt: body.slice(0, chain[0].start).trim(), options } : { prompt: body, options: [] };
}

/** The option an answer names, by its text or its letter ("B", "b.", "B. went", "②"); "" when it names none. */
export function resolveOption(options: readonly string[], answer: string): string {
  const text = oneLine(answer);
  // A lone capital is a letter, also when an option reads "a" (an / a / the).
  const named = /^[A-H]$/.test(text) ? options[text.charCodeAt(0) - 65] : undefined;
  if (named) return named;
  const exact = options.find((option) => option.toLowerCase() === text.toLowerCase());
  if (exact) return exact;
  const letter = text.match(/^\(?([A-Ha-h])(?:$|\s*[.):,;–-])/u)?.[1];
  const index = letter ? letter.toUpperCase().charCodeAt(0) - 65 : text ? CIRCLED.indexOf(text[0]) : -1;
  return options[index] ?? "";
}

/** Question number → its answers in reading order (several when numbering restarts in each part). */
export function parseAnswerKey(raw: string): Map<number, string[]> {
  const cut = raw.normalize("NFC").search(EXPLANATIONS);
  const short = cut > 0 ? readKey(raw.normalize("NFC").slice(0, cut)) : null;
  return short?.size ? short : readKey(raw);
}

const MAX_TABLE_LINE = 2000;
function readKey(raw: string) {
  const key = new Map<number, string[]>();
  let last = 0;
  let open = false; // the line above ended in a written answer that may go on
  const add = (n: number, answer: string) => {
    last = n;
    open = false;
    const value = oneLine(answer).replace(/[;,]$/, "");
    if (!value) return;
    const found = key.get(n);
    if (found) found.push(value);
    else key.set(n, [value]);
  };
  const lines = clean(raw.replace(/_{2,}|\.{4,}|…+/g, " ")).split("\n")
    .map((line) => line.replace(/^(?:PART|SECTION|PHẦN|BÀI|EXERCISE|TEIL)\s*\w+\s*[:.]\s*(?=\d)/iu, "").replace(INLINE_KEY, ""));
  const letters = new RegExp(`(?:${LABEL}\\s*)?\\(?(\\d{1,3})\\)?\\s*[.):：、．–-]?\\s*([A-Ha-h①-⑧])(?![\\p{L}\\p{N}])\\s*[.,;|]?\\s*`, "giu");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // A table: a row of numbers above a row of letters.
    const row = line.replace(/^(?:Câu|Question|Frage)\s*:?\s*/iu, "");
    if (/^(?:\d{1,3}[\s|]+)+\d{1,3}$/.test(row) && lines[i + 1]) {
      const numbers = row.split(/[\s|]+/).map(Number);
      const cells = lines[i + 1].replace(/^(?:Đáp án|Answers?|Key|ĐA|Lösung)\s*:?\s*/iu, "").split(/[\s|]+/);
      if (cells.length === numbers.length && cells.every((cell) => /^[A-H①-⑧]$/iu.test(cell))) {
        numbers.forEach((n, at) => add(n, cells[at]));
        i++;
        continue;
      }
    }
    // "1. A  11. B  21. C": columns, so the numbers need not be consecutive.
    if (line && !line.replace(letters, "")) {
      for (const match of line.matchAll(letters)) add(Number(match[1]), match[2]);
      continue;
    }
    // "1. went  2. gone": a later mark counts only when it continues the sequence, so "1. 10.30" stays one answer.
    // In columns ("1. went  6. gone" above "2. took  7. done") the neighbouring line has the same step.
    // No printed table is thousands of characters wide, and each mark scans the neighbours again.
    const inColumns = (first: number, n: number) => line.length <= MAX_TABLE_LINE && [-1, 1].some((step) =>
      new RegExp(`^\\(?${first + step}\\s*[.):].*\\s\\(?${n + step}\\s*[.):]`).test((lines[i + step] ?? "").slice(0, MAX_TABLE_LINE)));
    const marks: { n: number; start: number; end: number }[] = [];
    for (const match of line.matchAll(new RegExp(`(?<=^|\\s)(?:${LABEL}\\s*)?\\(?(\\d{1,3})\\s*[.):：、．–-]+\\s*`, "giu"))) {
      const n = Number(match[1]);
      if (marks.length ? n === marks[marks.length - 1].n + 1 || (n > marks[marks.length - 1].n && inColumns(marks[0].n, n)) : match.index === 0) marks.push({ n, start: match.index, end: match.index + match[0].length });
    }
    if (marks.length) {
      marks.forEach((mark, at) => add(mark.n, line.slice(mark.end, marks[at + 1]?.start)));
      open = true;
      continue;
    }
    const bare = line.match(/^(\d{1,3})\s+(\S.*)$/u);
    if (bare && (Number(bare[1]) === last + 1 || Number(bare[1]) === 1)) {
      add(Number(bare[1]), bare[2]);
      open = true;
      continue;
    }
    // A long written answer wraps in the file: half of it as the key would mark the full answer wrong.
    const written = key.get(last);
    const above = written?.[written.length - 1] ?? "";
    const goesOn = /^\p{Ll}/u.test(line) || (above.split(" ").length >= 4 && !/[.!?]$/.test(above) && !HEADING.test(line) && !INSTRUCTION.test(line) && !PAGE_NOISE.test(line));
    if (open && line && above && goesOn) written![written!.length - 1] = `${above} ${line}`;
    else open = false;
  }
  return key;
}

/** "color/colour" → "color / colour"; "|" separates blanks and accepted answers in the builder, so it never comes from a file. */
const variants = (answer: string) => oneLine(answer).replace(/\s*\|\s*/g, " / ")
  .replace(/(?<=\p{L}{3})\/(?=\p{L}{3})/gu, " / ").slice(0, MAX_ANSWER).trim();

type Draft = { numbers: number[]; text: string; given?: string };
type Block = { title: string; intro: string[]; questions: Draft[] };

export function parseTest(exerciseText: string, keyText?: string, hasAudio = false): ImportedTest {
  const source = exerciseText.normalize("NFC");
  // A key printed at the end of the exercise must not reach students as question text.
  const headingAt = source.search(KEY_HEADING);
  const ownKey = headingAt > 0 ? parseAnswerKey(source.slice(headingAt)) : new Map<number, string[]>();
  const key = keyText !== undefined ? parseAnswerKey(keyText) : ownKey;

  const blocks: Block[] = [{ title: "", intro: [], questions: [] }];
  let last = 0;
  for (const raw of normaliseBlanks(ownKey.size ? source.slice(0, headingAt) : source).split("\n")) {
    const own = raw.match(OWN_ANSWER);
    const given = own && !own[2].includes(BLANK) ? own[2] : "";
    const line = given ? own![1] ?? "" : raw;
    const above = blocks[blocks.length - 1].questions.at(-1);
    if (given && !line && above) above.given = given;
    if (!line || line === BLANK || PAGE_NOISE.test(line)) continue;
    const block = blocks[blocks.length - 1];
    const current = block.questions[block.questions.length - 1];
    const start = line.match(LABELLED) ?? line.match(NUMBERED);
    const n = Number(start?.[1]);
    // A skipped number is tolerated (n up to last + 3): one unreadable question must not swallow the rest.
    if (start && (n === 1 || (n > last && (!current || n <= last + 3)))) {
      block.questions.push({ numbers: [n], text: start[2] });
      last = n;
    } else if (HEADING.test(line) || (current?.text && !current.text.endsWith(":") && INSTRUCTION.test(line))) {
      blocks.push({ title: line, intro: [], questions: [] });
    } else if (current) {
      current.text += `\n${line}`;
      // "1. Name ____" followed by "Address: (2) ____" is one fill-in text.
      for (const match of line.matchAll(/(?:\((\d{1,3})\)|(?<![\p{L}\p{N}])(\d{1,3})[.)]?)\s*____/gu)) {
        if (Number(match[1] ?? match[2]) === last + 1) current.numbers.push(++last);
      }
    } else block.intro.push(line);
    const asked = blocks[blocks.length - 1].questions.at(-1);
    if (given && asked) asked.given = given;
  }

  const sections: ImportedSection[] = [];
  const questions: (ImportedQuestion & { numbers: number[]; given?: string })[] = [];
  let carried: string[] = [];
  for (const block of blocks) {
    const intro = [...carried, ...block.intro];
    carried = [];
    const text = intro.join("\n");
    const gaps = numberedBlanks(text);
    const cloze = block.questions.some((q) => gaps.numbers.includes(q.numbers[0]));
    const fillIn = !cloze && (gaps.numbers.length > 0 || (!block.questions.length && countBlanks(text) > 0));
    const essay = !block.questions.length && !fillIn && block.intro.length > 0 && ESSAY.test(`${block.title}\n${text}`);
    if (!block.questions.length && !fillIn && !essay) {
      carried = [...intro.slice(0, intro.length - block.intro.length), ...(block.title ? [block.title] : []), ...block.intro];
      continue;
    }
    const listening = [block.title, ...intro.filter((l) => HEADING.test(l) || INSTRUCTION.test(l))].some((l) => LISTENING.test(l));
    let passage = gaps.text;
    const own: (ImportedQuestion & { numbers: number[]; given?: string })[] = [];
    const index = sections.length < MAX_SECTIONS ? sections.length : MAX_SECTIONS - 1;
    const base = { section: index, options: [] as string[] };
    if (fillIn) {
      const count = Math.max(1, countBlanks(gaps.text));
      const short = gaps.text.length <= MAX_PROMPT;
      // A long text stays in the passage; the prompt then only lists the blanks, so students still get one input each.
      const prompt = short ? gaps.text : Array.from({ length: count }, (_, i) => `(${gaps.numbers[i] ?? i + 1}) ${BLANK}`).join("\n");
      if (short) passage = "";
      own.push({ ...base, kind: "gap_fill", prompt, numbers: gaps.numbers, answers: Array<string>(count).fill("") });
    } else if (essay) {
      own.push({ ...base, kind: "essay", prompt: text.slice(0, MAX_PROMPT), numbers: [], answers: [] });
      passage = "";
    }
    for (const draft of block.questions) {
      const { prompt: body, options } = splitOptions(draft.text.trim());
      const prompt = (body || (cloze ? `(${draft.numbers[0]}) ${BLANK}` : `(${draft.numbers[0]})`)).slice(0, MAX_PROMPT);
      const count = countBlanks(prompt);
      const kind: ImportedKind = options.length ? (listening ? "listening" : text.length >= 200 ? "reading" : "mcq")
        : count ? "gap_fill"
        : ESSAY.test(prompt) && !key.has(draft.numbers[0]) && !draft.given ? "essay"
        : listening ? "listening" : "short_answer";
      own.push({ ...base, kind, prompt, options, numbers: draft.numbers, given: draft.given, answers: kind === "essay" ? [] : Array<string>(kind === "gap_fill" ? count : 1).fill("") });
    }
    questions.push(...own);
    if (sections.length < MAX_SECTIONS) sections.push({ title: block.title.slice(0, 200), passage: passage.slice(0, MAX_PASSAGE), listening });
  }

  // Numbers may restart per part: the k-th question "n" takes the k-th answer "n", and only when both files agree on how many there are.
  const asked = new Map<number, number>();
  for (const q of questions) for (const n of q.numbers) asked.set(n, (asked.get(n) ?? 0) + 1);
  const seen = new Map<number, number>();
  const answerFor = (n: number) => {
    const at = seen.get(n) ?? 0;
    seen.set(n, at + 1);
    const found = key.get(n) ?? [];
    return found.length === asked.get(n) ? found[at] : "";
  };
  for (const q of questions) {
    const found = q.numbers.map(answerFor);
    if (!found[0] && q.given) found[0] = q.given;
    if (!q.answers.length) continue;
    if (q.options.length) q.answers = [resolveOption(q.options, found[0])];
    else if (q.kind !== "gap_fill") q.answers = [variants(found[0])];
    else if (q.answers.length === found.length) q.answers = found.map(variants);
    else {
      const parts = (found[0] ?? "").split(/\s*[;,|]\s*|\s+[/–-]\s+/).filter(Boolean);
      if (found.length === 1 && parts.length === q.answers.length) q.answers = parts.map(variants);
    }
  }

  // Audio came with the file but no part is titled as listening: it belongs to the first part.
  if (hasAudio && sections.length && !sections.some((s) => s.listening)) {
    sections[0].listening = true;
    for (const q of questions) if (q.section === 0 && q.kind !== "gap_fill" && q.kind !== "essay") q.kind = "listening";
  }
  return { sections, questions: questions.map(({ kind, section, prompt, options, answers }) => ({ kind, section, prompt, options, answers })) };
}
