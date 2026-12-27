import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/i18n/vi", () => import("./i18n/vi"));
vi.mock("@/lib/api", () => import("./api"));

const createClientMock = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: createClientMock,
}));

const { PATCH: patchEscalation, POST: postEscalation } = await import("../app/api/escalations/route");
const { GET: getTests, POST: postTests, PATCH: patchTests } = await import("../app/api/tests/route");
const { GET: getAims, POST: postAim, PUT: putReflection } = await import("../app/api/aims/route");

const TEACHER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_TEACHER_ID = "22222222-2222-4222-8222-222222222222";
const STUDENT_ID = "33333333-3333-4333-8333-333333333333";
const OTHER_STUDENT_ID = "99999999-9999-4999-8999-999999999999";
const GROUP_ID = "44444444-4444-4444-8444-444444444444";
const ESCALATION_ID = "55555555-5555-4555-8555-555555555555";
const TEST_ID = "66666666-6666-4666-8666-666666666666";
const ATTEMPT_ID = "77777777-7777-4777-8777-777777777777";
const QUESTION_ID = "88888888-8888-4888-8888-888888888888";

interface SecurityMockOpts {
  userId?: string | null;
  role?: "teacher" | "student";
  groupTeacherId?: string | null;
  isStudentMember?: boolean;
  escalationRow?: { id: string; group_id: string; status: "open" | "answered" } | null;
  testRow?: { id: string; group_id: string; due_date?: string } | null;
  attemptRow?: { id: string; test_id: string } | null;
  rpcData?: unknown;
}

