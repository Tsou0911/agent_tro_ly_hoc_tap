#!/usr/bin/env node
/**
 * S2-14 step 4: builds supabase/seeds/self-learn-{zh-tatoeba,en-b2}.json from the items that passed both checks.
 *   node scripts/self-learn-etl/tatoeba-build.mjs
 * An item stays only when the blind solver found exactly our answer and nothing else, and the reviewer found no error.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { items, showsVi } from "./tatoeba-lib.mjs";

const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const md5 = (t) => createHash("md5").update(t).digest("hex");
const mix = (slug, list) => { const out = [...list].sort((a, b) => (md5(slug + a) < md5(slug + b) ? -1 : 1)); return out; };
const scramble = (slug, list) => { const out = mix(slug, list); return out.join() === list.join() ? out.reverse() : out; };
const bare = (t) => String(t).normalize("NFKC").toLowerCase().replace(/[\p{P}\p{S}\s]/gu, "");

const { zh, en } = read(".cache/tatoeba/candidates.json");
const wordPinyin = new Map(zh.map((c) => [c.id, c.pinyin]));
const translator = new Map(en.map((c) => [c.id, `, bản dịch tham khảo #${c.vi_id} (${c.vi_user})`]));

const dropped = {};
const drop = (reason) => { dropped[reason] = (dropped[reason] ?? 0) + 1; return false; };
const passed = items().filter((it) => {
  const result = (pass) => { const f = `.cache/tatoeba/check/${pass}-${it.key}.json`; return existsSync(f) ? read(f) : null; };
  const [blind, review] = [result("blind"), result("review")];
  if (!blind || !review) return drop("not checked");
  if (review.problem) return drop("reviewer found an error");
  if (blind.bad) return drop("solver calls the sentence bad");
  const right = bare(it.kind === "gap" ? it.word : it.kind === "order" ? it.s : it.vi);
  const answers = new Set((blind.answers ?? []).map(bare));
  return (answers.size === 1 && answers.has(right)) || drop("another answer also fits");
});

const KINDS = {
  gap: { skill: "vocab", title: "Từ vựng · Chọn từ điền vào câu", description: "Chọn từ đúng nghĩa và đúng ngữ cảnh. Câu do người bản ngữ viết.", minutes: 10 },
  order: { skill: "writing", title: "Viết · Sắp xếp thành câu", description: "Sắp xếp các mảnh theo đúng trật tự câu. Câu do người bản ngữ viết.", minutes: 10 },
  meaning: { skill: "reading", title: "Đọc · Hiểu nghĩa câu", description: "Đọc câu và chọn nghĩa tiếng Việt chính xác nhất.", minutes: 10 },
};
const SOURCE = "Câu gốc: Tatoeba (CC BY 2.0 FR), tác giả ghi ở từng câu. ";
const BANKS = [
  { file: "self-learn-zh-tatoeba.json", language: "zh-CN", system: "HSK", levels: ["HSK1", "HSK2", "HSK3", "HSK4", "HSK5", "HSK6"], source: `${SOURCE}Xếp cấp: Complete HSK Vocabulary (MIT).`, known: read("supabase/seeds/self-learn-zh.json").knowledge_items },
  { file: "self-learn-en-b2.json", language: "en-US", system: "CEFR", levels: ["B2"], source: `${SOURCE}Xếp cấp: CEFR-J Wordlist 1.5 (Tono Lab, TUFS).`, known: [] },
];
/** The Learn tab lists at most 200 notes a language, counting the ones already there. */
const NOTES_PER_LEVEL = 24;

