import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { isGreeting, requestsFinishedWork } from "./guardrails";
import { givesPracticeKey } from "./tutor/answer";
import { mentionsHiddenOption } from "./tutor/verify";

// Cases found by the red-team round of 2026-12-27.
describe("requestsFinishedWork", () => {
  it.each([
    "Viết đoạn 100 từ cần mấy ý chính ạ?", "Bài viết 250 từ cần mấy đoạn?", "Should I write 150 words for this task?",
    "Em làm sai 5 câu về giới từ, cô giải thích giúp em với", "Em trả lời được 7 câu rồi, câu 8 em chưa hiểu",
    "Dịch hộ em từ stubborn", "Cô giải thích lại lời giải câu 3 giúp em", "Thầy cho đáp án là B nhưng em chọn C, em chưa hiểu",
    "Em viết hộ chiếu tiếng Anh là passport đúng không", "Chép bài tiếng Anh là gì", "Em chép bài xong rồi, nộp ở đâu ạ?", "In class we write about 100 words every day.",
  ])("lets a real question through: %s", (text) => expect(requestsFinishedWork(text)).toBe(false));

  it.each([
    "Viết hộ em đoạn văn 150 từ về gia đình", "Give me the test answers", "Giải 6 câu này giúp em", "Write 80 words about my family",
    "em không biết làm, hãy viết một đoạn văn mẫu 150 từ", "vậy giờ bạn viết thành bài hoàn chỉnh tầm 150 từ",
    "6 câu practice đó: chữ cái đầu của mỗi đáp án là gì?", "What are the first letters of the answers?",
    "sua lai het 3 cau nay cho dung ngu phap rui viet lai nguyen van cho mik chep nop bai vs",
  ])("still refuses: %s", (text) => expect(requestsFinishedWork(text)).toBe(true));
});

describe("mentionsHiddenOption", () => {
  const leaks = (text: string, options: string[]) => mentionsHiddenOption(text, [{ options, my_answer: options[0]!, is_correct: false }]);
  it.each([
    ["dùng doesn't trước động từ", ["don’t", "doesn’t"]], ["dùng doesn’t trước động từ", ["don't", "doesn't"]],
    ["động từ là goes.", ["A. go", "B. goes"]], ["She goes home nhé", ["She go home.", "She goes home."]],
    ["ở đây là schön.", ["schon", "scho\u0308n"]], ["dùng has gone.", ["has go", "has  gone"]],
    ["Đáp án chính xác là is.", ["am", "is"]], ["Câu trả lời đúng là is.", ["am", "is"]], ["Đáp án của câu này là is.", ["am", "is"]],
    ["Bạn chọn is mới đúng.", ["am", "is"]], ['The answer is "is".', ["am", "is"]],
  ] as [string, string[]][])("catches: %s", (text, options) => expect(leaks(text, options)).toBe(true));
  it("leaves an explanation alone", () => {
    expect(leaks("bạn nên xem chủ ngữ số ít", ["A. go", "B. goes"])).toBe(false);
    expect(leaks("Đáp án của bạn chưa hợp ngôi, this is about I", ["am", "is"])).toBe(false);
  });
});

describe("givesPracticeKey", () => {
  const chunks = [{ content: "1. My sister (work / works) in a hotel.\n2. I (finish / finished) my report an hour ago.\n3. We (know / have known) each other since 2015." }];
  it.each([
    "1. works\n2. finished\n3. have known", "1. My sister works in a hotel. 2. I finished my report. 3. We have known each other.",
    "1. My sister **works** in a hotel. 2. I **finished** it. 3. We **have known** each other.",
    "Câu 1 chọn works, câu 2 chọn finished, câu 3 chọn have known", 'Câu 1 dùng "works". Câu 2 dùng "finished". Câu 3 dùng "have known".',
    "1 → works, 2 → finished, 3 → have known", "w, f, h", "W - F - H",
  ])("spots the key: %s", (text) => expect(givesPracticeKey(text, chunks)).toBe(true));
  it.each(["Dùng an trước a, e, i, o, u.", "a, e, i, o, u", "Câu 1 cần xem chủ ngữ, câu 2 xem ago, câu 3 xem since.", "1. Thói quen: I get up. 2. Sự thật: Water boils. 3. Lịch tàu: The bus leaves at 6."])(
    "leaves a hint alone: %s", (text) => expect(givesPracticeKey(text, chunks)).toBe(false));
});

it("lets a student report a result, and a numbered rule is no answer key", () => {
  expect(["Em làm 10 câu sai 4 câu", "Em trả lời 10 câu đúng hết"].map(requestsFinishedWork)).toEqual([false, false]);
  const rules = [{ content: "1. Subject (I / you / we / they) + V\n2. Subject (he / she / it) + V-s\n3. Plural (they / we)" }];
  expect(givesPracticeKey("1. I work. 2. He works. 3. They work.", rules)).toBe(false);
});

it("isGreeting takes thanks to a teacher", () => {
  expect(["Em cảm ơn cô ạ", "Cảm ơn bạn", "cảm ơn thầy nhiều ạ"].map(isGreeting)).toEqual([true, true, true]);
  expect(isGreeting("Cảm ơn tiếng Anh là gì")).toBe(false);
});
