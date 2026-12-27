import { expect, it, vi } from "vitest"

vi.mock("server-only", () => ({}))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }))

import { openAims } from "./learning-data"

it("openAims leaves out aims this student finished; a repeating aim needs its last period", async () => {
  const aims = ["mine-done", "other-done", "weekly-running", "weekly-last"].map(id => ({ id, group_id: "g", title: id, end_date: "2999-01-01" }))
  const row = (aim_id: string, student_id: string, periods_elapsed = 1, periods_total = 1) => ({ aim_id, student_id, percent: 100, periods_elapsed, periods_total })
  const query = { select: () => query, in: () => query, gte: async () => ({ data: aims, error: null }) }
  const rpc = async () => ({ data: [row("mine-done", "me"), row("other-done", "you"), row("weekly-running", "me", 1, 4), row("weekly-last", "me", 4, 4)], error: null })
  const { data } = await openAims({ from: () => query, rpc } as never, ["g"], "me")
  expect(data?.map(a => a.id)).toEqual(["other-done", "weekly-running"])
})
