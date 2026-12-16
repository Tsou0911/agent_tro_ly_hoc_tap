import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// UI text belongs in src/lib/i18n/vi.ts (AGENTS.md). Language-detection regexes and endonym lists are code, not copy.
const VIETNAMESE = /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i;
const ALLOWED_LINE = /\/[^/\n]*\|[^/\n]*\/i|"Tiếng Việt"/;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx?$/.test(name) && !name.includes(".test.") ? [path] : [];
  });
}

describe("UI strings live in vi.ts", () => {
  it("has no hardcoded Vietnamese in components or pages", () => {
    const offenders = ["src/components", "src/app"]
      .flatMap(files)
      .filter((path) => !path.replaceAll("\\", "/").startsWith("src/app/api/"))
      .flatMap((path) =>
        readFileSync(path, "utf8")
          .split("\n")
          .map((line, i) => ({ path, line: i + 1, text: line.trim() }))
          .filter(({ text }) => VIETNAMESE.test(text) && !ALLOWED_LINE.test(text) && !text.startsWith("//")),
      )
      .map(({ path, line, text }) => `${path}:${line} ${text.slice(0, 80)}`);
    expect(offenders).toEqual([]);
  });
});
