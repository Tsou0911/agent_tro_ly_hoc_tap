// LEGAL-01: deletes one account with all its data, Storage files included. The steps are in docs/OPS_MONITORING.md.
// Dry run: npm run delete-account -- <user-id>      Delete: npm run delete-account -- <user-id> --yes
import { appendFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/types/database";

const RECORD = "account-deletions.log"; // in .gitignore (*.log)
const PAGE = 1000;
const [id = "", confirmed] = process.argv.slice(2);
const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key } = process.env;

async function main() {
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing.");
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) throw new Error("Usage: npm run delete-account -- <user-id> [--yes]");
  const admin = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user }, error } = await admin.auth.admin.getUserById(id);
  if (error || !user) throw error ?? new Error("No such account.");

  /** Every file under a folder: Storage lists one level at a time, folders have no id. */
  async function files(bucket: string, folder: string): Promise<string[]> {
    const found: string[] = [];
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await admin.storage.from(bucket).list(folder, { limit: PAGE, offset });
      if (error) throw error;
      for (const item of data) {
        const path = `${folder}/${item.name}`;
        if (item.id) found.push(path);
        else found.push(...await files(bucket, path));
      }
      if (data.length < PAGE) return found;
    }
  }

  // A teacher's classes go with the account, and so do the students' work and files in them.
  const groups = (await admin.from("groups").select("id").eq("teacher_id", id).throwOnError()).data;
  const sessions = (await admin.from("exam_sessions").select("id,tests(group_id)").eq("student_id", id).throwOnError()).data;
  if (groups.length >= PAGE || sessions.length >= PAGE) throw new Error("Too many rows for one run; nothing was deleted.");
  const found: [string, string[]][] = [];
  for (const { id: group } of groups) for (const bucket of ["materials", "exam-audio", "exam-recordings"]) found.push([bucket, await files(bucket, group)]);
  for (const { id: session, tests } of sessions) if (tests) found.push(["exam-recordings", await files("exam-recordings", `${tests.group_id}/${session}`)]);

  const summary = { user_id: id, classes: groups.length, exam_sessions: sessions.length, files: found.reduce((n, [, paths]) => n + paths.length, 0) };
  console.log(new URL(url).host, user.email, summary);
  if (confirmed !== "--yes") return console.log("Dry run: nothing was deleted. Add --yes to delete.");

  // Files first: once the rows are gone, nothing tells whose files they were. A failed run can simply be repeated.
  for (const [bucket, paths] of found) {
    for (let i = 0; i < paths.length; i += 100) {
      const { error } = await admin.storage.from(bucket).remove(paths.slice(i, i + 100));
      if (error) throw error;
    }
  }
  const deleted = await admin.auth.admin.deleteUser(id); // every table cascades from auth.users
  if (deleted.error) throw deleted.error;
  appendFileSync(RECORD, JSON.stringify({ deleted_at: new Date().toISOString(), project: new URL(url).host, ...summary }) + "\n");
  console.log(`Deleted. Recorded in ${RECORD}.`);
}

main().catch((err) => { console.error(err?.message ?? err); process.exitCode = 1; });
