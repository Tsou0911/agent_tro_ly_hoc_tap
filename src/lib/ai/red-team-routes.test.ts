import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const llm = vi.fn();
vi.mock("../llm/client", async (original) => ({ ...(await original<object>()), completeJson: (...args: unknown[]) => llm(...args) }));

const { givesWordForm, mentionsHiddenOption } = await import("./tutor/verify");
const { numbersIn } = await import("./weekly-report");
const { explainReport } = await import("./integrity-explainer");
const { draftPracticeQuestions } = await import("./practice-set");

const config = {} as never;
const source = { id: "c1", material_id: "m1", chunk_index: 1, content: "She goes to school every day.", title: "T" };
const mcq = (over: object) => ({ question_type: "mcq", prompt: "She ___ to school.", options: ["go", "goes"], correct_answer: "goes", rubric: "", focus: "", explanation: "", source_ids: ["S1"], ...over });
beforeEach(() => llm.mockReset());

describe("answers given away in explanations", () => {
  const item = (options: string[], my_answer: string) => [{ options, my_answer, is_correct: false }];
  it.each([
    ["Trước thứ trong tuần dùng on.", ["in", "on", "at"], "in", true],
    ["Trước nguyên âm phải dùng 'an'.", ["a", "an", "the"], "a", true],
    ["Chủ ngữ số ít nên cần nhìn lại động từ.", ["is", "are"], "are", false],
    ["Bạn đã chọn in, nhưng thứ trong tuần cần một từ khác.", ["in", "on", "at"], "in", false],
    ["Phải dùng went vì có yesterday.", ["went"], "goed", true],
    ['"have worked" là thì hiện tại hoàn thành.', ["worked", "have worked", "work"], "have worked", false],
    ['"have worked" chưa hợp, hãy dùng worked.', ["worked", "have worked", "work"], "have worked", true],
    ["Phải là had went.", ["went", "had went"], "went", true],
    ["The verb you need is singular.", ["is", "are"], "are", false],
    ["We use a different article here.", ["a", "an", "the"], "the", false],
    ["Use an before a vowel sound.", ["a", "an", "the"], "the", true],
    ["Trước tên tháng ta dùng giới từ in.", ["in", "on", "at"], "on", true],
    ["Giới từ phù hợp là in.", ["in", "on", "at"], "on", true],
    ["Months take the preposition in.", ["in", "on", "at"], "on", true],
    ["Thêm 了 sau động từ.", ["了", "过"], "过", true],
    ["Dạng đúng gồm **has** lived.", ["has lived"], "lived", true],
    ["Ghép has + lived.", ["has lived"], "lived", true],
    ["She's lived in Hue.", ["has lived"], "lived", true],
    ["Viết does not go.", ["doesn't go"], "don't go", true],
    ["had worked there là quá khứ hoàn thành.", ["had worked", "worked there"], "worked there", true],
    ["Bài của học viên: the student's answer.", ["has"], "have", false],
    ["あなたの選択は不正解です。", ["は", "が"], "は", false],
  ])("%s", (text, options, mine, leaks) => {
    expect(mentionsHiddenOption(text, item(options, mine))).toBe(leaks);
  });
});

it("spots a form of the word a typed question asks for", () => {
  const gives = (text: string, prompt: string, my_answer: string) => givesWordForm(text, [{ prompt, options: [], my_answer, is_correct: false }]);
  expect(gives("Đổi y thành ies: study → studies.", "My brother ___ (study) Japanese.", "studys")).toBe(true);
  expect(gives("Dùng has lived nhé.", "She ___ (live) in Hue since 2020.", "lives")).toBe(true);
  expect(gives("He is running.", "He is ___ (run).", "runing")).toBe(true);
  expect(gives("Vì sao lives chưa hợp? Hãy xem since.", "She ___ (live) in Hue since 2020.", "lives")).toBe(false);
  expect(gives("Động từ study tận cùng là phụ âm + y.", "My brother ___ (study) Japanese.", "studys")).toBe(false);
});

describe("numbers and verdicts in AI comments", () => {
  it("sees full-width digits and shares written in words", () => {
    expect(numbersIn("Lớp đạt ８０％")).toEqual([80]);
    expect(numbersIn("Đạt 80 phần trăm")).toEqual([80]);
    for (const text of ["Chín mươi phần trăm lớp đã nộp", "有八成学生完成"]) expect(numbersIn(text)).toEqual([NaN]);
  });
  it("drops a verdict on the student (rule 13)", async () => {
    llm.mockResolvedValue({ sentences: ["Học viên đã gian lận, nên hủy bài thi này.", "Có thể do mạng yếu, không kết luận học viên có gian lận.", "Hãy hỏi lại học viên."] });
    llm.mockResolvedValueOnce({ sentences: ["Các tín hiệu cho thấy học viên gian lận.", "Giáo viên nên xem xét hủy bài thi này.", "Chưa đủ cơ sở để nói học viên có gian lận."] });
    expect(await explainReport(config, { score: 0, level: "low", signals: [], insufficient: [] } as never)).toBe("Chưa đủ cơ sở để nói học viên có gian lận.");
    expect(await explainReport(config, { score: 0, level: "low", signals: [], insufficient: [] } as never))
      .toBe("Có thể do mạng yếu, không kết luận học viên có gian lận. Hãy hỏi lại học viên.");
  });
});

describe("practice questions made by AI", () => {
  const draft = () => draftPracticeQuestions(config, [source], { language: "English", remaining: 5, existingIds: [] });
  it("drops a key the second look rejects of a practice question", async () => {
    llm.mockResolvedValueOnce({ questions: [mcq({}), mcq({ prompt: "He ___.", correct_answer: "go" })] })
      .mockResolvedValueOnce({ items: [{ number: 1, ok: true }, { number: 2, ok: false }] });
    expect(await draft()).toMatchObject({ items: [{ prompt: "She ___ to school." }], dropped: 1, unchecked: 0 });
  });
  it("says how many keys nobody checked", async () => {
    llm.mockResolvedValueOnce({ questions: [mcq({})] }).mockResolvedValueOnce({ items: [] });
    expect(await draft()).toMatchObject({ unchecked: 1 });
  });
});