function setupSecurityDb(opts: SecurityMockOpts = {}) {
  const {
    userId = TEACHER_ID,
    role = "teacher",
    groupTeacherId = TEACHER_ID,
    isStudentMember = true,
    escalationRow = { id: ESCALATION_ID, group_id: GROUP_ID, status: "open" },
    testRow = { id: TEST_ID, group_id: GROUP_ID },
    attemptRow = { id: ATTEMPT_ID, test_id: TEST_ID },
    rpcData = null,
  } = opts;

  const escalationUpdateMock = vi.fn(() => ({
    eq: () => ({
      eq: () => ({
        eq: (_column: string, status: string) => ({
          select: () => ({
            maybeSingle: () => Promise.resolve({ data: escalationRow?.status === status ? { id: ESCALATION_ID } : null, error: null }),
          }),
        }),
      }),
    }),
  }));

  const testUpdateMock = vi.fn(() => ({
    eq: () => ({
      eq: () => ({
        select: () => ({
          single: () => Promise.resolve({ data: { id: TEST_ID }, error: null }),
        }),
      }),
    }),
  }));

  const rpcMock = vi.fn((fn: string) =>
    Promise.resolve({ data: fn === "active_test_lock" ? false : rpcData, error: null }),
  );

  const fromMock = vi.fn((table: string) => {
    if (table === "profiles") {
      return {
        select: () => ({
          eq: () => ({
            single: () => Promise.resolve({ data: { role }, error: null }),
          }),
        }),
      };
    }
    if (table === "groups") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({
                data: groupTeacherId ? { id: GROUP_ID, teacher_id: groupTeacherId, language: "English" } : null,
                error: null,
              }),
          }),
        }),
      };
    }
    if (table === "memberships") {
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: () =>
                  Promise.resolve({
                    data: isStudentMember ? { group_id: GROUP_ID } : null,
                    error: null,
                  }),
              }),
            }),
          }),
        }),
      };
    }
    if (table === "escalations") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () => Promise.resolve({ data: escalationRow, error: null }),
          }),
        }),
        update: escalationUpdateMock,
      };
    }
    if (table === "tests") {
      const listChain = {
        eq: () => listChain,
        order: () => Promise.resolve({ data: testRow ? [testRow] : [], error: null }),
      };
      return {
        select: (cols?: string) =>
          cols === "*"
            ? listChain
            : {
                eq: () => ({
                  maybeSingle: () => Promise.resolve({ data: testRow, error: null }),
                }),
              },
        update: testUpdateMock,
      };
    }
    if (table === "test_attempts") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () => Promise.resolve({ data: attemptRow, error: null }),
          }),
        }),
      };
    }
    if (table === "test_questions") {
      throw new Error("Direct query to test_questions is forbidden in API routes!");
    }
    throw new Error(`Unexpected table access: ${table}`);
  });

  const db = {
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: userId ? { id: userId } : null },
        error: null,
      }),
    },
    rpc: rpcMock,
    from: fromMock,
  };

  createClientMock.mockResolvedValue(db);

  return { db, fromMock, rpcMock, escalationUpdateMock, testUpdateMock };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Security Audit — Escalations API (Hard Rules 1 & 8)", () => {
  it("PATCH /api/escalations rejects unauthenticated users (401) and students (403)", async () => {
    setupSecurityDb({ userId: null });
    const unauth = await patchEscalation(
      new Request("http://localhost/api/escalations", {
        method: "PATCH",
        body: JSON.stringify({ id: ESCALATION_ID, teacher_reply: "Xem mục 2 tài liệu nhé." }),
      }),
    );
    expect(unauth.status).toBe(401);

    const studentMocks = setupSecurityDb({ userId: STUDENT_ID, role: "student" });
    const forbidden = await patchEscalation(
      new Request("http://localhost/api/escalations", {
        method: "PATCH",
        body: JSON.stringify({ id: ESCALATION_ID, teacher_reply: "Tự trả lời" }),
      }),
    );
    expect(forbidden.status).toBe(403);
    expect(studentMocks.escalationUpdateMock).not.toHaveBeenCalled();
  });

  it("PATCH & POST /api/escalations reject unknown extra fields via zod .strict() (400)", async () => {
    const teacherMocks = setupSecurityDb();
    const badPatch = await patchEscalation(
      new Request("http://localhost/api/escalations", {
        method: "PATCH",
        body: JSON.stringify({
          id: ESCALATION_ID,
          teacher_reply: "Phản hồi hợp lệ",
          status: "open",
        }),
      }),
    );
    expect(badPatch.status).toBe(400);
    expect(teacherMocks.escalationUpdateMock).not.toHaveBeenCalled();

    setupSecurityDb({ userId: STUDENT_ID, role: "student" });
    const badPost = await postEscalation(
      new Request("http://localhost/api/escalations", {
        method: "POST",
        body: JSON.stringify({
          group_id: GROUP_ID,
          question: "Em hỏi ngữ pháp bài 1",
          student_id: OTHER_STUDENT_ID,
        }),
      }),
    );
    expect(badPost.status).toBe(400);
  });

  it("PATCH /api/escalations blocks another group's teacher (403) before touching update, and allows group owner (200)", async () => {
    const otherTeacherMocks = setupSecurityDb({
      userId: TEACHER_ID,
      role: "teacher",
      groupTeacherId: OTHER_TEACHER_ID,
    });
    const denied = await patchEscalation(
      new Request("http://localhost/api/escalations", {
        method: "PATCH",
        body: JSON.stringify({ id: ESCALATION_ID, teacher_reply: "Can thiệp lớp khác" }),
      }),
    );
    expect(denied.status).toBe(403);
    expect(otherTeacherMocks.escalationUpdateMock).not.toHaveBeenCalled();

    setupSecurityDb({ escalationRow: null });
    const missing = await patchEscalation(
      new Request("http://localhost/api/escalations", {
        method: "PATCH",
        body: JSON.stringify({ id: ESCALATION_ID, teacher_reply: "Không tồn tại" }),
      }),
    );
    expect(missing.status).toBe(404);

    const ownerMocks = setupSecurityDb({
      userId: TEACHER_ID,
      role: "teacher",
      groupTeacherId: TEACHER_ID,
    });
    const ok = await patchEscalation(
      new Request("http://localhost/api/escalations", {
        method: "PATCH",
        body: JSON.stringify({ id: ESCALATION_ID, teacher_reply: "Em xem đoạn 3 nhé." }),
      }),
    );
    expect(ok.status).toBe(200);
    await expect(ok.json()).resolves.toEqual({ id: ESCALATION_ID });
    expect(ownerMocks.escalationUpdateMock).toHaveBeenCalledTimes(1);

    setupSecurityDb({ escalationRow: { id: ESCALATION_ID, group_id: GROUP_ID, status: "answered" } });
    const again = await patchEscalation(
      new Request("http://localhost/api/escalations", {
        method: "PATCH",
        body: JSON.stringify({ id: ESCALATION_ID, teacher_reply: "Từ một tab cũ." }),
      }),
    );
    expect(again.status).toBe(409);
  });
});

