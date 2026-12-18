/** M8-03: forensic watermark helpers (pure). */

/** Short code a teacher can match to a student, without printing the full id or name on screen. */
export const studentCode = (studentId: string) => studentId.replace(/-/g, "").slice(0, 8).toUpperCase();

/** First hop of x-forwarded-for (the client as seen by the edge), else x-real-ip. */
export function clientIp(headers: Pick<Headers, "get">): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip")?.trim() || "";
}

/** `count` positions (percent of the viewport) for step `tick`: a small LCG, so every step moves the marks. */
export function watermarkPositions(seed: number, tick: number, count: number): { top: number; left: number }[] {
  let x = (seed * 1_103_515_245 + tick * 12_345 + 1) >>> 0;
  const next = () => (x = (x * 1_664_525 + 1_013_904_223) >>> 0) / 2 ** 32;
  return Array.from({ length: count }, () => ({ top: Math.round(5 + next() * 80), left: Math.round(2 + next() * 60) }));
}
