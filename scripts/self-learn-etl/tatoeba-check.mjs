#!/usr/bin/env node
/**
 * S2-14 step 3: two checks of every written item; finished batches are kept in .cache/tatoeba/check.
 *   blind:  Gemini through the Antigravity CLI answers without seeing the key and lists EVERY acceptable answer.
 *   review: Claude reads the item with its key and lists wrong translations, pinyin and explanations.
 *   node scripts/self-learn-etl/tatoeba-check.mjs <blind|review>
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { items, showsVi } from "./tatoeba-lib.mjs";

const pass = process.argv[2];
if (!["blind", "review"].includes(pass)) throw new Error("usage: tatoeba-check.mjs <blind|review>");
const OUT = ".cache/tatoeba/check";
const md5 = (t) => createHash("md5").update(t).digest("hex");
const mix = (id, list) => [...list].sort((a, b) => (md5(id + a) < md5(id + b) ? -1 : 1));

const PROMPTS = {
  blind: `Bạn là giáo viên bản ngữ khó tính đang giải bài luyện tiếng Trung và tiếng Anh cho người Việt. Không dùng công cụ, chỉ trả lời bằng chữ. Với mỗi mục, liệt kê MỌI câu trả lời chấp nhận được, kể cả phương án thứ hai chỉ hơi kém tự nhiên. "bad": true nếu câu gốc sai ngữ pháp, gượng, hoặc không hợp học sinh.
- gap: chọn từ trong "options" điền vào ___ (khớp "vi" nếu có). "answers": mảng các từ.
- order: xếp "chunks" thành câu khớp "vi". "answers": mảng các câu đã ghép (tối đa 3 trật tự đúng).
- meaning: chọn nghĩa đúng của câu. "answers": mảng các nghĩa, chép nguyên văn.
Trả DUY NHẤT mảng JSON [{"id","answers":[...],"bad":false}], đủ mọi id, không markdown.`,
  review: `Bạn soát bài luyện ngoại ngữ cho người Việt trước khi xuất bản. Mỗi mục có câu gốc, bản dịch, pinyin (tiếng Trung), phương án và lời giải. Tìm lỗi THẬT: dịch sai nghĩa, pinyin sai (kể cả thanh điệu của chữ đa âm), nghĩa từ sai, lời giải sai kiến thức hoặc tự mâu thuẫn, tiếng Việt sai chính tả, nội dung không hợp học sinh. Bỏ qua chuyện văn phong.
Trả DUY NHẤT mảng JSON [{"id","problem":"..."}] chỉ gồm mục có lỗi; không có lỗi thì trả []. Không markdown.`,
};

const view = (it) => {
  if (pass === "review") return { id: it.id, kind: it.kind, sentence: it.s, english: it.en, vi: it.vi, pinyin: it.pinyin, word: it.kind === "gap" ? it.word : undefined, meaning: it.meaning, right: it.kind === "order" ? it.chunks : undefined, wrong: it.wrong, why: it.why };
  if (it.kind === "gap") return { id: it.id, kind: "gap", sentence: it.s.replace(it.word, "___"), vi: showsVi(it.level) ? it.vi : undefined, options: mix(it.id, [it.word, ...it.wrong]) };
  if (it.kind === "order") return { id: it.id, kind: "order", vi: it.vi, chunks: mix(it.id, it.chunks) };
  return { id: it.id, kind: "meaning", sentence: it.s, options: mix(it.id, [it.vi, ...it.wrong]) };
};

const CLI = {
  blind: (prompt) => [join(homedir(), ".gemini", "bin", "agy.exe"), ["-p", prompt, "--model", "gemini-4-hydrogen-medium", "--sandbox", "--disable-slash-commands", "--print-timeout", "4m"], ""],
  review: (prompt) => ["claude", ["-p", "--model", "claude-opus-5-6", "--effort", "low", "--tools", "", "--setting-sources", "project", "--no-session-persistence"], prompt],
};
const ask = (prompt) => new Promise((resolve, reject) => {
  const [cmd, args, input] = CLI[pass](prompt);
  const child = spawn(cmd, args, { cwd: tmpdir() });
  let out = "", err = "";
  child.stdout.on("data", (d) => (out += d)).setEncoding("utf8");
  child.stderr.on("data", (d) => (err += d));
  child.on("error", reject);
  child.on("close", (code) => (code === 0 && out.includes("[") ? resolve(out) : reject(new Error((err || out || "no output").slice(0, 300)))));
  child.stdin.end(input);
});

const todo = items();
const SIZE = 32;
const jobs = [];
for (const level of [...new Set(todo.map((t) => t.level))]) {
  // An item already checked in its present form is not sent again.
  const open = todo.filter((t) => t.level === level && !existsSync(`${OUT}/${pass}-${t.key}.json`));
  for (let i = 0; i < open.length; i += SIZE) jobs.push({ name: `${level}-${i / SIZE}`, items: open.slice(i, i + SIZE) });
}
const queue = [...jobs];
let failed = 0;
await Promise.all(Array.from({ length: pass === "blind" ? 4 : 6 }, async () => {
  for (let job; (job = queue.shift()); ) {
    try {
      const text = await ask(`${PROMPTS[pass]}\n\nDữ liệu:\n${JSON.stringify(job.items.map(view))}`);
      const rows = new Map(JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1)).map((r) => [String(r.id), r]));
      let kept = 0;
      for (const it of job.items) {
        const row = rows.get(it.id);
        if (pass === "blind" && !row) continue; // unanswered: asked again on the next run
        writeFileSync(`${OUT}/${pass}-${it.key}.json`, JSON.stringify(row ?? { id: it.id, ok: true }));
        kept++;
      }
      console.log(`${pass} ${job.name}: ${kept}/${job.items.length}${pass === "review" ? `, ${rows.size} problems` : ""}`);
      if (kept < job.items.length) failed++;
    } catch (e) { failed++; console.error(`${pass} ${job.name}: ${e.message}`); }
  }
}));
console.log(`${jobs.length} batches, ${failed} to rerun`);
process.exit(failed ? 1 : 0);
