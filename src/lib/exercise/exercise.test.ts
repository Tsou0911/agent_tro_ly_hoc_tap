import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { gradeExerciseAttempt, gradeQuestion, type PrivateAnswerItem } from "./grader";
import { normalizeAnswer, normalizeEnUs, normalizeZhCn, stripPinyinTones } from "./normalizer";
import { selfLearnSeedFileSchema } from "./schemas";
import { byLevel, defaultCefrLevel, isValidDisplayLevel, levelSystemFor, SELF_LEARN_LEVELS, UNGRADED } from "./taxonomy";

describe("exercise taxonomy", () => {
  it("maps language to native level system without forcing HSK <-> CEFR equivalence", () => {
    expect(levelSystemFor("en-US")).toBe("CEFR");
    expect(levelSystemFor("zh-CN")).toBe("HSK");
    expect(defaultCefrLevel("CEFR", "B1")).toBe("B1");
    expect(defaultCefrLevel("HSK", "HSK1")).toBeNull();
    expect(defaultCefrLevel("HSK", "HSK3")).toBeNull();
    expect(isValidDisplayLevel("CEFR", "A2")).toBe(true);
    expect(isValidDisplayLevel("CEFR", "HSK1")).toBe(false);
    expect(isValidDisplayLevel("HSK", "HSK2")).toBe(true);
    expect([levelSystemFor("ja-JP"), levelSystemFor("ko-KR"), levelSystemFor("de-DE")]).toEqual(["JLPT", "TOPIK", "CEFR"]);
    expect([defaultCefrLevel("JLPT", "N5"), defaultCefrLevel("TOPIK", "TOPIK I")]).toEqual([null, null]);
    expect(["N1", UNGRADED, "N5", "N3"].sort(byLevel)).toEqual(["N5", "N3", "N1", UNGRADED]);
    expect([isValidDisplayLevel("CEFR", UNGRADED), defaultCefrLevel("CEFR", UNGRADED)]).toEqual([true, null]);
  });
});

describe("exercise normalizers (en-US & zh-CN)", () => {
  it("normalizes en-US case, whitespace, punctuation and safe contractions", () => {
    expect(normalizeEnUs("  I'm   NOT  tired!! ")).toBe("i am not tired");
    expect(normalizeEnUs("Don’t drink coffee.")).toBe("do not drink coffee");
    expect(normalizeEnUs("We can't go, won't stay.")).toBe("we cannot go will not stay");
    expect(normalizeAnswer("She'll stay", "en-US")).toBe("she will stay");
    for (const mark of ["'", "’", "´", "ʼ", "′", "`"]) expect(normalizeEnUs(`I don${mark}t know`)).toBe("i do not know");
    expect(normalizeEnUs("He's busy.")).toBe(normalizeEnUs("He is busy"));
    expect(normalizeEnUs("It's been two years")).toBe("it has been two years");
    expect(normalizeEnUs("You mustn't go; I can not go")).toBe("you must not go i cannot go");
    expect(normalizeEnUs("'faster'")).toBe("faster");
    expect(normalizeEnUs("Tom's bike")).toBe("tom's bike"); // possessive: not expanded
  });

  it("normalizes zh-CN stray Hanzi spaces and full-width/half-width punctuation", () => {
    expect(normalizeZhCn("我 很 好！")).toBe("我很好");
    expect(normalizeZhCn("你 喝 茶 吗 ？")).toBe("你喝茶吗");
    expect(normalizeZhCn("「正在」")).toBe("正在");
    expect(normalizeZhCn("今天比昨天热。")).toBe("今天比昨天热");
    expect(normalizeAnswer("  我 很 好 ", "zh-CN")).toBe("我很好");
    expect(stripPinyinTones("Nǐ hǎo, lǚxíng")).toBe("ni hao, lvxing");
  });
});

