#!/usr/bin/env node
/**
 * S2-14 step 2: Claude (`claude -p`, no tools) writes the Vietnamese side of each picked sentence; finished batches are kept.
 *   node scripts/self-learn-etl/tatoeba-write.mjs        in: .cache/tatoeba/candidates.json, out: .cache/tatoeba/write/*.json
 *   node scripts/self-learn-etl/tatoeba-write.mjs open   in: .cache/open/candidates-*.json (open-pick.py), out: .cache/open/write/*.json
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

const OPEN = process.argv[2] === "open";
const DIR = OPEN ? ".cache/open" : ".cache/tatoeba";
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const { zh, en } = OPEN ? { zh: [], en: [] } : read(`${DIR}/candidates.json`);
mkdirSync(`${DIR}/write`, { recursive: true });

const COMMON = `Bạn soạn bài luyện ngoại ngữ cho người Việt (có cả học sinh). Mỗi mục là một câu có thật. Trả về DUY NHẤT một mảng JSON, mỗi mục một object, giữ nguyên "id", không markdown.
Đặt {"id":..., "ok":false} khi câu gượng, sai ngữ pháp, khó hiểu khi đứng một mình, không hợp học sinh, hoặc không làm được câu hỏi chỉ có MỘT đáp án đúng. Loại mạnh tay, đừng cố giữ.
Tiếng Việt tự nhiên, đúng chính tả, có dấu. "why": 1–2 câu tiếng Việt giải thích dạy được điều gì (nghĩa, ngữ pháp, vì sao phương án khác sai), không nhắc "đáp án A/B".`;
const KINDS = {
  gap: `Dạng điền từ: "word" sẽ bị che trong câu. Trả {"id","ok":true,"vi":"dịch cả câu","meaning":"nghĩa tiếng Việt ngắn của word trong câu","pinyin":"tiếng Trung: pinyin cả câu có dấu thanh; tiếng Nhật: cách đọc cả câu viết hoàn toàn bằng kana; ngôn ngữ khác để rỗng","reading":"chỉ tiếng Trung: pinyin của title, giống trong pinyin cả câu, không gạch nối","pos":"từ loại của word trong câu, bằng tiếng Việt (danh từ, động từ, tính từ, phó từ…)","wrong":[3 từ],"why"}.
"wrong": 3 từ có thật, cùng từ loại và cùng dạng, độ khó tương đương hoặc dễ hơn, không trùng word; đặt vào chỗ trống thì câu phải SAI RÕ hoặc vô nghĩa, kể cả với người bản ngữ rộng lượng (không dùng từ gần nghĩa). ok=false nếu word không phải là một từ trọn vẹn trong câu, hoặc câu quá ít ngữ cảnh nên từ nào điền cũng được.
Mục có "thanh_ngu": word là cả thành ngữ (được phép nhiều từ), "wrong" là 3 thành ngữ hoặc cụm từ có thật, cùng chức năng và cùng dạng chia trong câu. Mục có "ket_hop_tu": word là từ hay đi cùng trong cụm đó, "meaning" là nghĩa của CẢ CỤM, "wrong" là 3 từ mà người bản ngữ không ghép vào cụm này. ok=false nếu câu dùng nghĩa đen chứ không dùng thành ngữ, hoặc cụm không phải cách nói thông dụng.`,
  order: `Dạng sắp xếp câu: trả {"id","ok":true,"vi":"dịch cả câu","pinyin":"pinyin cả câu","chunks":[4 đến 7 mảnh],"why"}. Ghép "chunks" lại phải ra đúng nguyên văn câu, dấu câu cuối nằm trong mảnh cuối. Gộp các từ có thể đổi chỗ vào chung một mảnh để CHỈ MỘT trật tự đúng; các mảnh không trùng nhau. Không chia được như vậy thì ok=false.`,
  meaning: `Dạng hiểu nghĩa: trả {"id","ok":true,"vi":"dịch cả câu","pinyin":"pinyin cả câu (tiếng Anh để rỗng)","wrong":[3 câu tiếng Việt],"why"}. "wrong": 3 câu tiếng Việt dài gần bằng câu đúng, trông hợp lý nhưng sai nghĩa ở đúng một điểm mà người học hay nhầm (từ, thì, phủ định, chủ thể, mức độ).`,
  related: `Mục từ có "synonyms" và "family" lấy từ từ điển, gồm cả nghĩa khác. Chỉ giữ từ đúng với nghĩa của word trong câu, thông dụng, phù hợp học sinh. Trả {"id","ok":true,"synonyms":[tối đa 3 mục {"w":"chép từ synonyms","vi":"nghĩa tiếng Việt và khác word ở điểm nào, ngắn"}],"family":[tối đa 4 mục {"w":"chép từ family","pos":"từ loại tiếng Việt","vi":"nghĩa tiếng Việt ngắn"}],"wrong":[3 từ có thật cùng ngôn ngữ, chắc chắn không đồng nghĩa và không cùng họ với word]}. "family" chỉ gồm từ cùng gốc với word, không lấy dạng chia của chính word (gelernt của lernen). Không từ nào phù hợp thì ok=false.`,
  lesson: `Dạng bài ngữ pháp: mỗi mục có "pattern", "source" (phần giải thích của nguồn mở) và "examples" (câu của nguồn, có thể rỗng khi câu nằm trong "source"). Viết một bài học cho người Việt, đúng với nguồn; nguồn sai hoặc thiếu thì sửa theo ngữ pháp chuẩn, không bịa. Trả {"id","ok":true,"title_vi":"tên chủ điểm bằng tiếng Việt kèm mẫu","pattern":"công thức cấu trúc","summary":"1–2 câu tiếng Việt: dùng để làm gì","body":"tiếng Việt, các mục đánh số cách nhau bằng xuống dòng: cách ghép, cách dùng, trường hợp ngoại lệ nếu có, lỗi người Việt hay mắc kèm câu sai và câu sửa","examples":[2 đến 4 mục {"s":"câu chép NGUYÊN VĂN từ nguồn","pinyin":"tiếng Nhật: cách đọc bằng kana, ngôn ngữ khác để rỗng","vi":"dịch"}],"questions":[đúng 5 mục]}.
Câu hỏi luyện đúng chủ điểm này, câu tự soạn, từ dễ, khác với câu ví dụ, gồm đúng 3 loại:
 - 3 mục {"kind":"gap","s":"câu đầy đủ","word":"phần bị che, có đúng một lần trong s","wrong":[3 phương án],"vi":"dịch cả câu","why"};
 - 1 mục {"kind":"choose","right":"câu đúng ngữ pháp","wrong":[3 câu cùng ý nhưng sai ngữ pháp rõ ràng, là lỗi người học hay mắc],"vi":"dịch câu đúng","why"};
 - 1 mục {"kind":"order","s":"câu đầy đủ","chunks":[4 đến 7 mảnh ghép lại đúng nguyên văn s, chỉ MỘT trật tự đúng, các mảnh khác nhau],"vi":"dịch","why"}.
Người học thấy câu "vi" khi làm bài. Mỗi phương án sai phải SAI RÕ, kể cả với người bản ngữ rộng lượng; phương án chỉ kém tự nhiên hoặc đổi sắc thái thì không dùng.`,
};

/** Candidates to write per level and kind; roughly a third are expected to be dropped later. */
const PLAN = { HSK: [["gap", 36], ["order", 30], ["meaning", 26]], B2: [["gap", 75], ["meaning", 45]] };
const jobs = [];
for (const level of ["HSK1", "HSK2", "HSK3", "HSK4", "HSK5", "HSK6", "B2"]) {
  const all = [...zh, ...en].filter((c) => c.level === level);
  const extra = all.filter((c) => c.extra && c.s.split(c.word).length === 2);
  for (let i = 0; i < extra.length; i += 19) jobs.push({ name: `${level}-gapx-${i / 19}`, kind: "gap", items: extra.slice(i, i + 19) });
  let pool = all.filter((c) => !c.extra);
  for (const [kind, count] of PLAN[level === "B2" ? "B2" : "HSK"]) {
    // A gap needs its word exactly once; a sentence is used by one kind only.
    const fits = pool.filter((c) => kind !== "gap" || c.s.split(c.word).length === 2).slice(0, count);
    pool = pool.filter((c) => !fits.includes(c));
    for (let i = 0; i < fits.length; i += 19) jobs.push({ name: `${level}-${kind}-${i / 19}`, kind, items: fits.slice(i, i + 19) });
  }
}

