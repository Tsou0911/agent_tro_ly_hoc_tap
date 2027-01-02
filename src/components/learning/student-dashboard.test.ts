import { describe, expect, it } from "vitest"
import { computeClassSummaries } from "./student-dashboard-data"

describe("computeClassSummaries (Student V2 class-first dashboard)", () => {
  const now = Date.parse("2026-12-21T12:00:00+07:00")

  it("does not call tests late that were due before the student joined the class", () => {
    const { classes, urgent } = computeClassSummaries({
      groups: [{ id: "g", name: "A", language: "English" }],
      tests: ["2026-12-01", "2026-12-20"].map(day => ({ id: day, group_id: "g", title: day, due_date: day + "T10:00:00+07:00", created_at: "2026-11-01T00:00:00Z" })),
      attempts: [], materials: [], completions: [], aims: [],
      joined: [{ group_id: "g", joined_at: "2026-12-10T00:00:00Z" }],
    }, now)
    expect(classes[0]).toMatchObject({ overdueCount: 1, unsubmittedCount: 1 })
    expect(urgent.map(u => u.testId)).toEqual(["2026-12-20"])
  })

  it("computes overdue, due soon (<=48h), unsubmitted, and new items (<=7d) and sorts urgent classes first", () => {
    const groups = [
      { id: "g-calm", name: "German A1", language: "Tiếng Đức" },
      { id: "g-urgent", name: "Japanese N3", language: "Tiếng Nhật" },
      { id: "g-new", name: "English B2", language: "Tiếng Anh" },
    ]
    const tests = [
      // g-urgent: 1 overdue unsubmitted + 1 due in 12h unsubmitted + 1 already submitted
      { id: "t-over", group_id: "g-urgent", title: "Kanji Quiz 1", due_date: "2026-12-20T10:00:00+07:00", created_at: "2026-12-10T10:00:00+07:00" },
      { id: "t-soon", group_id: "g-urgent", title: "Listening Unit 4", due_date: "2026-12-22T00:00:00+07:00", created_at: "2026-12-19T10:00:00+07:00" },
      { id: "t-done", group_id: "g-urgent", title: "Grammar Check", due_date: "2026-12-21T18:00:00+07:00", created_at: "2026-12-18T10:00:00+07:00" },
      // g-new: 1 new test due in 5 days
      { id: "t-new", group_id: "g-new", title: "Essay Draft", due_date: "2026-12-26T12:00:00+07:00", created_at: "2026-12-20T09:00:00+07:00" },
    ]
    const attempts = [
      { test_id: "t-done", status: "submitted", submitted_at: "2026-12-20T15:00:00+07:00" },
    ]
    const materials = [
      // g-new: 1 newly released material (uncompleted) + 1 completed material
      { id: "m-1", group_id: "g-new", title: "Unit 5 PDF", release_at: "2026-12-19T08:00:00+07:00", created_at: "2026-12-01T08:00:00+07:00" },
      { id: "m-2", group_id: "g-new", title: "Unit 4 PDF", release_at: null, created_at: "2026-12-19T08:00:00+07:00" },
    ]
    const completions = [
      { material_id: "m-2", group_id: "g-new" },
    ]
    const aims = [
      { id: "a-1", group_id: "g-calm", title: "Weekly Speaking", end_date: "2026-12-28" },
    ]

    const { classes, urgent } = computeClassSummaries({ groups, tests, attempts, materials, completions, aims }, now)

    expect(classes.map(c => c.group.id)).toEqual(["g-urgent", "g-new", "g-calm"])

    const urgentClass = classes[0]
    expect(urgentClass.overdueCount).toBe(1)
    expect(urgentClass.dueSoonCount).toBe(1)
    expect(urgentClass.unsubmittedCount).toBe(2)
    expect(urgentClass.newItemsCount).toBe(1) // t-soon created 2 days ago
    expect(urgentClass.nextDeadline?.title).toBe("Listening Unit 4")

    const newClass = classes[1]
    expect(newClass.overdueCount).toBe(0)
    expect(newClass.dueSoonCount).toBe(0)
    expect(newClass.unsubmittedCount).toBe(1)
    expect(newClass.newItemsCount).toBe(2) // t-new + m-1

    const calmClass = classes[2]
    expect(calmClass.unsubmittedCount).toBe(0)
    expect(calmClass.newItemsCount).toBe(0)

    expect(urgent.map(u => ({ kind: u.kind, testId: u.testId }))).toEqual([
      { kind: "due_soon", testId: "t-soon" },
      { kind: "overdue", testId: "t-over" },
    ])
  })
})