describe("Security Audit — Tests API (Hard Rules 1, 3 & 8)", () => {
  it("PATCH /api/tests rejects students (403) and unknown fields (400) for both publish and grade", async () => {
    const studentMocks = setupSecurityDb({ userId: STUDENT_ID, role: "student" });
    const studentPublish = await patchTests(
      new Request("http://localhost/api/tests", {
        method: "PATCH",
        body: JSON.stringify({ test_id: TEST_ID, is_published: true }),
      }),
    );
    expect(studentPublish.status).toBe(403);
    expect(studentMocks.testUpdateMock).not.toHaveBeenCalled();

    setupSecurityDb({ userId: STUDENT_ID, role: "student" });
    const studentGrade = await patchTests(
      new Request("http://localhost/api/tests", {
        method: "PATCH",
        body: JSON.stringify({ id: ATTEMPT_ID, teacher_score: 100 }),
      }),
    );
    expect(studentGrade.status).toBe(403);

    setupSecurityDb({ userId: TEACHER_ID, role: "teacher" });
    const extraPublish = await patchTests(
      new Request("http://localhost/api/tests", {
        method: "PATCH",
        body: JSON.stringify({ test_id: TEST_ID, is_published: true, group_id: GROUP_ID }),
      }),
    );
    expect(extraPublish.status).toBe(400);
  });

  it("PATCH /api/tests (publish & grade) blocks teachers who do not own the test's group (403)", async () => {
    const wrongOwnerPublish = setupSecurityDb({
      userId: TEACHER_ID,
      role: "teacher",
      groupTeacherId: OTHER_TEACHER_ID,
    });
    const publishDenied = await patchTests(
      new Request("http://localhost/api/tests", {
        method: "PATCH",
        body: JSON.stringify({ test_id: TEST_ID, is_published: true }),
      }),
    );
    expect(publishDenied.status).toBe(403);
    expect(wrongOwnerPublish.testUpdateMock).not.toHaveBeenCalled();

    const wrongOwnerGrade = setupSecurityDb({
      userId: TEACHER_ID,
      role: "teacher",
      groupTeacherId: OTHER_TEACHER_ID,
    });
    const gradeDenied = await patchTests(
      new Request("http://localhost/api/tests", {
        method: "PATCH",
        body: JSON.stringify({ id: ATTEMPT_ID, teacher_score: 85 }),
      }),
    );
    expect(gradeDenied.status).toBe(403);
    expect(wrongOwnerGrade.rpcMock).not.toHaveBeenCalled();

    const ownerGrade = setupSecurityDb({
      userId: TEACHER_ID,
      role: "teacher",
      groupTeacherId: TEACHER_ID,
    });
    const gradeOk = await patchTests(
      new Request("http://localhost/api/tests", {
        method: "PATCH",
        body: JSON.stringify({ id: ATTEMPT_ID, teacher_score: 88 }),
      }),
    );
    expect(gradeOk.status).toBe(200);
    expect(ownerGrade.rpcMock).toHaveBeenCalledWith("grade_attempt", {
      p_attempt_id: ATTEMPT_ID,
      p_score: 88,
    });
  });

  it("refuses to publish a test whose due date has passed, or a section no question belongs to", async () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    const send = (method: string, body: unknown) => new Request("http://localhost/api/tests", { method, body: JSON.stringify(body) });
    const mocks = setupSecurityDb({ testRow: { id: TEST_ID, group_id: GROUP_ID, due_date: past }, rpcData: TEST_ID });
    expect((await patchTests(send("PATCH", { test_id: TEST_ID, is_published: true }))).status).toBe(400);
    expect(mocks.testUpdateMock).not.toHaveBeenCalled();
    const test = { group_id: GROUP_ID, title: "T", questions: [{ question_type: "short_answer", prompt: "Q", correct_answer: "a", points: 1 }] };
    expect((await postTests(send("POST", { ...test, due_date: past }))).status).toBe(400);
    expect((await postTests(send("POST", { ...test, due_date: past, is_published: false }))).status).toBe(200);
    expect((await postTests(send("POST", { ...test, sections: [{ title: "Reading", passage: "Text" }] }))).status).toBe(400);
    expect((await postTests(send("POST", test))).status).toBe(200);
  });

  it("GET /api/tests?test_id=... uses list_test_questions RPC, never queries test_questions, and strips answer keys", async () => {
    const mocks = setupSecurityDb({
      userId: STUDENT_ID,
      role: "student",
      rpcData: [
        {
          id: QUESTION_ID,
          test_id: TEST_ID,
          order_index: 1,
          question_type: "mcq",
          prompt: "Choose the polite greeting:",
          options: ["Bonjour", "Salut"],
          points: 5,
          // Simulate accidental extra columns to verify defense-in-depth projection
          correct_answer: "Bonjour",
          rubric: "Secret rubric",
        },
      ],
    });

    const res = await getTests(new Request(`http://localhost/api/tests?test_id=${TEST_ID}`));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { questions: Array<Record<string, unknown>> };
    expect(mocks.rpcMock).toHaveBeenCalledWith("list_test_questions", { p_test_id: TEST_ID });
    expect(mocks.fromMock).not.toHaveBeenCalledWith("test_questions");
    expect(body.questions).toHaveLength(1);
    expect(body.questions[0]).not.toHaveProperty("correct_answer");
    expect(body.questions[0]).not.toHaveProperty("rubric");
  });

  it("POST /api/tests enforces auth before parsing JSON body and GET /api/tests?group_id=... enforces requireGroup", async () => {
    setupSecurityDb({ userId: null });
    const unauthPost = await postTests(
      new Request("http://localhost/api/tests", {
        method: "POST",
        body: "{malformed-json",
      }),
    );
    expect(unauthPost.status).toBe(401);

    setupSecurityDb({
      userId: STUDENT_ID,
      role: "student",
      isStudentMember: false,
    });
    const nonMemberTests = await getTests(new Request(`http://localhost/api/tests?group_id=${GROUP_ID}`));
    expect(nonMemberTests.status).toBe(403);
  });
});