if (OPEN) {
  // What an earlier run wrote is not written again, nor is the same word with another sentence. Batches are named after their items.
  const word = (c) => `${c.lang} ${c.kind} ${c.group ?? ""} ${c.title ?? c.id}`;
  const written = new Set(readdirSync(`${DIR}/write`).flatMap((f) => read(`${DIR}/write/${f}`)).flatMap((c) => [c.id, word(c)]));
  const groups = new Map();
  for (const c of readdirSync(DIR).filter((f) => /^candidates-\w+\.json$/.test(f)).sort().flatMap((f) => read(`${DIR}/${f}`))) {
    if (written.has(c.id) || written.has(word(c))) continue;
    const name = [c.lang, c.level.replace(" ", ""), c.kind, c.src.split(" ")[0] === "Tatoeba" ? c.list?.split(" ")[0] ?? "" : c.topic].join("-").normalize("NFD").replace(/[^\w-]/g, "");
    groups.set(name, [...(groups.get(name) ?? []), c]);
  }
  for (const [name, list] of groups) {
    const size = { lesson: 3, related: 25 }[list[0].kind] ?? 17;
    for (let i = 0; i < list.length; i += size) jobs.push({ name: `${name}-${list[i].id}`, kind: list[0].kind, items: list.slice(i, i + size) });
  }
}

