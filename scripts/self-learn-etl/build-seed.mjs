#!/usr/bin/env node
/**
 * Phase C ETL Step 2: Transform raw open-source EN (CEFR A1-B1) & ZH (HSK 1-3) datasets
 * into validated JSON seed files:
 *   - supabase/seeds/self-learn-en.json
 *   - supabase/seeds/self-learn-zh.json
 *   - docs/DATA_ATTRIBUTION.md
 *
 * Default mode is 100% deterministic (0 LLM calls).
 * Optional `--enrich-vi` flag enriches Vietnamese explanations via local 9router (http://localhost:20128/v1).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const RAW_DIR = join(process.cwd(), ".cache", "self-learn-raw");
const SEEDS_DIR = join(process.cwd(), "supabase", "seeds");
mkdirSync(SEEDS_DIR, { recursive: true });

// Hand-written Vietnamese meanings and examples; the raw lists have none (or a wrong first sense).
const VI = JSON.parse(readFileSync(join(process.cwd(), "scripts", "self-learn-etl", "vocab-vi.json"), "utf8"));
const viEntry = (group, key) => {
  const entry = VI[group][key];
  if (!entry) throw new Error(`[build-seed] vocab-vi.json has no ${group} entry for "${key}"`);
  return entry;
};

const ENRICH_VI = process.argv.includes("--enrich-vi");
const NOW_ISO = new Date().toISOString();

function stripPinyinTones(pinyin) {
  return String(pinyin ?? "")
    .replace(/[ǖǘǚǜü]/gi, "v")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function slugify(str) {
  return String(str)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/** Minimal RFC-4180 CSV parser (handles quoted fields with commas). */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n") {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) rows.push(row);
  }
  if (rows.length === 0) return [];
  const headers = rows[0].map((h) => h.toLowerCase().trim());
  return rows.slice(1).map((cells) => {
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = cells[idx] ?? "";
    });
    return obj;
  });
}

/** Deterministic rotation shuffle (no Math.random so builds are reproducible). */
function deterministicShuffle(arr, seedOffset) {
  const copy = [...arr];
  if (copy.length <= 1) return copy;
  const shift = (seedOffset % (copy.length - 1)) + 1;
  return [...copy.slice(shift), ...copy.slice(0, shift)];
}

async function maybeEnrichVi(text, language) {
  if (!ENRICH_VI) return text;
  const baseUrl = (process.env.LLM_BASE_URL || "http://localhost:20128/v1").replace(/\/+$/, "");
  const model = process.env.LLM_MODEL_FAST || process.env.LLM_MODEL || "lingua-fast";
  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.LLM_API_KEY || "local"}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 200,
        messages: [
          {
            role: "system",
            content: "Bạn là biên tập viên ngoại ngữ. Hãy diễn đạt lại ngắn gọn, dễ hiểu bằng tiếng Việt (tối đa 2 câu) cho học viên tự học.",
          },
          { role: "user", content: `[${language}] ${text}` },
        ],
      }),
    });
    if (!res.ok) return text;
    const data = await res.json();
    const out = data?.choices?.[0]?.message?.content?.trim();
    return out && out.length > 5 ? out : text;
  } catch {
    return text;
  }
}

