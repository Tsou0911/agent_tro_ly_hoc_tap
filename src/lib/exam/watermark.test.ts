import { describe, expect, it } from "vitest";
import { clientIp, studentCode, watermarkPositions } from "./watermark";

describe("forensic watermark (M8-03)", () => {
  it("prints a short student code and the client IP from proxy headers", () => {
    expect(studentCode("2b6f0c1e-1111-4222-8333-444455556666")).toBe("2B6F0C1E");
    expect(clientIp(new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }))).toBe("203.0.113.9");
    expect(clientIp(new Headers({ "x-real-ip": "198.51.100.4" }))).toBe("198.51.100.4");
    expect(clientIp(new Headers())).toBe("");
  });

  it("moves to new on-screen positions every tick, deterministically", () => {
    const a = watermarkPositions(0x2b6f0c1e, 1, 3);
    expect(watermarkPositions(0x2b6f0c1e, 1, 3)).toEqual(a);
    expect(watermarkPositions(0x2b6f0c1e, 2, 3)).not.toEqual(a);
    for (const p of [...a, ...watermarkPositions(7, 99, 50)]) {
      expect(p.top).toBeGreaterThanOrEqual(5);
      expect(p.top).toBeLessThanOrEqual(85);
      expect(p.left).toBeGreaterThanOrEqual(2);
      expect(p.left).toBeLessThanOrEqual(62);
    }
  });
});
