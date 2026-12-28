import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { ok: true, role: "student" };
vi.mock("@/lib/supabase/config", () => ({ configured: () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { exchangeCodeForSession: async () => (state.ok ? { data: { user: { id: "u1" } }, error: null } : { data: { user: null }, error: { message: "bad" } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: state.role } }) }) }) }),
  }),
}));

const { GET } = await import("./route");
const location = async (query: string) => (await GET(new NextRequest("http://localhost:3000/auth/callback" + query))).headers.get("location");

beforeEach(() => Object.assign(state, { ok: true, role: "student" }));

describe("/auth/callback", () => {
  it("redirects without naming a host, so the session cookie is kept", async () => {
    expect(await location("?code=c&next=/join/23ff8c83")).toBe("/join/23ff8c83");
    expect(await location("?code=c")).toBe("/student");
    state.role = "teacher";
    expect(await location("?code=c&next=/join/23ff8c83")).toBe("/teacher");
  });

  it("never redirects to another site", async () => {
    expect(await location("?code=c&next=//evil.example/join/23ff8c83")).toBe("/student");
  });

  it("opens the new-password page from a reset link, or asks for a new link", async () => {
    expect(await location("?code=c&next=/reset-password")).toBe("/reset-password");
    state.ok = false;
    expect(await location("?code=c&next=/reset-password")).toBe("/forgot-password?retry=1");
  });

  it("sends a failed confirmation to login and keeps the invite", async () => {
    state.ok = false;
    expect(await location("?code=c&next=/join/23ff8c83")).toBe("/login?confirm=retry&next=%2Fjoin%2F23ff8c83");
  });
});
