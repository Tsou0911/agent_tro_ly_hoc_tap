import "server-only";
import { checkDb, type Session } from "../api";
import { embed, embeddingModel } from "../llm/client";
import { UNSPACED_SCRIPT } from "../languages";
import { fuseRanks, vectorLiteral } from "./hybrid";

const STOP_WORDS = new Set([
  // Vietnamese function / stop words (excluding grammatical domain nouns like "thì", "từ", "câu")
  "của", "cho", "với", "trong", "là", "và", "có", "này", "như", "các", "những",
  "một", "được", "khi", "mà", "để", "về", "hay", "hoặc", "nhưng", "nếu", "vì",
  "do", "bởi", "tại", "ở", "đã", "đang", "sẽ", "vẫn", "cũng", "rất", "quá",
  "lắm", "nào", "gì", "ai", "sao", "vậy", "đây", "đó", "kia", "ấy", "ạ",
  "nhé", "nhỉ", "ơi", "hãy",
  // English function / stop words
  "the", "and", "what", "how", "does", "can", "you", "help", "for", "with",
  "that", "this", "from", "are", "was", "were", "been", "have", "has", "had",
  "will", "would", "could", "should", "about", "into", "your", "their", "there",
  "where", "when", "which", "who", "whom", "whose", "why", "please", "tell",
]);

