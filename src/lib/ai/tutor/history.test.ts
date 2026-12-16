import { describe, expect, it } from "vitest";
import { trimHistory, withHistory } from "./history";

const row = (role: string, content: string, response_type: string | null = null) => ({ role, content, response_type });

describe("trimHistory", () => {
  it("keeps the last 6 turns in order", () => {
    const rows = Array.from({ length: 10 }, (_, i) => row(i % 2 ? "assistant" : "user", `m${i}`, i % 2 ? "answer" : null));
    expect(trimHistory(rows).map((turn) => turn.content)).toEqual(["m4", "m5", "m6", "m7", "m8", "m9"]);
  });

  it("drops refused assistant turns but keeps the question", () => {
    expect(trimHistory([row("user", "viết hộ em"), row("assistant", "Mình không viết hộ", "refused"), row("user", "ok")]))
      .toEqual([{ role: "user", content: "viết hộ em" }, { role: "user", content: "ok" }]);
  });

  it("drops the oldest turns until the total fits 4000 characters", () => {
    const turns = trimHistory([row("user", "a".repeat(3000)), row("assistant", "b".repeat(2000), "answer"), row("user", "c".repeat(1500))]);
    expect(turns.map((turn) => turn.content[0])).toEqual(["b", "c"]);
    expect(turns.reduce((sum, turn) => sum + turn.content.length, 0)).toBeLessThanOrEqual(4000);
  });

  it("cuts a single oversized turn and ignores unknown roles", () => {
    expect(trimHistory([row("system", "x"), row("assistant", "z".repeat(6000), "answer")])).toEqual([
      { role: "assistant", content: "z".repeat(4000) },
    ]);
    expect(trimHistory([])).toEqual([]);
  });
});

describe("withHistory", () => {
  it("returns the question alone without history and marks history as data otherwise", () => {
    expect(withHistory("Còn since?", [])).toBe("Còn since?");
    const text = withHistory("Còn since?", [{ role: "user", content: "Present perfect?" }]);
    expect(text).toMatch(/dữ liệu/);
    expect(text.endsWith("Còn since?")).toBe(true);
  });
});
