import { readFileSync } from "node:fs";
import { describe, expect, it, vi as mock } from "vitest";

mock.mock("server-only", () => ({}));
const { DB_ERRORS, dbMessage } = await import("./db-errors");
const { runWithLocale } = await import("./server");
const { DICTS } = await import("./dicts");

describe("database messages (AUD-13)", () => {
  it("lists every Vietnamese message that schema.sql can show, and nothing else", () => {
    const sql = readFileSync("supabase/schema.sql", "utf8");
    const raised = [...sql.matchAll(/raise (?:exception|sqlstate 'PT\d+' using message =) '([^']+)'/g)].map((m) => m[1]!);
    // The others are codes for the server ("class locked"); the routes give them their own text.
    const shown = new Set(raised.filter((text) => /[^\x00-\x7f]/.test(text)));
    expect(Object.keys(DB_ERRORS).sort()).toEqual([...shown].sort());
  });

  it("answers in the reader's language and keeps the number", () => {
    const limit = "Bạn đã tạo 20 mục trong 24 giờ qua. Hãy thử lại sau.";
    expect(dbMessage(limit)).toBe(limit);
    expect(runWithLocale("en", () => dbMessage(limit))).toBe("You have created 20 items in the last 24 hours. Try again later.");
    expect(runWithLocale("de", () => dbMessage("Bài kiểm tra đã hết hạn."))).toBe(DB_ERRORS["Bài kiểm tra đã hết hạn."]!.de);
    expect(runWithLocale("ja", () => dbMessage("Câu mới chưa dịch."))).toBe(DICTS.ja.api.invalidData);
  });
});