describe("Security Audit — Aims API & requireGroup membership (Hard Rules 1, 2 & 8)", () => {
  it("rejects extra fields on POST/PUT /api/aims (400) and filters student aim progress to caller only", async () => {
    setupSecurityDb({ userId: TEACHER_ID, role: "teacher" });
    const extraAim = await postAim(
      new Request("http://localhost/api/aims", {
        method: "POST",
        body: JSON.stringify({
          group_id: GROUP_ID,
          title: "Week 1",
          start_date: "2026-11-23",
          end_date: "2026-11-29",
          target_tests: 1,
          injected: true,
        }),
      }),
    );
    expect(extraAim.status).toBe(400);

    // C-20 AC5: a daily aim longer than CHECK aims_cadence_span allows is rejected before any DB write.
    const longDaily = await postAim(
      new Request("http://localhost/api/aims", {
        method: "POST",
        body: JSON.stringify({
          group_id: GROUP_ID, title: "Daily", start_date: "2026-01-01", end_date: "2027-02-05",
          target_listening: 1, cadence: "daily",
        }),
      }),
    );
    expect(longDaily.status).toBe(400);

    setupSecurityDb({ userId: STUDENT_ID, role: "student" });
    const extraReflection = await putReflection(
      new Request("http://localhost/api/aims", {
        method: "PUT",
        body: JSON.stringify({
          group_id: GROUP_ID,
          week_start: "2026-11-23",
          plan_goals: ["Practice speaking"],
          student_id: OTHER_STUDENT_ID,
        }),
      }),
    );
    expect(extraReflection.status).toBe(400);

    setupSecurityDb({
      userId: STUDENT_ID,
      role: "student",
      isStudentMember: true,
      rpcData: [
        { aim_id: "a1", student_id: STUDENT_ID, tests: 1, listening: 0, writing: 0, speaking_mins: 0, percent: 100 },
        { aim_id: "a1", student_id: OTHER_STUDENT_ID, tests: 0, listening: 0, writing: 0, speaking_mins: 0, percent: 0 },
      ],
    });
    const aimsRes = await getAims(new Request(`http://localhost/api/aims?group_id=${GROUP_ID}`));
    expect(aimsRes.status).toBe(200);
    const aimsJson = (await aimsRes.json()) as { progress: Array<{ student_id: string }> };
    expect(aimsJson.progress.map((r) => r.student_id)).toEqual([STUDENT_ID]);
  });
});

describe("Security Audit — SQL Schema & Migration Invariants (Hard Rules 1, 2 & 3)", () => {
  const schemaSql = readFileSync(resolve(process.cwd(), "supabase/schema.sql"), "utf8");
  const migrationSql = readFileSync(
    resolve(process.cwd(), "supabase/migrations/202611260002_security_grants_hardening.sql"),
    "utf8",
  );

  it("locks public.test_questions SELECT RLS strictly to group teachers (no student policy)", () => {
    expect(schemaSql).toContain("alter table public.test_questions enable row level security;");
    const policyMatches = [...schemaSql.matchAll(/create\s+policy\s+\w+\s+on\s+public\.test_questions[\s\S]*?;/gi)];
    expect(policyMatches.length).toBe(1);
    expect(policyMatches[0][0]).toContain("learning_private.is_group_teacher");
    expect(policyMatches[0][0]).not.toContain("is_group_student");
  });

  it("grants service_role least-privilege access for skill_mastery, memberships, materials, and material_chunks", () => {
    for (const sql of [schemaSql, migrationSql]) {
      expect(sql).toMatch(/grant\s+select,\s*insert,\s*update\s+on\s+public\.skill_mastery\s+to\s+service_role\s*;/i);
      expect(sql).toMatch(
        /grant\s+(?:select,\s*)?delete\s+on\s+public\.memberships,\s*public\.materials,\s*public\.material_chunks\s+to\s+service_role\s*;/i,
      );
      expect(sql).not.toMatch(/grant\s+.*on\s+public\.test_questions\s+to\s+service_role/i);
    }
  });
});