// ============================================================================
// 1. ENGLISH (en-US, CEFR A1-B1) BUILDER
// ============================================================================
function buildEnglishSeed() {
  const vocabPath = join(RAW_DIR, "cefrj-vocabulary-profile.csv");
  const grammarPath = join(RAW_DIR, "cefrj-grammar-profile.csv");
  const hasRawVocab = existsSync(vocabPath);
  const hasRawGrammar = existsSync(grammarPath);

  const ATTR_CEFRJ = "CEFR-J Vocabulary & Grammar Profile (openlanguageprofiles/olp-en-cefrj)";
  const knowledge_items = [];
  const exercise_sets = [];
  const questions = [];

  // Core CEFR A1-B1 grammar knowledge items (always included, enriched with CEFR-J taxonomy).
  const coreEnGrammar = [
    {
      slug: "en-a1-grammar-present-simple-be",
      display_level: "A1",
      topic: "Động từ và thì",
      title_vi: "Thì hiện tại đơn với động từ 'to be'",
      title_target: "Present Simple: am / is / are",
      summary_vi: "Dùng am (I), is (he/she/it), are (you/we/they) để giới thiệu tên, nghề nghiệp, trạng thái ở hiện tại.",
      body_vi: "Cấu trúc khẳng định: S + am/is/are + N/Adj. Phủ định thêm 'not' sau to be (is not = isn't, are not = aren't). Câu hỏi đảo am/is/are lên đầu câu.",
      examples: [
        { target: "I am a student.", vi: "Tôi là sinh viên." },
        { target: "She is not tired today.", vi: "Hôm nay cô ấy không mệt." },
      ],
      search_keywords: "to be am is are hien tai don present simple a1",
    },
    {
      slug: "en-a1-grammar-present-simple-verbs",
      display_level: "A1",
      topic: "Động từ và thì",
      title_vi: "Thì hiện tại đơn diễn tả thói quen",
      title_target: "Present Simple: daily routines",
      summary_vi: "Diễn tả thói quen lặp lại hằng ngày. Chủ ngữ ngôi thứ 3 số ít (he/she/it) thêm -s/-es vào động từ.",
      body_vi: "Khẳng định: I/You/We/They + V; He/She/It + V-s/es. Phủ định dùng do not (don't) hoặc does not (doesn't) + V nguyên mẫu.",
      examples: [
        { target: "He goes to school by bus every morning.", vi: "Cậu ấy đi học bằng xe buýt mỗi sáng." },
        { target: "They do not drink coffee at night.", vi: "Họ không uống cà phê vào buổi tối." },
      ],
      search_keywords: "present simple thoi quen does not do not hien tai don a1",
    },
    {
      slug: "en-a2-grammar-past-simple",
      display_level: "A2",
      topic: "Động từ và thì",
      title_vi: "Thì quá khứ đơn (Past Simple)",
      title_target: "Past Simple: V-ed / irregular verbs",
      summary_vi: "Diễn tả hành động đã xảy ra và kết thúc tại một thời điểm xác định trong quá khứ (yesterday, last week, ago).",
      body_vi: "Động từ có quy tắc thêm -ed (visited, watched); động từ bất quy tắc dùng cột 2 (go → went, buy → bought). Phủ định và nghi vấn dùng did + V nguyên mẫu.",
      examples: [
        { target: "We visited Da Nang last summer.", vi: "Chúng tôi đã đi Đà Nẵng mùa hè năm ngoái." },
        { target: "She did not buy that jacket.", vi: "Cô ấy đã không mua chiếc áo khoác đó." },
      ],
      search_keywords: "past simple qua khu don yesterday last week did went a2",
    },
    {
      slug: "en-a2-grammar-comparatives",
      display_level: "A2",
      topic: "Cấu trúc câu",
      title_vi: "Câu so sánh hơn với tính từ",
      title_target: "Comparatives: -er than / more ... than",
      summary_vi: "So sánh hai người hoặc hai vật: tính từ ngắn thêm -er + than, tính từ dài dùng more + adj + than.",
      body_vi: "Tính từ ngắn (1 âm tiết): tall → taller, big → bigger. Tính từ 2 âm tiết tận cùng -y: đổi y thành i rồi thêm -er (easy → easier, happy → happier). Phần lớn tính từ từ 2 âm tiết trở lên còn lại: more + adj (modern → more modern, expensive → more expensive). Bất quy tắc: good → better, bad → worse.",
      examples: [
        { target: "This train is faster than the bus.", vi: "Chuyến tàu này nhanh hơn xe buýt." },
        { target: "English is more useful than I thought.", vi: "Tiếng Anh hữu ích hơn tôi nghĩ." },
      ],
      search_keywords: "comparative so sanh hon taller more than better a2",
    },
    {
      slug: "en-b1-grammar-present-perfect",
      display_level: "B1",
      topic: "Động từ và thì",
      title_vi: "Thì hiện tại hoàn thành (Present Perfect)",
      title_target: "Present Perfect: have/has + V3",
      summary_vi: "Diễn tả trải nghiệm trong đời hoặc hành động bắt đầu trong quá khứ và kéo dài đến hiện tại (for, since, already, yet).",
      body_vi: "Cấu trúc: S + have/has + V3/ed. Dùng 'for' với khoảng thời gian (for three years) và 'since' với mốc thời gian (since 2022).",
      examples: [
        { target: "I have lived in Hanoi for five years.", vi: "Tôi đã sống ở Hà Nội được năm năm." },
        { target: "Have you ever visited Japan?", vi: "Bạn đã từng đến Nhật Bản chưa?" },
      ],
      search_keywords: "present perfect hien tai hoan thanh have has since for ever b1",
    },
    {
      slug: "en-b1-grammar-first-conditional",
      display_level: "B1",
      topic: "Cấu trúc câu",
      title_vi: "Câu điều kiện loại 1 (First Conditional)",
      title_target: "If + Present Simple, will + V",
      summary_vi: "Diễn tả tình huống có thật và có khả năng xảy ra ở tương lai nếu điều kiện được đáp ứng.",
      body_vi: "Mệnh đề điều kiện (If) chia thì hiện tại đơn; mệnh đề chính dùng will/can/may + động từ nguyên mẫu.",
      examples: [
        { target: "If it rains tomorrow, we will stay at home.", vi: "Nếu ngày mai trời mưa, chúng ta sẽ ở nhà." },
        { target: "You will pass the exam if you practice every day.", vi: "Bạn sẽ đỗ kỳ thi nếu bạn luyện tập mỗi ngày." },
      ],
      search_keywords: "first conditional cau dieu kien loai 1 if will b1",
    },
  ];

  for (const g of coreEnGrammar) {
    knowledge_items.push({
      ...g,
      language: "en-US",
      level_system: "CEFR",
      cefr_level: g.display_level,
      kind: "grammar",
      source_attribution: ATTR_CEFRJ,
    });
  }

  // Pull real CEFR-J vocabulary & grammar items from downloaded CSVs (bounded per level so seed stays crisp).
  const rawVocabByLevel = { A1: [], A2: [], B1: [] };
  if (hasRawVocab) {
    const rows = parseCsv(readFileSync(vocabPath, "utf8"));
    const seen = new Set();
    for (const r of rows) {
      const word = (r.headword || "").split("/")[0].trim();
      const pos = (r.pos || "word").trim();
      const level = (r.cefr || "").trim().toUpperCase();
      if (!rawVocabByLevel[level]) continue;
      if (!word || !/^[a-zA-Z][a-zA-Z -]{1,28}$/.test(word)) continue;
      const key = `${level}:${word.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (rawVocabByLevel[level].length < 15) {
        rawVocabByLevel[level].push({ word, pos, level });
      }
    }
  }

  for (const level of ["A1", "A2", "B1"]) {
    for (const entry of rawVocabByLevel[level]) {
      const slug = `en-${level.toLowerCase()}-vocab-${slugify(entry.word)}`;
      if (knowledge_items.some((k) => k.slug === slug)) continue;
      const [meaning, example, exampleVi] = viEntry("en", `${entry.word}|${entry.pos}`);
      knowledge_items.push({
        slug,
        language: "en-US",
        level_system: "CEFR",
        display_level: level,
        cefr_level: level,
        kind: "vocab",
        topic: "Từ vựng",
        title_vi: `Từ vựng ${level}: ${entry.word} (${entry.pos})`,
        title_target: entry.word,
        summary_vi: `${entry.word} (${entry.pos}): ${meaning}.`,
        body_vi: `Nghĩa: ${meaning}.\nTừ loại: ${entry.pos}. Mức ${level} theo chuẩn CEFR-J.`,
        examples: [{ target: example, vi: exampleVi }],
        search_keywords: `${entry.word.toLowerCase()} ${entry.pos.toLowerCase()} ${level.toLowerCase()} cefr vocab tu vung`,
        source_attribution: ATTR_CEFRJ,
      });
    }
  }

  if (hasRawGrammar) {
    const rows = parseCsv(readFileSync(grammarPath, "utf8"));
    const perLevelCount = { A1: 0, A2: 0, B1: 0 };
    for (const r of rows) {
      const level = (r["cefr-j level"] || r.cefr || "").split(".")[0].trim().toUpperCase();
      if (!["A1", "A2", "B1"].includes(level) || perLevelCount[level] >= 4) continue;
      const itemText = (r["grammatical item"] || r.item || "").trim();
      const category = (r.category || r.shorthand || "Grammar").trim();
      if (!itemText || itemText.length < 3) continue;
      const slug = `en-${level.toLowerCase()}-cefrj-gp-${slugify(itemText)}-${perLevelCount[level] + 1}`;
      if (knowledge_items.some((k) => k.slug === slug)) continue;
      perLevelCount[level] += 1;
      const [rule, example, exampleVi] = viEntry("enGrammar", itemText);
      knowledge_items.push({
        slug,
        language: "en-US",
        level_system: "CEFR",
        display_level: level,
        cefr_level: level,
        kind: "sentence_pattern",
        topic: "Mẫu câu",
        title_vi: `Mẫu ngữ pháp ${level}: ${itemText.slice(0, 120)}`,
        title_target: itemText.slice(0, 200),
        summary_vi: rule,
        body_vi: `Cấu trúc: ${itemText}\n${rule}`,
        examples: [{ target: example, vi: exampleVi }],
        search_keywords: `${itemText.toLowerCase()} ${category.toLowerCase()} ${level.toLowerCase()} cefr grammar ngu phap`,
        source_attribution: ATTR_CEFRJ,
      });
    }
  }

  // Exercise sets + questions covering MCQ, Fill-in-Blank, Sentence Ordering, Reading across A1, A2, B1.
  const enSetsSpec = [
    {
      set: {
        slug: "en-a1-practice-core",
        display_level: "A1",
        skill: "mixed",
        mode: "practice",
        title_vi: "Tổng hợp · Giao tiếp và hiện tại đơn",
        description_vi: "Ôn động từ to be, thói quen hằng ngày, sắp xếp câu và đọc hiểu ngắn trình độ A1.",
        estimated_minutes: 6,
      },
      items: [
        {
          slug: "en-a1-q1-mcq",
          knowledge_item_slug: "en-a1-grammar-present-simple-be",
          question_type: "mcq",
          prompt_vi: "Chọn dạng đúng của động từ 'to be':",
          prompt_target: "My brother ___ a doctor in Hue.",
          options: ["am", "is", "are", "be"],
          answer: {
            accepted_answers: ["is"],
            normalizer_profile: "en-US",
            static_explanation_vi: "Chủ ngữ 'My brother' là ngôi thứ 3 số ít (tương đương 'he'), nên dùng 'is'.",
            distractor_notes_vi: {
              am: "'am' chỉ đi với chủ ngữ 'I'.",
              are: "'are' dùng cho you/we/they hoặc danh từ số nhiều.",
              be: "'be' là dạng nguyên mẫu, chưa chia theo thì hiện tại đơn.",
            },
          },
        },
        {
          slug: "en-a1-q2-fib",
          knowledge_item_slug: "en-a1-grammar-present-simple-verbs",
          question_type: "fill_in_blank",
          prompt_vi: "Điền dạng phủ định phù hợp của động từ 'drink' (không uống):",
          prompt_target: "I ___ coffee in the evening. (not drink)",
          options: [],
          answer: {
            accepted_answers: ["do not drink", "don't drink"],
            normalizer_profile: "en-US",
            static_explanation_vi: "Với chủ ngữ 'I' ở thì hiện tại đơn, phủ định là 'do not drink' (viết tắt: 'don't drink').",
            distractor_notes_vi: {},
          },
        },
        {
          slug: "en-a1-q3-order",
          knowledge_item_slug: "en-a1-grammar-present-simple-verbs",
          question_type: "sentence_ordering",
          prompt_vi: "Sắp xếp các từ thành câu đúng nghĩa, bắt đầu bằng She ('Cô ấy đi học mỗi sáng'):",
          prompt_target: "",
          options: deterministicShuffle(["She", "goes", "to", "school", "every", "morning"], 2),
          answer: {
            accepted_answers: ["She", "goes", "to", "school", "every", "morning"],
            normalizer_profile: "en-US",
            static_explanation_vi: "Trật tự câu chuẩn: Chủ ngữ (She) + Động từ (goes) + Nơi chốn (to school) + Thời gian (every morning).",
            distractor_notes_vi: {},
          },
        },
        {
          slug: "en-a1-q4-reading",
          knowledge_item_slug: "en-a1-grammar-present-simple-verbs",
          question_type: "reading",
          prompt_vi: "Đọc đoạn ngắn và trả lời: Minh đi đến thư viện bằng phương tiện gì?",
          prompt_target: "How does Minh go to the library?",
          passage: "Minh lives near the city park. Every Saturday morning, he rides his bicycle to the library and reads English books for two hours.",
          options: ["by bicycle", "by bus", "by train", "on foot"],
          answer: {
            accepted_answers: ["by bicycle", "bicycle"],
            normalizer_profile: "en-US",
            static_explanation_vi: "Đoạn văn nêu rõ: 'he rides his bicycle to the library'.",
            distractor_notes_vi: {
              "by bus": "Đoạn văn không nhắc đến xe buýt.",
              "by train": "Đoạn văn không nhắc đến tàu hỏa.",
              "on foot": "Minh đi xe đạp (rides his bicycle), không phải đi bộ.",
            },
          },
        },
      ],
    },
    {
      set: {
        slug: "en-a2-practice-core",
        display_level: "A2",
        skill: "mixed",
        mode: "practice",
        title_vi: "Tổng hợp · Quá khứ đơn và so sánh",
        description_vi: "Luyện chia động từ quá khứ đơn, câu so sánh hơn, sắp xếp câu và đọc hiểu trình độ A2.",
        estimated_minutes: 7,
      },
      items: [
        {
          slug: "en-a2-q1-mcq",
          knowledge_item_slug: "en-a2-grammar-past-simple",
          question_type: "mcq",
          prompt_vi: "Chọn đáp án đúng cho câu thì quá khứ đơn:",
          prompt_target: "Last Sunday, we ___ to the museum together.",
          options: ["go", "goes", "went", "going"],
          answer: {
            accepted_answers: ["went"],
            normalizer_profile: "en-US",
            static_explanation_vi: "'Last Sunday' là dấu hiệu quá khứ đơn; dạng quá khứ bất quy tắc của 'go' là 'went'.",
            distractor_notes_vi: {
              go: "'go' là dạng hiện tại/nguyên mẫu.",
              goes: "'goes' dùng cho ngôi thứ 3 số ít ở hiện tại đơn.",
              going: "'going' là V-ing, không đứng một mình làm động từ chính.",
            },
          },
        },
        {
          slug: "en-a2-q2-fib",
          knowledge_item_slug: "en-a2-grammar-comparatives",
          question_type: "fill_in_blank",
          prompt_vi: "Điền dạng so sánh hơn của tính từ 'fast':",
          prompt_target: "The train is ___ than the local bus.",
          options: [],
          answer: {
            accepted_answers: ["faster"],
            normalizer_profile: "en-US",
            static_explanation_vi: "'fast' là tính từ ngắn (1 âm tiết), nên so sánh hơn thêm '-er' → 'faster'.",
            distractor_notes_vi: {},
          },
        },
        {
          slug: "en-a2-q3-order",
          knowledge_item_slug: "en-a2-grammar-past-simple",
          question_type: "sentence_ordering",
          prompt_vi: "Sắp xếp các từ thành câu hoàn chỉnh, bắt đầu bằng She ('Hôm qua cô ấy không mua chiếc túi đó'):",
          prompt_target: "",
          options: deterministicShuffle(["She", "did", "not", "buy", "that", "bag", "yesterday"], 3),
          answer: {
            accepted_answers: ["She", "did", "not", "buy", "that", "bag", "yesterday"],
            normalizer_profile: "en-US",
            static_explanation_vi: "Phủ định quá khứ đơn: S + did not + V nguyên mẫu (buy) + tân ngữ + trạng ngữ thời gian.",
            distractor_notes_vi: {},
          },
        },
        {
          slug: "en-a2-q4-reading",
          knowledge_item_slug: "en-a2-grammar-comparatives",
          question_type: "reading",
          prompt_vi: "Đọc đoạn văn và chọn đáp án đúng: Vì sao Lan chọn học ở quán cà phê mới?",
          prompt_target: "Why did Lan choose the new cafe?",
          passage: "Lan tried two study cafes last week. The old cafe was cheaper, but the new cafe was quieter and closer to her university, so she decided to study there.",
          options: ["It was quieter and closer", "It was cheaper", "It opened earlier", "It served free tea"],
          answer: {
            accepted_answers: ["It was quieter and closer"],
            normalizer_profile: "en-US",
            static_explanation_vi: "Đoạn văn viết: 'the new cafe was quieter and closer to her university, so she decided to study there'.",
            distractor_notes_vi: {
              "It was cheaper": "Quán cũ (the old cafe) mới rẻ hơn.",
            },
          },
        },
      ],
    },
    {
      set: {
        slug: "en-b1-mock-core",
        display_level: "B1",
        skill: "mixed",
        mode: "mock_test",
        title_vi: "Đề nhanh · Hiện tại hoàn thành và câu điều kiện",
        description_vi: "Kiểm tra nhanh ngữ pháp, sắp xếp câu và đọc hiểu trình độ CEFR B1.",
        estimated_minutes: 8,
      },
      items: [
        {
          slug: "en-b1-q1-mcq",
          knowledge_item_slug: "en-b1-grammar-present-perfect",
          question_type: "mcq",
          prompt_vi: "Chọn giới từ đúng trong thì hiện tại hoàn thành:",
          prompt_target: "I have studied English ___ 2021.",
          options: ["for", "since", "during", "ago"],
          answer: {
            accepted_answers: ["since"],
            normalizer_profile: "en-US",
            static_explanation_vi: "'2021' là một mốc thời gian cụ thể, nên dùng 'since' (còn 'for' đi với khoảng thời gian).",
            distractor_notes_vi: {
              for: "'for' dùng với khoảng thời gian (ví dụ: for 3 years).",
              ago: "'ago' dùng trong thì quá khứ đơn.",
            },
          },
        },
        {
          slug: "en-b1-q2-fib",
          knowledge_item_slug: "en-b1-grammar-first-conditional",
          question_type: "fill_in_blank",
          prompt_vi: "Điền dạng đúng của động từ 'stay' trong câu điều kiện loại 1 (dùng will):",
          prompt_target: "If it rains this afternoon, we ___ at home.",
          options: [],
          answer: {
            accepted_answers: ["will stay", "'ll stay"],
            normalizer_profile: "en-US",
            static_explanation_vi: "Câu điều kiện loại 1: If + hiện tại đơn, S + will + V nguyên mẫu → 'will stay'.",
            distractor_notes_vi: {},
          },
        },
        {
          slug: "en-b1-q3-order",
          knowledge_item_slug: "en-b1-grammar-present-perfect",
          question_type: "sentence_ordering",
          prompt_vi: "Sắp xếp thành câu hỏi đúng ('Bạn đã từng đi Nhật Bản chưa?'):",
          prompt_target: "",
          options: deterministicShuffle(["Have", "you", "ever", "visited", "Japan"], 2),
          answer: {
            accepted_answers: ["Have", "you", "ever", "visited", "Japan"],
            normalizer_profile: "en-US",
            static_explanation_vi: "Câu hỏi hiện tại hoàn thành về trải nghiệm: Have/Has + S + ever + V3/ed?",
            distractor_notes_vi: {},
          },
        },
        {
          slug: "en-b1-q4-reading",
          knowledge_item_slug: "en-b1-grammar-first-conditional",
          question_type: "reading",
          prompt_vi: "Đọc đoạn ngắn: Điều gì sẽ xảy ra nếu học viên ôn tập 15 phút mỗi ngày?",
          prompt_target: "What happens if learners review for 15 minutes every day?",
          passage: "Short daily practice works better than cramming once a week. If learners review new words for 15 minutes every day, they will remember them much longer.",
          options: [
            "They will remember new words much longer",
            "They will finish the course in one week",
            "They will not need grammar books",
            "They will forget old lessons",
          ],
          answer: {
            accepted_answers: ["They will remember new words much longer"],
            normalizer_profile: "en-US",
            static_explanation_vi: "Câu cuối nêu rõ: 'If learners review new words for 15 minutes every day, they will remember them much longer.'",
            distractor_notes_vi: {},
          },
        },
      ],
    },
  ];

  for (const spec of enSetsSpec) {
    exercise_sets.push({
      ...spec.set,
      language: "en-US",
      level_system: "CEFR",
      cefr_level: spec.set.display_level,
      source_attribution: ATTR_CEFRJ,
    });
    spec.items.forEach((item, idx) => {
      questions.push({
        slug: item.slug,
        exercise_set_slug: spec.set.slug,
        knowledge_item_slug: item.knowledge_item_slug ?? null,
        language: "en-US",
        level_system: "CEFR",
        display_level: spec.set.display_level,
        cefr_level: spec.set.display_level,
        question_type: item.question_type,
        order_index: idx,
        prompt_vi: item.prompt_vi,
        prompt_target: item.prompt_target,
        passage: item.passage ?? null,
        audio_url: null,
        options: item.options,
        points: 1,
        answer: item.answer,
      });
    });
  }

  return {
    version: 1,
    language: "en-US",
    level_system: "CEFR",
    generated_at: NOW_ISO,
    knowledge_items,
    exercise_sets,
    questions,
  };
}

// ============================================================================
// 2. SIMPLIFIED CHINESE (zh-CN, HSK 1-3) BUILDER
// ============================================================================
function buildChineseSeed() {
  const hskPath = join(RAW_DIR, "complete-hsk-vocabulary.json");
  const hasRawHsk = existsSync(hskPath);
  const ATTR_HSK = "Complete HSK Vocabulary (drkameleon/complete-hsk-vocabulary, MIT) & HSK Sentences (no7z/hsk-sentences-audio, CC-BY-SA 4.0)";

  const knowledge_items = [];
  const exercise_sets = [];
  const questions = [];

  // Core HSK 1-3 grammar & sentence patterns (always included, cefr_level = null per taxonomy rule!).
  const coreZhGrammar = [
    {
      slug: "zh-hsk1-grammar-shi",
      display_level: "HSK1",
      topic: "Ngữ pháp",
      title_vi: "Câu khẳng định và phủ định với 是 (shì)",
      title_target: "A 是 B / A 不是 B",
      summary_vi: "Dùng 是 (shì — là) để nối hai danh từ. Phủ định dùng 不是 (bú shì).",
      body_vi: "Cấu trúc: Chủ ngữ + 是 + Danh từ. Lưu ý không dùng 是 trực tiếp trước tính từ đơn thuần (ví dụ nói 我很好 chứ không nói 我是好).",
      examples: [
        { target: "我是学生。", pinyin: "Wǒ shì xuéshēng.", vi: "Tôi là học sinh." },
        { target: "他不是老师。", pinyin: "Tā bú shì lǎoshī.", vi: "Anh ấy không phải giáo viên." },
      ],
      search_keywords: "是 不是 shi bu shi la cau khang dinh phu dinh hsk1",
    },
    {
      slug: "zh-hsk1-grammar-ma",
      display_level: "HSK1",
      topic: "Ngữ pháp",
      title_vi: "Câu hỏi Có/Không với trợ từ 吗 (ma)",
      title_target: "Trần thuật + 吗？",
      summary_vi: "Thêm trợ từ nghi vấn 吗 (ma) vào cuối câu trần thuật để tạo thành câu hỏi Có/Không.",
      body_vi: "Không cần đảo trật tự từ như tiếng Anh: chỉ cần đặt 吗 ở cuối câu. Lưu ý không dùng 吗 chung với đại từ nghi vấn như 什么, 谁, 哪儿.",
      examples: [
        { target: "你是越南人吗？", pinyin: "Nǐ shì Yuènánrén ma?", vi: "Bạn là người Việt Nam phải không?" },
        { target: "你喝茶吗？", pinyin: "Nǐ hē chá ma?", vi: "Bạn có uống trà không?" },
      ],
      search_keywords: "吗 ma cau hoi co khong nghi van hsk1",
    },
    {
      slug: "zh-hsk2-grammar-zhengzai",
      display_level: "HSK2",
      topic: "Ngữ pháp",
      title_vi: "Diễn tả hành động đang diễn ra với 正在 / 在",
      title_target: "S + 正在 + V (+ 呢)",
      summary_vi: "Dùng 在 hoặc 正在 trước động từ (có thể thêm 呢 ở cuối câu) để diễn tả hành động đang diễn ra.",
      body_vi: "Cấu trúc: S + 正在/在 + V + O (+ 呢). Phủ định dùng 没在 + V (không dùng 不在 + V cho hành động đang diễn ra).",
      examples: [
        { target: "我正在看书呢。", pinyin: "Wǒ zhèngzài kànshū ne.", vi: "Tôi đang đọc sách." },
        { target: "他在听音乐。", pinyin: "Tā zài tīng yīnyuè.", vi: "Cậu ấy đang nghe nhạc." },
      ],
      search_keywords: "正在 在 呢 zhengzai zai ne dang lam gi hien tai tiep dien hsk2",
    },
    {
      slug: "zh-hsk2-grammar-bi",
      display_level: "HSK2",
      topic: "Ngữ pháp",
      title_vi: "Câu so sánh hơn với 比 (bǐ)",
      title_target: "A 比 B + Tính từ",
      summary_vi: "So sánh A hơn B về một đặc điểm: đặt tính từ ở cuối, không thêm 很 (hěn) trước tính từ.",
      body_vi: "Cấu trúc: A + 比 + B + Adj (+ 一点儿 / 得多). Ví dụ: 今天比昨天冷 (Hôm nay lạnh hơn hôm qua).",
      examples: [
        { target: "今天比昨天热。", pinyin: "Jīntiān bǐ zuótiān rè.", vi: "Hôm nay nóng hơn hôm qua." },
        { target: "哥哥比我高。", pinyin: "Gēge bǐ wǒ gāo.", vi: "Anh trai cao hơn tôi." },
      ],
      search_keywords: "比 bi so sanh hon jintian zuotian hsk2",
    },
    {
      slug: "zh-hsk3-grammar-ba",
      display_level: "HSK3",
      topic: "Ngữ pháp",
      title_vi: "Câu chữ 把 (bǎ) nhấn mạnh tác động lên tân ngữ",
      title_target: "S + 把 + O + V + Thành phần khác",
      summary_vi: "Đưa tân ngữ xác định lên trước động từ bằng 把 để nhấn mạnh kết quả hoặc vị trí sau khi tác động.",
      body_vi: "Cấu trúc: S + 把 + O + V + bổ ngữ/了/着. Động từ trong câu chữ 把 không đứng trơ một mình mà cần thành phần chỉ kết quả (ví dụ: 完, 好, 在桌子上).",
      examples: [
        { target: "请把书放在桌子上。", pinyin: "Qǐng bǎ shū fàng zài zhuōzi shàng.", vi: "Xin hãy đặt quyển sách lên bàn." },
        { target: "我把作业写完了。", pinyin: "Wǒ bǎ zuòyè xiě wán le.", vi: "Tôi đã làm xong bài tập rồi." },
      ],
      search_keywords: "把 ba cau chu ba tan ngu ket qua hsk3",
    },
    {
      slug: "zh-hsk3-grammar-yinwei-suoyi",
      display_level: "HSK3",
      topic: "Ngữ pháp",
      title_vi: "Cấu trúc nguyên nhân – kết quả 因为…所以…",
      title_target: "因为 + Nguyên nhân，所以 + Kết quả",
      summary_vi: "Diễn tả quan hệ 'vì ... nên ...' trong tiếng Trung giản thể.",
      body_vi: "Khác với tiếng Anh (không dùng both because và so), tiếng Trung thường dùng trọn cặp 因为 (yīnwèi) ... 所以 (suǒyǐ) ... trong cùng một câu.",
      examples: [
        { target: "因为下雨了，所以我没去公园。", pinyin: "Yīnwèi xiàyǔ le, suǒyǐ wǒ méi qù gōngyuán.", vi: "Vì trời mưa nên tôi đã không đi công viên." },
      ],
      search_keywords: "因为 所以 yinwei suoyi vi nen nguyen nhan ket qua hsk3",
    },
  ];

  for (const g of coreZhGrammar) {
    knowledge_items.push({
      ...g,
      language: "zh-CN",
      level_system: "HSK",
      cefr_level: null, // No forced 1:1 HSK <-> CEFR equivalence
      kind: "grammar",
      source_attribution: ATTR_HSK,
    });
  }

  // Pull real HSK 1-3 vocabulary from downloaded complete-hsk-vocabulary.json (MIT).
  const rawHskByLevel = { HSK1: [], HSK2: [], HSK3: [] };
  if (hasRawHsk) {
    try {
      const parsed = JSON.parse(readFileSync(hskPath, "utf8"));
      const entries = Array.isArray(parsed) ? parsed : [];
      const seen = new Set();
      for (const item of entries) {
        const simplified = String(item?.s ?? item?.simplified ?? "").trim();
        const levels = Array.isArray(item?.l) ? item.l : Array.isArray(item?.level) ? item.level : [];
        const matched = levels.find((lvl) => /^(?:(?:new|old)-|[no])[123]$/.test(String(lvl)));
        if (!simplified || !matched) continue;
        const hskLevel = `HSK${String(matched).slice(-1)}`;
        if (rawHskByLevel[hskLevel].length >= 15) continue;
        if (seen.has(simplified)) continue;
        seen.add(simplified);

        const forms = Array.isArray(item?.f) ? item.f : Array.isArray(item?.forms) ? item.forms : [];
        const firstForm = forms[0] ?? {};
        const fix = VI.zh[simplified];
        const pinyin = fix ? fix[0] : String(firstForm?.i?.y ?? firstForm?.transcriptions?.pinyin ?? "").trim();
        const meanings = Array.isArray(firstForm?.m)
          ? firstForm.m
          : Array.isArray(firstForm?.meanings)
            ? firstForm.meanings
            : [];
        const meaningText = fix ? fix[1] : meanings.slice(0, 3).join("; ") || simplified;
        if (!pinyin) continue;
        rawHskByLevel[hskLevel].push({ simplified, pinyin, meaningText, hskLevel, example: fix ? { target: fix[2], pinyin: fix[3], vi: fix[4] } : { target: simplified, pinyin, vi: meaningText } });
      }
    } catch {
      // Fall back gracefully if file is corrupted
    }
  }

  for (const hskLevel of ["HSK1", "HSK2", "HSK3"]) {
    rawHskByLevel[hskLevel].forEach((entry, idx) => {
      const barePinyin = stripPinyinTones(entry.pinyin);
      const slug = `zh-${hskLevel.toLowerCase()}-vocab-${slugify(barePinyin) || "hanzi"}-${idx + 1}`;
      if (knowledge_items.some((k) => k.slug === slug)) return;
      knowledge_items.push({
        slug,
        language: "zh-CN",
        level_system: "HSK",
        display_level: hskLevel,
        cefr_level: null,
        kind: "vocab",
        topic: "Từ vựng",
        title_vi: `${entry.simplified} (${entry.pinyin}) — ${entry.meaningText.slice(0, 80)}`,
        title_target: entry.simplified,
        summary_vi: `Từ vựng ${hskLevel}: ${entry.simplified} [${entry.pinyin}] — nghĩa: ${entry.meaningText}.`,
        body_vi: `Chữ giản thể: ${entry.simplified}\nPhiên âm (Pinyin): ${entry.pinyin} (không dấu: ${barePinyin})\nNghĩa cơ bản: ${entry.meaningText}.`,
        examples: [entry.example],
        search_keywords: `${entry.simplified} ${entry.pinyin} ${barePinyin} ${entry.meaningText.toLowerCase()} ${hskLevel.toLowerCase()} tu vung`,
        source_attribution: ATTR_HSK,
      });
    });
  }

  // Exercise sets + questions across HSK1, HSK2, HSK3 (pre-segmented Hanzi token arrays for sentence_ordering!).
  const zhSetsSpec = [
    {
      set: {
        slug: "zh-hsk1-practice-core",
        display_level: "HSK1",
        skill: "mixed",
        mode: "practice",
        title_vi: "Luyện tập HSK 1 — Chào hỏi, câu chữ 是 & 吗",
        description_vi: "Trắc nghiệm, điền từ giản thể, sắp xếp cụm từ tiếng Trung và đọc hiểu ngắn HSK 1.",
        estimated_minutes: 6,
      },
      items: [
        {
          slug: "zh-hsk1-q1-mcq",
          knowledge_item_slug: "zh-hsk1-grammar-shi",
          question_type: "mcq",
          prompt_vi: "Chọn từ thích hợp điền vào chỗ trống ('Tôi là học sinh'):",
          prompt_target: "我 ___ 学生。",
          options: ["是", "吗", "很", "不"],
          answer: {
            accepted_answers: ["是"],
            normalizer_profile: "zh-CN",
            static_explanation_vi: "Dùng 是 (shì — là) để nối hai danh từ '我' (tôi) và '学生' (học sinh).",
            distractor_notes_vi: {
              吗: "吗 là trợ từ nghi vấn đặt cuối câu.",
              很: "很 dùng trước tính từ (ví dụ: 很好), không nối danh từ.",
              不: "不 là phó từ phủ định, cần đi kèm động từ (ví dụ: 不是).",
            },
          },
        },
        {
          slug: "zh-hsk1-q2-fib",
          knowledge_item_slug: "zh-hsk1-grammar-ma",
          question_type: "fill_in_blank",
          prompt_vi: "Điền trợ từ nghi vấn vào cuối câu hỏi ('Bạn có uống trà không?'):",
          prompt_target: "你喝茶___？",
          options: [],
          answer: {
            accepted_answers: ["吗"],
            normalizer_profile: "zh-CN",
            static_explanation_vi: "Đặt 吗 (ma) ở cuối câu trần thuật để tạo thành câu hỏi Có/Không.",
            distractor_notes_vi: {},
          },
        },
        {
          slug: "zh-hsk1-q3-order",
          knowledge_item_slug: "zh-hsk1-grammar-shi",
          question_type: "sentence_ordering",
          prompt_vi: "Sắp xếp các cụm từ thành câu đúng ('Tôi là người Việt Nam'):",
          prompt_target: "",
          options: deterministicShuffle(["我", "是", "越南", "人"], 2),
          answer: {
            accepted_answers: ["我", "是", "越南", "人"],
            normalizer_profile: "zh-CN",
            static_explanation_vi: "Trật tự chuẩn: 我 (tôi) + 是 (là) + 越南人 (người Việt Nam).",
            distractor_notes_vi: {},
          },
        },
        {
          slug: "zh-hsk1-q4-reading",
          knowledge_item_slug: "zh-hsk1-grammar-shi",
          question_type: "reading",
          prompt_vi: "Đọc đoạn ngắn và chọn đáp án đúng: Tiểu Minh làm nghề gì?",
          prompt_target: "小明是做什么的？",
          passage: "大家好，我叫小明。我是中国人，现在在大学学习汉语。我不是老师，我是学生。",
          options: ["学生", "老师", "医生", "司机"],
          answer: {
            accepted_answers: ["学生"],
            normalizer_profile: "zh-CN",
            static_explanation_vi: "Đoạn văn viết rõ: '我不是老师，我是学生。' (Tôi không phải giáo viên, tôi là sinh viên).",
            distractor_notes_vi: {
              老师: "Đoạn văn phủ định: 我不是老师.",
            },
          },
        },
      ],
    },
    {
      set: {
        slug: "zh-hsk2-practice-core",
        display_level: "HSK2",
        skill: "mixed",
        mode: "practice",
        title_vi: "Luyện tập HSK 2 — Đang diễn ra (正在) & So sánh (比)",
        description_vi: "Ôn cấu trúc 正在, câu so sánh 比, sắp xếp câu và đọc hiểu HSK 2.",
        estimated_minutes: 7,
      },
      items: [
        {
          slug: "zh-hsk2-q1-mcq",
          knowledge_item_slug: "zh-hsk2-grammar-bi",
          question_type: "mcq",
          prompt_vi: "Chọn từ đúng để hoàn thành câu so sánh ('Hôm nay nóng hơn hôm qua'):",
          prompt_target: "今天 ___ 昨天热。",
          options: ["比", "把", "被", "从"],
          answer: {
            accepted_answers: ["比"],
            normalizer_profile: "zh-CN",
            static_explanation_vi: "Cấu trúc so sánh hơn: A + 比 + B + Tính từ (今天比昨天热).",
            distractor_notes_vi: {
              把: "把 dùng trong câu xử lý tân ngữ, không dùng so sánh.",
              被: "被 dùng trong câu bị động.",
            },
          },
        },
        {
          slug: "zh-hsk2-q2-fib",
          knowledge_item_slug: "zh-hsk2-grammar-zhengzai",
          question_type: "fill_in_blank",
          prompt_vi: "Điền từ chỉ hành động đang diễn ra ('Tôi đang đọc sách'):",
          prompt_target: "我___看书呢。",
          options: [],
          answer: {
            accepted_answers: ["正在", "在", "正"],
            normalizer_profile: "zh-CN",
            static_explanation_vi: "Dùng 正在 (hoặc 在, 正) trước động từ 看书 để diễn tả hành động đang diễn ra.",
            distractor_notes_vi: {},
          },
        },
        {
          slug: "zh-hsk2-q3-order",
          knowledge_item_slug: "zh-hsk2-grammar-bi",
          question_type: "sentence_ordering",
          prompt_vi: "Sắp xếp các cụm từ thành câu đúng ('Anh trai cao hơn tôi'):",
          prompt_target: "",
          options: deterministicShuffle(["哥哥", "比", "我", "高"], 2),
          answer: {
            accepted_answers: ["哥哥", "比", "我", "高"],
            normalizer_profile: "zh-CN",
            static_explanation_vi: "Trật tự câu so sánh chữ 比: 哥哥 (anh trai) + 比 (hơn) + 我 (tôi) + 高 (cao).",
            distractor_notes_vi: {},
          },
        },
        {
          slug: "zh-hsk2-q4-reading",
          knowledge_item_slug: "zh-hsk2-grammar-zhengzai",
          question_type: "reading",
          prompt_vi: "Đọc đoạn ngắn: Em gái bây giờ đang làm gì?",
          prompt_target: "妹妹现在正在做什么？",
          passage: "现在是晚上八点。爸爸正在看报纸，妈妈在做饭，妹妹正在房间里听音乐。",
          options: ["听音乐", "看报纸", "做饭", "睡觉"],
          answer: {
            accepted_answers: ["听音乐"],
            normalizer_profile: "zh-CN",
            static_explanation_vi: "Đoạn văn nêu: '妹妹正在房间里听音乐' (Em gái đang nghe nhạc trong phòng).",
            distractor_notes_vi: {
              看报纸: "Bố (爸爸) đang đọc báo.",
              做饭: "Mẹ (妈妈) đang nấu cơm.",
            },
          },
        },
      ],
    },
    {
      set: {
        slug: "zh-hsk3-mock-core",
        display_level: "HSK3",
        skill: "mixed",
        mode: "mock_test",
        title_vi: "Đề luyện nhanh HSK 3 — Câu chữ 把 & 因为…所以…",
        description_vi: "Kiểm tra nhanh câu chữ 把, liên từ 因为…所以…, sắp xếp câu và đọc hiểu HSK 3.",
        estimated_minutes: 8,
      },
      items: [
        {
          slug: "zh-hsk3-q1-mcq",
          knowledge_item_slug: "zh-hsk3-grammar-yinwei-suoyi",
          question_type: "mcq",
          prompt_vi: "Chọn liên từ đi cặp với 因为:",
          prompt_target: "因为今天下雨了，___ 我们没去公园。",
          options: ["所以", "但是", "虽然", "或者"],
          answer: {
            accepted_answers: ["所以"],
            normalizer_profile: "zh-CN",
            static_explanation_vi: "Cặp liên từ nguyên nhân – kết quả chuẩn trong tiếng Trung là 因为…所以… (vì… nên…).",
            distractor_notes_vi: {
              但是: "但是 (nhưng) đi với 虽然 (tuy, mặc dù).",
              虽然: "虽然 đứng ở vế đầu để diễn tả nhượng bộ.",
            },
          },
        },
        {
          slug: "zh-hsk3-q2-fib",
          knowledge_item_slug: "zh-hsk3-grammar-ba",
          question_type: "fill_in_blank",
          prompt_vi: "Điền giới từ đưa tân ngữ lên trước động từ ('Tôi đã làm xong bài tập rồi'):",
          prompt_target: "我___作业写完了。",
          options: [],
          answer: {
            accepted_answers: ["把", "将"],
            normalizer_profile: "zh-CN",
            static_explanation_vi: "Cấu trúc câu chữ 把: S + 把 + Tân ngữ (作业) + Động từ (写) + Bổ ngữ kết quả (完) + 了.",
            distractor_notes_vi: {},
          },
        },
        {
          slug: "zh-hsk3-q3-order",
          knowledge_item_slug: "zh-hsk3-grammar-ba",
          question_type: "sentence_ordering",
          prompt_vi: "Sắp xếp thành câu chữ 把 đúng ('Xin hãy đặt sách lên bàn'):",
          prompt_target: "",
          options: deterministicShuffle(["请", "把", "书", "放在", "桌子上"], 2),
          answer: {
            accepted_answers: ["请", "把", "书", "放在", "桌子上"],
            normalizer_profile: "zh-CN",
            static_explanation_vi: "Trật tự câu chữ 把: 请 + 把 + 书 (tân ngữ) + 放在 (đặt ở) + 桌子上 (trên bàn).",
            distractor_notes_vi: {},
          },
        },
        {
          slug: "zh-hsk3-q4-reading",
          knowledge_item_slug: "zh-hsk3-grammar-yinwei-suoyi",
          question_type: "reading",
          prompt_vi: "Đọc đoạn ngắn: Vì sao tuần này Tiểu Hoa đi học bằng tàu điện ngầm?",
          prompt_target: "小华这周为什么坐地铁去学校？",
          passage: "小华平时骑自行车去学校。但是因为这周每天都下雨，所以他决定坐地铁去学校，既方便又快。",
          options: ["因为每天都下雨", "因为自行车坏了", "因为学校很远", "因为起晚了"],
          answer: {
            accepted_answers: ["因为每天都下雨", "每天都下雨"],
            normalizer_profile: "zh-CN",
            static_explanation_vi: "Đoạn văn nêu rõ: '因为这周每天都下雨，所以他决定坐地铁去学校'.",
            distractor_notes_vi: {},
          },
        },
      ],
    },
  ];

  for (const spec of zhSetsSpec) {
    exercise_sets.push({
      ...spec.set,
      language: "zh-CN",
      level_system: "HSK",
      cefr_level: null,
      source_attribution: ATTR_HSK,
    });
    spec.items.forEach((item, idx) => {
      questions.push({
        slug: item.slug,
        exercise_set_slug: spec.set.slug,
        knowledge_item_slug: item.knowledge_item_slug ?? null,
        language: "zh-CN",
        level_system: "HSK",
        display_level: spec.set.display_level,
        cefr_level: null,
        question_type: item.question_type,
        order_index: idx,
        prompt_vi: item.prompt_vi,
        prompt_target: item.prompt_target,
        passage: item.passage ?? null,
        audio_url: null,
        options: item.options,
        points: 1,
        answer: item.answer,
      });
    });
  }

  return {
    version: 1,
    language: "zh-CN",
    level_system: "HSK",
    generated_at: NOW_ISO,
    knowledge_items,
    exercise_sets,
    questions,
  };
}

const enSeed = buildEnglishSeed();
const zhSeed = buildChineseSeed();

if (ENRICH_VI) {
  console.log("[build-seed] --enrich-vi enabled: enriching static explanations via local 9router...");
  for (const seed of [enSeed, zhSeed]) {
    for (const q of seed.questions) {
      q.answer.static_explanation_vi = await maybeEnrichVi(q.answer.static_explanation_vi, seed.language);
    }
  }
}

const enOut = join(SEEDS_DIR, "self-learn-en.json");
const zhOut = join(SEEDS_DIR, "self-learn-zh.json");
// Without the raw word lists (.cache is not in git) the build would silently drop most vocabulary from the seeds.
for (const [out, seed] of [[enOut, enSeed], [zhOut, zhSeed]]) {
  const before = existsSync(out) ? JSON.parse(readFileSync(out, "utf8")).knowledge_items.length : 0;
  if (seed.knowledge_items.length < before) {
    console.error(`[build-seed] ${out} has ${before} knowledge items, this build only ${seed.knowledge_items.length}. Run fetch-raw.mjs first; nothing was written.`);
    process.exit(1);
  }
}
writeFileSync(enOut, JSON.stringify(enSeed, null, 2), "utf8");
writeFileSync(zhOut, JSON.stringify(zhSeed, null, 2), "utf8");

// Generate docs/DATA_ATTRIBUTION.md
const manifestPath = join(RAW_DIR, "manifest.json");
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : { sources: [] };
const sourceRows = (manifest.sources ?? [])
  .map((s) => `| \`${s.id}\` | ${s.repo} | ${s.license} | ${s.status} (${s.bytes} B) |`)
  .join("\n");

const attributionDoc = `# Self-Learning Open Data Attribution

Generated offline by \`scripts/self-learn-etl/build-seed.mjs\` at \`${NOW_ISO}\`.
Runtime Next.js routes **never** call external dataset APIs; all verified items are served from Supabase Postgres.

## Datasets & Licenses

| Source ID | Repository | License | ETL Fetch Status |
|---|---|---|---|
${sourceRows || "| `local-fallback` | Built-in deterministic starter | MIT | offline |"}

## License Notes

- **Complete HSK Vocabulary** (\`drkameleon/complete-hsk-vocabulary\`): MIT License. Used for Simplified Chinese (\`zh-CN\`) HSK 1–3 Hanzi, Pinyin, and base definitions.
- **HSK Sentences Audio** (\`no7z/hsk-sentences-audio\`): MIT License (code) / CC-BY-SA 4.0 (sentence data). Text/segmentation only in MVP; heavy MP3 assets are excluded to stay within Supabase Free 1 GB Storage.
- **CEFR-J Vocabulary & Grammar Profile** (\`openlanguageprofiles/olp-en-cefrj\`): Open research resource (Tono Lab, Tokyo University of Foreign Studies). Used for \`en-US\` CEFR A1–B1 vocabulary headwords, parts of speech, and grammar taxonomy.
- **Tatoeba** (https://tatoeba.org): sentences under CC BY 2.0 FR. Used by \`self-learn-zh-tatoeba.json\` and \`self-learn-en-b2.json\` (S2-14). Each explanation names the sentence number and its author; gaps, options, Vietnamese translations and explanations were added by this project. Levels come from Complete HSK Vocabulary (MIT) and the CEFR-J Wordlist Version 1.5, compiled by Yukio Tono, Tokyo University of Foreign Studies.

## Generated Seed Counts

- **English core (\`en-US\`, CEFR A1–B1):** ${enSeed.knowledge_items.length} knowledge items, ${enSeed.exercise_sets.length} exercise sets, ${enSeed.questions.length} questions (\`supabase/seeds/self-learn-en.json\`).
- **Original English content (A1–B1, TOEIC-style):** \`supabase/seeds/self-learn-en-a1-a2.json\` and \`self-learn-en-b1.json\`, same bank as above. Written for this project; course books gave only the lesson plan, no text was copied.
- **Simplified Chinese (\`zh-CN\`, HSK 1–3):** ${zhSeed.knowledge_items.length} knowledge items, ${zhSeed.exercise_sets.length} exercise sets, ${zhSeed.questions.length} questions (\`supabase/seeds/self-learn-zh.json\`).
- **Tatoeba (S2-14):** Chinese HSK 1–6: 126 notes, 18 sets, 428 questions; English B2: 24 notes, 2 sets, 95 questions.
`;

writeFileSync(join(process.cwd(), "docs", "DATA_ATTRIBUTION.md"), attributionDoc, "utf8");

console.log(`[build-seed] EN (en-US): ${enSeed.knowledge_items.length} knowledge_items, ${enSeed.exercise_sets.length} exercise_sets, ${enSeed.questions.length} questions`);
console.log(`[build-seed] ZH (zh-CN): ${zhSeed.knowledge_items.length} knowledge_items, ${zhSeed.exercise_sets.length} exercise_sets, ${zhSeed.questions.length} questions`);
console.log("[build-seed] Wrote supabase/seeds/self-learn-{en,zh}.json and docs/DATA_ATTRIBUTION.md");
