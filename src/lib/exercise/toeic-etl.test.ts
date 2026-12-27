import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { gradeQuestion } from "./grader";
import { selfLearnSeedFileSchema } from "./schemas";
import { SCHEMAS, applyEdits, cleanUnit, copiesBookOptions, flattenBook, hasVietnamese, letterToText, rebalancePart2, rewriteUnit, sharesRun, splitLessons, unitRows, unitText, wordRuns } from "../../../scripts/self-learn-etl/toeic-lib.mjs";

const book = `Intro
LESSON 2 – GIẢI ĐỀ PART 5 – 6 (1)
101. York Development Corporation marked the opening of the Ford Road office complex with a ribbon ceremony.
LESSON 3 – KỸ NĂNG LÀM BÀI PART 1
photos
LESSON 5 – PART 2: CAN/COULD – STATEMENT
questions`;

const ids = { band: 650, lesson: 2, call: 0, setSlug: "toeic650-part5", tipSlug: null, groupNo: 1, audio: (k: number) => `/audio/toeic/x-a${k}.mp3` };

describe("toeic-lib", () => {
  it("splits lessons and keeps only supported parts (Part 1 skipped)", () => {
    const lessons = splitLessons(book);
    expect(lessons.map((l: { no: number; parts: number[] }) => [l.no, l.parts])).toEqual([[2, [5, 6]], [3, []], [5, [2]]]);
  });

  it("flags a 10-word run copied from the book, not a new sentence", () => {
    const runs = wordRuns(book);
    expect(sharesRun("Last week York Development Corporation marked the opening of the Ford Road office building.", runs)).toBe(true);
    expect(sharesRun("The marketing team marked the launch of its new product with a small party.", runs)).toBe(false);
  });

  it("rejects a Part 5 item without a blank or with repeated options", () => {
    const item = { sentence: "Ms. Tran will _____ the report.", options: ["review", "reviews", "reviewing", "reviewed"], answer: 0, explanation_vi: "Sau will là động từ nguyên mẫu.", notes_vi: ["", "a", "b", "c"] };
    expect(SCHEMAS[5].safeParse({ items: [item] }).success).toBe(true);
    expect(SCHEMAS[5].safeParse({ items: [{ ...item, sentence: "No blank here." }] }).success).toBe(false);
    expect(SCHEMAS[5].safeParse({ items: [{ ...item, options: ["a", "A", "b", "c"] }] }).success).toBe(false);
  });

  it("maps a Part 3 unit to grouped listening rows with the transcript only in the explanation", () => {
    const q = { question: "Where are the speakers?", options: ["At a hotel", "At a bank", "At a gym", "At a cafe"], answer: 0, explanation_vi: "Họ nói về phòng." };
    const unit = { conversation: [{ speaker: "M", text: "Your room is ready." }, { speaker: "W", text: "Thanks." }, { speaker: "M", text: "Enjoy." }], questions: [q, q, q] };
    expect(SCHEMAS[3].safeParse(unit).success).toBe(true);
    const rows = unitRows(3, unit, { ...ids, setSlug: "toeic650-part3" });
    expect(rows).toHaveLength(3);
    expect(new Set(rows.map((r: { passage: string }) => r.passage)).size).toBe(1);
    expect(rows[0].passage).not.toContain("room");
    expect(rows[0].audio_url).toBe("/audio/toeic/x-a0.mp3");
    expect(rows[0].answer.accepted_answers).toEqual(["At a hotel"]);
    expect(rows[0].answer.static_explanation_vi).toContain("Your room is ready.");
    expect(unitText(3, unit)).toContain("Your room is ready.");
  });

  it("flags Vietnamese in the English side of a unit but not in the explanations", () => {
    const q = { question: "What is the topic?", options: ["Pay", "Health", "A party", "A room"], answer: 1, explanation_vi: "Chủ đề là sức khỏe." };
    const unit = { talk: "Welcome to the health fair.", questions: [q, q, q] };
    expect(hasVietnamese(4, unit)).toBe(false);
    expect(hasVietnamese(4, { ...unit, questions: [{ ...q, question: "Cuộc hội thoại nói về gì?" }, q, q] })).toBe(true);
  });

  it("spreads Part 2 keys over A, B, C, keeping the right reply as the key", () => {
    const item = { question: "Who called?", responses: ["Mr. Lee did.", "Yes, I did.", "At noon."], answer: 0, explanation_vi: "Giải thích." };
    const units = Array.from({ length: 30 }, (_, i) => rebalancePart2({ items: [item] }, `k${i}`).items[0]);
    expect(new Set(units.map((u) => u.answer))).toEqual(new Set([0, 1, 2]));
    for (const u of units) expect(u.responses[u.answer]).toBe("Mr. Lee did.");
  });

  it("turns cited option letters into the option text, leaving quotes and words alone", () => {
    const options = ["Delayed", "Cancelled", "Moved", "Kept"];
    expect(letterToText("Đáp án B sai; bẫy (C) và A. 'A plan' giữ nguyên. Ba chữ: BAD.", options)).toBe("Đáp án “Cancelled” sai; bẫy “Moved” và “Delayed”. 'A plan' giữ nguyên. Ba chữ: BAD.");
    expect(letterToText("Đáp án 'Sure, I'll send it' đúng. Bẫy A sai.", options)).toBe("Đáp án 'Sure, I'll send it' đúng. Bẫy “Delayed” sai.");
    expect(letterToText("Sai (đáp án A) vì between A and B.", options)).toBe("Sai (đáp án “Delayed”) vì between A and B.");
    const cleaned = cleanUnit(2, { items: [{ question: "Q?", responses: ["A. Yes.", "B. No.", "C. Maybe."], answer: 1, explanation_vi: "Đáp án B đúng, bẫy A." }] }).items[0];
    expect(cleaned.explanation_vi).toBe("Đáp án “No.” đúng, bẫy “Yes.”.");
  });

  it("strips letter prefixes the model wrote into options and replies", () => {
    const q = { question: "Q?", options: ["A) A) Talking", "B. Planning", "C) Booking", "D. A new plan"], answer: 0, explanation_vi: "x" };
    expect(cleanUnit(4, { talk: "t", questions: [q] }).questions[0].options).toEqual(["Talking", "Planning", "Booking", "A new plan"]);
    expect(cleanUnit(2, { items: [{ question: "Q?", responses: ["A. Yes.", "B. No.", "C. Maybe."], answer: 0, explanation_vi: "x" }] }).items[0].responses).toEqual(["Yes.", "No.", "Maybe."]);
  });

  it("finds an item that reuses a book item's four options in order", () => {
    const flat = flattenBook("102. Staff were _____ helpful.\nA. quite \nB. enough \nC. far \nD. early");
    expect(copiesBookOptions(["quite", "enough", "far", "early"], flat)).toBe(true);
    expect(copiesBookOptions(["enough", "quite", "far", "early"], flat)).toBe(false);
    expect(copiesBookOptions(["(A)", "(B)", "(C)"], flat)).toBe(false);
    // Options with punctuation must be matched literally, not skipped.
    expect(copiesBookOptions(["At 5 p.m.", "In May.", "No.", "Why?"], flattenBook("A. At 5 p.m. B. In May. C. No. D. Why?"))).toBe(true);
  });

  it("applies review edits to a row or a whole unit and refuses stale ones", () => {
    const row = (slug: string) => ({ slug, passage: "We ____ (4) now.", options: ["by", "at"], answer: { accepted_answers: ["by"], static_explanation_vi: "Cũ.\n\nLời thoại:\nHi.", distractor_notes_vi: {} } });
    const rows = [row("u-c1-q0"), row("u-c1-q1"), row("u-c10-q0")];
    applyEdits(rows, [{ slug: "u-c1", replace: [["____ (4)", "go"]] }, { slug: "u-c1-q0", options: { at: "until" }, answer: "until", explanation: "Mới." }]);
    expect(rows.map((r) => r.passage)).toEqual(["We go now.", "We go now.", "We ____ (4) now."]);
    expect(rows[0]).toMatchObject({ options: ["by", "until"], answer: { accepted_answers: ["until"], static_explanation_vi: "Mới.\n\nLời thoại:\nHi." } });
    expect(rows[1].options).toEqual(["by", "at"]);
    expect(() => applyEdits(rows, [{ slug: "u-c1-q1", replace: [["missing", "x"]] }])).toThrow("stale edit");
    expect(() => applyEdits(rows, [{ slug: "u-c1-q1", options: { by: "x" } }])).toThrow("is the key");
  });

  it("rewrites a unit before its rows and audio are made, and refuses a stale rewrite", () => {
    const q = { question: "Who?", options: ["A guide", "A cook", "A nurse", "A clerk"], answer: 0, explanation_vi: "x" };
    const unit = { talk: "I'm \"writing\" to you.", questions: [q, q, q] };
    expect(rewriteUnit(4, unit, { replace: [['"writing"', "calling"]] }).talk).toBe("I'm calling to you.");
    expect(rewriteUnit(4, unit, { talk: "New talk." })).toMatchObject({ talk: "New talk.", questions: [q, q, q] });
    expect(() => rewriteUnit(4, unit, { replace: [["missing", "x"]] })).toThrow("stale rewrite");
  });

  it("maps Part 2 to letter options and keeps notes only for wrong options in Part 5", () => {
    const p2 = unitRows(2, { items: [{ question: "Who called?", responses: ["Yes, I did.", "Mr. Lee did.", "At noon."], answer: 1, explanation_vi: "Hỏi ai." }] }, ids);
    expect(p2[0].options).toEqual(["(A)", "(B)", "(C)"]);
    expect(p2[0].answer.accepted_answers).toEqual(["(B)"]);
    const p5 = unitRows(5, { items: [{ sentence: "He _____ late.", options: ["is", "are", "be", "am"], answer: 0, explanation_vi: "Ngôi 3.", notes_vi: ["x", "số nhiều", "", "ngôi 1"] }] }, ids);
    expect(Object.keys(p5[0].answer.distractor_notes_vi)).toEqual(["are", "am"]);
  });
});

