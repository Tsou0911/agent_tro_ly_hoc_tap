#!/usr/bin/env node
/**
 * S2-12: writes an original TOEIC practice bank modelled on a course book's lesson plan.
 *   node --env-file=.env.local scripts/self-learn-etl/build-toeic.mjs --book <book.txt> --band 650
 * Writes the English B1 bank; A1 and A2 are hand-written (build-english.mjs).
 * The book text (pdf-parse output) is only a reference; items repeating 10 words of it are dropped,
 * and each key is solved again by a second call. Results are cached per call in .cache/toeic-work/<band>/gen.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BANDS, GRAMMAR_SETS, PARTS, SCHEMAS, applyEdits, audioLines, cleanUnit, copiesBookOptions, flattenBook, hasVietnamese, listeningLabel, rebalancePart2, rewriteUnit, sharesRun, splitLessons, tipSchema, unitQuestions, unitRows, unitText, wordRuns } from "./toeic-lib.mjs";
import { z } from "zod";

const arg = (name) => process.argv[process.argv.indexOf(`--${name}`) + 1];
const bookPath = arg("book");
const band = Number(arg("band"));
if (!bookPath || !existsSync(bookPath) || !BANDS[band]) {
  console.error("usage: build-toeic.mjs --book <book.txt> --band 650");
  process.exit(1);
}
const { LLM_BASE_URL, LLM_API_KEY = "", LLM_MODEL } = process.env;
if (!LLM_BASE_URL || !LLM_MODEL) {
  console.error("[toeic] LLM_BASE_URL and LLM_MODEL are required (.env.local).");
  process.exit(1);
}

const WORK = join(process.cwd(), ".cache", "toeic-work", String(band));
mkdirSync(join(WORK, "gen"), { recursive: true });
const book = readFileSync(bookPath, "utf8");
const bookRuns = wordRuns(book);
const flatBook = flattenBook(book);
// Review of the generated bank: questions dropped by slug with the reason, and corrections to the ones kept.
const { drop: reviewed, rewrites, edits, grammar, titles } = JSON.parse(readFileSync(join(process.cwd(), "scripts", "self-learn-etl", "toeic-review.json"), "utf8"));
// --lessons 2,5 limits a trial run; the cache keeps those results for the full run.
const only = process.argv.includes("--lessons") ? new Set(arg("lessons").split(",").map(Number)) : null;
const lessons = splitLessons(book).filter((l) => l.parts.length && (!only || only.has(l.no)));
const { label, level } = BANDS[band];

// Same order as LLM_BACKUP_* in src/lib/llm/client.ts; base URLs copied from src/lib/llm/presets.ts.
const BACKUP_URLS = { gemini: "https://generativelanguage.googleapis.com/v1beta/openai", groq: "https://api.groq.com/openai/v1", openrouter: "https://openrouter.ai/api/v1", liquid: "https://api.liquid.ai/openai/v1" };
const providers = [
  { name: "primary", baseUrl: LLM_BASE_URL, key: LLM_API_KEY, model: LLM_MODEL },
  ...Object.entries(BACKUP_URLS).map(([id, baseUrl]) => ({ name: id, baseUrl, key: process.env[`LLM_BACKUP_${id.toUpperCase()}_KEY`], model: process.env[`LLM_BACKUP_${id.toUpperCase()}_MODEL`] })).filter((p) => p.key && p.model),
];
let current = 0;

async function callProvider(p, messages, temperature, json) {
  const res = await fetch(`${p.baseUrl.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${p.key ?? ""}` },
    body: JSON.stringify({ model: p.model, messages, temperature, max_tokens: 6000, ...(json ? { response_format: { type: "json_object" } } : {}) }),
    signal: AbortSignal.timeout(180_000),
  });
  if (!res.ok) return { status: res.status };
  const body = await res.json();
  return { text: String(body.choices?.[0]?.message?.content ?? "").replace(/^```(?:json)?\s*|\s*```$/g, "") };
}

/** Moves to the next provider for good on quota, auth or server errors, so the free quotas are spent one after another. */
async function chat(messages, temperature) {
  let tries = 0;
  while (current < providers.length) {
    const p = providers[current];
    let r;
    try {
      r = await callProvider(p, messages, temperature, true);
      // Some providers refuse response_format: ask once more without it.
      if (r.status === 400) r = await callProvider(p, messages, temperature, false);
    } catch {
      r = { status: 0 };
    }
    if (r.text !== undefined) return r.text;
    // A rate limit or a server error may pass: wait twice before giving up on this provider.
    if ((r.status === 429 || r.status === 0 || r.status >= 500) && tries++ < 2) {
      await new Promise((done) => setTimeout(done, 20_000));
      continue;
    }
    if ([0, 401, 402, 403, 404, 429].includes(r.status) || r.status >= 500) {
      tries = 0;
      if (providers[current] === p) {
        console.warn(`[toeic] ${p.name} (${p.model}) failed with ${r.status || "timeout"}; switching to the next provider`);
        current++;
      }
      continue;
    }
    throw new Error(`LLM ${r.status}`);
  }
  throw new Error("every LLM provider failed");
}

