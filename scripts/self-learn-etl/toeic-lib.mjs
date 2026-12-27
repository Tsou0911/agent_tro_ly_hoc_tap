/**
 * S2-12: pure helpers for the original TOEIC bank. The course book is read only for its lesson plan;
 * nothing from it may reach the seed (sharesRun guards that).
 */
import { z } from "zod";

export const BANDS = {
  650: { level: "B1", label: "TOEIC 450–650" },
};

// TOEIC is only a source of English practice: the page shows level and category, not the Part.
// calls: LLM generation calls per lesson for that Part. Part 1 (photos) is out of scope.
export const PARTS = {
  2: { skill: "listening", type: "listening", calls: 3, set: "listening-responses", title: "Nghe · Hỏi – đáp", minutes: 10 },
  3: { skill: "listening", type: "listening", calls: 8, set: "listening-conversations", title: "Nghe · Hội thoại", minutes: 15 },
  4: { skill: "listening", type: "listening", calls: 7, set: "listening-talks", title: "Nghe · Bài nói ngắn", minutes: 15 },
  5: { skill: "grammar", type: "mcq", calls: 4, set: "grammar-word-forms", title: "Ngữ pháp · Từ loại và từ vựng", minutes: 10 },
  6: { skill: "reading", type: "reading", calls: 2, set: "reading-gaps", title: "Đọc · Điền từ vào đoạn văn", minutes: 12 },
  7: { skill: "reading", type: "reading", calls: 3, set: "reading-texts", title: "Đọc · Hiểu văn bản", minutes: 20 },
};

/** Part 5 covers all grammar, so toeic-review.json `grammar` moves its questions into these sets; the rest stay in word forms. */
export const GRAMMAR_SETS = {
  verbs: { set: "grammar-verbs", title: "Ngữ pháp · Động từ và đại từ" },
  connectors: { set: "grammar-connectors", title: "Ngữ pháp · Liên từ và giới từ" },
};

/** Splits the book text at its "LESSON n – ..." headings; parts lists every Part number the title names. */
export function splitLessons(text) {
  const heads = [...text.matchAll(/^\s*LESSON\s+(\d+)\s*[–\-:]\s*(.+)$/gim)];
  return heads.map((m, i) => {
    const title = m[2].trim();
    const body = text.slice(m.index + m[0].length, heads[i + 1]?.index ?? text.length);
    const range = title.match(/PART\s*(\d)(?:\s*(?:[–\-]|VÀ|&)\s*(\d))?/i);
    const parts = !range ? [] : range[2] ? [Number(range[1]), Number(range[2])] : [Number(range[1])];
    return { no: Number(m[1]), title, parts: parts.filter((p) => PARTS[p]), text: body };
  });
}

