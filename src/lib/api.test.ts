import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { vi as copy } from "./i18n/vi";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
const captureException = vi.hoisted(() => vi.fn());
vi.mock("@/lib/monitoring/sentry", () => ({ captureException }));
const { checkDb, dbFailure, HttpError, requireGroup, respond } = await import("./api");
const { hasConsent } = await import("./consent");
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

describe("respond error reporting (AUD-02)", () => {
  const log = vi.spyOn(console, "error");
  beforeEach(() => {
    log.mockReset().mockImplementation(() => {});
    captureException.mockReset().mockResolvedValue(true);
  });
  afterEach(() => { vi.useRealTimers(); });

  const failWith = (err: unknown) => respond(async () => { throw err; });
  const body = async (res: Response) => ({ status: res.status, json: await res.json() });
  const unavailable = { status: 500, json: { error: copy.api.serviceUnavailable } };
  const dbError = (code: string, message: string) =>
    ({ code, message, details: "Failing row contains (Nguyen An)", hint: "row hint" });
  const reported = () => JSON.stringify([log.mock.calls, captureException.mock.calls.map(([err, context]) => [err.name, err.message, context])]);

  it("logs and captures an unknown error on one line", async () => {
    expect(await body(await failWith(new TypeError("boom\nsecond line")))).toEqual(unavailable);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]).toHaveLength(1);
    expect(log.mock.calls[0][0]).toMatch(/^server error TypeError code=none boom second line at .+$/);
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureException.mock.calls[0][0].message).toBe("boom second line");
  });

  it("logs and captures an unmapped database error without details or hint", async () => {
    const res = await respond(async () => checkDb(dbError("42P01", 'relation "public.x" does not exist')));
    expect(await body(res)).toEqual({ status: 500, json: { error: copy.api.queryFailed } });
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0][0]).toContain('DatabaseError code=42P01 relation "public.x" does not exist');
    expect(captureException).toHaveBeenCalledWith(expect.any(Error), { code: "42P01", tags: { at: expect.stringMatching(/^at .*api\.test\.ts/) } });
    expect(reported()).not.toMatch(/Nguyen|row hint/);
  });

  it("tells the same database error from two callers apart", async () => {
    async function routeOne() { checkDb(dbError("57014", "statement timeout")); }
    async function routeTwo() { throw dbFailure(dbError("57014", "statement timeout")); }
    await respond(routeOne);
    await respond(routeTwo);
    const [one, two] = captureException.mock.calls.map(([, context]) => context.tags.at);
    expect(one).toMatch(/^at routeOne /);
    expect(two).toMatch(/^at routeTwo /);
  });

  it("keeps the route in the location when Node's own frames come first", async () => {
    const err = new Error("boom");
    err.stack = "Error: boom\n    at helper (/app/a.js:1:1)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)\n    at async /app/api/groups/route.js:2:2";
    await failWith(err);
    expect(captureException.mock.calls[0][1].tags.at).toBe("at helper (/app/a.js:1:1) < at async /app/api/groups/route.js:2:2");
  });

  it("reports an explicit HttpError(500) without cause", async () => {
    expect(await body(await failWith(new HttpError(500, "explicit", "SOME_CODE")))).toEqual({ status: 500, json: { error: "explicit", code: "SOME_CODE" } });
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0][0]).toContain("code=SOME_CODE explicit");
    expect(captureException).toHaveBeenCalledTimes(1);
  });

  it("reports a failed consent lookup as a database error, response unchanged", async () => {
    const query: Record<string, unknown> = { maybeSingle: async () => ({ data: null, error: dbError("23514", "consent lookup failed") }) };
    for (const step of ["select", "eq", "order", "limit"]) query[step] = () => query;
    const db = { from: () => query } as unknown as Ctx["db"];
    expect(await body(await respond(() => hasConsent(db, STUDENT, "exam_telemetry")))).toEqual(unavailable);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0][0]).toContain("DatabaseError code=23514 consent lookup failed");
    expect(reported()).not.toMatch(/Nguyen|row hint/);
  });

  it("keeps only the database code and message as cause", () => {
    try {
      checkDb(dbError("57014", "statement timeout"));
      expect.unreachable();
    } catch (err) {
      expect((err as Error).cause).toEqual({ code: "57014", message: "statement timeout" });
    }
  });

  it.each([
    ["JSON.parse input", () => { JSON.parse('{"answer": "my "private" essay"}'); }],
    ["header value", () => { new Headers({ Authorization: "Bearer private\nkey" }); }],
    ["PostgREST filter", () => checkDb(dbError("PGRST100", '"failed to parse logic tree ((content.ilike.%private%))" (line 1, column 3)'))],
    ["quoted text that looks like a stack frame", () => { throw new Error('bad "x\n\n at private place"'); }],
    ["Postgres data error", () => { throw dbFailure(dbError("22P02", 'invalid input syntax for type uuid: "private"')); }],
    ["tsquery syntax error", () => checkDb(dbError("42601", 'syntax error in tsquery: "private words"'))],
    ["thrown string", () => { throw "private text"; }],
    ["thrown object", () => { throw { message: "private text" }; }],
  ])("does not leak user input: %s", async (_name, action) => {
    expect((await respond(async () => action())).status).toBe(500);
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(reported()).not.toMatch(/private/);
  });

  it("reports nothing for 4xx, invalid input and friendly 502/503 errors", async () => {
    const status = async (err: unknown) => (await failWith(err)).status;
    expect(await status(new HttpError(403, "no"))).toBe(403);
    expect(await status(new HttpError(423, "locked", "EXAM_LOCKED"))).toBe(423);
    expect(await status(z.string().safeParse(1).error)).toBe(400);
    expect(await status(new HttpError(502, "provider"))).toBe(502);
    expect(await status(new HttpError(503, "busy"))).toBe(503);
    for (const [code, expected] of [["42501", 403], ["23505", 409], ["P0001", 400], ["22P02", 400], ["PGRST116", 404]] as const) {
      expect((await respond(async () => checkDb(dbError(code, "x")))).status).toBe(expected);
    }
    expect(log).not.toHaveBeenCalled();
    expect(captureException).not.toHaveBeenCalled();
  });

  it("names the first invalid field, and no field for an unknown key or a failed union", async () => {
    const schema = z.object({ id: z.string().uuid(), at: z.string().datetime({ offset: true }).optional(), note: z.string().default("") }).strict();
    const error = async (input: unknown, by: z.ZodType = schema) => (await (await respond(async () => by.parse(input))).json()).error;
    const field = (name: string) => copy.api.invalidField.replace("{field}", name);
    expect(await error({ id: "x", extra: 1 })).toBe(field("id"));
    expect(await error({ id: GROUP, at: "2026-12-23" })).toBe(field("at"));
    expect(await error({ id: GROUP, extra: 1 })).toBe(copy.api.invalidData);
    expect(await error({}, z.union([schema, z.object({ all: z.literal(true) })]))).toBe(copy.api.invalidData);
    expect(await error({ x: "a" }, z.record(z.string().uuid(), z.string()))).toBe(field("x"));
    // Postgres gen_random_uuid() ids and timestamptz text pass.
    expect(await (await respond(async () => schema.parse({ id: GROUP, at: "2026-12-23T01:02:03.456789+00:00" }))).json()).toEqual({ id: GROUP, at: "2026-12-23T01:02:03.456789+00:00", note: "" });
  });

  it("keeps the response when captureException rejects or throws", async () => {
    captureException.mockRejectedValueOnce(new Error("sentry down"));
    expect(await body(await failWith(new Error("boom")))).toEqual(unavailable);
    captureException.mockImplementationOnce(() => { throw new Error("sentry broken"); });
    expect(await body(await failWith(new Error("boom")))).toEqual(unavailable);
  });

  it("answers after the timeout when captureException hangs", async () => {
    vi.useFakeTimers();
    captureException.mockReturnValueOnce(new Promise(() => {}));
    const pending = failWith(new Error("boom"));
    await vi.advanceTimersByTimeAsync(1500);
    expect(await body(await pending)).toEqual(unavailable);
  });
});
