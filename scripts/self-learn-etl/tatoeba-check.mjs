#!/usr/bin/env node
/**
 * S2-14 step 3: two checks of every written item; finished batches are kept in .cache/tatoeba/check.
 *   blind:  Gemini through the Antigravity CLI answers without seeing the key and lists EVERY acceptable answer.
 *   review: Claude reads the item with its key and lists wrong translations, pinyin and explanations.
 *   node scripts/self-learn-etl/tatoeba-check.mjs <blind|review> [folder, .cache/tatoeba when left out]
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { items, parts, replyRows, showsVi } from "./tatoeba-lib.mjs";

const pass = process.argv[2];
if (!["blind", "review"].includes(pass)) throw new Error("usage: tatoeba-check.mjs <blind|review>");
const FOLDER = process.argv[3] ?? ".cache/tatoeba";
const OUT = `${FOLDER}/check`;
mkdirSync(OUT, { recursive: true });
const md5 = (t) => createHash("md5").update(t).digest("hex");
const mix = (id, list) => [...list].sort((a, b) => (md5(id + a) < md5(id + b) ? -1 : 1));

const PROMPTS = {
  blind: `Bạn là giáo viên bản ngữ khó tính đang giải bài luyện ngoại ngữ cho người Việt. Không dùng công cụ, chỉ trả lời bằng chữ. Với mỗi mục, liệt kê MỌI câu trả lời chấp nhận được, kể cả phương án thứ hai chỉ hơi kém tự nhiên. "bad": true nếu câu gốc sai ngữ pháp, gượng, hoặc không hợp học sinh.
- gap: chọn từ trong "options" điền vào ___ (khớp "vi" nếu có). "answers": mảng các từ.
- order: xếp "chunks" thành câu khớp "vi". "answers": mảng các câu đã ghép (tối đa 3 trật tự đúng).
- meaning: chọn nghĩa đúng của câu. "answers": mảng các nghĩa, chép nguyên văn.
- related: "answers": MỌI từ trong "options" đồng nghĩa, gần nghĩa hoặc cùng gốc với "word" theo nghĩa trong câu, chép nguyên văn.
- choose: chọn câu đúng ngữ pháp và khớp "vi". "answers": mảng MỌI câu đúng ngữ pháp trong "options", chép nguyên văn.
Trả DUY NHẤT mảng JSON [{"id","answers":[...],"bad":false}], đủ mọi id, không markdown.`,
  review: `Bạn soát bài luyện ngoại ngữ cho người Việt trước khi xuất bản. Mỗi mục có câu gốc, bản dịch, pinyin (tiếng Trung), phương án và lời giải. Tìm lỗi THẬT: dịch sai nghĩa, pinyin sai (kể cả thanh điệu của chữ đa âm), nghĩa từ sai, lời giải sai kiến thức hoặc tự mâu thuẫn, tiếng Việt sai chính tả, nội dung không hợp học sinh. Bỏ qua chuyện văn phong. Trường "pinyin" của tiếng Nhật là cách đọc bằng kana. Mục "related" liệt kê từ gần nghĩa và từ cùng họ: soát nghĩa, từ loại, có thật sự cùng gốc hoặc gần nghĩa không. Mục "lesson" là bài ngữ pháp: soát cả cách ghép, cách dùng, ví dụ, bản dịch, câu hỏi, và chỗ nào trái với "source" mà không phải do nguồn sai; ghi rõ sai ở đâu.
Trả DUY NHẤT mảng JSON [{"id","problem":"..."}], mỗi mục đúng một dòng, "id" chép nguyên văn; mục không có lỗi ghi "problem": "". Không markdown.`,
};

const view = (it) => {
  if (pass === "review" && it.kind === "lesson") return { id: it.id, kind: "lesson", lang: it.lang, level: it.level, source: it.source, title: it.title_vi, pattern: it.pattern, summary: it.summary, body: it.body, examples: it.examples, questions: it.questions };
  if (it.kind === "related") return { id: it.id, kind: "related", lang: it.lang, word: it.word, sentence: it.s, ...(pass === "review" ? { meaning: it.meaning, synonyms: it.synonyms, family: it.family } : { options: mix(it.id, [...it.synonyms.map((r) => r.w), ...it.family.map((r) => r.w), ...it.wrong]) }) };
  if (pass === "review") return { id: it.id, kind: it.kind, sentence: it.s, english: it.en, vi: it.vi, pinyin: it.pinyin, reading: it.reading || undefined, word: it.kind === "gap" ? it.word : undefined, meaning: it.meaning, pos: it.pos, phrase: it.phrase && `${it.phrase}: ${it.title}`, right: it.kind === "order" ? it.chunks : undefined, wrong: it.wrong, why: it.why };
  if (it.kind === "gap") return { id: it.id, kind: "gap", sentence: it.s.replace(it.word, "___"), vi: showsVi(it.level) || it.ofLesson ? it.vi : undefined, options: mix(it.id, [it.word, ...it.wrong]) };
  if (it.kind === "order") return { id: it.id, kind: "order", vi: it.vi, chunks: mix(it.id, it.chunks) };
  if (it.kind === "choose") return { id: it.id, kind: "choose", vi: it.vi, options: mix(it.id, [it.right, ...it.wrong]) };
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

const todo = pass === "blind" ? items(FOLDER).flatMap(parts) : items(FOLDER);
const jobs = [];
for (const level of [...new Set(todo.map((t) => t.level))]) {
  // An item already checked in its present form is not sent again.
  const open = todo.filter((t) => t.level === level && !existsSync(`${OUT}/${pass}-${t.key}.json`));
  for (const lessons of [false, true]) {
    const list = open.filter((t) => (t.kind === "lesson") === lessons), size = lessons ? 5 : 32;
    for (let i = 0; i < list.length; i += size) jobs.push({ name: `${level}${lessons ? "-lesson" : ""}-${i / size}`, items: list.slice(i, i + size) });
  }
}
const queue = [...jobs];
let failed = 0;
await Promise.all(Array.from({ length: pass === "blind" ? 4 : 6 }, async () => {
  for (let job; (job = queue.shift()); ) {
    try {
      const text = await ask(`${PROMPTS[pass]}\n\nDữ liệu:\n${JSON.stringify(job.items.map(view))}`);
      const rows = replyRows(text, job.items.map((it) => it.id));
      let kept = 0;
      for (const it of job.items) {
        const row = rows.get(it.id);
        if (!row || (pass === "review" && typeof row.problem !== "string")) continue; // unanswered: asked again on the next run
        writeFileSync(`${OUT}/${pass}-${it.key}.json`, JSON.stringify(row));
        kept++;
      }
      console.log(`${pass} ${job.name}: ${kept}/${job.items.length}${pass === "review" ? `, ${[...rows.values()].filter((r) => r.problem).length} problems` : ""}`);
      if (kept < job.items.length) failed++;
    } catch (e) { failed++; console.error(`${pass} ${job.name}: ${e.message}`); }
  }
}));
console.log(`${jobs.length} batches, ${failed} to rerun`);
process.exit(failed ? 1 : 0);
