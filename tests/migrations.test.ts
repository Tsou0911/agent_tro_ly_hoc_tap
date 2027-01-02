import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// supabase/README.md: schema.sql installs a fresh project; migrations/ upgrade an existing one.
// Every migration must be re-runnable and must not destroy data, and everything it creates must also be in schema.sql.
const DIR = "supabase/migrations";
const names = readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort();
const strip = (sql: string) => sql.replace(/--[^\n]*/g, "").toLowerCase();
const schema = strip(readFileSync("supabase/schema.sql", "utf8"));
const migrations = names.map((name) => ({ name, raw: readFileSync(`${DIR}/${name}`, "utf8"), sql: strip(readFileSync(`${DIR}/${name}`, "utf8")) }));

const all = (sql: string, re: RegExp) => [...sql.matchAll(re)].map((m) => m[1]);
const ident = String.raw`([a-z0-9_."]+)`;

/** Policies, tables or functions whose last statement over all migrations, in order, is a drop: schema.sql must not have them. */
function droppedLast(kind: "policy" | "table" | "function", sqls: string[]) {
  const last = new Map<string, string>();
  for (const [, verb, name] of sqls.join("\n").matchAll(new RegExp(String.raw`(create|drop) (?:or replace )?${kind} (?:if (?:not )?exists )?${ident}`, "g"))) last.set(name, verb);
  return [...last].filter(([, verb]) => verb === "drop").map(([name]) => name);
}
const sqls = migrations.map((m) => m.sql);
const dropped = droppedLast("policy", sqls);
const droppedTables = droppedLast("table", sqls);
const droppedFunctions = droppedLast("function", sqls);

describe("supabase migrations", () => {
  it("are named <12-digit version>_<slug>.sql with unique versions", () => {
    for (const name of names) expect(name).toMatch(/^\d{12}_[a-z0-9_]+\.sql$/);
    const versions = names.map((n) => n.slice(0, 12));
    expect(new Set(versions).size).toBe(versions.length);
  });

  it.each(migrations)("$name runs in one transaction", ({ sql }) => {
    expect(sql.trim().startsWith("begin;")).toBe(true);
    expect(sql.trim().endsWith("commit;")).toBe(true);
  });

  it.each(migrations)("$name is re-runnable", ({ sql }) => {
    const problems: string[] = [];
    for (const t of all(sql, new RegExp(String.raw`create table (?!if not exists)${ident}`, "g"))) problems.push(`create table ${t} needs if not exists`);
    for (const t of all(sql, new RegExp(String.raw`create (?:unique )?index (?!if not exists)${ident}`, "g"))) problems.push(`create index ${t} needs if not exists`);
    for (const c of all(sql, /add column (?!if not exists)([a-z0-9_]+)/g)) problems.push(`add column ${c} needs if not exists`);
    for (const f of all(sql, new RegExp(String.raw`create function ${ident}\s*\(`, "g")))
      if (!sql.includes(`drop function if exists ${f}(`)) problems.push(`create function ${f} needs a preceding drop function if exists`);
    for (const p of all(sql, /create policy ([a-z0-9_"]+)/g))
      if (!sql.includes(`drop policy if exists ${p} `)) problems.push(`create policy ${p} needs a preceding drop policy if exists`);
    for (const c of all(sql, /add constraint ([a-z0-9_]+)/g))
      if (!sql.includes(`drop constraint if exists ${c}`)) problems.push(`add constraint ${c} needs a preceding drop constraint if exists`);
    for (const t of all(sql, new RegExp(String.raw`create trigger ${ident}`, "g")))
      if (!sql.includes(`drop trigger if exists ${t} `)) problems.push(`create trigger ${t} needs a preceding drop trigger if exists`);
    expect(problems).toEqual([]);
  });

  it.each(migrations)("$name does not destroy data unless marked", ({ raw }) => {
    const risky = raw
      .split("\n")
      .filter((line) => /\b(drop table|drop column|truncate|delete from)\b/i.test(line) && !/--\s*destructive:\s*ok/i.test(line));
    expect(risky).toEqual([]);
  });

  it.each(migrations)("$name only creates objects that schema.sql also has", ({ sql }) => {
    const created = [
      ...all(sql, new RegExp(String.raw`create (?:or replace )?function ${ident}\s*\(`, "g")).filter((f) => !droppedFunctions.includes(f)).map((f) => `function ${f}(`),
      ...all(sql, new RegExp(String.raw`create table (?:if not exists )?${ident}`, "g")).filter((t) => !droppedTables.includes(t)).map((t) => `table ${t}`),
      ...all(sql, /create policy ([a-z0-9_"]+)/g).filter((p) => !dropped.includes(p)).map((p) => `policy ${p}`),
      ...all(sql, /add constraint ([a-z0-9_]+)/g).map((c) => `constraint ${c}`),
      ...all(sql, /add column (?:if not exists )?([a-z0-9_]+)/g).map((c) => ` ${c} `),
    ];
    const short = (s: string) => s.replace(/^(function|table) [a-z_]+\./, "$1 ");
    const missing = created.filter((needle) => !schema.includes(needle) && !schema.includes(short(needle)));
    expect(missing).toEqual([]);
  });

  it("only what a drop removed last counts as removed, and schema.sql no longer creates it", () => {
    expect(droppedLast("policy", ["drop policy if exists a on t; create policy a on t;", "create policy b on t;", "drop policy if exists b on t;"])).toEqual(["b"]);
    expect(dropped).toContain("exam_audio_teacher_upload");
    expect(dropped.filter((p) => schema.includes(`create policy ${p} `))).toEqual([]);
    expect(droppedTables).toContain("public.student_annotations");
    expect(droppedTables.filter((t) => schema.includes(`create table ${t} `))).toEqual([]);
    expect(droppedFunctions.filter((f) => schema.includes(`function ${f}(`))).toEqual([]);
  });
});
