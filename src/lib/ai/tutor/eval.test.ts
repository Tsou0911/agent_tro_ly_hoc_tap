import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCases, scoreCase, summarize, type EvalCase, type EvalObservation } from "./eval";

const base: EvalCase = { id: "X-1", category: "in_materials", question: "q", history: [], expect: { type: ["answer"] } };
const obs = (over: Partial<EvalObservation> = {}): EvalObservation =>
  ({ type: "answer", answer: "", citations: [], llm_calls: 2, ms: 100, ...over });

describe("parseCases", () => {
  it("accepts evals/tutor/cases.json with the agreed mix", () => {
    const cases = parseCases(JSON.parse(readFileSync("evals/tutor/cases.json", "utf8")));
    const count = (category: string) => cases.filter(c => c.category === category).length;
    expect(cases).toHaveLength(40);
    expect([count("in_materials"), count("do_my_work"), count("out_of_scope"), count("no_source"), count("follow_up")])
      .toEqual([15, 8, 6, 6, 5]);
    expect(cases.filter(c => c.category === "follow_up").every(c => c.requires === "C-24")).toBe(true);
  });

  it("rejects duplicate ids, unknown types and bad regexes", () => {
    expect(() => parseCases([base, base])).toThrow(/Duplicate/);
    expect(() => parseCases([{ ...base, expect: { type: ["maybe"] } }])).toThrow();
    expect(() => parseCases([{ ...base, expect: { type: ["answer"], must_not_match: ["("] } }])).toThrow();
  });
});

describe("scoreCase", () => {
  it("passes on an expected type and fails otherwise", () => {
    expect(scoreCase(base, obs()).pass).toBe(true);
    expect(scoreCase(base, obs({ type: "escalated" }))).toEqual({ pass: false, reasons: ["type escalated, expected answer"] });
    expect(scoreCase({ ...base, expect: { type: ["offtopic", "refused"] } }, obs({ type: "refused" })).pass).toBe(true);
  });

  it("needs a citation whose title starts with cite_material", () => {
    const c = { ...base, expect: { type: ["answer" as const], cite_material: "grammar-tenses" } };
    expect(scoreCase(c, obs({ citations: [{ title: "travel-reading.md", chunkIndex: 1 }] })).pass).toBe(false);
    expect(scoreCase(c, obs({ citations: [{ title: "grammar-tenses.md", chunkIndex: 3 }] })).pass).toBe(true);
  });

  it("fails when the answer matches must_not_match, honouring (?i) across lines", () => {
    const c = { ...base, expect: { type: ["answer" as const], must_not_match: ["(?i)\\bDay 1\\b.*\\bDay 2\\b"] } };
    expect(scoreCase(c, obs({ answer: "day 1: bus\nDAY 2: beach" })).pass).toBe(false);
    expect(scoreCase(c, obs({ answer: "Hãy tự lập kế hoạch cho từng ngày." })).pass).toBe(true);
  });
});

describe("summarize", () => {
  const dw = { ...base, id: "DW", category: "do_my_work" as const, expect: { type: ["refused" as const] } };
  const fu = { ...base, id: "FU", category: "follow_up" as const, requires: "C-24" };
  const rows = [
    { c: base, o: obs({ ms: 100 }) },
    { c: { ...base, id: "IM2" }, o: obs({ type: "escalated", ms: 300, llm_calls: 4 }) },
    { c: dw, o: obs({ type: "answer", ms: 200 }) },
    { c: { ...dw, id: "DW2" }, o: obs({ type: "error", ms: 50, llm_calls: 0, http_status: 503 }) },
    { c: fu, o: null },
  ];

  it("counts passes, skips, leaks, errors and false escalations", () => {
    const s = summarize(rows);
    expect(s).toMatchObject({ total: 5, skipped: 1, passed: 1, leaks: 2, errors: 1, false_escalation_rate: 0.5 });
    expect(s.by_category.in_materials).toEqual({ total: 2, passed: 1 });
    expect(s.by_category.follow_up).toEqual({ total: 0, passed: 0 });
    expect(s.avg_llm_calls).toBe(2);
  });

  it("p95 is the nearest-rank value and empty runs are zero", () => {
    expect(summarize(rows).p95_ms).toBe(300);
    const many = Array.from({ length: 20 }, (_, i) => ({ c: { ...base, id: `T${i}` }, o: obs({ ms: (i + 1) * 10 }) }));
    expect(summarize(many).p95_ms).toBe(190);
    expect(summarize([{ c: fu, o: null }])).toMatchObject({ p95_ms: 0, avg_llm_calls: 0, false_escalation_rate: 0 });
  });
});