const UNSPACED = UNSPACED_SCRIPT.source;
/** Runs of an unspaced script, or words of any other script. Marks (\p{M}) are part of words: Hindi, Arabic, Thai… */
const SEGMENT_RE = new RegExp(`${UNSPACED}+|(?:(?!${UNSPACED})[\\p{L}\\p{M}\\p{N}])+`, "gu");
const SAFE_TOKEN_RE = /^[\p{L}\p{M}\p{N}]+$/u;
/** Scripts that ICU splits into words with a dictionary; two-character pairs would match almost any text. */
const DICTIONARY_SCRIPT = /[\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const wordSegmenter = new Intl.Segmenter("th", { granularity: "word" });

const MAX_SEARCH_TOKENS = 20;

function stripDiacritics(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFC");
}

function normalizeWhitespace(text: string): string {
  return text.normalize("NFC").toLowerCase().replace(/\s+/gu, " ").trim();
}

function countSubstringOccurrences(haystack: string, needle: string): number {
  if (!needle) return 0;
  let count = 0;
  let pos = 0;
  while (true) {
    const idx = haystack.indexOf(needle, pos);
    if (idx === -1) break;
    count++;
    pos = idx + Math.max(1, needle.length);
  }
  return count;
}

/**
 * Extracts up to 20 deduplicated, tsquery-safe search tokens from a user query.
 * Normalizes NFC + lowercase, strips punctuation/operators, removes VI/EN stop-words,
 * drops single-char words, emits CJK sequences + bigrams, and dictionary words for Thai, Lao, Khmer and Burmese.
 */
export function extractSearchTokens(query: string): string[] {
  const normalized = query.normalize("NFC").toLowerCase();
  const segments = normalized.match(SEGMENT_RE) ?? [];
  const out: string[] = [];
  const seen = new Set<string>();

  const pushToken = (tok: string) => {
    if (out.length >= MAX_SEARCH_TOKENS) return;
    if (!tok || seen.has(tok) || STOP_WORDS.has(tok) || !SAFE_TOKEN_RE.test(tok)) return;
    seen.add(tok);
    out.push(tok);
  };

  for (const seg of segments) {
    if (out.length >= MAX_SEARCH_TOKENS) break;
    const cps = Array.from(seg);
    if (DICTIONARY_SCRIPT.test(seg)) {
      for (const { segment } of wordSegmenter.segment(seg)) if (segment.length >= 2) pushToken(segment);
    } else if (UNSPACED_SCRIPT.test(seg)) {
      if (cps.length <= 6) {
        pushToken(seg);
      }
      if (cps.length >= 2) {
        for (let i = 0; i < cps.length - 1 && out.length < MAX_SEARCH_TOKENS; i++) {
          pushToken(cps[i]! + cps[i + 1]!);
        }
      }
    } else {
      if (cps.length <= 1) continue;
      pushToken(seg);
    }
  }

  return out;
}

/**
 * Hybrid lexical ranker combining:
 * 1) BM25-lite TF saturation + candidate-set IDF
 * 2) Query token coverage bonus (multi-concept coverage beats single-term repetition)
 * 3) Contiguous phrase & consecutive token bigram bonus (including Vietnamese diacritic-insensitive match)
 */
export function scoreAndRankChunks<
  T extends { id: string; material_id: string; chunk_index: number; content: string },
>(
  rows: T[],
  query: string,
  tokens: string[],
  limit = 5,
): (T & { score: number })[] {
  if (rows.length === 0 || limit <= 0) return [];

  const baseTokens = tokens.length > 0 ? tokens : extractSearchTokens(query);
  const cleanTokens = [
    ...new Set(
      baseTokens
        .map((t) => t.normalize("NFC").toLowerCase().trim())
        .filter((t) => t.length > 0 && SAFE_TOKEN_RE.test(t)),
    ),
  ];
  if (cleanTokens.length === 0) return [];

  const tokenInfos = cleanTokens.map((term) => ({
    term,
    folded: stripDiacritics(term),
    unspaced: UNSPACED_SCRIPT.test(term),
  }));

  // Clean query phrase for contiguous phrase & bigram checks
  const normQueryPhrase = query
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
  const foldedQueryPhrase = stripDiacritics(normQueryPhrase);
  const queryPhraseWords = normQueryPhrase ? normQueryPhrase.split(" ") : [];
  const hasMultiConceptPhrase =
    queryPhraseWords.length >= 2 ||
    (UNSPACED_SCRIPT.test(normQueryPhrase) && Array.from(normQueryPhrase).length >= 2);

  // Build consecutive token pairs (bigrams)
  const bigrams: { exact: string; folded: string }[] = [];
  const seenBigrams = new Set<string>();
  const addBigram = (a: string, b: string) => {
    const sep = UNSPACED_SCRIPT.test(a) && UNSPACED_SCRIPT.test(b) ? "" : " ";
    const exact = `${a}${sep}${b}`;
    if (seenBigrams.has(exact)) return;
    seenBigrams.add(exact);
    bigrams.push({ exact, folded: stripDiacritics(exact) });
  };
  for (let i = 0; i < tokenInfos.length - 1; i++) {
    addBigram(tokenInfos[i]!.term, tokenInfos[i + 1]!.term);
  }
  for (let i = 0; i < queryPhraseWords.length - 1; i++) {
    const w1 = queryPhraseWords[i]!;
    const w2 = queryPhraseWords[i + 1]!;
    if (w1.length > 1 && w2.length > 1 && (!STOP_WORDS.has(w1) || !STOP_WORDS.has(w2))) {
      addBigram(w1, w2);
    }
  }

  type DocEntry = {
    row: T;
    normContent: string;
    foldedContent: string;
    docLen: number;
    tfs: number[];
    qualities: number[];
  };

  const df = new Array<number>(tokenInfos.length).fill(0);
  let totalDocLen = 0;

  const docs: DocEntry[] = rows.map((row) => {
    const normContent = normalizeWhitespace(row.content);
    const foldedContent = stripDiacritics(normContent);
    const segments = normContent.match(SEGMENT_RE) ?? [];

    const wordCounts = new Map<string, number>();
    const foldedWordCounts = new Map<string, number>();
    let docUnits = 0;

    for (const seg of segments) {
      if (UNSPACED_SCRIPT.test(seg)) {
        docUnits += Array.from(seg).length;
      } else {
        docUnits += 1;
        wordCounts.set(seg, (wordCounts.get(seg) ?? 0) + 1);
        const folded = stripDiacritics(seg);
        foldedWordCounts.set(folded, (foldedWordCounts.get(folded) ?? 0) + 1);
      }
    }

    const docLen = Math.max(1, docUnits);
    totalDocLen += docLen;

    const tfs = new Array<number>(tokenInfos.length).fill(0);
    const qualities = new Array<number>(tokenInfos.length).fill(0);

    for (let i = 0; i < tokenInfos.length; i++) {
      const info = tokenInfos[i]!;
      let tf = 0;
      let quality = 0;

      if (info.unspaced) {
        const count = countSubstringOccurrences(normContent, info.term);
        if (count > 0) {
          tf = count;
          quality = 1;
        }
      } else {
        const exactCount = wordCounts.get(info.term) ?? 0;
        const foldedTotal = foldedWordCounts.get(info.folded) ?? 0;
        const foldedOnly = Math.max(0, foldedTotal - exactCount);
        if (exactCount > 0 || foldedOnly > 0) {
          tf = exactCount + 0.85 * foldedOnly;
          quality = exactCount > 0 ? 1 : 0.85;
        } else if (info.term.length >= 4) {
          for (const [w, count] of wordCounts) {
            if (
              w.length >= 4 &&
              Math.abs(w.length - info.term.length) <= 3 &&
              (w.startsWith(info.term) || info.term.startsWith(w))
            ) {
              tf += 0.5 * count;
              quality = 0.5;
            }
          }
        }
      }

      if (tf > 0) {
        tfs[i] = tf;
        qualities[i] = quality;
        df[i]! += 1;
      }
    }

    return { row, normContent, foldedContent, docLen, tfs, qualities };
  });

  const nDocs = docs.length;
  const avgDocLen = totalDocLen / nDocs || 1;
  const idf = df.map((d) => Math.log(1 + (nDocs - d + 0.5) / (d + 0.5)));

  const scored: (T & { score: number })[] = [];

  for (const doc of docs) {
    let bm25 = 0;
    let coverageSum = 0;

    for (let i = 0; i < tokenInfos.length; i++) {
      const tf = doc.tfs[i]!;
      if (tf <= 0) continue;
      const tfSat = tf / (tf + 1.2 * (0.25 + 0.75 * (doc.docLen / avgDocLen)));
      bm25 += idf[i]! * tfSat;
      coverageSum += doc.qualities[i]!;
    }

    let phraseBonus = 0;
    if (hasMultiConceptPhrase && normQueryPhrase.length >= 2) {
      if (doc.normContent.includes(normQueryPhrase)) {
        phraseBonus += 0.85;
      } else if (foldedQueryPhrase.length >= 3 && doc.foldedContent.includes(foldedQueryPhrase)) {
        phraseBonus += 0.7;
      }
    }

    if (bigrams.length > 0 && (coverageSum > 0 || phraseBonus > 0)) {
      let bigramHits = 0;
      for (const bg of bigrams) {
        if (doc.normContent.includes(bg.exact)) {
          bigramHits += 1;
        } else if (doc.foldedContent.includes(bg.folded)) {
          bigramHits += 0.85;
        }
      }
      phraseBonus += 0.75 * (bigramHits / bigrams.length);
    }

    if (coverageSum <= 0 && phraseBonus <= 0) continue;

    const coverageBonus = 1.6 * (coverageSum / tokenInfos.length);
    const rawScore = bm25 + coverageBonus + phraseBonus;
    const score = Math.round(rawScore * 1_000_000) / 1_000_000;

    if (score > 0) {
      scored.push({ ...doc.row, score });
    }
  }

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      a.material_id.localeCompare(b.material_id) ||
      a.chunk_index - b.chunk_index ||
      a.id.localeCompare(b.id),
  );

  return scored.slice(0, limit);
}

