import { describe, expect, it } from "vitest";
import { isStudentNavActive } from "./workspace-nav";

describe("3-item student navigation active-state matching", () => {
  it("highlights Overview only on /student", () => {
    expect(isStudentNavActive("/student", "/student")).toBe(true);
    expect(isStudentNavActive("/student", "/student/self-learn")).toBe(false);
    expect(isStudentNavActive("/student", "/student/classes")).toBe(false);
    expect(isStudentNavActive("/student", "/student/materials")).toBe(false);
  });

  it("highlights Self-learn on /student/self-learn and nested paths", () => {
    expect(isStudentNavActive("/student/self-learn", "/student/self-learn")).toBe(true);
    expect(isStudentNavActive("/student/self-learn", "/student/self-learn/en")).toBe(true);
    expect(isStudentNavActive("/student/self-learn", "/student/classes")).toBe(false);
  });

  it("highlights Classes on /student/classes and all legacy classroom routes", () => {
    for (const path of [
      "/student/classes",
      "/student/materials",
      "/student/practice",
      "/student/tests",
      "/student/tests/test-123",
      "/student/tutor",
    ]) {
      expect(isStudentNavActive("/student/classes", path), path).toBe(true);
      expect(isStudentNavActive("/student", path), path).toBe(false);
      expect(isStudentNavActive("/student/self-learn", path), path).toBe(false);
    }
  });
});
