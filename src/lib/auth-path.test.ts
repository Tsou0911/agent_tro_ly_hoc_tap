import { describe, expect, it } from "vitest";
import { joinDestination, normalizeJoinCode, roleDestination } from "./auth-path";

describe("invitation and role destinations", () => {
  it("normalizes valid invitation codes and rejects malformed codes", () => {
    expect(normalizeJoinCode(" ab12cd ")).toBe("AB12CD");
    expect(normalizeJoinCode("A1B2C3D4")).toBe("a1b2c3d4");
    expect(normalizeJoinCode("abc1234")).toBeNull();
  });

  it("accepts only local invitation paths", () => {
    expect(joinDestination("/join/ab12cd")).toBe("/join/AB12CD");
    expect(joinDestination("/join/a1b2c3d4")).toBe("/join/a1b2c3d4");
    expect(joinDestination("/join/A1B2C3D4")).toBe("/join/a1b2c3d4");
    expect(joinDestination("//example.com/join/ab12cd")).toBeNull();
    expect(joinDestination("/join/invalid")).toBeNull();
  });

  it("returns only same-role internal destinations after authentication", () => {
    expect(roleDestination("teacher", "/teacher/groups/123?tab=materials")).toBe("/teacher/groups/123?tab=materials");
    expect(roleDestination("student", "/teacher/groups/123")).toBe("/student");
    expect(roleDestination("teacher", "https://example.com/teacher")).toBe("/teacher");
    expect(roleDestination("student", "/join/ab12cd")).toBe("/join/AB12CD");
  });
});
