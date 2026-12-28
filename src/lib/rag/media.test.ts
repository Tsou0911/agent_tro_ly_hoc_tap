import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const sttModelMock = vi.fn((): string | null => null);
const transcribeMock = vi.fn();
vi.mock("../llm/client", () => ({
  sttModel: () => sttModelMock(),
  transcribe: (...args: unknown[]) => transcribeMock(...args),
}));

// pdf.js is not exercised here: the fake holds two pages.
const pdfPages = [
  [{ str: "Unit one", transform: [0, 0, 0, 0, 0, 700] }, { str: "grammar", transform: [0, 0, 0, 0, 0, 680] }],
  [{ str: "Unit two ", transform: [0, 0, 0, 0, 0, 700] }, { str: "listening", transform: [0, 0, 0, 0, 0, 700] }],
];
vi.mock("pdf-parse/lib/pdf.js/v1.10.100/build/pdf.js", () => ({
  default: {
    getDocument: async () => ({
      numPages: pdfPages.length,
      getPage: async (number: number) => ({ getTextContent: async () => ({ items: pdfPages[number - 1] }) }),
      destroy: async () => {},
    }),
  },
}));

const { chunkPages, chunkTimed, parseCues, parseDocument } = await import("./parser");

beforeEach(() => {
  sttModelMock.mockReset().mockReturnValue(null);
  transcribeMock.mockReset();
});

describe("chunkPages (M6-04)", () => {
  it("keeps the 1-based page of every chunk and skips empty pages", () => {
    expect(chunkPages(["Trang một.", "", "Trang ba."])).toEqual({
      chunks: ["Trang một.", "Trang ba."],
      meta: [{ page: 1 }, { page: 3 }],
    });
  });
});

describe("chunkTimed (M6-04)", () => {
  it("merges segments up to the target size, keeping first start and last end", () => {
    const segments = [
      { start_ms: 0, end_ms: 1000, text: "aaaa" },
      { start_ms: 1000, end_ms: 2000, text: "bbbb" },
      { start_ms: 2500, end_ms: 4000, text: "cccc" },
      { start_ms: 4000, end_ms: 4000, text: "   " },
    ];
    expect(chunkTimed(segments, 9)).toEqual({
      chunks: ["aaaa bbbb", "cccc"],
      meta: [{ start_ms: 0, end_ms: 2000 }, { start_ms: 2500, end_ms: 4000 }],
    });
  });

  it("returns nothing for no text", () => {
    expect(chunkTimed([])).toEqual({ chunks: [], meta: [] });
  });
});

describe("parseCues (M6-04)", () => {
  it("reads WebVTT with and without hours, dropping header, NOTE and tags", () => {
    const vtt = "WEBVTT\n\nNOTE teacher copy\n\n1\n00:01.500 --> 00:03.000\n<v Anna>Hello <b>there</b>\n\n01:02:03.004 --> 01:02:04.000 align:start\nSecond line\ncontinues\n";
    expect(parseCues(vtt)).toEqual([
      { start_ms: 1500, end_ms: 3000, text: "Hello there" },
      { start_ms: 3723004, end_ms: 3724000, text: "Second line continues" },
    ]);
  });

  it("reads SRT with commas and CRLF, and clamps an end before the start", () => {
    const srt = "1\r\n00:00:05,000 --> 00:00:04,000\r\n{\\an8}Xin chào\r\n\r\n2\r\nbroken --> line\r\nbỏ qua\r\n";
    expect(parseCues(srt)).toEqual([{ start_ms: 5000, end_ms: 5000, text: "Xin chào" }]);
  });
});

describe("parseDocument media (M6-04)", () => {
  it("gives every PDF chunk its page number, with a newline where the baseline moves", async () => {
    const parsed = await parseDocument(new File(["%PDF-fake"], "bai.pdf"));
    expect(parsed).toMatchObject({
      chunks: ["Unit one\ngrammar", "Unit two listening"], meta: [{ page: 1 }, { page: 2 }], kind: "document", durationSeconds: null,
    });
  });

  it("chunks a .vtt transcript with timestamps and its duration", async () => {
    const file = new File(["WEBVTT\n\n00:00.000 --> 00:02.000\nGood morning.\n\n00:02.000 --> 00:07.400\nHow are you?\n"], "bai-nghe.vtt");
    expect(await parseDocument(file)).toEqual({
      chunks: ["Good morning. How are you?"], meta: [{ start_ms: 0, end_ms: 7400 }],
      ext: "vtt", kind: "transcript", durationSeconds: 7,
    });
  });

  it("refuses audio with 422 when no STT model is configured, without calling the provider", async () => {
    await expect(parseDocument(new File([new Uint8Array([1, 2, 3])], "bai.mp3"))).rejects.toMatchObject({ status: 422 });
    expect(transcribeMock).not.toHaveBeenCalled();
  });

  it("transcribes audio once into timed chunks", async () => {
    sttModelMock.mockReturnValue("whisper-1");
    transcribeMock.mockResolvedValue({ segments: [{ start_ms: 0, end_ms: 3000, text: "Listen and repeat." }], durationSeconds: 3 });
    const file = new File([new Uint8Array([1, 2, 3])], "bai.wav");
    expect(await parseDocument(file)).toEqual({
      chunks: ["Listen and repeat."], meta: [{ start_ms: 0, end_ms: 3000 }], ext: "wav", kind: "audio", durationSeconds: 3,
    });
    expect(transcribeMock).toHaveBeenCalledTimes(1);
  });

  it("fails audio with 502 when the provider gives nothing usable", async () => {
    sttModelMock.mockReturnValue("whisper-1");
    transcribeMock.mockResolvedValue(null);
    await expect(parseDocument(new File([new Uint8Array([1])], "bai.mp3"))).rejects.toMatchObject({ status: 502 });
  });
});

it("reads hostile cue text in linear time", () => {
  const started = performance.now();
  parseCues("00:00:01,000 --> 00:00:02,000\n" + "<".repeat(900_000));
  parseCues("1".repeat(900_000) + " --> 00:00:02,000\nx");
  expect(performance.now() - started).toBeLessThan(2000); // took minutes
});
