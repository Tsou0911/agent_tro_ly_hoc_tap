import { deflateRawSync } from "node:zlib";
import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { checkDocxSize } = await import("./parser");

/** A zip with one deflated entry. */
function zip(content: string) {
  const [name, data] = [Buffer.from("word/document.xml"), deflateRawSync(Buffer.from(content))];
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(data.length, 18); local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(8, 10); central.writeUInt32LE(data.length, 20); central.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 10); end.writeUInt32LE(30 + name.length + data.length, 16);
  return Buffer.concat([local, name, data, central, name, end]);
}

it("refuses a small docx that unpacks into too much, and lets a normal one through", () => {
  expect(() => checkDocxSize(zip("<w:p>Hello</w:p>".repeat(20_000)))).not.toThrow();
  expect(zip("<w:p/>".repeat(1_100_000)).length).toBeLessThan(300_000);
  expect(() => checkDocxSize(zip("<w:p/>".repeat(1_100_000)))).toThrow(); // tags
  expect(() => checkDocxSize(zip("a".repeat(65 * 1024 * 1024)))).toThrow(); // bytes
  expect(() => checkDocxSize(Buffer.from("not a zip"))).toThrow();
});