describe("deterministic grader", () => {
  it("grades mcq, fill_in_blank, reading and listening deterministically", () => {
    expect(
      gradeQuestion({
        questionType: "mcq",
        submittedAnswer: "is",
        acceptedAnswers: ["is"],
        normalizerProfile: "en-US",
      }),
    ).toMatchObject({ status: "correct", scoreRatio: 1 });

    expect(
      gradeQuestion({
        questionType: "fill_in_blank",
        submittedAnswer: "don't drink",
        acceptedAnswers: ["do not drink"],
        normalizerProfile: "en-US",
      }),
    ).toMatchObject({ status: "correct", scoreRatio: 1 });

    expect(
      gradeQuestion({
        questionType: "reading",
        submittedAnswer: "学 生。",
        acceptedAnswers: ["学生"],
        normalizerProfile: "zh-CN",
      }),
    ).toMatchObject({ status: "correct", scoreRatio: 1 });

    expect(
      gradeQuestion({
        questionType: "listening",
        submittedAnswer: "wrong",
        acceptedAnswers: ["by bicycle"],
        normalizerProfile: "en-US",
      }),
    ).toMatchObject({ status: "incorrect", scoreRatio: 0 });
  });

  it("records an open task as done, too short or blank by the length of the model answer (S2-13)", () => {
    const grade = (submittedAnswer: string) =>
      gradeQuestion({ questionType: "open_response", submittedAnswer, acceptedAnswers: ["I usually get up at six o'clock."], normalizerProfile: "en-US" }).status;
    expect(grade("I get up at 7.")).toBe("correct");
    expect(grade("At six.")).toBe("partially_correct");
    expect(grade("  ")).toBe("incorrect");
  });

  it("grades sentence_ordering strictly by explicit token arrays (never whitespace-splitting Chinese)", () => {
    const exactZh = gradeQuestion({
      questionType: "sentence_ordering",
      submittedAnswer: ["请", "把", "书", "放在", "桌子上"],
      acceptedAnswers: ["请", "把", "书", "放在", "桌子上"],
      normalizerProfile: "zh-CN",
    });
    expect(exactZh).toMatchObject({ status: "correct", scoreRatio: 1 });

    // 3 of 5 tokens in correct position with same multiset → partially_correct (0.6)
    const partialZh = gradeQuestion({
      questionType: "sentence_ordering",
      submittedAnswer: ["请", "把", "放在", "书", "桌子上"],
      acceptedAnswers: ["请", "把", "书", "放在", "桌子上"],
      normalizerProfile: "zh-CN",
    });
    expect(partialZh).toMatchObject({ status: "partially_correct", scoreRatio: 0.6 });

    // A raw concatenated string (not an array) must NOT be whitespace-split into tokens
    const rawStringZh = gradeQuestion({
      questionType: "sentence_ordering",
      submittedAnswer: "请把书放在桌子上",
      acceptedAnswers: ["请", "把", "书", "放在", "桌子上"],
      normalizerProfile: "zh-CN",
    });
    expect(rawStringZh).toMatchObject({ status: "incorrect", scoreRatio: 0 });
  });

  it("aggregates attempt score and attaches distractor notes post-submission", () => {
    const questions = [
      { id: "q1", question_type: "mcq" as const, points: 1, version: 1 },
      { id: "q2", question_type: "sentence_ordering" as const, points: 1, version: 2 },
    ];
    const answers = new Map<string, PrivateAnswerItem>([
      [
        "q1",
        {
          question_id: "q1",
          accepted_answers: ["is"],
          normalizer_profile: "en-US",
          static_explanation_vi: "Dùng is cho ngôi thứ 3 số ít.",
          distractor_notes_vi: { are: "'are' dùng cho số nhiều." },
        },
      ],
      [
        "q2",
        {
          question_id: "q2",
          accepted_answers: ["我", "是", "越南", "人"],
          normalizer_profile: "zh-CN",
          static_explanation_vi: "Trật tự chuẩn.",
          distractor_notes_vi: {},
        },
      ],
    ]);
    const submitted = new Map<string, string | string[]>([
      ["q1", "are"],
      ["q2", ["我", "是", "越南", "人"]],
    ]);

    const summary = gradeExerciseAttempt(questions, answers, submitted);
    expect(summary.score).toBe(50);
    expect(summary.correctCount).toBe(1);
    expect(summary.totalCount).toBe(2);
    expect(summary.results[0]).toMatchObject({
      grade_status: "incorrect",
      distractor_note_vi: "'are' dùng cho số nhiều.",
    });
    expect(summary.results[1]).toMatchObject({
      grade_status: "correct",
      question_version: 2,
    });
  });
});

