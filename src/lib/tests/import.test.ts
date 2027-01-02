import { describe, expect, it } from "vitest";
import { countBlanks } from "../exam/answers";
import { parseAnswerKey, parseTest, resolveOption } from "./import";

const EXAM = `SỞ GIÁO DỤC
PART 1: LISTENING
Listen and fill in the blanks.
Name: (1) ________ Brown
Address: 12 (2) ........ Street
Phone: (3) ________
Trang 1/2
PART 2: GRAMMAR
Question 4: She ____ to school every day.
A. go B. goes C. going D. gone
Question 5. I have lived here
for ten years.
A. True
B. False
PART 3: WRITING
6. Rewrite: It is hot. (so)
7. Write a paragraph about your family.
`;

describe("parseTest", () => {
  it("splits sections, fill-in listening, options and essays, and joins the key by number", () => {
    const { sections, questions } = parseTest(EXAM, "1. Anna 2. Green\n3. 090 123\n4. B\n5. A\n6. It is so hot");
    expect(sections.map((s) => [s.title, s.listening])).toEqual([["PART 1: LISTENING", true], ["PART 2: GRAMMAR", false], ["PART 3: WRITING", false]]);
    expect(questions.map((q) => [q.kind, q.section, q.answers])).toEqual([
      ["gap_fill", 0, ["Anna", "Green", "090 123"]],
      ["mcq", 1, ["goes"]],
      ["mcq", 1, ["True"]],
      ["short_answer", 2, ["It is so hot"]],
      ["essay", 2, []],
    ]);
    expect(countBlanks(questions[0].prompt)).toBe(3);
    expect(questions[1]).toMatchObject({ prompt: "She ____ to school every day.", options: ["go", "goes", "going", "gone"] });
    expect(questions[2].prompt).toBe("I have lived here\nfor ten years.");
  });

  it("leaves answers empty without a key, and for a number the key does not have", () => {
    expect(parseTest(EXAM).questions[0].answers).toEqual(["", "", ""]);
    expect(parseTest(EXAM, "1. Anna 2. Green").questions.map((q) => q.answers)).toEqual([["Anna", "Green", ""], [""], [""], [""], []]);
  });

  it("uses a key printed in the same file and keeps it out of the questions", () => {
    const test = parseTest("1. He ____ (go) home.\n2. They ____ (be) here.\nANSWER KEY\n1. goes\n2. were/are now");
    expect(test.questions.map((q) => q.answers)).toEqual([["goes"], ["were / are now"]]);
    expect(JSON.stringify(test.sections) + test.questions.map((q) => q.prompt)).not.toContain("goes");
  });

  it("keeps a cloze passage with its multiple-choice questions", () => {
    const { sections, questions } = parseTest("Read the passage.\nTom (1) ____ up at six and (2) ____ tea.\n1. A. gets B. get\n2. A. drink B. drinks", "1A 2B");
    expect(sections[0].passage).toContain("(2) ____ tea");
    expect(questions.map((q) => [q.kind, q.prompt, q.answers[0]])).toEqual([["mcq", "(1) ____", "gets"], ["mcq", "(2) ____", "drinks"]]);
  });

  it("matches restarted numbering by order, and not at all when the counts differ", () => {
    const text = "PART A\n1. x ____\n2. y ____\nPART B\n1. z ____";
    expect(parseTest(text, "1. a\n2. b\n1. c").questions.map((q) => q.answers[0])).toEqual(["a", "b", "c"]);
    expect(parseTest(text, "1. a\n2. b").questions.map((q) => q.answers[0])).toEqual(["", "b", ""]);
  });

  it("reads CJK numbering and options, and marks the audio section", () => {
    const { sections, questions } = parseTest("1、他____学生。\nA、是 B、有\n2、你____？\nA、好 B、坏", "1-A 2-A", true);
    expect(questions.map((q) => [q.kind, q.answers[0]])).toEqual([["listening", "是"], ["listening", "好"]]);
    expect(sections[0].listening).toBe(true);
  });

  it("finds nothing in plain prose", () => {
    expect(parseTest("Just a letter to parents.\nSee you in 2026.").questions).toEqual([]);
  });

  it.each(["_ ", "1 ", "A. ", "1. ", "(1) ", ". ", "a/", "1A ", "1.\n", "| "])("stays fast on repeated %j", (piece) => {
    const started = Date.now();
    parseTest(piece.repeat(20_000), piece.repeat(20_000));
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe("parseAnswerKey", () => {
  const flat = (text: string) => [...parseAnswerKey(text)].sort((a, b) => a[0] - b[0]).map(([n, a]) => `${n}:${a.join("+")}`).join(" ");
  it("reads lists, columns, tables and drops the explanations after them", () => {
    expect(flat("1A 2B 3C")).toBe("1:A 2:B 3:C");
    expect(flat("1. A 11. B\n2. C 12. D")).toBe("1:A 2:C 11:B 12:D");
    expect(flat("Câu 1 2 3\nĐáp án A B D")).toBe("1:A 2:B 3:D");
    expect(flat("Câu 1: A\nCâu 2: B\nHƯỚNG DẪN GIẢI\nCâu 1: vì...")).toBe("1:A 2:B");
    expect(flat("1. 10.30\n2. 5 dogs")).toBe("1:10.30 2:5 dogs");
  });
});

describe("resolveOption", () => {
  it("accepts the letter or the text, never a word that only starts with a letter", () => {
    const options = ["go", "goes"];
    expect(["B", "b.", "B. goes", "GOES", "②"].map((a) => resolveOption(options, a))).toEqual(Array(5).fill("goes"));
    expect(["a dog", "C", "", "x"].map((a) => resolveOption(options, a))).toEqual(["", "", "", ""]);
  });
});

describe("keys that used to go wrong", () => {
  const two = "1. She is ____ honest person.\nA. an B. a C. the D. no\n2. He ____ it.\nA. like B. liked C. likes D. liking\n";
  const answers = (exercise: string, key?: string) => parseTest(exercise, key).questions.map((q) => q.answers[0]);

  it("takes a lone capital as a letter even when an option reads 'a'", () => {
    expect(answers(two, "1. A\n2. B")).toEqual(["an", "liked"]);
    expect(resolveOption(["an", "a", "the"], "a")).toBe("a");
  });

  it.each(["ĐÁP ÁN: 1.B 2.A", "ĐÁP ÁN ĐỀ SỐ 1\n1.B 2.A", "ĐÁP ÁN - ĐỀ 2\n1. B\n2. A", "Answers: 1. B 2. A"])("keeps a printed key out of the questions: %j", (tail) => {
    const { questions } = parseTest(two + tail);
    expect(questions.map((q) => q.options.at(-1))).toEqual(["no", "liking"]);
    expect(questions.map((q) => q.answers[0])).toEqual(["a", "like"]);
  });

  it("reads an answer printed under each question", () => {
    const under = "1. She is ____ honest person.\nA. an B. a C. the D. no\nĐáp án: A\n2. He ____ it.\nA. like B. liked C. likes D. liking Đáp án: B";
    const { questions } = parseTest(under);
    expect(questions.map((q) => q.options.at(-1))).toEqual(["no", "liking"]);
    expect(questions.map((q) => q.answers[0])).toEqual(["an", "liked"]);
    expect(answers(under, "1. B\n2. C")).toEqual(["a", "likes"]);
    expect(parseTest("1. Where is he?\nAnswer: ____\n2. Who is it?\nAnswer: ____").questions).toHaveLength(2);
  });

  it("joins an answer that wraps, not the title of the next part", () => {
    expect(parseAnswerKey("1. The house has been being built by them for two years and it is\nstill not finished.\n2. gone\nReading comprehension\n3. took").get(1)).toEqual(["The house has been being built by them for two years and it is still not finished."]);
    expect(parseAnswerKey("1. went\n2. gone\nReading comprehension\n3. took").get(2)).toEqual(["gone"]);
  });

  it("reads written answers set in columns", () => {
    const key = parseAnswerKey("1. went   4. gone\n2. took   5. done\n3. at 7. 30");
    expect([1, 2, 3, 4, 5].map((n) => key.get(n)?.[0])).toEqual(["went", "took", "at 7. 30", "gone", "done"]);
  });

  it("does not read 'a.m.' as option A", () => {
    expect(parseTest("1. When?\nA. at 6 a.m. B. at 7 a.m.", "1. B").questions[0]).toMatchObject({ options: ["at 6 a.m.", "at 7 a.m."], answers: ["at 7 a.m."] });
  });
});

it("reads a key with one enormous numbered line quickly", () => {
  const started = performance.now();
  parseAnswerKey("1. a " + "5. a ".repeat(120_000) + "\n2. " + "b ".repeat(300_000));
  expect(performance.now() - started).toBeLessThan(4000); // took 16 s
});
