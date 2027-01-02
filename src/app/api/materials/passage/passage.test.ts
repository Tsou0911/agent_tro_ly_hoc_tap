import { beforeEach, describe, expect, it, vi } from "vitest";

const GROUP = "44444444-4444-4444-8444-444444444444";
const MATERIAL = "55555555-5555-4555-8555-555555555555";
type Chunk = { id: string; chunk_index: number; content: string; page: number | null };
/** `chunks` and `material` are what the student's RLS lets through: empty when unreleased, locked or of another class. */
const state = { user: "u" as string | null, role: "student", member: true, locked: false, material: { title: "Reading 1" } as { title: string } | null, chunks: [] as Chunk[] };

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user ? { id: state.user } : null }, error: null }) },
    rpc: async () => ({ data: state.locked, error: null }),
    from: (table: string) => {
      let [from, to] = [0, Infinity];
      const c: Record<string, unknown> = { then: (resolve: (v: unknown) => void) => resolve({ data: state.chunks.slice(from, to + 1), error: null }) };
      for (const name of ["select", "eq", "order"]) c[name] = () => c;
      c.range = (a: number, b: number) => { [from, to] = [a, b]; return c; };
      const one: Record<string, unknown> = { profiles: { role: state.role }, groups: { id: GROUP, teacher_id: "t", language: "English" }, memberships: state.member ? { group_id: GROUP } : null, materials: state.material };
      for (const name of ["single", "maybeSingle"]) c[name] = async () => ({ data: one[table] ?? null, error: null });
      return c;
    },
  }),
}));

const { GET } = await import("./route");
const get = (params: Record<string, string> = {}) => GET(new Request(`http://x/api/materials/passage?${new URLSearchParams({ group_id: GROUP, material_id: MATERIAL, ...params })}`));
const chunk = (chunk_index: number, content: string, page: number | null = null): Chunk => ({ id: `c${chunk_index}`, chunk_index, content, page });

beforeEach(() => Object.assign(state, { user: "u", role: "student", member: true, locked: false, material: { title: "Reading 1" }, chunks: [chunk(1, "The history of glass."), chunk(2, "Glass is old.")] }));

describe("GET /api/materials/passage (M9-03)", () => {
  it("returns the whole text with the chunks each part covers", async () => {
    expect(await (await get()).json()).toEqual({ title: "Reading 1", parts: [{ text: "The history of glass.\nGlass is old.", chunk_from: 1, chunk_to: 2 }] });
  });

  it("AC3: reads past 1,000 rows and loses no chunk between the parts", async () => {
    state.chunks = Array.from({ length: 1500 }, (_, i) => chunk(i, `第${i}段。`.repeat(8)));
    const { parts } = await (await get()).json() as { parts: { text: string; chunk_from: number; chunk_to: number }[] };
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.map((part) => part.text).join("\n")).toBe(state.chunks.map((c) => c.content).join("\n"));
    parts.slice(1).forEach((part, i) => expect(part.chunk_from).toBe(parts[i].chunk_to + 1));
    expect(parts.at(-1)!.chunk_to).toBe(1499);
  });

  it("AC2: the same 404 for hidden, foreign and unknown materials; 423 during an exam", async () => {
    Object.assign(state, { chunks: [], material: null });
    const hidden = await get();
    state.material = { title: "Audio without text" };
    const empty = await get();
    expect([hidden.status, empty.status]).toEqual([404, 404]);
    expect(await hidden.json()).toEqual(await empty.json());
    state.locked = true;
    expect((await get()).status).toBe(423);
  });

  it("401 signed out, 403 for teachers and non-members, 400 on a bad id", async () => {
    expect((await get({ material_id: "x" })).status).toBe(400);
    state.member = false;
    expect((await get()).status).toBe(403);
    state.role = "teacher";
    expect((await get()).status).toBe(403);
    state.user = null;
    expect((await get()).status).toBe(401);
  });
});