/** JSON validated with zod; one retry that names the error (AGENTS rule 5). */
async function chatJson(messages, schema, temperature) {
  let last = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const msgs = attempt ? [...messages, { role: "user", content: `Your previous reply was invalid (${last}). Reply again with JSON only, following every rule.` }] : messages;
    try {
      const parsed = schema.safeParse(JSON.parse(await chat(msgs, temperature)));
      if (parsed.success) return parsed.data;
      last = parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    } catch (error) {
      last = error instanceof Error ? error.message : "parse error";
    }
  }
  return null;
}

const SYSTEM = `You write ORIGINAL TOEIC practice material for Vietnamese learners at ${label} (CEFR ${level}).
The excerpt the user gives is from a copyrighted course book: use it only to see which question type and grammar or vocabulary point the lesson trains.
Never copy or closely paraphrase its sentences, passages, names, companies or questions, and never reuse its sets of answer options. Invent new business situations, names and wording. Never mention the book, its publisher or any training centre.
Write every sentence, passage, script, question and option in English. Only the explanations (explanation_vi, notes_vi) are in Vietnamese. Reply with one JSON object only.`;

const TASKS = {
  2: `Write 5 TOEIC Part 2 items (question-response). Each: "question" (one spoken question or statement), "responses" (3 short spoken replies, exactly one natural answer; use common traps: repeated words, similar sounds, wrong question word), "answer" (index 0-2 of the right reply), "explanation_vi". JSON: {"items":[...]}`,
  3: `Write 1 TOEIC Part 3 conversation between a man (M) and a woman (W), 4-8 turns, at most 120 words in total, plus 3 questions about it in order (gist, detail, next action or speaker's intention). Rules: the script is one coherent, realistic workplace situation; every key is stated or clearly implied in the script and every other option is clearly wrong; questions call the speakers "the man", "the woman" or "the speaker", never M or W; options carry no letters. JSON: {"conversation":[{"speaker":"M","text":"..."}],"questions":[{"question","options":[4 options],"answer":0-3,"explanation_vi"}]}`,
  4: `Write 1 TOEIC Part 4 short talk (announcement, voicemail, advertisement, tour or meeting excerpt), 80-130 words, one female speaker (the audio uses a woman's voice), plus 3 questions in order (purpose, detail, request or next step). Rules: the script is one coherent, realistic workplace situation; every key is stated or clearly implied in the script and every other option is clearly wrong; questions call the speakers "the man", "the woman" or "the speaker", never M or W; options carry no letters. JSON: {"talk":"...","questions":[{"question","options":[4 options],"answer":0-3,"explanation_vi"}]}`,
  5: `Write 5 TOEIC Part 5 items (incomplete sentences) on the grammar or vocabulary points of this lesson. Each: "sentence" with one blank written as "_____", "options" (4 single words or short phrases, one correct), "answer" (index 0-3), "explanation_vi" (why it is right), "notes_vi" (4 strings, one per option: why that option is wrong, "" for the correct one). JSON: {"items":[...]}`,
  6: `Write 1 TOEIC Part 6 text (e-mail, notice or memo, 100-160 words) with 4 blanks written (1), (2), (3), (4). Blanks test grammar, vocabulary, a linking word and one sentence insertion. Then 4 questions, one per blank in order. JSON: {"passage":"...","questions":[{"blank":1,"options":[4 options],"answer":0-3,"explanation_vi"}]}`,
  7: `Write 1 TOEIC Part 7 reading text (e-mail, article, advertisement, notice, form or chat) of 120-220 words, plus 3 questions on it (main idea, detail, inference or vocabulary in context). JSON: {"passage":"...","questions":[{"question","options":[4 options],"answer":0-3,"explanation_vi"}]}`,
};

/** A different slice of the lesson for each call, so the calls aim at different points. */
const excerpt = (lesson, call) => {
  const size = 5000;
  const start = lesson.text.length <= size ? 0 : (call * size) % (lesson.text.length - size);
  return lesson.text.slice(start, start + size);
};

const verifySchema = z.object({ answers: z.array(z.number().int().min(0).max(3)) });

