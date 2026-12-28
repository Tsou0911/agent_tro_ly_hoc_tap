#!/usr/bin/env node
/**
 * S2-14 step 2: Claude (`claude -p`, no tools) writes the Vietnamese side of each picked sentence; finished batches are kept.
 *   node scripts/self-learn-etl/tatoeba-write.mjs        in: .cache/tatoeba/candidates.json, out: .cache/tatoeba/write/*.json
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

const DIR = ".cache/tatoeba";
const { zh, en } = JSON.parse(readFileSync(`${DIR}/candidates.json`, "utf8"));

const COMMON = `Bạn soạn bài luyện ngoại ngữ cho người Việt (có cả học sinh). Mỗi mục là một câu có thật. Trả về DUY NHẤT một mảng JSON, mỗi mục một object, giữ nguyên "id", không markdown.
Đặt {"id":..., "ok":false} khi câu gượng, sai ngữ pháp, khó hiểu khi đứng một mình, không hợp học sinh, hoặc không làm được câu hỏi chỉ có MỘT đáp án đúng. Loại mạnh tay, đừng cố giữ.
Tiếng Việt tự nhiên, đúng chính tả, có dấu. "why": 1–2 câu tiếng Việt giải thích dạy được điều gì (nghĩa, ngữ pháp, vì sao phương án khác sai), không nhắc "đáp án A/B".`;
const KINDS = {
  gap: `Dạng điền từ: "word" sẽ bị che trong câu. Trả {"id","ok":true,"vi":"dịch cả câu","meaning":"nghĩa tiếng Việt ngắn của word trong câu","pinyin":"pinyin cả câu có dấu thanh (chỉ tiếng Trung, tiếng Anh để rỗng)","wrong":[3 từ],"why"}.
"wrong": 3 từ có thật, cùng từ loại và cùng dạng, độ khó tương đương hoặc dễ hơn, không trùng word; đặt vào chỗ trống thì câu phải SAI RÕ hoặc vô nghĩa, kể cả với người bản ngữ rộng lượng (không dùng từ gần nghĩa). ok=false nếu word không phải là một từ trọn vẹn trong câu, hoặc câu quá ít ngữ cảnh nên từ nào điền cũng được.`,
  order: `Dạng sắp xếp câu: trả {"id","ok":true,"vi":"dịch cả câu","pinyin":"pinyin cả câu","chunks":[4 đến 7 mảnh],"why"}. Ghép "chunks" lại phải ra đúng nguyên văn câu, dấu câu cuối nằm trong mảnh cuối. Gộp các từ có thể đổi chỗ vào chung một mảnh để CHỈ MỘT trật tự đúng; các mảnh không trùng nhau. Không chia được như vậy thì ok=false.`,
  meaning: `Dạng hiểu nghĩa: trả {"id","ok":true,"vi":"dịch cả câu","pinyin":"pinyin cả câu (tiếng Anh để rỗng)","wrong":[3 câu tiếng Việt],"why"}. "wrong": 3 câu tiếng Việt dài gần bằng câu đúng, trông hợp lý nhưng sai nghĩa ở đúng một điểm mà người học hay nhầm (từ, thì, phủ định, chủ thể, mức độ).`,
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
  const input = job.items.map(({ id, s, en: english, vi, word, level }) => ({ id, level, sentence: s, ...(english && { english }), ...(vi && { vi_goi_y: vi }), ...(job.kind === "gap" && { word }) }));
  const text = await ask(`${COMMON}\n\n${KINDS[job.kind]}\n\nDữ liệu:\n${JSON.stringify(input)}`);
  const rows = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1));
  const byId = new Map(rows.map((r) => [String(r.id), r]));
  const done = job.items.map((c) => ({ ...c, kind: job.kind, ...(byId.get(c.id) ?? { ok: false }), id: c.id, sourceVi: c.vi }));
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
