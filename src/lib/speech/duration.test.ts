import { describe, expect, it } from "vitest";
import { audioSeconds } from "./duration";

function wav(seconds: number, dataSize?: number) {
  const head = Buffer.alloc(44);
  head.write("RIFF", 0, "latin1"); head.write("WAVEfmt ", 8, "latin1");
  head.writeUInt32LE(16, 16); head.writeUInt32LE(32000, 28);
  head.write("data", 36, "latin1"); head.writeUInt32LE(dataSize ?? seconds * 32000, 40);
  return Buffer.concat([head, Buffer.alloc(seconds * 32000)]);
}
/** MPEG 1 Layer III, 44.1 kHz: 128 kbps = 417 bytes, 64 kbps = 208 bytes, 1152 samples each. */
const frame = (kbps: 128 | 64) => { const f = Buffer.alloc(kbps === 128 ? 417 : 208); f.set([0xff, 0xfb, kbps === 128 ? 0x90 : 0x50, 0]); return f; };

describe("audioSeconds", () => {
  it("reads WAV, also when the recorder left the size open", () => {
    expect(audioSeconds(wav(3))).toBe(3);
    expect(audioSeconds(wav(3, 0))).toBe(3);
    expect(audioSeconds(wav(3, 0xffffffff))).toBe(3);
  });

  it("adds up MP3 frames of different bitrates after an ID3 tag", () => {
    const tag = Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 1, 0]), Buffer.alloc(128, 0xff)]);
    const frames = Array.from({ length: 100 }, (_, i) => frame(i % 2 ? 128 : 64));
    expect(audioSeconds(Buffer.concat([tag, ...frames]))).toBeCloseTo((100 * 1152) / 44100, 5);
  });

  it("gives null for other formats and broken files", () => {
    for (const bytes of [[], [1, 2], [0x1a, 0x45, 0xdf, 0xa3], [0xff, 0xff, 0xff, 0xff], [...Buffer.from("RIFF")]]) {
      expect(audioSeconds(Buffer.from(bytes))).toBeNull();
    }
  });
});
