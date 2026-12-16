// Set a task's status in .agents/task-status.json and its checkbox in docs/MASTER_PLAN.md.
// Usage: node scripts/task-status.mjs <ID> <status> ["result note"] [commit]
import { readFileSync, writeFileSync } from "node:fs";

const JSON_PATH = ".agents/task-status.json";
const PLAN_PATH = "docs/MASTER_PLAN.md";
const MARK = { pending: "[ ]", in_progress: "[~]", passed: "[x]", blocked: "[!]" };

const [id, status, note = "", commit = null] = process.argv.slice(2);
const data = JSON.parse(readFileSync(JSON_PATH, "utf8"));
if (!id || !data.statuses.includes(status)) {
  console.error(`usage: node scripts/task-status.mjs <ID> <${data.statuses.join("|")}> ["note"] [commit]`);
  process.exit(1);
}

const now = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 19) + "+07:00"; // Vietnam time
const task = data.tasks[id];
if (!task) {
  console.error(`unknown task ${id}`);
  process.exit(1);
}
task.status = status;
task.passed_at = status === "passed" ? now : null;
if (commit) task.commit = commit;

// One task / milestone per line keeps diffs readable.
const line = (obj) => JSON.stringify(obj);
const block = (obj) =>
  "{\n" + Object.entries(obj).map(([k, v]) => `    ${JSON.stringify(k)}: ${line(v)}`).join(",\n") + "\n  }";
writeFileSync(
  JSON_PATH,
  `{\n  "statuses": ${line(data.statuses)},\n  "milestones": ${block(data.milestones)},\n  "tasks": ${block(data.tasks)}\n}\n`,
);

const plan = readFileSync(PLAN_PATH, "utf8");
const row = new RegExp(`^\\| \\[.\\] \\| ${id.replace(/[-]/g, "\\-")} \\|(.*)\\|(.*)\\|$`, "m");
const match = plan.match(row);
if (!match) {
  console.warn(`no row for ${id} in ${PLAN_PATH}; JSON updated only`);
} else {
  const mark = MARK[status] ?? "[~]";
  const result = note ? ` ${note} (${now.slice(0, 16).replace("T", " ")}) ` : match[2];
  writeFileSync(PLAN_PATH, plan.replace(row, `| ${mark} | ${id} |${match[1]}|${result}|`));
}
console.log(`${id} → ${status}`);
