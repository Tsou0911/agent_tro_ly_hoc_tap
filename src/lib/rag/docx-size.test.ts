import { deflateRawSync } from "node:zlib";
import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { parseDocument } = await import("./parser");

/** A docx: [name, content] entries, deflated, with `document` as its text part. */
function docx(document: string, main = "word/document.xml") {
  const files = [
    ["[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'],
    ["_rels/.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="${main}"/></Relationships>`],
    [main, document],
  ];
  const locals: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const [entry, content] of files) {
    const [name, data] = [Buffer.from(entry), deflateRawSync(Buffer.from(content))];
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(data.length, 18); local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(8, 10); central.writeUInt32LE(data.length, 20); central.writeUInt16LE(name.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, name, data);
    directory.push(central, name);
    offset += 30 + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt32LE(offset, 16);
  return new File([Buffer.concat([...locals, ...directory, end])], "a.docx");
}
const body = (xml: string) => `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${xml}</w:body></w:document>`;

it("reads a normal docx", async () => {
  const { chunks } = await parseDocument(docx(body("<w:p><w:r><w:t>Xin chào lớp học.</w:t></w:r></w:p>".repeat(3000))));
  expect(chunks.join(" ").match(/Xin chào lớp học\./g)?.length).toBeGreaterThanOrEqual(3000);
});

it("refuses a small docx that unpacks into too much, whatever its text part is called", async () => {
  const names = Array.from({ length: 1000 }, (_, i) => `a${i}`);
  for (const xml of [
    "<w:p/>".repeat(1_100_000), // tags
    `<w:p ${names.join(" ")} />`.repeat(2000), // attributes without a value
    `<w:p ${names.join("\u0080")} />`.repeat(2000),
    `<w:p ${names.map((name) => `${name}""`).join("")} />`.repeat(1000), // and without "="
    "a".repeat(65 * 1024 * 1024), // bytes
  ]) {
    const file = docx(body(xml), "word/image1.png");
    expect(file.size).toBeLessThan(500_000);
    await expect(parseDocument(file)).rejects.toMatchObject({ status: expect.toSatisfy((s: number) => s === 413 || s === 422) });
  }
}, 20_000);

it("refuses what is not a docx", async () => {
  await expect(parseDocument(new File(["not a zip"], "a.docx"))).rejects.toMatchObject({ status: 422 });
});

/** A PDF whose page tree declares `count` pages and lists object 3 `kids` times. */
function pdf(count: number, kids: number, kid: string) {
  const objects = ["<</Type/Catalog/Pages 2 0 R>>", `<</Type/Pages/Count ${count}/Kids[${"3 0 R ".repeat(kids)}]>>`, kid];
  let text = "%PDF-1.4\n";
  const at = objects.map((object, i) => { const start = text.length; text += `${i + 1} 0 obj\n${object}\nendobj\n`; return start; });
  const xref = text.length;
  text += `xref\n0 4\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Size 4/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
  return new File([text], "a.pdf");
}

it("refuses a tiny PDF that declares millions of pages", async () => {
  const page = "<</Type/Page/Parent 2 0 R/MediaBox[0 0 9 9]>>";
  await expect(parseDocument(pdf(4_000_000, 1, page))).rejects.toMatchObject({ status: 413 }); // ran out of memory before
});

it("gives up on a PDF whose pages cannot be found", async () => {
  const started = Date.now();
  await expect(parseDocument(pdf(5000, 30_000, "<</Type/Pages/Count 0/Kids[]>>"))).rejects.toMatchObject({ status: 422 });
  expect(Date.now() - started).toBeLessThan(8000); // 34 s before
}, 60_000);
