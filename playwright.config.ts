import { defineConfig } from "@playwright/test";

// Browser test of the exam page against a local Supabase (docs/DEPLOYMENT.md §1). Values already set win over .env.local.
try { process.loadEnvFile(".env.local"); } catch { /* CI sets the variables itself. */ }
const baseURL = "http://127.0.0.1:3100";

export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  timeout: 120_000, // next dev compiles each page on its first visit
  expect: { timeout: 20_000 },
  use: { baseURL, channel: "chrome", trace: "retain-on-failure", launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] } },
  webServer: { command: "npm run dev -- -H 127.0.0.1 -p 3100", url: `${baseURL}/login`, timeout: 120_000 },
});