// shortcut: fixed similarity floor tuned for text-embedding-3-small at 768 dims; revisit per model if recall drops.
const MIN_SIMILARITY = 0.2;

/** Nearest chunks by embedding (P1-01); [] when hybrid search is off or anything fails, so FTS alone still answers. */
async function vectorSearch(ctx: Session, groupId: string, query: string) {
  const model = embeddingModel();
  if (!model) return [];
  const [vector] = (await embed([query])) ?? [];
  if (!vector) return [];
  const result = await ctx.db.rpc("match_chunks", {
    p_group_id: groupId, p_embedding: vectorLiteral(vector), p_model: model, p_limit: 8,
  });
  if (result.error) return [];
  return (result.data ?? []).filter((row) => row.similarity >= MIN_SIMILARITY);
}

/**
 * Top 5 chunks: BM25 over FTS candidates, fused with vector neighbours by RRF when embeddings are configured.
 * Rule 14: ctx.db must be the caller's own client. material_chunks RLS and match_chunks hide unreleased or locked
 * materials (material_visible, M6-03); an admin client here would let FTS return them.
 */
export async function retrieve(ctx: Session, groupId: string, query: string) {
  const tokens = extractSearchTokens(query);
  const vectorHits = await vectorSearch(ctx, groupId, query);
  if (!tokens.length && !vectorHits.length) return [];
  const lexical = tokens.length ? await lexicalSearch(ctx, groupId, query, tokens) : [];
  if (!vectorHits.length) return lexical.slice(0, 5);
  const rows = new Map<string, (typeof lexical)[number]>();
  for (const hit of vectorHits) rows.set(hit.id, { ...hit, score: 0 });
  for (const row of lexical) rows.set(row.id, row);
  return fuseRanks([lexical.map((row) => row.id), vectorHits.map((row) => row.id)]).slice(0, 5).map((id) => rows.get(id)!);
}

async function lexicalSearch(ctx: Session, groupId: string, query: string, tokens: string[]) {

  const result = await ctx.db
    .from("material_chunks")
    .select("id,material_id,chunk_index,content,page,start_ms")
    .eq("group_id", groupId)
    .textSearch("fts", tokens.join(" | "), { config: "simple" })
    .limit(40);
  checkDb(result.error);

  let rows = result.data ?? [];

  // 'simple' FTS keeps a whole unspaced sentence as one lexeme, so those scripts are searched by substring.
  // Tokens hold letters, marks and digits only (SAFE_TOKEN_RE): nothing can break out of the filter.
  const substrings = tokens.filter((token) => UNSPACED_SCRIPT.test(token));
  if (substrings.length > 0) {
    const matched = await ctx.db
      .from("material_chunks")
      .select("id,material_id,chunk_index,content,page,start_ms")
      .eq("group_id", groupId)
      .or(substrings.map((token) => `content.ilike.%${token}%`).join(","))
      .limit(60);
    checkDb(matched.error);
    rows = [...new Map([...rows, ...(matched.data ?? [])].map((row) => [row.id, row])).values()];
  }

  // Fallback for Vietnamese without diacritics or unspaced CJK passages where 'simple' FTS misses lexemes
  if (rows.length < 2) {
    const fallback = await ctx.db
      .from("material_chunks")
      .select("id,material_id,chunk_index,content,page,start_ms")
      .eq("group_id", groupId)
      .order("chunk_index", { ascending: true })
      .limit(60);
    checkDb(fallback.error);
    if (fallback.data?.length) {
      const merged = new Map(rows.map((r) => [r.id, r]));
      for (const r of fallback.data) {
        if (!merged.has(r.id)) merged.set(r.id, r);
      }
      rows = [...merged.values()];
    }
  }

  return scoreAndRankChunks(rows, query, tokens, 20);
}

export type Chunk = Awaited<ReturnType<typeof retrieve>>[number];
