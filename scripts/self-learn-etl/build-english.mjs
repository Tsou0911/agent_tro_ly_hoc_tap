#!/usr/bin/env node
/**
 * S2-12: builds the English A1–A2 bank from the hand-written english-a1.mjs and english-a2.mjs (no LLM).
 *   node scripts/self-learn-etl/build-english.mjs [--book <book.txt>]
 * With --book, stops when an item repeats 10 words or a set of four options of the course book.
 * Writes supabase/seeds/self-learn-en-a1-a2.json and .cache/toeic-work/450/audio-scripts.json (for toeic-audio.ps1 -Band 450).
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as a1 from "./english-a1.mjs";
import * as a2 from "./english-a2.mjs";
import { audioLines, copiesBookOptions, flattenBook, listeningLabel, rebalancePart2, sharesRun, wordRuns } from "./toeic-lib.mjs";

const SOURCE = "Nội dung gốc soạn theo lộ trình khóa học; không chép tài liệu có bản quyền";
const knowledge_items = [];
const exercise_sets = [];
const questions = [];
const audio = [];

const md5 = (text) => createHash("md5").update(text).digest("hex");
/** The right option is written first in the source files: mix the options by a stable hash. */
const mix = (slug, options) => [...options].sort((x, y) => (md5(slug + x) < md5(slug + y) ? -1 : 1));

for (const [level, bank] of [["A1", a1], ["A2", a2]]) {
  const base = { language: "en-US", level_system: "CEFR", display_level: level, cefr_level: level };
  const noteSlug = (key) => `en-${key}-note`;
  for (const n of bank.notes) {
    knowledge_items.push({
      slug: noteSlug(n.key), ...base, kind: n.kind, topic: n.topic, title_vi: n.title, title_target: n.target,
      summary_vi: n.summary, body_vi: n.body, examples: n.examples.map(([target, vi]) => ({ target, vi })),
      search_keywords: n.keywords, source_attribution: SOURCE,
    });
  }
  for (const set of bank.sets) {
    exercise_sets.push({
      slug: set.slug, ...base, skill: set.skill, mode: "practice", title_vi: set.title,
      description_vi: set.description, estimated_minutes: set.minutes, source_attribution: SOURCE,
    });
    let order = 0;
    const add = (slug, note, row, right, explanation) => questions.push({
      slug, exercise_set_slug: set.slug, knowledge_item_slug: noteSlug(note), ...base, order_index: order++,
      passage: null, audio_url: null, points: 1, prompt_target: "", ...row,
      answer: { accepted_answers: [right], normalizer_profile: "exact", static_explanation_vi: explanation, distractor_notes_vi: {} },
    });
    const record = (slug, lines) => {
      audio.push({ file: `${slug}.mp3`, lines });
      return `/audio/toeic/${slug}.mp3`;
    };

    set.items.forEach((item, i) => {
      const slug = `${set.slug}-${String(i + 1).padStart(2, "0")}`;
      if (set.part === "mcq") {
        const [sentence, right, w1, w2, w3, explanation, note] = item;
        add(slug, note, { question_type: "mcq", prompt_vi: "Chọn từ hoặc cụm từ phù hợp nhất để hoàn thành câu.", prompt_target: sentence, options: mix(slug, [right, w1, w2, w3]) }, right, explanation);
        return;
      }
      if (set.part === "responses") {
        const [question, right, w1, w2, explanation, note] = item;
        const unit = rebalancePart2({ items: [{ question, responses: [right, w1, w2], answer: 0 }] }, slug);
        const { responses, answer } = unit.items[0];
        const letters = ["(A)", "(B)", "(C)"];
        add(slug, note, {
          question_type: "listening", prompt_vi: "Nghe câu hỏi và ba câu trả lời, chọn câu trả lời phù hợp nhất.",
          audio_url: record(slug, audioLines(2, unit)[0]), options: letters,
        }, letters[answer], `Lời thoại: ${question} / ${responses.map((r, k) => `${letters[k]} ${r}`).join(" / ")}\n\n${explanation}`);
        return;
      }
      const spoken = item.lines;
      const passage = spoken ? listeningLabel(i + 1, item.qs.length) : item.passage;
      const audio_url = spoken ? record(slug, spoken.map(([voice, text]) => ({ voice, text }))) : null;
      const transcript = spoken?.map(([voice, text]) => (spoken.length > 1 ? `${voice === "M" ? "Nam" : "Nữ"}: ${text}` : text)).join("\n");
      item.qs.forEach(([question, right, w1, w2, w3, explanation], k) => {
        const qSlug = `${slug}-q${k + 1}`;
        const gap = set.part === "gaps";
        add(qSlug, item.note, {
          question_type: spoken ? "listening" : "reading",
          prompt_vi: gap ? `Chọn đáp án phù hợp nhất cho chỗ trống ${question}.` : spoken ? "Nghe rồi chọn câu trả lời đúng." : "Đọc văn bản và chọn câu trả lời đúng.",
          prompt_target: gap ? "" : question, passage, audio_url, options: mix(qSlug, [right, w1, w2, w3]),
        }, right, spoken ? `${explanation}\n\nLời thoại:\n${transcript}` : explanation);
      });
    });
  }
}

if (process.argv.includes("--book")) {
  const book = readFileSync(process.argv[process.argv.indexOf("--book") + 1], "utf8");
  const runs = wordRuns(book);
  const flat = flattenBook(book);
  const copied = questions.filter((q) => [q.passage ?? "", q.prompt_target, q.options.join(" "), q.answer.static_explanation_vi].some((t) => sharesRun(t, runs)) || copiesBookOptions(q.options, flat));
  if (copied.length) throw new Error(`[english] too close to the book: ${copied.map((q) => q.slug).join(", ")}`);
  console.log("[english] originality check passed");
}

writeFileSync(join(process.cwd(), "supabase", "seeds", "self-learn-en-a1-a2.json"), JSON.stringify({
  version: 1, language: "en-US", level_system: "CEFR", generated_at: "2026-12-24T00:00:00.000Z", knowledge_items, exercise_sets, questions,
}, null, 2) + "\n");
const work = join(process.cwd(), ".cache", "toeic-work", "450");
mkdirSync(work, { recursive: true });
writeFileSync(join(work, "audio-scripts.json"), JSON.stringify(audio, null, 2));
console.log(`[english] ${knowledge_items.length} notes, ${exercise_sets.length} sets, ${questions.length} questions, ${audio.length} recordings`);