const seeds = readdirSync(join(process.cwd(), "supabase", "seeds")).filter((f) => /^self-learn-en-.+\.json$/.test(f));
describe.skipIf(!seeds.length)("generated English seed files", () => {
  for (const file of seeds) {
    it(`${file} is a valid seed whose keys are among the options`, () => {
      const parsed = selfLearnSeedFileSchema.parse(JSON.parse(readFileSync(join(process.cwd(), "supabase", "seeds", file), "utf8")));
      const sets = new Set(parsed.exercise_sets.map((s) => s.slug));
      const notes = new Set(parsed.knowledge_items.map((k) => k.slug));
      expect(new Set(parsed.questions.map((q) => q.slug)).size).toBe(parsed.questions.length);
      for (const q of parsed.questions) {
        expect(sets.has(q.exercise_set_slug), q.slug).toBe(true);
        if (q.knowledge_item_slug) expect(notes.has(q.knowledge_item_slug), q.slug).toBe(true);
        const { accepted_answers, normalizer_profile } = q.answer;
        if (q.question_type === "sentence_ordering") expect([...q.options].sort(), q.slug).toEqual([...accepted_answers].sort());
        else if (q.options.length && q.question_type !== "open_response") expect(q.options, q.slug).toContain(accepted_answers[0]);
        const submittedAnswer = q.question_type === "sentence_ordering" ? accepted_answers : accepted_answers[0];
        expect(gradeQuestion({ questionType: q.question_type, submittedAnswer, acceptedAnswers: accepted_answers, normalizerProfile: normalizer_profile }).status, q.slug).toBe("correct");
      }
    });
  }
});
