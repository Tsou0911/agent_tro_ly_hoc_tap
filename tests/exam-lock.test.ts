import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

// Rule 12 / M7-07: every student handler (GET and mutations) of a learning or AI route must call requireNoActiveTest (→ 423 during an exam).
// Allowed without it: the test/exam routes themselves, consent (it opens the exam) and joining/listing classes.
const EXEMPT = [/^tests\//, /^exam\//, /^consents\//, /^groups\/route\.ts$/];
const API = join(process.cwd(), "src", "app", "api");

function walk(dir: string, filter: (name: string) => boolean): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path, filter) : filter(name) ? [path] : [];
  });
}

/** Each exported handler body that lets students in: session("student") or role-agnostic session(). */
function studentHandlers(source: string) {
  return source
    .split(/(?=^export (?:async )?function )/m)
    .filter((part) => part.startsWith("export") && (part.includes('session("student")') || part.includes("session()")));
}

describe("exam lock on learning/AI routes (M7-07)", () => {
  const files = walk(API, (name) => name === "route.ts").map((path) => ({
    rel: relative(API, path).split(sep).join("/"),
    source: readFileSync(path, "utf8"),
  }));

  it("is called by every non-exempt student GET and mutation handler", () => {
    const missing = files
      .filter(({ rel }) => !EXEMPT.some((rule) => rule.test(rel)))
      .flatMap(({ rel, source }) =>
        studentHandlers(source)
          .filter((handler) => !handler.includes("requireNoActiveTest("))
          .map((handler) => `${rel} ${handler.match(/function (\w+)/)?.[1]}`),
      );
    expect(missing).toEqual([]);
  });

  it("covers the tutor, practice, mewmew, aims and escalations reads too", () => {
    for (const rel of ["chat/route.ts", "practice/route.ts", "mewmew/route.ts", "aims/route.ts", "escalations/route.ts", "materials/passage/route.ts"]) {
      const source = files.find((file) => file.rel === rel)?.source ?? "";
      const handlers = studentHandlers(source);
      expect(handlers.length, rel).toBeGreaterThan(0);
      for (const handler of handlers) expect(handler, rel).toContain("requireNoActiveTest(");
    }
  });

  it("keeps Mewmew out of the exam routes and exam screens (M9-02a)", () => {
    expect(studentHandlers(files.find((file) => file.rel === "mewmew/route.ts")?.source ?? "")).toHaveLength(2);
    const screens = join(process.cwd(), "src", "components", "learning", "tests");
    const exam = [
      ...files.filter(({ rel }) => rel.startsWith("exam/")),
      ...readdirSync(screens)
        .filter((name) => name.startsWith("exam-"))
        .map((rel) => ({ rel, source: readFileSync(join(screens, rel), "utf8") })),
    ];
    expect(exam.length).toBeGreaterThan(3);
    expect(exam.filter(({ source }) => /mewmew/i.test(source)).map(({ rel }) => rel)).toEqual([]);
  });

  it("keeps src/lib/exam/* isolated from src/lib/ai/* and src/lib/self-learn/*", () => {
    const examLibDir = join(process.cwd(), "src", "lib", "exam");
    const examLibFiles = walk(examLibDir, (name) => name.endsWith(".ts") || name.endsWith(".tsx"));
    const forbidden = examLibFiles
      .map((path) => ({ rel: relative(process.cwd(), path).split(sep).join("/"), source: readFileSync(path, "utf8") }))
      .filter(({ source }) => /from\s+["']@\/lib\/(ai|self-learn)(\/|["'])/.test(source) || /from\s+["']\.\.?\/.*(ai|self-learn)/.test(source))
      .map(({ rel }) => rel);
    expect(forbidden).toEqual([]);
  });

  it("enforces active_test_lock() in RLS SELECT policies for tutor_messages, mewmew_messages, student_memory, and self-learning tables", () => {
    const schema = readFileSync(join(process.cwd(), "supabase", "schema.sql"), "utf8");
    for (const policy of [
      "tutor_messages_own",
      "mewmew_messages_own",
      "student_memory_own",
      "knowledge_items_read",
      "exercise_sets_read",
      "questions_read",
      "exercise_attempts_read",
      "exercise_responses_read",
      "vocab_memory_read",
    ]) {
      const match = schema.match(new RegExp(`create policy ${policy} on [^;]+;`, "i"));
      expect(match, `policy ${policy} missing in schema.sql`).not.toBeNull();
      expect(match?.[0].toLowerCase(), `policy ${policy} missing active_test_lock()`).toContain("not (select public.active_test_lock())");
    }
    // Private answers must never be granted to authenticated/anon; RPCs have fixed search_path and service_role-only grants.
    const migration = readFileSync(join(process.cwd(), "supabase", "migrations", "202612210401_self_learn_kb_and_exercises.sql"), "utf8");
    for (const sql of [schema, migration]) {
      const lower = sql.toLowerCase();
      expect(lower).toContain("revoke all on table learning_private.question_answers from public, anon, authenticated, service_role;");
      expect(lower).not.toContain("grant select on table learning_private.question_answers to authenticated");
      for (const fn of ["public.upsert_question_answers(p_rows jsonb)", "public.get_question_answers(p_question_ids uuid[])"]) {
        const idx = lower.indexOf(fn);
        expect(idx, `${fn} missing`).toBeGreaterThan(-1);
        expect(lower.slice(idx, idx + 400)).toContain("security definer set search_path = ''");
      }
      expect(lower).toMatch(/revoke all on function\s+public\.upsert_question_answers\(jsonb\),\s+public\.get_question_answers\(uuid\[\]\)\s+from public, anon, authenticated, service_role;/);
      expect(lower).toMatch(/grant execute on function\s+public\.upsert_question_answers\(jsonb\),\s+public\.get_question_answers\(uuid\[\]\)\s+to service_role;/);
    }
  });
});