const VI_LETTER = /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i;
const SCRIPT: Record<string, RegExp> = { "ja-JP": /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u, "ko-KR": /\p{Script=Hangul}/u, "zh-CN": /\p{Script=Han}/u, "de-DE": /[a-zäöüß]/i, "en-US": /[a-z]/i };

describe("generated open-source ETL seed files", () => {
  it("gives every level of the taxonomy and every vocabulary deck something to learn (S2-15)", () => {
    const dir = join(process.cwd(), "supabase", "seeds");
    const levels: Record<string, Set<string>> = {};
    const collections: Record<string, Set<string>> = {};
    for (const file of readdirSync(dir).filter((name) => name.startsWith("self-learn-") && name.endsWith(".json"))) {
      const seed = JSON.parse(readFileSync(join(dir, file), "utf8"));
      for (const item of seed.knowledge_items) {
        (levels[seed.language] ??= new Set()).add(item.display_level);
        if (item.collection) (collections[seed.language] ??= new Set()).add(item.collection);
        if (item.kind === "vocab") expect(item.title_target, item.slug).not.toBe("");
        else expect(item.collection ?? "", item.slug).toBe("");
      }
    }
    for (const [language, found] of Object.entries(levels)) expect([...found].sort(byLevel), language).toEqual([...SELF_LEARN_LEVELS[language as "en-US"], UNGRADED]);
    expect([...collections["en-US"]].sort()).toEqual(["AI và học máy", "Chuyên ngành", "Giao tiếp hằng ngày", "Học thuật", "IELTS", "Kinh doanh và tài chính", "Kết hợp từ", "TOEIC", "Thành ngữ"].sort());
    expect([...collections["zh-CN"]].sort()).toEqual(["Chuyên ngành", "Kết hợp từ", "Thành ngữ"].sort());
    for (const language of ["ko-KR", "de-DE"]) expect([...collections[language]].sort()).toEqual(["Kết hợp từ", "Thành ngữ"].sort());
    expect([...collections["ja-JP"]]).toEqual(["Thành ngữ"]);
  });

  for (const [file, expectedLang, expectedSystem] of [
    ["self-learn-en.json", "en-US", "CEFR"],
    ["self-learn-zh.json", "zh-CN", "HSK"],
    ["self-learn-zh-tatoeba.json", "zh-CN", "HSK"],
    ["self-learn-en-b2.json", "en-US", "CEFR"],
    ["self-learn-zh-collections.json", "zh-CN", "HSK"],
    ["self-learn-en-open.json", "en-US", "CEFR"],
    ["self-learn-ja-open.json", "ja-JP", "JLPT"],
    ["self-learn-ko-open.json", "ko-KR", "TOPIK"],
    ["self-learn-de-open.json", "de-DE", "CEFR"],
    ["self-learn-zh-open.json", "zh-CN", "HSK"],
  ] as const) {
    it(`validates supabase/seeds/${file} against selfLearnSeedFileSchema and referential integrity`, () => {
      const raw = JSON.parse(readFileSync(join(process.cwd(), "supabase", "seeds", file), "utf8"));
      const parsed = selfLearnSeedFileSchema.parse(raw);
      expect(parsed.language).toBe(expectedLang);
      expect(parsed.level_system).toBe(expectedSystem);

      const kbSlugs = new Set(parsed.knowledge_items.map((k) => k.slug));
      const setSlugs = new Set(parsed.exercise_sets.map((s) => s.slug));
      expect(kbSlugs.size).toBe(parsed.knowledge_items.length);
      expect(setSlugs.size).toBe(parsed.exercise_sets.length);

      for (const item of parsed.knowledge_items) {
        if (expectedSystem !== "CEFR" || item.display_level === UNGRADED) expect(item.cefr_level).toBeNull();
        else expect(item.cefr_level).toBe(item.display_level);
      }

      for (const q of parsed.questions) {
        expect(setSlugs.has(q.exercise_set_slug), q.slug).toBe(true);
        if (q.knowledge_item_slug) {
          expect(kbSlugs.has(q.knowledge_item_slug), q.slug).toBe(true);
        }
        if (q.question_type === "sentence_ordering") {
          expect(q.answer.accepted_answers.length, q.slug).toBeGreaterThanOrEqual(2);
          expect([...q.options].sort(), q.slug).toEqual([...q.answer.accepted_answers].sort());
          expect(q.options, q.slug).not.toEqual(q.answer.accepted_answers);
        }
        if (q.question_type === "mcq") {
          expect(new Set(q.options).size, q.slug).toBe(q.options.length);
          expect(q.options.filter((o) => q.answer.accepted_answers.includes(o)).length, q.slug).toBe(1);
        }
      }
    });
  }

  it.each(["en", "ja", "ko", "de", "zh"])("self-learn-%s-open.json: every item is complete, sourced, in its language and there once (S2-16)", (code) => {
    const seed = selfLearnSeedFileSchema.parse(JSON.parse(readFileSync(join(process.cwd(), "supabase", "seeds", `self-learn-${code}-open.json`), "utf8")));
    const asked = new Set(seed.questions.map((q) => q.knowledge_item_slug));
    const titles = seed.knowledge_items.map((item) => `${item.kind} ${item.collection} ${item.title_target}`);
    expect(new Set(titles).size).toBe(titles.length);
    for (const item of seed.knowledge_items) {
      expect(asked.has(item.slug), item.slug).toBe(true);
      expect(item.source_attribution, item.slug).toMatch(/CC BY/);
      expect(item.body_vi, item.slug).toContain(`Nguồn: ${item.source_attribution}`);
      expect(item.body_vi.split("Nguồn:")[0], item.slug).toMatch(VI_LETTER);
      expect(item.title_target, item.slug).toMatch(SCRIPT[item.language]);
      expect(item.examples.length, item.slug).toBeGreaterThanOrEqual(item.kind === "vocab" ? 1 : 2);
      if (item.kind === "vocab") expect(item.summary_vi, item.slug).toMatch(/^Từ loại: .+ Nghĩa: .+/);
      if (code === "zh") expect(item.title_vi, item.slug).toMatch(/ \([a-zāáǎàēéěèīíǐìōóǒòūúǔùüǖǘǚǜ' ]+\) — /); // the search box promises pinyin
      for (const example of item.examples) {
        expect(example.target, item.slug).toMatch(SCRIPT[item.language]);
        expect(example.vi, item.slug).not.toBe(example.target);
        expect(example.target, item.slug).not.toMatch(/\s[,!?;。，！？]|\s\.(?!\.)/);
        // The reading of a Japanese sentence is kana only, or a learner cannot use it.
        if (code !== "ja") continue;
        expect(example.reading, item.slug).toMatch(/^[^\p{Script=Han}\s]+$/u);
        for (const word of example.target.match(/[ァ-ヶー]{2,}/g) ?? []) expect(example.reading, item.slug).toContain(word);
      }
    }
    for (const q of seed.questions) expect(q.answer.static_explanation_vi, q.slug).toMatch(/\nNghĩa: .+\nNguồn: /);
  });
});
