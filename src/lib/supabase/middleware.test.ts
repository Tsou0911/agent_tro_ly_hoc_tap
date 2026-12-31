import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";

vi.mock("./config", () => ({ configured: () => true, settings: () => ({ url: "http://db.test", key: "k" }) }));
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u" } } }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role: "student" }, error: null }) }) }) }),
  }),
}));

const { updateSession } = await import("./middleware");

it("sends a signed-in user from the login page to the page asked for, query included", async () => {
  const target = async (next: string) =>
    (await updateSession(new NextRequest(`http://app.test/login?next=${encodeURIComponent(next)}`))).headers.get("location");
  expect(await target("/student/tests?group=X&tab=1")).toBe("http://app.test/student/tests?group=X&tab=1");
  expect(await target("//evil.test/student")).toBe("http://app.test/student");
});
