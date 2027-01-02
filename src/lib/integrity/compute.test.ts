import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@/lib/api";
import { styleFeatures } from "./style";

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
const upserts: Row[][] = [];
const adminReads: string[] = [];

/** Filters with eq/in/neq like PostgREST; everything else returns the chain. */
function query(table: string) {
  let rows = tables[table] ?? [];
  const chain: object = new Proxy({}, {
    get: (_, prop) => {
      if (prop === "then") return (resolve: (v: unknown) => void) => resolve({ data: rows, error: null });
      return (...args: unknown[]) => {
        if (prop === "eq") rows = rows.filter((r) => !(String(args[0]) in r) || r[String(args[0])] === args[1]);
        if (prop === "neq") rows = rows.filter((r) => r[String(args[0])] !== args[1]);
        if (prop === "in") rows = rows.filter((r) => (args[1] as unknown[]).includes(r[String(args[0])]));
        if (prop === "upsert") {
          upserts.push(args[0] as Row[]);
          rows = (args[0] as Row[]).map((r) => ({ teacher_decision: null, ...tables.integrity_reports.find((o) => o.session_id === r.session_id), ...r }));
        }
        return chain;
      };
    },
  });
  return chain;
}
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: (t: string) => { adminReads.push(t); return query(t); } }) }));
const { examReports, examTimeline } = await import("./compute");

const db = { from: (t: string) => query(t) } as unknown as Session["db"];
const EXAM = { id: "test-1", group_id: "g1" };
const iso = (min: number) => new Date(Date.parse("2026-12-18T02:00:00Z") + min * 60_000).toISOString();
const exam = (id: string, extra: Row = {}) => ({
  id, student_id: `st-${id}`, test_id: EXAM.id, status: "submitted", started_at: iso(0), deadline: iso(30), last_seq: 1, draft_answers: {}, recordings: {}, violations: 0, unlocked_at: null, unlocks: [], ...extra,
});
const beats = (session: string, until = 30) => Array.from({ length: until * 2 + 1 }, (_, i) => ({
  id: i, session_id: session, seq: i + 1, type: "heartbeat", client_at: iso(i / 2), server_at: iso(i / 2), meta: {},
}));
const ESSAY = "I like my city. It has old houses and a river. People walk there in the evening. ".repeat(5);

beforeEach(() => {
  upserts.length = 0;
  adminReads.length = 0;
  Object.assign(tables, {
    exam_sessions: [], integrity_reports: [], test_questions: [], exam_events: [], test_attempts: [], writing_baselines: [], voice_baselines: [],
  });
});

describe("examReports (M8-05)", () => {
  it("reports ended sessions once, and leaves running ones alone", async () => {
    tables.exam_sessions = [exam("a"), exam("b", { status: "active" }), exam("c")];
    tables.integrity_reports = [{ session_id: "c", score: 8, level: "low", signals: [], computed_at: iso(31) }];
    tables.exam_events = [...beats("a"), ...beats("b")];
    tables.test_attempts = [{ student_id: "st-a", answers: {}, submitted_at: iso(30) }];
    const result = await examReports(db, EXAM);
    expect(upserts.flat().map((r) => r.session_id)).toEqual(["a"]);
    expect(result.map((r) => [r.id, r.report?.score ?? null])).toEqual([["a", 0], ["b", null], ["c", 8]]);
  });

  it("recomputes after the teacher reopened the exam and never writes the decision columns", async () => {
    tables.exam_sessions = [exam("a", { status: "locked", unlocked_at: iso(20) })];
    tables.integrity_reports = [{ session_id: "a", score: 99, level: "high", computed_at: iso(10), teacher_decision: "cleared" }];
    tables.exam_events = beats("a", 25);
    const [row] = await examReports(db, EXAM);
    expect(row.report).toMatchObject({ score: 0, teacher_decision: "cleared" });
    expect(Object.keys(upserts[0][0]).some((k) => k.startsWith("teacher_") || k.startsWith("decided_"))).toBe(false);
  });

  it("flags an exam that sent no telemetry, but reports nothing once retention deleted it", async () => {
    tables.exam_sessions = [exam("blocked", { last_seq: 0 }), exam("expired", { last_seq: 60 })];
    const [blocked, expired] = await examReports(db, EXAM);
    expect(blocked.report).toMatchObject({ level: "medium", score: 30 });
    expect(expired.report).toBeNull();
  });

  it("compares essays only with the student's own earlier samples", async () => {
    tables.exam_sessions = [exam("a")];
    tables.exam_events = beats("a");
    tables.test_questions = [{ id: "q1", test_id: EXAM.id, question_type: "essay" }];
    tables.test_attempts = [{ student_id: "st-a", answers: { q1: ESSAY }, submitted_at: iso(30) }];
    const sample = (student: string, min: number) => ({ student_id: student, features: styleFeatures(ESSAY), created_at: iso(min) });
    tables.writing_baselines = [sample("st-a", -3), sample("st-a", -2), sample("st-a", 5), sample("st-b", -1)];
    expect((await examReports(db, EXAM))[0].report?.insufficient).toEqual(["STYLE_SHIFT"]);
    tables.writing_baselines.push(sample("st-a", -1));
    expect((await examReports(db, EXAM))[0].report).toMatchObject({ insufficient: [], score: 0 });
  });

  it("compares spoken answers with the student's earlier exams (READ_ALOUD)", async () => {
    tables.exam_sessions = [exam("a", { recordings: { q1: "g1/a/q1.webm" } })];
    tables.exam_events = beats("a");
    const usual = { wpm: 100, pause_mean_ms: 900, pause_cv: 0.9, words: 60 };
    const voice = (session: string, min: number, features = usual, student = "st-a") => ({ session_id: session, student_id: student, features, created_at: iso(min) });
    expect((await examReports(db, EXAM))[0].report?.insufficient).toEqual(["READ_ALOUD"]); // recorded, no consent or sample
    tables.voice_baselines = [voice("a", 10, { ...usual, wpm: 190, pause_cv: 0.1 }), voice("old", -10), voice("later", 60), voice("x", -10, usual, "st-b")];
    expect((await examReports(db, EXAM))[0].report?.insufficient).toEqual(["READ_ALOUD"]); // one earlier sample
    tables.voice_baselines.push(voice("older", -20));
    expect((await examReports(db, EXAM))[0].report).toMatchObject({ insufficient: [], score: 15, signals: [{ code: "READ_ALOUD" }] });
  });

  it("reads telemetry only with the service role, without IP or user agent", async () => {
    tables.exam_events = [...beats("a", 1), { id: 99, session_id: "a", seq: 9, type: "blur", client_at: iso(1), server_at: iso(1), meta: {} }];
    expect((await examTimeline("a")).map((e) => e.type)).toEqual(["blur"]);
    expect(adminReads).toEqual(["exam_events"]);
  });
});
