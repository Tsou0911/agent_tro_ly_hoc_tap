import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

// Rule 12 / M7-07: every student handler of a learning or AI route must call requireNoActiveTest (→ 423 during an exam).
// Allowed without it: the test/exam routes themselves, consent (it opens the exam) and joining a class.
const EXEMPT = [/^tests\//, /^exam\//, /^consents\//, /^groups\/route\.ts$/];
const API = join(process.cwd(), "src", "app", "api");

function routes(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? routes(path) : name === "route.ts" ? [path] : [];
  });
}

/** Each exported handler body that lets students in: session("student"), or session() with a student branch. */
function studentHandlers(source: string) {
  return source.split(/(?=^export (?:async )?function )/m).filter((part) =>
    part.startsWith("export") && (part.includes('session("student")') || (part.includes("session()") && part.includes('"student"'))),
  );
}

describe("exam lock on learning/AI routes (M7-07)", () => {
  const files = routes(API).map((path) => ({ rel: relative(API, path).split(sep).join("/"), source: readFileSync(path, "utf8") }));

  it("is called by every student handler outside the exam routes", () => {
    const missing = files
      .filter(({ rel }) => !EXEMPT.some((rule) => rule.test(rel)))
      .flatMap(({ rel, source }) => studentHandlers(source)
        .filter((handler) => !handler.includes("requireNoActiveTest(") && !/^export (?:async )?function GET/.test(handler))
        .map((handler) => `${rel} ${handler.match(/function (\w+)/)?.[1]}`));
    expect(missing).toEqual([]);
  });

  it("covers the tutor and practice reads too", () => {
    for (const rel of ["chat/route.ts", "practice/route.ts", "mewmew/route.ts"]) {
      const source = files.find((file) => file.rel === rel)?.source ?? "";
      for (const handler of studentHandlers(source)) expect(handler, rel).toContain("requireNoActiveTest(");
    }
  });

  it("keeps Mewmew out of the exam routes and exam screens (M9-02a)", () => {
    expect(studentHandlers(files.find((file) => file.rel === "mewmew/route.ts")?.source ?? "")).toHaveLength(2);
    const screens = join(process.cwd(), "src", "components", "learning", "tests");
    const exam = [
      ...files.filter(({ rel }) => rel.startsWith("exam/")),
      ...readdirSync(screens).filter((name) => name.startsWith("exam-")).map((rel) => ({ rel, source: readFileSync(join(screens, rel), "utf8") })),
    ];
    expect(exam.length).toBeGreaterThan(3);
    expect(exam.filter(({ source }) => /mewmew/i.test(source)).map(({ rel }) => rel)).toEqual([]);
  });
});
