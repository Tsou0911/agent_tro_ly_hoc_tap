import { describe, expect, it } from "vitest";
import { createsCycle } from "./materials";

const rows = [
  { id: "a", prerequisite_id: null },
  { id: "b", prerequisite_id: "a" },
  { id: "c", prerequisite_id: "b" },
  { id: "x", prerequisite_id: "y" },
  { id: "y", prerequisite_id: "x" },
];

describe("createsCycle (M6-06)", () => {
  it("allows a chain and clearing the prerequisite", () => {
    expect(createsCycle(rows, "c", "a")).toBe(false);
    expect(createsCycle(rows, "b", null)).toBe(false);
  });

  it("refuses a material as its own prerequisite and a loop back through the chain", () => {
    expect(createsCycle(rows, "a", "a")).toBe(true);
    expect(createsCycle(rows, "a", "c")).toBe(true);
  });

  it("stops on an older loop that does not pass through the material", () => {
    expect(createsCycle(rows, "c", "x")).toBe(false);
  });
});
