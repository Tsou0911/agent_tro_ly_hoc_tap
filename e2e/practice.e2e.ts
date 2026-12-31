import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/types/database";
import { UNGRADED } from "../src/lib/exercise/taxonomy";
import { vi } from "../src/lib/i18n/vi";

// Needs the practice bank: node --env-file=.env.local scripts/self-learn-etl/seed-db.mjs
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const S = vi.selfLearn;
const password = crypto.randomUUID();
const email = `e2e-practice-${Date.now()}@example.test`;
let admin: ReturnType<typeof createClient<Database>>;
let userId = "";

test.beforeAll(async () => {
  if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname)) throw new Error("The browser test only runs on a local Supabase.");
  admin = createClient<Database>(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: "E2E practice", role: "student" } });
  if (error) throw error;
  userId = data.user.id;
});
test.afterAll(async () => { if (userId) await admin.auth.admin.deleteUser(userId); });

const link = (page: Page, name: string | RegExp) => page.getByRole("link", { name });
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });
const start = (text: string) => new RegExp(`^${text.split("(")[0].trim()}`);

test.use({ actionTimeout: 20_000 });

test("grammar and vocabulary each have lessons, exercises and their own review", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => void d.accept());
  await page.goto("/login");
  await page.getByLabel(vi.auth.email).fill(email);
  await page.locator("input[type=password]").fill(password);
  await page.locator("form button[type=submit]").click();
  await page.waitForURL(/\/student/);

  // Grammar: level → topic → lesson → exercise, sent blank so that every question is a mistake.
  await page.goto("/student/self-learn");
  await link(page, new RegExp(S.trackIntro.grammar)).click();
  await link(page, /^A2$/).click();
  await page.waitForURL(/group=A2/); // A1 has a topic of the same name
  await link(page, /Động từ và thì/).click();
  await link(page, /Câu bị động/).click();
  await page.screenshot({ path: "test-results/lesson.png", fullPage: true });
  await button(page, start(S.doExercise(6))).click();
  await expect(page.locator(".study-question").first()).toBeVisible();
  await button(page, S.submitAnswers).click();
  await expect(page.locator("#exam-score")).toBeVisible();
  await button(page, S.back).click();
  await expect(page.getByText(S.stages.weak)).toBeVisible();
  await link(page, S.tracks.grammar).first().click();
  await expect(page.getByText(S.dueCount.grammar(1))).toBeVisible();
  await link(page, S.openReview).click();
  await expect(page.getByText(S.weakSpots)).toBeVisible();
  await page.screenshot({ path: "test-results/grammar-review.png", fullPage: true });
  await button(page, S.startReview).click();
  await expect(page.locator(".study-question").first()).toBeVisible();
  await page.goBack(); // hides the exercise
  await expect(page.locator(".study-question")).toHaveCount(0);
  await page.goForward(); // nothing was answered, so the exercise does not come back
  await expect(button(page, S.startReview)).toBeVisible();

  // Vocabulary: untouched by the grammar mistakes; TOEIC and IELTS are groups inside it.
  await page.goto("/student/self-learn?lang=en-US&track=vocab");
  await expect(page.getByText(S.noDue)).toBeVisible();
  await expect(link(page, "TOEIC")).toBeVisible();
  await page.screenshot({ path: "test-results/vocab.png", fullPage: true });
  await link(page, "IELTS").click();
  await page.waitForURL(/group=IELTS/);
  await link(page, /Môi trường/).click();
  await button(page, S.learnCards(8)).click();
  await button(page, S.cardShow).click();
  await page.screenshot({ path: "test-results/card.png", fullPage: true });
  await button(page, S.cardForgot).click();
  await expect(button(page, S.cardShow)).toBeVisible();
  await button(page, S.cardShow).click();
  await button(page, S.cardKnown).click();
  await expect(page.getByText(S.cardProgress(1, 8))).toBeVisible();
  await button(page, S.back).click();
  await expect(page.getByText(S.stages.weak)).toHaveCount(1);
  await expect(page.getByText(S.stages.learning)).toHaveCount(1);
  await link(page, S.tracks.vocab).first().click();
  await expect(page.getByText(S.dueCount.vocab(1))).toBeVisible();

  // Chinese uses the same pages; on a phone nothing overflows.
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/student/self-learn?lang=zh-CN&track=grammar&group=HSK6");
  await link(page, /Trật tự câu/).click();
  await link(page, /Thứ tự khi một câu/).click();
  await button(page, start(S.doExercise(20))).click();
  await expect(page.locator(".study-question").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  // S2-16: Japanese, Korean and German use the same pages; a first exercise opens and is graded.
  for (const [lang, group] of [["ja-JP", "N5"], ["ko-KR", "TOPIK I"], ["de-DE", "A1"]]) {
    await page.goto(`/student/self-learn?lang=${lang}&track=vocab`);
    await page.locator("main a[href*='level=']").first().click();
    await button(page, new RegExp(`^${S.learnCards(0).split("0")[0].trim()}`)).click();
    await button(page, S.cardShow).click();
    await page.screenshot({ path: `test-results/card-${lang}.png`, fullPage: true });
    await page.goto(`/student/self-learn?lang=${lang}&track=grammar&group=${encodeURIComponent(group)}`);
    await page.locator("main a[href*='topic=']").first().click();
    await page.waitForURL(/topic=/);
    await page.locator("main a[href*='item=']").first().click();
    await button(page, /^Làm bài/).click();
    await expect(page.locator(".study-question").first()).toBeVisible();
    await page.screenshot({ path: `test-results/exercise-${lang}.png`, fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await button(page, S.submitAnswers).click();
    await expect(page.locator("#exam-score")).toBeVisible();
    await page.screenshot({ path: `test-results/graded-${lang}.png`, fullPage: true });
  }
  // S2-17: ungraded grammar comes after the levels; idioms and collocations are groups; a word shows its relatives.
  for (const lang of ["ko-KR", "de-DE"]) {
    await page.goto(`/student/self-learn?lang=${lang}&track=grammar&group=${encodeURIComponent(UNGRADED)}`);
    await link(page, /Ngữ pháp mở rộng/).click();
    await page.waitForURL(/topic=/);
    expect(await page.locator("main a[href*='item=']").count()).toBeGreaterThan(20);
  }
  for (const lang of ["en-US", "zh-CN", "ja-JP", "ko-KR", "de-DE"]) {
    await page.goto(`/student/self-learn?lang=${lang}&track=vocab&group=${encodeURIComponent("Thành ngữ")}`);
    await link(page, /Thành ngữ thường gặp/).click();
    await button(page, new RegExp(`^${S.learnCards(0).split("0")[0].trim()}`)).click();
    await button(page, S.cardShow).click();
    await page.screenshot({ path: `test-results/idiom-${lang}.png`, fullPage: true });
  }
  await page.goto("/student/self-learn?lang=en-US&track=vocab&group=TOEIC");
  await link(page, /TOEIC Service List/).last().click();
  await page.waitForURL(/topic=/);
  await expect(page.getByText(/Từ gần nghĩa|Cùng họ từ/).first()).toBeAttached();

  await page.goto("/student/self-learn?lang=zh-CN&track=vocab");
  await expect(link(page, S.byLevel("HSK"))).toBeVisible();
  await page.getByRole("searchbox").fill("yongqi"); // pinyin without tones finds a collocation
  await expect(page.getByText("鼓起勇气").first()).toBeVisible();
  await page.getByRole("searchbox").fill("");
  await page.screenshot({ path: "test-results/vocab-360.png" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});
