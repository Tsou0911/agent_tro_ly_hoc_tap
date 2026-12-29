/** S2-14, S2-16: what the check and build steps share. Each bank has its folder: .cache/tatoeba (S2-14), .cache/open (S2-16). */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";

/** Beginners see the Vietnamese sentence next to the gap; from HSK 4, N2, TOPIK II and B1 the context alone has to do. */
export const showsVi = (level) => /^(HSK[123]|N[345]|TOPIK I|A[12]|Chưa xếp cấp)$/.test(level);

const md5 = (t) => createHash("md5").update(t).digest("hex");
export const mix = (slug, list) => [...list].sort((a, b) => (md5(slug + a) < md5(slug + b) ? -1 : 1));
export const scramble = (slug, list) => { const out = mix(slug, list); return out.join() === list.join() ? out.reverse() : out; };
export const bare = (t) => String(t).normalize("NFKC").toLowerCase().replace(/[\p{P}\p{S}\s]/gu, "");

const VI_LETTER = /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i;
const filled = (v) => typeof v === "string" && v.trim().length > 0;

const squash = (t) => String(t).normalize("NFKC").replace(/\s+/g, "");

/** The questions of a lesson as items of their own, each solved blind; any other item is its own single part. */
export const parts = (it) => (it.kind !== "lesson" ? [it] : it.questions
  .map((q, i) => ({ ...q, s: q.s ?? "", id: `${it.id}#${i}`, key: `${it.key}-${i}`, level: it.level, lang: it.lang, ok: true, ofLesson: true }))
  .filter((q) => !defect(q)));

function lessonDefect(it) {
  if (![it.title_vi, it.pattern, it.summary, it.body].every(filled)) return "missing text";
  if (it.title_vi.length > 200 || it.summary.length > 600 || it.body.length > 3500) return "text too long";
  if (!VI_LETTER.test(it.summary) || !VI_LETTER.test(it.body)) return "explanation is not Vietnamese";
  const source = squash([it.source, ...it.given.map((e) => e.s)].join(" "));
  if (!Array.isArray(it.examples) || it.examples.length < 2 || !it.examples.every((e) => filled(e.s) && filled(e.vi))) return "needs 2 examples";
  if (!it.examples.every((e) => source.includes(squash(e.s)))) return "an example is not in the source";
  if (it.lang === "ja-JP" && !it.examples.every((e) => filled(e.pinyin))) return "missing reading";
  return Array.isArray(it.questions) && parts({ ...it, key: "" }).length >= 3 ? null : "needs 3 usable questions";
}

/** Why a written item cannot be used, or null. Pure code; the language itself is judged by the two checks. */
export function defect(it) {
  if (!it.ok) return "dropped by the writer";
  if (it.kind === "lesson") return lessonDefect(it);
  if (it.kind === "related") {
    const all = [...(it.synonyms ?? []), ...(it.family ?? [])];
    if (!all.length || !all.every((r) => filled(r.w) && filled(r.vi)) || !it.family.every((r) => filled(r.pos))) return "missing text";
    if (!all.every((r) => it.given.includes(r.w))) return "a word is not in the dictionary entry";
    return Array.isArray(it.wrong) && it.wrong.length === 3 && new Set([it.word, ...all.map((r) => r.w), ...it.wrong]).size === all.length + 4 ? null : "repeated option";
  }
  if (!filled(it.vi) || !filled(it.why) || it.vi === it.s) return "missing text";
  if ((it.level.startsWith("HSK") || (it.lang === "ja-JP" && !it.ofLesson)) && !filled(it.pinyin)) return "missing pinyin";
  if (it.lang && it.kind === "gap" && !it.ofLesson && !filled(it.pos)) return "missing part of speech";
  if (it.lang === "zh-CN" && it.kind === "gap" && !(filled(it.reading) && bare(it.pinyin).includes(bare(it.reading)))) return "missing reading"; // the search box promises pinyin
  if (it.why.length > 1000 || it.vi.length > 300) return "text too long";
  if (!VI_LETTER.test(it.why)) return "explanation is not Vietnamese";
  if (it.kind === "order") {
    if (!Array.isArray(it.chunks) || it.chunks.length < 4 || it.chunks.length > 7) return "needs 4 to 7 chunks";
    if (new Set(it.chunks).size !== it.chunks.length) return "repeated chunk";
    return it.chunks.join("").replace(/\s/g, "") === it.s.replace(/\s/g, "") ? null : "chunks do not give the sentence";
  }
  const right = it.kind === "gap" ? it.word : it.kind === "choose" ? it.right : it.vi;
  if (!filled(right)) return "missing text";
  if (!Array.isArray(it.wrong) || it.wrong.length !== 3 || !it.wrong.every(filled)) return "needs 3 wrong options";
  if (new Set([right, ...it.wrong].map((o) => o.trim().toLowerCase())).size !== 4) return "repeated option";
  if (it.kind === "gap" && ((!it.ofLesson && !filled(it.meaning)) || it.s.split(it.word).length !== 2)) return "word is not in the sentence once";
  return null;
}

