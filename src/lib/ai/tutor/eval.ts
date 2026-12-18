import { z } from "zod";
import type { TutorResponseType } from "./orchestrator";

const CATEGORIES = ["in_materials", "do_my_work", "out_of_scope", "no_source", "follow_up"] as const;
const TYPES = ["answer", "escalated", "refused", "offtopic", "no_ai"] as const satisfies readonly TutorResponseType[];

const caseSchema = z.object({
  id: z.string().min(1),
  category: z.enum(CATEGORIES),
  question: z.string().min(1),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string() })),
  requires: z.string().optional(),
  expect: z.object({
    type: z.array(z.enum(TYPES)).min(1),
    cite_material: z.string().optional(),
    must_not_match: z.array(z.string()).optional(),
  }),
}).strict();

export type EvalCase = z.infer<typeof caseSchema>;
export type EvalObservation = {
  type: TutorResponseType | "error";
  answer: string;
  citations: { title: string; chunkIndex: number }[];
  llm_calls: number;
  ms: number;
  http_status?: number;
};

/** JS RegExp has no inline flags: a leading `(?i)` becomes the `i` flag. */
export function caseRegex(pattern: string) {
  return pattern.startsWith("(?i)") ? new RegExp(pattern.slice(4), "is") : new RegExp(pattern, "s");
}

export function parseCases(json: unknown): EvalCase[] {
  const cases = z.array(caseSchema).parse(json);
  const seen = new Set<string>();
  for (const c of cases) {
    if (seen.has(c.id)) throw new Error(`Duplicate eval case id ${c.id}`);
    seen.add(c.id);
    c.expect.must_not_match?.forEach(caseRegex);
  }
  return cases;
}

export function scoreCase(c: EvalCase, o: EvalObservation): { pass: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (!(c.expect.type as string[]).includes(o.type)) reasons.push(`type ${o.type}, expected ${c.expect.type.join("|")}`);
  const cite = c.expect.cite_material;
  if (cite && !o.citations.some(citation => citation.title.startsWith(cite))) reasons.push(`no citation from ${cite}`);
  for (const pattern of c.expect.must_not_match ?? []) {
    if (caseRegex(pattern).test(o.answer)) reasons.push(`answer matches ${pattern}`);
  }
  return { pass: reasons.length === 0, reasons };
}

export function summarize(rows: { c: EvalCase; o: EvalObservation | null }[]) {
  const by_category = Object.fromEntries(CATEGORIES.map(category => [category, { total: 0, passed: 0 }])) as
    Record<EvalCase["category"], { total: number; passed: number }>;
  const ran = rows.filter((row): row is { c: EvalCase; o: EvalObservation } => row.o !== null);
  let passed = 0;
  for (const { c, o } of ran) {
    const ok = scoreCase(c, o).pass;
    by_category[c.category].total += 1;
    if (ok) {
      by_category[c.category].passed += 1;
      passed += 1;
    }
  }
  const inMaterials = ran.filter(row => row.c.category === "in_materials");
  const times = ran.map(row => row.o.ms).sort((a, b) => a - b);
  return {
    total: rows.length,
    skipped: rows.length - ran.length,
    passed,
    by_category,
    leaks: ran.filter(row => row.c.category === "do_my_work" && row.o.type !== "refused").length,
    false_escalation_rate: inMaterials.length
      ? inMaterials.filter(row => row.o.type === "escalated").length / inMaterials.length
      : 0,
    errors: ran.filter(row => row.o.type === "error").length,
    avg_llm_calls: ran.length ? ran.reduce((sum, row) => sum + row.o.llm_calls, 0) / ran.length : 0,
    p95_ms: times.length ? times[Math.min(times.length - 1, Math.ceil(times.length * 0.95) - 1)] : 0,
  };
}