/** Indexes of the questions whose key the second solve agrees with; an empty list on failure. */
async function verify(part, unit) {
  const hidden = JSON.stringify(unit, (key, value) => (key === "answer" || key.startsWith("explanation") || key === "notes_vi" ? undefined : value));
  const qs = unitQuestions(part, unit);
  const solved = await chatJson([
    { role: "system", content: "You are a careful TOEIC examiner. Solve every question yourself. Reply with JSON only." },
    { role: "user", content: `Solve this TOEIC Part ${part} unit. For each question in order give the index (0-based) of the single best option${part === 2 ? " in responses" : ""}.\n${hidden}\nJSON: {"answers":[...]} with exactly ${qs.length} numbers.` },
  ], verifySchema, 0);
  if (!solved || solved.answers.length !== qs.length) return [];
  return qs.map((q, i) => (solved.answers[i] === q.answer ? i : -1)).filter((i) => i >= 0);
}

/** Keeps only the verified questions of a unit; a grouped unit (one passage or recording) needs all of them. */
function keepVerified(part, unit, ok) {
  if (part === 2 || part === 5) return ok.length ? { ...unit, items: unit.items.filter((_, i) => ok.includes(i)) } : null;
  return ok.length === unit.questions.length ? unit : null;
}

async function cached(name, make) {
  const file = join(WORK, "gen", `${name}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const value = await make();
  if (value) writeFileSync(file, JSON.stringify(value, null, 2));
  return value;
}

async function pool(jobs, size) {
  const out = [];
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < jobs.length) {
      const i = next++;
      out[i] = await jobs[i]();
    }
  }));
  return out;
}

const stats = { asked: 0, invalid: 0, copied: 0, wrongKey: 0 };
const jobs = [];
const tips = [];
for (const lesson of lessons) {
  tips.push(() => cached(`tip-l${lesson.no}`, () => chatJson([
    { role: "system", content: SYSTEM },
    { role: "user", content: `Lesson "${lesson.title}". Write an original Vietnamese study note for the TOEIC ${lesson.parts.map((p) => `Part ${p}`).join(" and ")} skill this lesson trains: title_vi, summary_vi (2-3 sentences), body_vi (strategy and the key points, in your own words, max 2500 characters), examples (2-3 new English sentences with Vietnamese meaning). JSON: {"title_vi","summary_vi","body_vi","examples":[{"target","vi"}]}\n\nExcerpt:\n${excerpt(lesson, 0)}` },
  ], tipSchema, 0.5)).then((tip) => ({ lesson, tip })));
  for (const part of lesson.parts) {
    for (let call = 0; call < PARTS[part].calls; call++) {
      jobs.push(async () => {
        stats.asked++;
        const unit = await cached(`p${part}-l${lesson.no}-c${call}`, async () => {
          const made = await chatJson([
            { role: "system", content: SYSTEM },
            { role: "user", content: `${TASKS[part]}\n\nLesson "${lesson.title}" (variation ${call + 1}). Excerpt:\n${excerpt(lesson, call)}` },
          ], SCHEMAS[part], 0.8);
          if (!made) return null;
          if (hasVietnamese(part, made)) return null;
          if (sharesRun(unitText(part, made), bookRuns)) return { dropped: "copied" };
          const kept = keepVerified(part, made, await verify(part, made));
          return kept ? { unit: kept } : { dropped: "wrongKey" };
        });
        if (!unit) stats.invalid++;
        else if (unit.dropped) stats[unit.dropped]++;
        return unit?.unit ? { lesson, part, call, unit: unit.unit } : null;
      });
    }
  }
}

console.log(`[toeic] ${lessons.length} lessons, ${jobs.length} generation calls`);
const tipResults = await pool(tips, 3);
const units = (await pool(jobs, 3)).filter(Boolean);

const tipSlug = (no) => `toeic${band}-l${no}-tip`;
const knowledge_items = tipResults.filter((t) => t.tip).map(({ lesson, tip }) => ({
  slug: tipSlug(lesson.no),
  language: "en-US",
  level_system: "CEFR",
  display_level: level,
  cefr_level: level,
  kind: lesson.parts.includes(5) ? "grammar" : "theory",
  topic: lesson.parts.includes(5) ? "Ngữ pháp tổng hợp" : lesson.parts.includes(7) ? "Đọc hiểu" : "Nghe hiểu",
  title_vi: titles[tipSlug(lesson.no)] ?? tip.title_vi,
  title_target: "",
  summary_vi: tip.summary_vi,
  body_vi: tip.body_vi,
  examples: tip.examples,
  search_keywords: `toeic ${lesson.parts.map((p) => `part ${p}`).join(" ")} ${band}`,
  source_attribution: "Nội dung gốc do AI soạn theo lộ trình khóa học; không chép tài liệu có bản quyền",
}));
const haveTip = new Set(knowledge_items.map((k) => k.slug));

const setSlugOf = ({ set }) => `en-${level.toLowerCase()}-${set}`;
const questions = [];
const audio = [];
const groupNo = {};
const late = { reviewed: 0, bookOptions: 0 };
for (const { lesson, part, call, unit: raw } of units) {
  const setSlug = setSlugOf(PARTS[part]);
  const stem = `toeic${band}-p${part}-l${lesson.no}-c${call}`;
  const clean = cleanUnit(part, rewrites[stem] ? rewriteUnit(part, raw, rewrites[stem]) : raw);
  if (sharesRun(unitText(part, clean), bookRuns)) throw new Error(`[toeic] ${stem} is too close to the book`);
  const unit = part === 2 ? rebalancePart2(clean, stem) : clean;
  const all = unitRows(part, unit, { band, lesson: lesson.no, call, setSlug, tipSlug: haveTip.has(tipSlug(lesson.no)) ? tipSlug(lesson.no) : null, groupNo: 0, audio: (k) => `/audio/toeic/${stem}-a${k}.mp3` });
  // Filter rows, not the unit, so slugs keep the index the review used.
  const rows = all.filter((r) => {
    if (reviewed[r.slug]) return late.reviewed++, false;
    if (copiesBookOptions(r.options, flatBook)) return late.bookOptions++, false;
    return true;
  });
  if (!rows.length) continue;
  if (part === 3 || part === 4) {
    groupNo[part] = (groupNo[part] ?? 0) + 1;
    for (const r of rows) r.passage = listeningLabel(groupNo[part], rows.length);
  }
  const used = new Set(rows.map((r) => r.audio_url));
  audioLines(part, unit).forEach((lines, k) => {
    if (used.has(`/audio/toeic/${stem}-a${k}.mp3`)) audio.push({ file: `${stem}-a${k}.mp3`, lines });
  });
  questions.push(...rows);
}
// A trial run (--lessons) lacks most rows, so the corrections wait for the full run.
if (!only) applyEdits([...questions, ...knowledge_items], edits.filter((e) => e.slug.startsWith(`toeic${band}-`)));
for (const q of questions) {
  const group = Object.keys(GRAMMAR_SETS).find((g) => grammar[g].includes(q.slug));
  if (group) q.exercise_set_slug = setSlugOf(GRAMMAR_SETS[group]);
}
const order = {};
for (const q of questions) q.order_index = (order[q.exercise_set_slug] = (order[q.exercise_set_slug] ?? -1) + 1);

const exercise_sets = [
  ...Object.entries(PARTS).map(([no, part]) => ({ no, ...part })),
  ...Object.values(GRAMMAR_SETS).map((g) => ({ no: 5, ...PARTS[5], ...g })),
].filter((p) => order[setSlugOf(p)] !== undefined).map((p) => ({
  slug: setSlugOf(p),
  language: "en-US",
  level_system: "CEFR",
  display_level: level,
  cefr_level: level,
  skill: p.skill,
  mode: "practice",
  title_vi: p.title,
  description_vi: `Dạng bài như TOEIC Part ${p.no}. Mỗi lần mở rút một đề khác.`,
  estimated_minutes: p.minutes,
  source_attribution: "Nội dung gốc do AI soạn theo lộ trình khóa học; không chép tài liệu có bản quyền",
}));

// Validated against selfLearnSeedFileSchema by src/lib/exercise/toeic-etl.test.ts.
const seed = { version: 1, language: "en-US", level_system: "CEFR", generated_at: new Date().toISOString(), knowledge_items, exercise_sets, questions };
writeFileSync(join(process.cwd(), "supabase", "seeds", `self-learn-en-${level.toLowerCase()}.json`), JSON.stringify(seed, null, 2) + "\n");
writeFileSync(join(WORK, "audio-scripts.json"), JSON.stringify(audio, null, 2));
console.log(`[toeic] ${questions.length} questions in ${exercise_sets.length} sets, ${knowledge_items.length} notes, ${audio.length} recordings to make`);
console.log(`[toeic] dropped after generation: reviewed ${late.reviewed}, options copied from the book ${late.bookOptions}`);
console.log(`[toeic] calls ${stats.asked}: invalid ${stats.invalid}, too close to the book ${stats.copied}, key not confirmed ${stats.wrongKey}`);