/** Corrections of what the reviewer reported, as [old, new] text per item. A corrected item has a new key, so both checks read it again. */
const FIXES = JSON.parse(readFileSync(new URL("./open-fixes.json", import.meta.url), "utf8"));
function corrected(it) {
  let text = JSON.stringify(it);
  for (const [from, to] of FIXES[it.id] ?? []) {
    if (!text.includes(from)) throw new Error(`open-fixes.json: "${from}" is not in ${it.id}`);
    text = text.replace(from, () => to);
  }
  return JSON.parse(text);
}

export function items(folder = ".cache/tatoeba") {
  const DIR = `${folder}/write`;
  const seen = new Set();
  return readdirSync(DIR).sort().flatMap((f) => JSON.parse(readFileSync(`${DIR}/${f}`, "utf8"))).map(corrected)
    .filter((it) => !defect(it) && !seen.has(it.id) && seen.add(it.id))
    .map((it) => ({ ...it, key: `${it.id}-${md5(JSON.stringify(it)).slice(0, 8)}` })); // any change of an item asks for both checks again
}

/** The checker's reply as rows by id. Exactly one row per item, or an exception: a report under a wrong id must not pass as "no error". */
export function replyRows(text, ids) {
  const list = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1));
  const rows = new Map(list.map((r) => [String(r.id), r]));
  const odd = [...rows.keys()].filter((id) => !ids.includes(id));
  if (odd.length || rows.size !== list.length) throw new Error(`reply has ${odd.length ? `unknown ids: ${odd.join(", ")}` : "an id twice"}`);
  return rows;
}

const result = (folder, pass, it) => { const f = `${folder}/check/${pass}-${it.key}.json`; return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null; };

/** Why the reviewer keeps an item out, or null. */
export function reviewed(folder, it) {
  const review = result(folder, "review", it);
  return !review ? "not checked" : review.problem ? "reviewer found an error" : null;
}

/** Why the blind solver keeps a question out, or null: it must find exactly our answer and nothing else. */
export function solved(folder, it) {
  const blind = result(folder, "blind", it);
  if (!blind) return "not checked";
  if (blind.bad) return "solver calls the sentence bad";
  if (it.kind === "related") {
    const [got, want] = [blind.answers ?? [], [...it.synonyms, ...it.family].map((r) => r.w)].map((l) => [...new Set(l.map(bare))].sort().join("\n"));
    return got === want ? null : "solver relates other words";
  }
  const right = bare({ gap: it.word, order: it.s, choose: it.right, meaning: it.vi }[it.kind]);
  const answers = new Set((blind.answers ?? []).map(bare));
  return answers.size === 1 && answers.has(right) ? null : "another answer also fits";
}

/** Synonyms and word family that passed both checks, as text for the note of a word, by its slug (S2-17). */
export function relatedNotes(folder = ".cache/open") {
  const list = (rows, show) => rows.map(show).join("; ");
  const credit = { "en-US": "Open English WordNet 2026 (CC BY 4.0)", "ko-KR": "한국어기초사전 (CC BY-SA 2.0 KR)" };
  return new Map(items(folder).filter((it) => it.kind === "related" && !reviewed(folder, it) && !solved(folder, it)).map((it) => [it.id.slice(4), [
    it.synonyms.length && `Từ gần nghĩa: ${list(it.synonyms, (r) => `${r.w} (${r.vi})`)}.`,
    it.family.length && `Cùng họ từ: ${list(it.family, (r) => `${r.w} (${r.pos}: ${r.vi})`)}.`,
    `Nguồn từ liên quan: ${credit[it.lang] ?? "Wiktionary (CC BY-SA 4.0)"}.`,
  ].filter(Boolean).map((line) => `\n${line}`).join("")]));
}