for (const bank of BANKS) {
  const seed = { version: 1, language: bank.language, level_system: bank.system, generated_at: "2026-12-28T00:00:00.000Z", knowledge_items: [], exercise_sets: [], questions: [] };
  // Words that already have a note in another file get no second one, and no link: seed-db.mjs links within one file.
  const notes = new Map(bank.known.filter((k) => k.kind === "vocab").map((k) => [k.title_target, null]));
  for (const level of bank.levels) {
    const base = { language: bank.language, level_system: bank.system, display_level: level, cefr_level: bank.system === "CEFR" ? level : null };
    const prefix = `${bank.language.slice(0, 2)}-${level.toLowerCase()}`;
    let added = 0;
    for (const [kind, set] of Object.entries(KINDS)) {
      const list = passed.filter((it) => it.level === level && it.kind === kind);
      if (list.length < 5) { if (list.length) console.warn(`${level} ${kind}: only ${list.length}, set left out`); continue; }
      const setSlug = `${prefix}-tatoeba-${kind}`;
      seed.exercise_sets.push({ slug: setSlug, ...base, skill: set.skill, mode: "practice", title_vi: set.title, description_vi: set.description, estimated_minutes: set.minutes, source_attribution: bank.source });
      list.forEach((it, order_index) => {
        const slug = `${setSlug}-${it.id}`;
        const reading = bank.system === "HSK" ? `\nPinyin: ${it.pinyin}` : "";
        if (kind === "gap" && !notes.has(it.word) && added < NOTES_PER_LEVEL) {
          const pinyin = wordPinyin.get(it.id);
          // A character with several readings: keep the note only when the dictionary reading is the one used here.
          if (bank.system === "CEFR" || bare(it.pinyin).includes(bare(pinyin))) {
            const noteSlug = `${prefix}-word-${md5(it.word).slice(0, 8)}`;
            notes.set(it.word, noteSlug);
            added++;
            const shown = pinyin ? `${it.word} (${pinyin})` : it.word;
            seed.knowledge_items.push({
              slug: noteSlug, ...base, kind: "vocab", topic: "Từ vựng", title_vi: `${shown} — ${it.meaning}`, title_target: it.word,
              summary_vi: `Từ vựng ${level}: ${shown}, nghĩa trong câu ví dụ: ${it.meaning}.`,
              body_vi: `${it.why}\n\nCâu ví dụ: Tatoeba #${it.id} (${it.user}), CC BY 2.0 FR.`,
              examples: [{ target: it.s, ...(pinyin && { pinyin: it.pinyin }), vi: it.vi }],
              search_keywords: [it.word, pinyin, pinyin?.normalize("NFD").replace(/[\u0300-\u036f]/g, ""), it.meaning, level.toLowerCase(), "tu vung"].filter(Boolean).join(" "),
              source_attribution: bank.source,
            });
          }
        }
        const row = {
          gap: { question_type: "mcq", prompt_vi: showsVi(level) ? `Chọn từ điền vào chỗ trống: “${it.vi}”` : "Chọn từ phù hợp nhất để hoàn thành câu.", prompt_target: it.s.replace(it.word, "___"), options: mix(slug, [it.word, ...(it.wrong ?? [])]) },
          order: { question_type: "sentence_ordering", prompt_vi: `Sắp xếp thành câu đúng: “${it.vi}”`, prompt_target: "", options: scramble(slug, it.chunks ?? []) },
          meaning: { question_type: "mcq", prompt_vi: "Câu này có nghĩa là gì?", prompt_target: it.s, options: mix(slug, [it.vi, ...(it.wrong ?? [])]) },
        }[kind];
        seed.questions.push({
          slug, exercise_set_slug: setSlug, knowledge_item_slug: (kind === "gap" && notes.get(it.word)) || null, ...base, order_index, ...row, passage: null, audio_url: null, points: 1,
          answer: {
            accepted_answers: kind === "gap" ? [it.word] : kind === "order" ? it.chunks : [it.vi],
            normalizer_profile: kind === "meaning" ? "exact" : bank.language,
            static_explanation_vi: `${it.why}\n\nCâu đầy đủ: ${it.s}${reading}\nNghĩa: ${it.vi}\nNguồn: Tatoeba #${it.id} (${it.user})${translator.get(it.id) ?? ""}, CC BY 2.0 FR.`,
            distractor_notes_vi: {},
          },
        });
      });
      console.log(`${level} ${kind}: ${list.length}`);
    }
  }
  if (!seed.questions.length) throw new Error(`${bank.file}: no question passed; nothing was written`);
  writeFileSync(`supabase/seeds/${bank.file}`, JSON.stringify(seed, null, 2) + "\n");
  console.log(`${bank.file}: ${seed.knowledge_items.length} notes, ${seed.exercise_sets.length} sets, ${seed.questions.length} questions`);
}
console.log("dropped:", dropped);
