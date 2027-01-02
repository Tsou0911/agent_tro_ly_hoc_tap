import { expect, it } from "vitest";
import { acceptedText } from "./types";

it("shows a key as one sentence for ordering tasks and as alternatives otherwise", () => {
  expect(acceptedText("fill_in_blank", "zh-CN", ["正在", "在"])).toBe("正在 / 在");
  expect(acceptedText("sentence_ordering", "zh-CN", ["我", "是", "学生"])).toBe("我是学生");
  expect(acceptedText("sentence_ordering", "ja-JP", ["私は", "学生", "です。"])).toBe("私は学生です。");
  expect(acceptedText("sentence_ordering", "en-US", ["She", "goes", "home."])).toBe("She goes home.");
});