/** What the writer sees of a candidate. */
const view = (kind, { id, s, en: english, vi, word, level, lang, title, gloss, meaning, pos, phrase, pattern, source, examples, synonyms, family }) => (kind === "lesson"
  ? { id, lang, level, pattern, source, examples }
  : kind === "related" ? { id, lang, word, meaning, sentence: s, synonyms, family }
  : { id, level, ...(lang && { lang, title, ghi_chu_tu_dien: gloss || undefined, nghia_tu_dien: meaning, tu_loai: pos }), ...(phrase && { [phrase === "idiom" ? "thanh_ngu" : "ket_hop_tu"]: title }), sentence: s, ...(english && { english }), ...(vi && { vi_goi_y: vi }), ...(kind === "gap" && { word }) });

const ask = (prompt) => new Promise((resolve, reject) => {
  const child = spawn("claude", ["-p", "--model", "claude-opus-5-6", "--effort", "low", "--tools", "", "--setting-sources", "project", "--no-session-persistence"], { cwd: tmpdir() });
  let out = "", err = "";
  child.stdout.on("data", (d) => (out += d)).setEncoding("utf8");
  child.stderr.on("data", (d) => (err += d));
  child.on("error", reject);
  child.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error((err || out).slice(0, 300)))));
  child.stdin.end(prompt);
});

async function run(job) {
  const file = `${DIR}/write/${job.name}.json`;
  if (existsSync(file)) return;
  const input = job.items.map((c) => view(job.kind, c));
  const text = await ask(`${COMMON}\n\n${KINDS[job.kind]}\n\nDữ liệu:\n${JSON.stringify(input)}`);
  const rows = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1));
  const byId = new Map(rows.map((r) => [String(r.id), r]));
  const done = job.items.map((c) => ({ ...c, given: c.examples ?? [...(c.synonyms ?? []), ...(c.family ?? [])], kind: job.kind, ...(byId.get(c.id) ?? { ok: false }), id: c.id, sourceVi: c.vi, ...(c.meaning && { meaning: c.meaning }), ...(c.pos && { pos: c.pos }), ...(c.reading && { reading: c.reading }) })); // a dictionary value wins over the writer
  writeFileSync(file, JSON.stringify(done, null, 1));
  console.log(`${job.name}: ${done.filter((d) => d.ok).length}/${done.length}`);
}

const queue = [...jobs];
let failed = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let job; (job = queue.shift()); ) await run(job).catch((e) => { failed++; console.error(`${job.name}: ${e.message}`); });
}));
console.log(`${jobs.length} batches, ${failed} failed`);
process.exit(failed ? 1 : 0);
