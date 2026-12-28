/** S2-14: what the check and build steps share. */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";

const DIR = ".cache/tatoeba/write";
/** Beginners see the Vietnamese sentence next to the gap; from HSK 4 and B2 the context alone has to do. */
export const showsVi = (level) => /^HSK[123]$/.test(level);

const VI_LETTER = /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i;
const filled = (v) => typeof v === "string" && v.trim().length > 0;

/** Why a written item cannot be used, or null. Pure code; the language itself is judged by the two checks. */
export function defect(it) {
  if (!it.ok) return "dropped by the writer";
  if (!filled(it.vi) || !filled(it.why) || it.vi === it.s) return "missing text";
  if (it.level.startsWith("HSK") && !filled(it.pinyin)) return "missing pinyin";
  if (it.why.length > 1000 || it.vi.length > 300) return "text too long";
  if (!VI_LETTER.test(it.why)) return "explanation is not Vietnamese";
  if (it.kind === "order") {
    if (!Array.isArray(it.chunks) || it.chunks.length < 4 || it.chunks.length > 7) return "needs 4 to 7 chunks";
    if (new Set(it.chunks).size !== it.chunks.length) return "repeated chunk";
    return it.chunks.join("").replace(/\s/g, "") === it.s.replace(/\s/g, "") ? null : "chunks do not give the sentence";
  }
  const right = it.kind === "gap" ? it.word : it.vi;
  if (!Array.isArray(it.wrong) || it.wrong.length !== 3 || !it.wrong.every(filled)) return "needs 3 wrong options";
  if (new Set([right, ...it.wrong].map((o) => o.trim().toLowerCase())).size !== 4) return "repeated option";
  if (it.kind === "gap" && (!filled(it.meaning) || it.s.split(it.word).length !== 2)) return "word is not in the sentence once";
  return null;
}

export function items() {
  const seen = new Set();
  return readdirSync(DIR).sort().flatMap((f) => JSON.parse(readFileSync(`${DIR}/${f}`, "utf8")))
    .filter((it) => !defect(it) && !seen.has(it.id) && seen.add(it.id))
    .map((it) => ({ ...it, key: `${it.id}-${createHash("md5").update(JSON.stringify([it.kind, it.vi, it.wrong, it.chunks, it.why, it.pinyin])).digest("hex").slice(0, 8)}` }));
}
