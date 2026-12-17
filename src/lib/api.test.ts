import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
const { requireGroup } = await import("./api");
type Ctx = Parameters<typeof requireGroup>[0];

const GROUP = "44444444-4444-4444-8444-444444444444";
const TEACHER = "11111111-1111-4111-8111-111111111111";
const STUDENT = "33333333-3333-4333-8333-333333333333";

/** Fake PostgREST: every .eq() filters the table's rows, .maybeSingle() returns the first match. */
function ctx(role: "teacher" | "student", userId: string, memberStatus?: "pending" | "active" | "removed") {
  const tables: Record<string, Record<string, string>[]> = {
    groups: [{ id: GROUP, teacher_id: TEACHER, language: "English" }],
    memberships: memberStatus ? [{ group_id: GROUP, student_id: STUDENT, status: memberStatus }] : [],
  };
  const from = (table: string) => {
    let rows = tables[table];
    const chain = {
      select: () => chain,
      eq: (column: string, value: string) => {
        rows = rows.filter((row) => row[column] === value);
        return chain;
      },
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
    };
    return chain;
  };
  return { db: { from }, user: { id: userId }, role } as unknown as Ctx;
}

const status = (promise: Promise<unknown>) => promise.then(() => 200, (err: { status: number }) => err.status);

describe("requireGroup (M6-01: only active memberships count)", () => {
  it("lets the owning teacher in and blocks another teacher", async () => {
    expect(await status(requireGroup(ctx("teacher", TEACHER), GROUP))).toBe(200);
    expect(await status(requireGroup(ctx("teacher", "22222222-2222-4222-8222-222222222222"), GROUP))).toBe(403);
  });

  it("lets an active student in and blocks pending, removed and non-members", async () => {
    expect(await status(requireGroup(ctx("student", STUDENT, "active"), GROUP))).toBe(200);
    expect(await status(requireGroup(ctx("student", STUDENT, "pending"), GROUP))).toBe(403);
    expect(await status(requireGroup(ctx("student", STUDENT, "removed"), GROUP))).toBe(403);
    expect(await status(requireGroup(ctx("student", STUDENT), GROUP))).toBe(403);
  });
});
