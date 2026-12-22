import { describe, expect, it, vi as vitestVi } from "vitest";

vitestVi.mock("server-only", () => ({}));

const { DICTS, LOCALES, matchesLocaleScript, parseLocale } = await import("./index");
const { runWithLocale } = await import("./server");
const { vi } = await import("./vi");
const { withLocalePrompt } = await import("../ai/prompts");

describe("multi-language i18n (vi, en, zh, ja, ko, de)", () => {
  it("parseLocale normalizes full BCP-47 tags and falls back to vi", () => {
    expect(parseLocale("en-US")).toBe("en");
    expect(parseLocale("zh-CN")).toBe("zh");
    expect(parseLocale("ja")).toBe("ja");
    expect(parseLocale("ko-KR")).toBe("ko");
    expect(parseLocale("DE")).toBe("de");
    expect(parseLocale("fr")).toBe("vi");
    expect(parseLocale(null)).toBe("vi");
  });

  it("all 6 locales have distinct translated headings and matching top-level keys", () => {
    const baseKeys = Object.keys(DICTS.vi).sort();
    const titles = new Set<string>();
    for (const locale of LOCALES) {
      expect(Object.keys(DICTS[locale]).sort()).toEqual(baseKeys);
      titles.add(DICTS[locale].teacherGroups.heading);
    }
    expect(titles.size).toBe(6);
  });

  it("vi proxy dynamically switches strings inside runWithLocale (including cached namespace aliases)", () => {
    const t = vi.teacherGroups;
    expect(t.heading).toBe(DICTS.vi.teacherGroups.heading);
    expect(runWithLocale("en", () => t.heading)).toBe(DICTS.en.teacherGroups.heading);
    expect(runWithLocale("ja", () => t.heading)).toBe(DICTS.ja.teacherGroups.heading);
    expect(runWithLocale("ko", () => t.questionBadge(3))).toBe(DICTS.ko.teacherGroups.questionBadge(3));
    expect(runWithLocale("de", () => t.heading)).toBe(DICTS.de.teacherGroups.heading);
    expect(runWithLocale("zh", () => t.heading)).toBe(DICTS.zh.teacherGroups.heading);
    expect(t.heading).toBe(DICTS.vi.teacherGroups.heading);
  });

  it("matchesLocaleScript validates each locale script and withLocalePrompt overrides non-vi prompts", () => {
    expect(matchesLocaleScript("Xin chào tiếng Việt", "vi")).toBe(true);
    expect(matchesLocaleScript("Hello world", "en")).toBe(true);
    expect(matchesLocaleScript("你好世界", "zh")).toBe(true);
    expect(matchesLocaleScript("こんにちは", "ja")).toBe(true);
    expect(matchesLocaleScript("안녕하세요", "ko")).toBe(true);
    expect(matchesLocaleScript("Guten Tag", "de")).toBe(true);
    expect(matchesLocaleScript("Hello", "ja")).toBe(false);

    expect(withLocalePrompt("BASE", "vi")).toBe("BASE");
    expect(withLocalePrompt("BASE", "en")).toContain("English");
    expect(withLocalePrompt("BASE", "ja")).toContain("Japanese");
  });
});
