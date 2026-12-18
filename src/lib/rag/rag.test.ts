import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("../api", () => ({
  HttpError: class HttpError extends Error {
    constructor(
      readonly status: number,
      message: string,
      readonly code?: string,
    ) {
      super(message);
    }
  },
  checkDb: (error: { message?: string } | null) => {
    if (error) throw new Error(error.message ?? "db error");
  },
}));

const embedMock = vi.fn();
const embedModelMock = vi.fn((): string | null => null);
vi.mock("../llm/client", () => ({ embed: (...a: unknown[]) => embedMock(...a), embeddingModel: () => embedModelMock() }));
// M6-05: the server client bypasses RLS (material_visible); the retriever must never reach for it.
const adminMock = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => adminMock() }));

const { chunkText, parseDocument, MAX_DOCUMENT_BYTES } = await import("./parser");
const { extractSearchTokens, scoreAndRankChunks, retrieve } = await import("./retriever");

function hasLoneSurrogate(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = s.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      i++;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

describe("chunkText & parseDocument", () => {
  it("returns empty array for empty, whitespace-only, BOM, or null-byte strings", () => {
    expect(chunkText("")).toEqual([]);
    expect(chunkText("   \n\t\r\n  ")).toEqual([]);
    expect(chunkText("\uFEFF\u0000  \n\n \u0000")).toEqual([]);
  });

  it("normalizes NFC and preserves sentence boundaries with overlap continuity", () => {
    const s1 = "Thì hiện tại hoàn thành dùng để diễn tả một hành động bắt đầu trong quá khứ và kéo dài đến hiện tại. ".repeat(3).trim();
    const s2 = "Động từ bất quy tắc cần được ghi nhớ theo bảng ba cột nguyên mẫu, quá khứ đơn và quá khứ phân từ! ".repeat(3).trim();
    const s3 = "Khi đặt câu hỏi nghi vấn, trợ động từ have hoặc has được đảo lên trước chủ ngữ? ".repeat(3).trim();
    const full = `${s1} ${s2} ${s3}`;

    const chunks = chunkText(full, { targetChars: 380, minBreakChars: 180, overlapChars: 60 });
    expect(chunks.length).toBeGreaterThanOrEqual(2);

    // Every non-final chunk should end cleanly at sentence punctuation (. ! ?) rather than mid-word
    for (let i = 0; i < chunks.length - 1; i++) {
      expect(chunks[i]).toMatch(/[.!?]$/);
    }

    // Consecutive chunks share overlapping context from the end of chunk i into the start of chunk i + 1
    for (let i = 0; i < chunks.length - 1; i++) {
      const tailWords = chunks[i]!.split(/\s+/).slice(-4).join(" ");
      expect(chunks[i + 1]!.includes(tailWords)).toBe(true);
    }
  });

  it("handles CJK sentence punctuation and never splits Unicode surrogate pairs", () => {
    const cjk = "今天我们学习汉语语法规则。动词后面可以加上了表示完成！你明白这个句子的意思吗？".repeat(8);
    const cjkChunks = chunkText(cjk, { targetChars: 120, minBreakChars: 60, overlapChars: 20 });
    expect(cjkChunks.length).toBeGreaterThan(1);
    for (let i = 0; i < cjkChunks.length - 1; i++) {
      expect(cjkChunks[i]).toMatch(/[。！？]$/);
      expect(hasLoneSurrogate(cjkChunks[i]!)).toBe(false);
    }

    // Surrogate pair stress test (emoji sequence without spaces)
    const emojiStream = "🌟🧑‍🏫📚".repeat(120);
    const emojiChunks = chunkText(emojiStream, { targetChars: 85, minBreakChars: 45, overlapChars: 15 });
    expect(emojiChunks.length).toBeGreaterThan(2);
    for (const c of emojiChunks) {
      expect(c.length).toBeGreaterThan(0);
      expect(hasLoneSurrogate(c)).toBe(false);
    }
  });

  it("parses UTF-8 .txt and .md files and rejects unsupported extensions", async () => {
    expect(MAX_DOCUMENT_BYTES).toBe(4 * 1024 * 1024);

    const mdContent = "\uFEFF# Bài 1: Ngữ pháp\n\nThì hiện tại đơn diễn tả thói quen hằng ngày.\u0000";
    const mdFile = new File([Buffer.from(mdContent, "utf8")], "grammar.md", { type: "text/markdown" });
    const parsedMd = await parseDocument(mdFile);
    expect(parsedMd.ext).toBe("md");
    expect(parsedMd.chunks).toEqual(["# Bài 1: Ngữ pháp\n\nThì hiện tại đơn diễn tả thói quen hằng ngày."]);

    const txtFile = new File([Buffer.from("Vocabulary list: resilient, articulate, coherent.", "utf8")], "vocab.txt", {
      type: "text/plain",
    });
    const parsedTxt = await parseDocument(txtFile);
    expect(parsedTxt.ext).toBe("txt");
    expect(parsedTxt.chunks).toHaveLength(1);

    const exeFile = new File([Buffer.from("nope")], "script.exe");
    await expect(parseDocument(exeFile)).rejects.toMatchObject({ status: 415 });
  });
});

describe("extractSearchTokens", () => {
  it("removes VI/EN stop-words, drops single-char Latin words, and strips tsquery injection chars", () => {
    const malicious = "What là của & | ! : * ( ) ' \\ a x động từ bất quy tắc (irregular verbs)?";
    const tokens = extractSearchTokens(malicious);

    expect(tokens).not.toContain("what");
    expect(tokens).not.toContain("là");
    expect(tokens).not.toContain("của");
    expect(tokens).not.toContain("a");
    expect(tokens).not.toContain("x");
    expect(tokens).toEqual(expect.arrayContaining(["động", "từ", "bất", "quy", "tắc", "irregular", "verbs"]));

    for (const tok of tokens) {
      expect(tok).toMatch(/^[\p{L}\p{N}]+$/u);
      expect(tok).not.toMatch(/[&|!:*()'\\\s]/);
    }
  });

  it("preserves CJK sequences/bigrams and deduplicates while capping at 20 tokens", () => {
    const cjkTokens = extractSearchTokens("Học 语法规则 语法");
    expect(cjkTokens).toContain("học");
    expect(cjkTokens).toContain("语法规则");
    expect(cjkTokens).toContain("语法");
    expect(cjkTokens).toContain("法规");
    expect(cjkTokens).toContain("规则");

    const manyUniqueWords = Array.from({ length: 35 }, (_, idx) => `concept${idx + 1}`).join(" ");
    const capped = extractSearchTokens(`${manyUniqueWords} concept1 concept2`);
    expect(capped).toHaveLength(20);
    expect(new Set(capped).size).toBe(20);
  });
});

describe("scoreAndRankChunks", () => {
  it("ranks multi-term concept coverage higher than single-term repetition", () => {
    const query = "cách chia động từ khuyết thiếu modal verbs";
    const tokens = extractSearchTokens(query);

    const rows = [
      {
        id: "single-repeat",
        material_id: "mat-1",
        chunk_index: 1,
        content: "Modal modal modal modal modal modal modal modal trong câu tiếng Anh.",
      },
      {
        id: "multi-coverage",
        material_id: "mat-1",
        chunk_index: 2,
        content: "Hướng dẫn cách chia các động từ khuyết thiếu (nhóm modal verbs) theo chủ ngữ.",
      },
    ];

    const ranked = scoreAndRankChunks(rows, query, tokens);
    expect(ranked[0]?.id).toBe("multi-coverage");
    expect(ranked[0]!.score).toBeGreaterThan(ranked[1]!.score);
  });

  it("awards exact phrase / contiguous bigram bonus over scattered keywords", () => {
    const query = "present perfect continuous";
    const tokens = extractSearchTokens(query);

    const rows = [
      {
        id: "scattered",
        material_id: "mat-1",
        chunk_index: 1,
        content: "In this continuous review, we compare the present simple with the past perfect.",
      },
      {
        id: "contiguous-phrase",
        material_id: "mat-1",
        chunk_index: 2,
        content: "We use the present perfect continuous to emphasize the duration of an ongoing activity.",
      },
    ];

    const ranked = scoreAndRankChunks(rows, query, tokens);
    expect(ranked[0]?.id).toBe("contiguous-phrase");
    expect(ranked[0]!.score).toBeGreaterThan(ranked[1]!.score);
  });

  it("matches Vietnamese passages even when student omits diacritics (including đ -> d)", () => {
    const query = "dong tu bat quy tac";
    const tokens = extractSearchTokens(query);

    const rows = [
      {
        id: "irrelevant",
        material_id: "mat-1",
        chunk_index: 1,
        content: "Lịch kiểm tra nói cuối tuần dành cho sinh viên nhóm A2.",
      },
      {
        id: "diacritic-target",
        material_id: "mat-1",
        chunk_index: 2,
        content: "Bảng tổng hợp 50 động từ bất quy tắc thường gặp nhất trong kỳ thi.",
      },
    ];

    const ranked = scoreAndRankChunks(rows, query, tokens);
    expect(ranked).toHaveLength(1);
    expect(ranked[0]?.id).toBe("diacritic-target");
    expect(ranked[0]!.score).toBeGreaterThan(0);
  });

  it("breaks score ties deterministically by material_id, chunk_index, then id", () => {
    const query = "passive voice";
    const tokens = extractSearchTokens(query);
    const identicalContent = "Use the passive voice when the action is more important than the actor.";

    const rows = [
      { id: "c-id", material_id: "mat-b", chunk_index: 1, content: identicalContent },
      { id: "b-id", material_id: "mat-a", chunk_index: 3, content: identicalContent },
      { id: "z-id", material_id: "mat-a", chunk_index: 1, content: identicalContent },
      { id: "a-id", material_id: "mat-a", chunk_index: 1, content: identicalContent },
    ];

    const ranked = scoreAndRankChunks(rows, query, tokens);
    expect(ranked.map((r) => r.id)).toEqual(["a-id", "z-id", "b-id", "c-id"]);
  });

  it("retrieve falls back to group chunks when FTS returns fewer than 2 candidates", async () => {
    const ftsLimit = vi.fn().mockResolvedValue({ data: [], error: null });
    const fallbackLimit = vi.fn().mockResolvedValue({
      data: [
        {
          id: "chunk-vn",
          material_id: "mat-1",
          chunk_index: 1,
          content: "Cách sử dụng mệnh đề quan hệ xác định trong văn viết học thuật.",
        },
      ],
      error: null,
    });

    const mockDb = {
      from: vi.fn(() => ({
        select: () => ({
          eq: () => ({
            textSearch: () => ({ limit: ftsLimit }),
            order: () => ({ limit: fallbackLimit }),
          }),
        }),
      })),
    };

    const ctx = { db: mockDb } as unknown as Parameters<typeof retrieve>[0];
    const results = await retrieve(ctx, "00000000-0000-0000-0000-000000000001", "menh de quan he xac dinh");
    expect(ftsLimit).toHaveBeenCalledWith(40);
    expect(fallbackLimit).toHaveBeenCalledWith(60);
    expect(results).toHaveLength(1);
    expect(results[0]?.id).toBe("chunk-vn");
  });

  it("P1-01: fuses vector neighbours with BM25 when embeddings are on", async () => {
    embedModelMock.mockReturnValue("emb");
    embedMock.mockResolvedValue([[0.1, 0.2]]);
    const lexicalRow = { id: "lex", material_id: "m", chunk_index: 1, content: "present perfect has visited London" };
    const both = { id: "both", material_id: "m", chunk_index: 2, content: "present perfect with since and for" };
    const rpc = vi.fn().mockResolvedValue({ data: [
      { ...both, similarity: 0.6 },
      { id: "vec", material_id: "m", chunk_index: 3, content: "Thì hiện tại hoàn thành", similarity: 0.5 },
      { id: "far", material_id: "m", chunk_index: 4, content: "unrelated", similarity: 0.1 },
    ], error: null });
    const mockDb = {
      rpc,
      from: () => ({ select: () => ({ eq: () => ({ textSearch: () => ({ limit: async () => ({ data: [lexicalRow, both], error: null }) }) }) }) }),
    };
    const ctx = { db: mockDb } as unknown as Parameters<typeof retrieve>[0];
    const results = await retrieve(ctx, "g", "present perfect");
    expect(rpc).toHaveBeenCalledWith("match_chunks", { p_group_id: "g", p_embedding: "[0.1,0.2]", p_model: "emb", p_limit: 8 });
    expect(results.map((r) => r.id)).toEqual(["both", "lex", "vec"]);
    embedModelMock.mockReturnValue(null);
  });
});

describe("M6-05: retriever and drip-released materials", () => {
  it("returns only chunks the caller's client can read, on the FTS, fallback and vector paths", async () => {
    embedModelMock.mockReturnValue("emb");
    embedMock.mockResolvedValue([[0.1, 0.2]]);
    const chunks = [
      { id: "open", material_id: "released", chunk_index: 1, content: "present perfect with since", page: 3, start_ms: null },
      { id: "hidden", material_id: "unreleased", chunk_index: 1, content: "present perfect present perfect answers", page: null, start_ms: null },
    ];
    // Mirrors material_chunks_read and match_chunks: material_visible is false for the unreleased material.
    const visible = chunks.filter((c) => c.material_id !== "unreleased");
    const query: Record<string, unknown> = {};
    for (const name of ["select", "eq", "textSearch", "order"]) query[name] = () => query;
    query.limit = vi.fn(async () => ({ data: visible, error: null }));
    const db = {
      from: vi.fn(() => query),
      rpc: vi.fn(async () => ({ data: visible.map((c) => ({ ...c, similarity: 0.9 })), error: null })),
    };
    const results = await retrieve({ db } as unknown as Parameters<typeof retrieve>[0], "g", "present perfect");
    expect(results.map((r) => r.id)).toEqual(["open"]);
    expect(results[0]?.page).toBe(3);
    expect(query.limit).toHaveBeenCalledWith(40);
    expect(query.limit).toHaveBeenCalledWith(60);
    expect(db.rpc).toHaveBeenCalledWith("match_chunks", expect.objectContaining({ p_group_id: "g" }));
    expect(db.from).toHaveBeenCalledTimes(2);
    expect(db.from).toHaveBeenNthCalledWith(1, "material_chunks");
    expect(db.from).toHaveBeenNthCalledWith(2, "material_chunks");
    expect(adminMock).not.toHaveBeenCalled();
    embedModelMock.mockReturnValue(null);
  });
});

describe("search in other scripts", () => {
  it("keeps words with combining marks whole and splits Thai into dictionary words", () => {
    expect(extractSearchTokens("हिन्दी व्याकरण")).toEqual(["हिन्दी", "व्याकरण"]);
    expect(extractSearchTokens("اللُّغة العربية؟")).toEqual(["اللُّغة", "العربية"]);
    expect(extractSearchTokens("ภาษาไทยง่ายมาก")).toEqual(expect.arrayContaining(["ภาษา", "ไทย"]));
    expect(extractSearchTokens("コーヒーを飲む")).toContain("コー");
  });

  it("ranks the matching passage first in Thai, Hindi and Japanese", () => {
    const row = (id: string, content: string) => ({ id, material_id: "m", chunk_index: 1, content });
    const best = (query: string, rows: ReturnType<typeof row>[]) => scoreAndRankChunks(rows, query, extractSearchTokens(query))[0]?.id;
    expect(best("คำว่ากินข้าว", [row("a", "วันนี้อากาศดีมาก"), row("b", "ฉันกินข้าวทุกวัน")])).toBe("b");
    expect(best("भूतकाल क्या है", [row("a", "मेरा घर बड़ा है"), row("b", "भूतकाल बीते समय को बताता है")])).toBe("b");
    expect(best("過去形の作り方", [row("a", "名詞の説明です"), row("b", "動詞の過去形はたを使います")])).toBe("b");
  });

  it("looks unspaced scripts up by substring, so long materials are searched past the first passages", async () => {
    const or = vi.fn<(filter: string) => unknown>(() => ({ limit: async () => ({ data: [{ id: "far", material_id: "m", chunk_index: 300, content: "動詞の過去形はたを使います" }], error: null }) }));
    const eq = () => ({ or, textSearch: () => ({ limit: async () => ({ data: [], error: null }) }), order: () => ({ limit: async () => ({ data: [], error: null }) }) });
    const ctx = { db: { from: () => ({ select: () => ({ eq }) }) } } as unknown as Parameters<typeof retrieve>[0];
    expect((await retrieve(ctx, "g", "過去形,id.eq.1)%とは")).map((r) => r.id)).toEqual(["far"]);
    expect(or.mock.calls[0][0]).toMatch(/^(content\.ilike\.%[\p{L}\p{M}\p{N}]+%,?)+$/u);
  });
});
