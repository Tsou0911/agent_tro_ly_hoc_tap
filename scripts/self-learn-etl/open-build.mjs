#!/usr/bin/env node
/**
 * S2-16, S2-17 step 4: builds supabase/seeds/self-learn-{ja,ko,de,en,zh}-open.json from the items of .cache/open that passed both checks.
 *   node scripts/self-learn-etl/open-build.mjs
 * A word needs its question; a lesson needs a clean review and two questions the blind solver answered exactly.
 * Whatever fails stays in .cache with its reason, printed below, and never reaches the database.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { defect, items, mix, parts, relatedNotes, reviewed, scramble, showsVi, solved } from "./tatoeba-lib.mjs";

const FOLDER = ".cache/open";
const AI_NOTE = "Bản dịch và lời giải do AI soạn, đã qua hai lượt kiểm tra tự động, chưa có người bản ngữ soát.";
const TATOEBA = (it) => `Câu: ${it.src}, CC BY 2.0 FR.`;
const UNGRADED = "Chưa xếp cấp"; // as in src/lib/exercise/taxonomy.ts
const PHRASE = (it) => `${TATOEBA(it)} Cụm từ: Wiktionary (CC BY-SA 4.0).`;
const LANGUAGES = {
  ja: {
    language: "ja-JP", system: "JLPT", vocab: (it) => `${TATOEBA(it)} Cách đọc và cấp độ ước lượng: Wiktionary, Appendix:JLPT (CC BY-SA 4.0).`,
    lesson: () => "Mẫu câu, ví dụ và cấp độ (không chính thức): hanabira.org (CC BY 4.0), có chỉnh sửa và dịch.",
  },
  ko: {
    language: "ko-KR", system: "TOPIK", vocab: (it) => `Từ, nghĩa (có chỉnh sửa) và câu: ${it.src}, Viện Quốc ngữ Hàn Quốc (CC BY-SA 2.0 KR).${it.level === UNGRADED ? "" : " Cấp độ ước lượng theo bậc của từ điển."}`,
    lesson: (it) => `Mẫu và ví dụ: ${it.src}, Viện Quốc ngữ Hàn Quốc (CC BY-SA 2.0 KR), có dịch và soạn thêm.${it.level === UNGRADED ? "" : " Cấp độ ước lượng."}`,
  },
  de: {
    language: "de-DE", system: "CEFR", vocab: (it) => `${TATOEBA(it)} Giống, số nhiều, phiên âm: Wiktionary (CC BY-SA 4.0). Cấp độ ước lượng từ kho bài viết MERLIN (CC BY-SA 4.0).`,
    lesson: (it) => `${it.src}, COERLL, Đại học Texas tại Austin (CC BY 4.0), có chỉnh sửa và dịch.`,
  },
  en: {
    language: "en-US", system: "CEFR", vocab: (it) => (it.define
      ? "Định nghĩa: Google Machine Learning Glossary (CC BY 4.0), rút gọn. Cấp độ ước lượng theo CEFR-J và Octanove."
      : `${TATOEBA(it)} Danh sách từ: ${it.list}, Browne và cộng sự (CC BY-SA 4.0). Cấp độ: CEFR-J 1.5, Octanove C1/C2 (CC BY-SA 4.0).`),
  },
  zh: { language: "zh-CN", system: "HSK" }, // idioms and collocations only; its words are built by tatoeba-build.mjs
};
const MIN_DECK = 4;
/** Read by hand: the sentence uses an everyday sense, so the word teaches nothing about its deck's topic (bubble bath, a garden hedge). */
const OFF_TOPIC = {
  "Kinh doanh và tài chính": ["impact", "publish", "download", "ambition", "uncertain", "unfair", "sometime", "calculation", "outstanding", "bubble", "acceptance", "hedge", "risky"],
  "Học thuật": ["fluid"],
};
/** Web pages leave a space before the punctuation, and Grimm Grammar leaves some sentences without a full stop. */
const tidy = (s, vi = "") => { const t = s.trim().replace(/\s+(?=[,!?;:！？。，]|\.(?!\.))/g, ""); return /\p{Script=Latin}$/u.test(t) && /[.!?]$/.test(vi) ? `${t}.` : t; };
const hiragana = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
/** One style of Japanese reading: no spaces, and a word written in katakana stays katakana. */
const kanaOf = (s, reading) => (s.match(/[ァ-ヶー]{2,}/g) ?? []).reduce((out, word) => (out.includes(word) || out.split(hiragana(word)).length !== 2 ? out : out.replace(hiragana(word), word)), reading.replace(/\s+/g, ""));
const slugOf = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const report = {};
const count = (code, kind, what) => { const row = ((report[code] ??= {})[kind] ??= {}); row[what] = (row[what] ?? 0) + 1; };
const codeOf = (it) => it.lang.slice(0, 2);
const written = readdirSync(`${FOLDER}/write`).flatMap((f) => JSON.parse(readFileSync(`${FOLDER}/write/${f}`, "utf8")));
for (const it of written) { const reason = defect(it); if (reason) count(codeOf(it), it.kind, reason); }

