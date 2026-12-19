import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { chunkPages, chunkText } = await import("./parser");
const { MAX_PART_CHARS, passageParts } = await import("./passage");

const rowsOf = (chunks: string[], pages: (number | null)[] = []) =>
  chunks.map((content, i) => ({ id: `c${i}`, chunk_index: i, content, page: pages[i] ?? null }));
/** Distinct sentences, so a lost or doubled one is noticed. */
const article = (n: number, sentence: (i: number) => string, perParagraph = 6) =>
  Array.from({ length: n }, (_, i) => sentence(i) + ((i + 1) % perParagraph === 0 ? "\n\n" : "")).join("").trim();

const EN = article(150, (i) => `Sentence number ${i} explains how river ${i * 7} changed the valley over time. `).replace(/ \n/g, "\n");
const ZH = article(400, (i) => `第${i}句话说明了城市${i * 3}在过去几十年里的变化和发展。`, 12);
const JA = article(400, (i) => `${i}番目の文は、町${i * 3}が長い時間をかけてどのように変わったかを説明します。`, 12);

describe("passageParts (M9-02a)", () => {
  it.each([["English", EN], ["Chinese", ZH], ["Japanese", JA]])("rebuilds %s text from its overlapping chunks, every character once", (_name, text) => {
    const chunks = chunkText(text);
    expect(chunks.length).toBeGreaterThan(5);
    expect(chunks.join("").length).toBeGreaterThan(text.length); // the chunks do overlap
    const parts = passageParts(rowsOf(chunks).reverse());
    expect(parts.map((p) => p.text).join("")).toBe(text);
  });

  it("sends up to 16,000 characters as one part", () => {
    const text = EN.slice(0, 11_000);
    expect(passageParts(rowsOf(chunkText(text)))).toHaveLength(1);
    expect(passageParts([])).toEqual([]);
  });

  it("keeps PDF pages in order without gluing them together", () => {
    const { chunks, meta } = chunkPages(["Page one ends here.", "Page two starts here."]);
    expect(passageParts(rowsOf(chunks, meta.map((m) => m.page ?? null)))[0].text).toBe("Page one ends here.\n\nPage two starts here.");
  });

  it("keeps both chunks whole when they share no text, or too little to be an overlap", () => {
    expect(passageParts(rowsOf(["I like tea.", "tea. is nice"]))[0].text).toBe("I like tea.\ntea. is nice");
  });

  it("splits 40,000 characters between chunks, inside the limit, with nothing lost or repeated", () => {
    const text = article(560, (i) => `Sentence number ${i} explains how river ${i * 7} changed the valley over time. `).replace(/ \n/g, "\n");
    expect(text.length).toBeGreaterThan(40_000);
    const rows = rowsOf(chunkText(text));
    const parts = passageParts(rows);
    expect(parts.length).toBeGreaterThan(2);
    for (const part of parts) expect(part.text.length).toBeLessThanOrEqual(MAX_PART_CHARS);
    expect(parts.flatMap((p) => p.chunks.map((c) => c.id))).toEqual(rows.map((r) => r.id));
    expect(parts.map((p) => p.text).join("")).toBe(text);
  });

  it("prefers to split where a page ends", () => {
    const page = (n: number) => article(60, (i) => `Page ${n} sentence ${i} is about the weather in spring. `).replace(/ \n/g, "\n");
    const { chunks, meta } = chunkPages(Array.from({ length: 12 }, (_, n) => page(n)));
    const rows = rowsOf(chunks, meta.map((m) => m.page ?? null));
    const parts = passageParts(rows);
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) {
      expect(part.text.length).toBeLessThanOrEqual(MAX_PART_CHARS);
      expect(part.text).toMatch(/^Page \d+ sentence 0 /);
    }
  });
});
