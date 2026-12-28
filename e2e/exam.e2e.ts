import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/types/database";
import { vi } from "../src/lib/i18n/vi";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const x = vi.tests.taking;
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const run = Date.now();
const password = crypto.randomUUID();
const users: string[] = [];
let admin: ReturnType<typeof createClient<Database>>;

/** One second of silence. */
function wav() {
  const file = Buffer.alloc(44 + 16_000);
  file.write("RIFF", 0); file.writeUInt32LE(36 + 16_000, 4); file.write("WAVEfmt ", 8);
  file.writeUInt32LE(16, 16); file.writeUInt16LE(1, 20); file.writeUInt16LE(1, 22);
  file.writeUInt32LE(8_000, 24); file.writeUInt32LE(16_000, 28); file.writeUInt16LE(2, 32); file.writeUInt16LE(16, 34);
  file.write("data", 36); file.writeUInt32LE(16_000, 40);
  return file;
}

async function signUp(role: "teacher" | "student") {
  const email = `e2e-${role}-${run}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: `E2E ${role}`, role } });
  if (error) throw error;
  users.push(data.user.id);
  const db = createClient<Database>(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, options);
  const signedIn = await db.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw signedIn.error;
  return { id: data.user.id, email, db };
}

test.beforeAll(() => {
  // It creates and deletes accounts with the service key: never on a real project.
  if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname)) throw new Error("The browser test only runs on a local Supabase.");
  admin = createClient<Database>(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);
});
let audioPath = "";
test.afterAll(async () => {
  if (audioPath) await admin.storage.from("exam-audio").remove([audioPath]);
  for (const id of users) await admin.auth.admin.deleteUser(id);
});

test("a student opens an exam, listens, autosaves, reloads and submits", async ({ page }) => {
  const teacher = await signUp("teacher");
  const student = await signUp("student");
  const group = (await teacher.db.from("groups").insert({ teacher_id: teacher.id, name: "E2E", language: "English" }).select("id,join_code").single().throwOnError()).data;
  await student.db.rpc("join_group", { p_code: group.join_code }).throwOnError();
  const path = `${group.id}/${crypto.randomUUID()}.wav`;
  const upload = await admin.storage.from("exam-audio").upload(path, wav(), { contentType: "audio/wav" });
  if (upload.error) throw upload.error;
  audioPath = path;
  const testId = (await teacher.db.rpc("create_test_with_questions", {
    p_group_id: group.id, p_title: "E2E exam", p_description: "", p_due_date: null, p_time_limit_mins: 30, p_is_published: true,
    p_sections: [{ title: "Listening", audio_path: path, max_plays: 2 }],
    p_questions: [
      { question_type: "mcq", prompt: "Pick one", options: ["Hue", "Hanoi"], correct_answer: "Hue", points: 1, section: 1 },
      { question_type: "short_answer", prompt: "Type it", correct_answer: "went", points: 1, section: 1 },
    ],
  }).throwOnError()).data;

  await page.goto("/login");
  await page.locator("[name=email]").fill(student.email);
  await page.locator("[name=password]").fill(password);
  await page.locator("button[type=submit]").click();
  await page.waitForURL(/\/student/);
  await page.goto(`/student/tests/${testId}`);
  const start = page.getByRole("button", { name: x.start });
  await start.click();

  // The network fails after the server counted the play: the same play goes on, no second one is used.
  await page.route("**/storage/v1/object/sign/**", route => route.abort(), { times: 1 });
  await page.getByRole("button", { name: x.listen(2) }).click();
  await expect(page.getByText(x.audioFailed)).toBeVisible();
  await page.getByRole("button", { name: x.listenAgain }).click();
  await expect(page.getByRole("button", { name: x.audioPlaying })).toBeDisabled();
  await expect(page.getByRole("button", { name: x.listen(1) })).toBeEnabled();

  await page.getByRole("radio", { name: "Hue" }).check();
  const typed = page.getByRole("textbox", { name: vi.tests.answer });
  await typed.fill("went");
  const saved = page.waitForResponse(res => res.url().endsWith("/api/exam") && res.request().method() === "PUT" && res.ok()
    && (res.request().postData() ?? "").includes("went"));
  await typed.blur();
  await saved;

  await page.reload();
  await start.click();
  await expect(page.getByRole("radio", { name: "Hue" })).toBeChecked();
  await expect(typed).toHaveValue("went");
  await expect(page.getByRole("button", { name: x.listen(1) })).toBeVisible();

  await page.getByRole("button", { name: vi.tests.submit, exact: true }).click();
  await expect(page.getByText(x.alreadySubmitted)).toBeVisible();
  const attempt = (await student.db.from("test_attempts").select("auto_score,status").eq("test_id", testId).single().throwOnError()).data;
  expect(attempt).toEqual({ auto_score: 100, status: "graded" });
});