const related = relatedNotes(FOLDER);
const titles = new Set();
const passed = items(FOLDER).flatMap((it) => {
  const questions = parts(it).filter((q) => !solved(FOLDER, q));
  const reason = reviewed(FOLDER, it) ?? (it.kind === "lesson" ? (questions.length < 2 ? "fewer than 2 solved questions" : null) : solved(FOLDER, it));
  if (reason ?? OFF_TOPIC[it.group]?.includes(it.word)) { count(codeOf(it), it.kind, reason ?? "sense outside the topic"); return []; }
  if (it.kind === "related") { count(codeOf(it), it.kind, "kept"); return []; }
  const title = [it.lang, it.kind, it.group ?? "", it.kind === "gap" ? it.title : it.id].join("\n"); // a later run may pick a word again with another sentence
  if (titles.has(title)) { count(codeOf(it), it.kind, "word already there"); return []; }
  titles.add(title);
  return [{ ...it, questions }];
});

for (const [code, bank] of Object.entries(LANGUAGES)) {
  const seed = { version: 1, language: bank.language, level_system: bank.system, generated_at: "2026-12-29T00:00:00.000Z", knowledge_items: [], exercise_sets: [], questions: [] };
  const decks = new Map();
  for (const it of passed.filter((p) => p.lang === bank.language)) {
    const key = [it.kind, it.level, it.group ?? "", it.topic].join("\n");
    decks.set(key, [...(decks.get(key) ?? []), it]);
  }
  for (const list of decks.values()) {
    const { kind, level, group = "", topic } = list[0];
    if (kind === "gap" && list.length < MIN_DECK) { list.forEach(() => count(code, kind, "deck too small")); continue; }
    const base = { language: bank.language, level_system: bank.system, display_level: level, cefr_level: bank.system === "CEFR" && level !== UNGRADED ? level : null };
    const lesson = kind === "lesson";
    const setSlug = `${code}-open-${slugOf(level)}-${lesson ? "grammar" : `vocab-${slugOf(`${group} ${topic}`)}`}`;
    seed.exercise_sets.push({
      slug: setSlug, ...base, skill: lesson ? "grammar" : "vocab", mode: "practice", title_vi: [group, topic, level].filter(Boolean).join(" · "),
      description_vi: `${lesson ? "Luyện từng chủ điểm ngữ pháp." : "Chọn từ đúng nghĩa và đúng ngữ cảnh."} ${level === UNGRADED ? "Nguồn mở không xếp cấp cho phần này." : "Cấp độ là ước lượng."}`, estimated_minutes: 10,
      source_attribution: "Nguồn mở, ghi ở từng mục. Dịch và lời giải: AI soạn, đã kiểm tra tự động.",
    });
    let order_index = 0;
    for (const it of list) {
      count(code, kind, "kept");
      const slug = `${setSlug}-${it.id.replace(/_/g, "-")}`;
      const source = lesson ? bank.lesson(it) : it.phrase && code !== "ko" ? PHRASE(it) : bank.vocab(it);
      const reading = (e) => (!e.pinyin ? {} : code === "ja" ? { reading: kanaOf(e.s, e.pinyin) } : code === "zh" ? { pinyin: e.pinyin } : {});
      const note = lesson ? {
        title_vi: it.title_vi, title_target: it.pattern.length > 240 ? "" : it.pattern, summary_vi: it.summary, body_vi: `${it.body}\n\nNguồn: ${source} ${AI_NOTE}`,
        examples: it.examples.map((e) => ({ target: tidy(e.s, e.vi), ...reading(e), vi: e.vi })), search_keywords: `ngu phap ${level.toLowerCase()} ${it.pattern}`,
      } : {
        title_vi: `${it.title}${it.reading ? ` (${it.reading})` : ""} — ${it.meaning}`, title_target: it.title,
        summary_vi: [`Từ loại: ${it.pos}.`, it.reading && `Cách đọc: ${it.reading}.`, it.pron && `Phát âm: ${/^[[/]/.test(it.pron) ? it.pron : `[${it.pron}]`}.`, `Nghĩa: ${it.meaning}.`].filter(Boolean).join(" "),
        body_vi: `${it.why}${related.get(slug) ?? ""}\n\nNguồn: ${source} ${AI_NOTE}`, examples: [{ target: tidy(it.s), ...reading(it), vi: it.vi }],
        search_keywords: [it.title, it.word, it.reading, it.meaning, group, level].filter(Boolean).join(" ").toLowerCase(),
      };
      seed.knowledge_items.push({ slug, ...base, kind: lesson ? "grammar" : "vocab", collection: group, topic, ...note, source_attribution: source });
      for (const q of lesson ? it.questions : [it]) {
        const right = q.kind === "choose" ? q.right : q.word;
        const qSlug = lesson ? `${slug}-q${q.id.split("#")[1]}` : `${slug}-gap`;
        const row = {
          gap: { question_type: "mcq", prompt_vi: lesson || showsVi(level) ? `Chọn phần điền vào chỗ trống: “${q.vi}”` : "Chọn từ phù hợp nhất để hoàn thành câu.", prompt_target: tidy(q.s.replace(q.word, "___")) },
          choose: { question_type: "mcq", prompt_vi: `Câu nào đúng ngữ pháp? “${q.vi}”`, prompt_target: "" },
          order: { question_type: "sentence_ordering", prompt_vi: `Sắp xếp thành câu đúng: “${q.vi}”`, prompt_target: "" },
        }[q.kind];
        const kana = q.pinyin && code === "ja" ? `\nCách đọc: ${kanaOf(q.kind === "choose" ? q.right : q.s, q.pinyin)}` : q.pinyin && code === "zh" ? `\nPinyin: ${q.pinyin}` : "";
        seed.questions.push({
          slug: qSlug, exercise_set_slug: setSlug, knowledge_item_slug: slug, ...base, order_index: order_index++, ...row, passage: null, audio_url: null, points: 1,
          options: q.kind === "order" ? scramble(qSlug, q.chunks) : mix(qSlug, [right, ...q.wrong]),
          answer: {
            accepted_answers: q.kind === "order" ? q.chunks : [right], normalizer_profile: "exact", distractor_notes_vi: {},
            static_explanation_vi: `${q.why}\n\nCâu đầy đủ: ${q.kind === "choose" ? q.right : tidy(q.s)}${kana}\nNghĩa: ${q.vi}\nNguồn: ${lesson ? "câu do AI soạn cho bài này." : source}`,
          },
        });
      }
    }
  }
  if (!seed.questions.length) throw new Error(`${code}: nothing passed; no file was written`);
  writeFileSync(`supabase/seeds/self-learn-${code}-open.json`, JSON.stringify(seed, null, 2) + "\n");
  console.log(`${code}: ${seed.knowledge_items.filter((k) => k.kind === "vocab").length} words, ${seed.knowledge_items.filter((k) => k.kind === "grammar").length} lessons, ${seed.exercise_sets.length} sets, ${seed.questions.length} questions`);
}
console.log(JSON.stringify(report, null, 1));