const words = (text) => String(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").filter(Boolean);

/** Every run of n consecutive words in the text, normalized. */
export function wordRuns(text, n = 10) {
  const w = words(text);
  const runs = new Set();
  for (let i = 0; i + n <= w.length; i++) runs.add(w.slice(i, i + n).join(" "));
  return runs;
}

/** True when the text repeats any n-word run of the book: such an item is dropped, not reworded. */
export function sharesRun(text, bookRuns, n = 10) {
  const w = words(text);
  for (let i = 0; i + n <= w.length; i++) if (bookRuns.has(w.slice(i, i + n).join(" "))) return true;
  return false;
}

const str = (max) => z.string().trim().min(1).max(max);
const options = (count) => z.array(str(300)).length(count).refine((o) => new Set(o.map((x) => x.toLowerCase())).size === o.length, "options must differ");
const mcq = z.object({ question: str(400), options: options(4), answer: z.number().int().min(0).max(3), explanation_vi: str(900) });

export const SCHEMAS = {
  2: z.object({ items: z.array(z.object({ question: str(300), responses: options(3), answer: z.number().int().min(0).max(2), explanation_vi: str(900) })).min(1).max(6) }),
  3: z.object({ conversation: z.array(z.object({ speaker: z.enum(["M", "W"]), text: str(400) })).min(3).max(10), questions: z.array(mcq).length(3) }),
  4: z.object({ talk: str(1600), questions: z.array(mcq).length(3) }),
  5: z.object({ items: z.array(z.object({ sentence: str(400).refine((s) => s.includes("___"), "needs a ___ blank"), options: options(4), answer: z.number().int().min(0).max(3), explanation_vi: str(900), notes_vi: z.array(z.string().max(300)).length(4) })).min(1).max(6) }),
  6: z.object({ passage: str(2500).refine((p) => [1, 2, 3, 4].every((n) => p.includes(`(${n})`)), "needs blanks (1)-(4)"), questions: z.array(z.object({ blank: z.number().int().min(1).max(4), options: options(4), answer: z.number().int().min(0).max(3), explanation_vi: str(900) })).length(4) }),
  7: z.object({ passage: str(3000), questions: z.array(mcq).min(2).max(4) }),
};

export const tipSchema = z.object({
  title_vi: str(200),
  summary_vi: str(800),
  body_vi: str(3500),
  examples: z.array(z.object({ target: str(300), vi: str(300) })).min(1).max(4),
});

/** English text of a generated unit, for the originality guard. */
export function unitText(part, unit) {
  if (part === 2 || part === 5) return unit.items.map((i) => [i.question ?? i.sentence, ...(i.responses ?? i.options)].join(" ")).join(" ");
  const qs = unit.questions.map((q) => [q.question ?? "", ...q.options].join(" ")).join(" ");
  if (part === 3) return unit.conversation.map((t) => t.text).join(" ") + " " + qs;
  return (unit.talk ?? unit.passage) + " " + qs;
}

const LETTER_PREFIX = /^\s*(?:\(?[A-D][).]\s+)+/;

/**
 * Replaces the option letters an explanation cites ("đáp án B", "Bẫy A", "(C)") with the option's own text.
 * The page shuffles options and Part 2 keys are rotated, so a letter would point at the wrong option. Quoted text and the pattern "A or B" / "A and B" are left alone.
 */
export function letterToText(text, options) {
  return text
    // An apostrophe between letters (I'll, it's) is not a quote mark.
    .split(/((?<!\p{L})'(?:[^']|(?<=\p{L})'(?=\p{L}))*'(?!\p{L})|"[^"]*"|‘[^’]*’|“[^”]*”|\bA (?:or|and) B\b)/u)
    .map((part, i) => (i % 2 ? part : part.replace(/(?<![\p{L}\p{N}'])(?:\(([A-D])\)|([A-D]))(?![\p{L}\p{N}'])/gu, (m, x, y) => {
      const option = options["ABCD".indexOf(x ?? y)];
      return option ? `“${option}”` : m;
    })))
    .join("");
}

/** Drops the "A." / "A) A)" prefixes some models write into options and replies: the page and the audio add their own. */
export function cleanUnit(part, unit) {
  const strip = (o) => o.replace(LETTER_PREFIX, "").trim() || o;
  if (part === 2) return { ...unit, items: unit.items.map((i) => { const responses = i.responses.map(strip); return { ...i, responses, explanation_vi: letterToText(i.explanation_vi, responses) }; }) };
  if (part === 5) return { ...unit, items: unit.items.map((i) => { const options = i.options.map(strip); return { ...i, options, explanation_vi: letterToText(i.explanation_vi, options), notes_vi: i.notes_vi.map((n) => letterToText(n, options)) }; }) };
  return { ...unit, questions: unit.questions.map((q) => { const options = q.options.map(strip); return { ...q, options, explanation_vi: letterToText(q.explanation_vi, options) }; }) };
}

/**
 * Applies a hand-written rewrite of toeic-review.json to a generated unit before its rows and its audio are made, so both always agree.
 * replace: [old, new] pairs over the whole unit; the other keys (conversation, talk, questions) take the place of the unit's own.
 * @param {number} part @param {any} unit @param {any} rewrite
 */
export function rewriteUnit(part, unit, rewrite) {
  const { replace = [], ...fields } = rewrite;
  const inJson = (s) => JSON.stringify(s).slice(1, -1);
  let json = JSON.stringify({ ...unit, ...fields });
  for (const [from, to] of replace) {
    if (!json.includes(inJson(from))) throw new Error(`[toeic] stale rewrite: ${from}`);
    json = json.replaceAll(inJson(from), () => inJson(to));
  }
  return SCHEMAS[part].parse(JSON.parse(json));
}

/** The book text flattened for copiesBookOptions. */
export const flattenBook = (text) => text.toLowerCase().replace(/\s+/g, " ");

/** True when the book prints the same four options in order ("A. x B. y C. z D. w"): the item is an ETS item reworded. */
export function copiesBookOptions(options, flatBook) {
  if (options.length !== 4) return false;
  const esc = (o) => o.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(options.map((o, i) => `${"abcd"[i]}\\. ${esc(o)}`).join(" ?")).test(flatBook);
}

export const listeningLabel = (n, count) => `Đoạn nghe số ${n}: nghe và trả lời ${count} câu hỏi.`;

const hash = (text) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const ABC = ["A", "B", "C"];

/**
 * Part 2 replies exist only on the audio, so the draw cannot shuffle them and LLM keys lean to (A).
 * Rotates each item's replies so the key lands on a letter picked by hash(key, i). Run after cleanUnit,
 * which has already turned the letters the explanation cites into the replies' text.
 */
export function rebalancePart2(unit, key) {
  return {
    ...unit,
    items: unit.items.map((item, i) => {
      const shift = (hash(`${key}:${i}`) % 3 - item.answer + 3) % 3;
      if (!shift) return item;
      const responses = [];
      item.responses.forEach((r, k) => { responses[(k + shift) % 3] = r; });
      return { ...item, responses, answer: (item.answer + shift) % 3 };
    }),
  };
}

/** True when the English side of a unit (stem, options, passage, script) holds Vietnamese letters. */
export const hasVietnamese = (part, unit) => /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i.test(unitText(part, unit));

/** The questions of a unit in order, with options and the key, as the verifier and the rows see them. */
export function unitQuestions(part, unit) {
  if (part === 2) return unit.items.map((i) => ({ options: ["(A)", "(B)", "(C)"], answer: i.answer }));
  if (part === 5) return unit.items.map((i) => ({ options: i.options, answer: i.answer }));
  return unit.questions.map((q) => ({ options: q.options, answer: q.answer }));
}

const LETTERS = ["A", "B", "C", "D"];
const clip = (text, max) => (text.length <= max ? text : text.slice(0, max - 1).trimEnd() + "…");

/** Lines for the speech script; voices alternate so a listener can tell the speakers apart. */
export function audioLines(part, unit) {
  if (part === 2) return unit.items.map((i) => [{ voice: "W", text: i.question }, ...i.responses.map((r, k) => ({ voice: "M", text: `${LETTERS[k]}. ${r}` }))]);
  if (part === 3) return [unit.conversation.map((t) => ({ voice: t.speaker, text: t.text }))];
  if (part === 4) return [[{ voice: "W", text: unit.talk }]];
  return [];
}

/**
 * Seed rows for one verified unit. ids: { band, lesson, call, setSlug, tipSlug, groupNo, audio(k) -> url }.
 * Transcripts go only into the explanation, which students see after grading.
 */
export function unitRows(part, unit, ids) {
  const { level } = BANDS[ids.band];
  const base = (k, extra) => ({
    slug: `toeic${ids.band}-p${part}-l${ids.lesson}-c${ids.call}-q${k}`,
    exercise_set_slug: ids.setSlug,
    knowledge_item_slug: ids.tipSlug,
    language: "en-US",
    level_system: "CEFR",
    display_level: level,
    cefr_level: level,
    question_type: PARTS[part].type,
    order_index: 0,
    passage: null,
    audio_url: null,
    points: 1,
    ...extra,
  });
  const answer = (accepted, explanation, notes = {}) => ({ accepted_answers: [accepted], normalizer_profile: "exact", static_explanation_vi: clip(explanation, 1500), distractor_notes_vi: notes });

  if (part === 5) {
    return unit.items.map((i, k) => base(k, {
      prompt_vi: "Chọn từ hoặc cụm từ phù hợp nhất để hoàn thành câu.",
      prompt_target: i.sentence,
      options: i.options,
      answer: answer(i.options[i.answer], i.explanation_vi, Object.fromEntries(i.options.map((o, n) => [o, i.notes_vi[n]]).filter(([, note], n) => n !== i.answer && note.trim()))),
    }));
  }
  if (part === 2) {
    return unit.items.map((i, k) => base(k, {
      prompt_vi: "Nghe câu hỏi và ba câu trả lời, chọn câu trả lời phù hợp nhất.",
      prompt_target: "",
      audio_url: ids.audio(k),
      options: ["(A)", "(B)", "(C)"],
      answer: answer(`(${LETTERS[i.answer]})`, `Lời thoại: ${i.question} / ${i.responses.map((r, n) => `(${LETTERS[n]}) ${r}`).join(" / ")}\n\n${i.explanation_vi}`),
    }));
  }
  if (part === 6) {
    return unit.questions.map((q, k) => base(k, {
      prompt_vi: `Chọn đáp án phù hợp nhất cho chỗ trống (${q.blank}).`,
      prompt_target: "",
      passage: unit.passage,
      options: q.options,
      answer: answer(q.options[q.answer], q.explanation_vi),
    }));
  }
  const listening = part === 3 || part === 4;
  const transcript = part === 3 ? unit.conversation.map((t) => `${t.speaker === "M" ? "Nam" : "Nữ"}: ${t.text}`).join("\n") : unit.talk;
  return unit.questions.map((q, k) => base(k, {
    prompt_vi: listening ? "Nghe rồi chọn câu trả lời đúng." : "Đọc đoạn văn và chọn câu trả lời đúng.",
    prompt_target: q.question,
    // The shared label keeps one recording's questions together in a draw (S2-06); it is not the transcript.
    passage: listening ? listeningLabel(ids.groupNo, unit.questions.length) : unit.passage,
    audio_url: listening ? ids.audio(0) : null,
    options: q.options,
    answer: answer(q.options[q.answer], listening ? `${q.explanation_vi}\n\nLời thoại:\n${transcript}` : q.explanation_vi),
  }));
}

/**
 * Applies the hand-written corrections of toeic-review.json to seed rows (questions or notes).
 * edit.slug matches one row, or every row of a unit when it is the stem. Text that is no longer there throws, so a stale edit is noticed.
 * options/notes: exact option -> new text; answer: the right option; explanation: replaces the text before a transcript; replace: [old, new] pairs.
 */
export function applyEdits(rows, edits) {
  for (const edit of edits) {
    const hits = rows.filter((row) => row.slug === edit.slug || row.slug.startsWith(`${edit.slug}-q`));
    const need = (ok, what) => { if (!ok) throw new Error(`[toeic] stale edit for ${edit.slug}: ${what}`); };
    need(hits.length, "no such row");
    for (const row of hits) {
      for (const [from, to] of Object.entries(edit.options ?? {})) {
        need(row.options.includes(from), from);
        need(!row.answer.accepted_answers.includes(from), `${from} is the key`);
        row.options = row.options.map((o) => (o === from ? to : o));
        delete row.answer.distractor_notes_vi[from];
      }
      if (edit.answer) {
        need(row.options.includes(edit.answer), edit.answer);
        row.answer.accepted_answers = [edit.answer];
      }
      if (edit.explanation) {
        const at = row.answer.static_explanation_vi.indexOf("\n\nLời thoại:\n");
        row.answer.static_explanation_vi = edit.explanation + (at < 0 ? "" : row.answer.static_explanation_vi.slice(at));
      }
      for (const option of Object.keys(edit.notes ?? {})) need(row.options.includes(option), option);
      if (edit.notes) Object.assign(row.answer.distractor_notes_vi, edit.notes);
      for (const [from, to] of edit.replace ?? []) {
        let found = false;
        const walk = (v) => {
          if (typeof v === "string") { if (v.includes(from)) found = true; return v.replaceAll(from, () => to); }
          if (Array.isArray(v)) return v.map(walk);
          if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
          return v;
        };
        const { slug, ...rest } = row;
        Object.assign(row, walk(rest), { slug });
        need(found, from);
      }
    }
  }
}
