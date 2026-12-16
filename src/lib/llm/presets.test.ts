import { afterEach, describe, expect, it, vi } from "vitest";
import { LLM_PRESETS, allowedLlmHosts, findPreset, safeLlmBaseUrl } from "./presets";

// Same pattern as the teacher_llm_settings.base_url CHECK in schema.sql.
const SQL_BASE_URL = /^https:\/\/[^\s/?#@]+(\/[^\s?#]*)?$/;

afterEach(() => vi.unstubAllEnvs());

describe("LLM presets", () => {
  it("every preset URL passes the guard and the SQL CHECK unchanged", () => {
    for (const preset of LLM_PRESETS) {
      if (!preset.baseUrl) continue;
      expect(safeLlmBaseUrl(preset.baseUrl)).toBe(preset.baseUrl);
      expect(preset.baseUrl).toMatch(SQL_BASE_URL);
    }
    expect(findPreset("custom")?.baseUrl).toBeNull();
  });

  it("rejects SSRF-shaped URLs", () => {
    for (const bad of [
      "http://api.groq.com/openai/v1",
      "https://169.254.169.254/latest",
      "https://[::1]/v1",
      "https://127.0.0.1/v1",
      "https://localhost/v1",
      "https://user:pw@api.groq.com/openai/v1",
      "https://api.groq.com:8443/openai/v1",
      "https://api.groq.com/openai/v1?x=1",
      "https://api.groq.com.evil.test/v1",
      "https://internal.corp/v1",
      "not a url",
    ]) expect(safeLlmBaseUrl(bad), bad).toBeNull();
  });

  it("allows extra hosts from LLM_ALLOWED_HOSTS and normalizes the URL", () => {
    expect(safeLlmBaseUrl("https://llm.school.example/v1/")).toBeNull();
    vi.stubEnv("LLM_ALLOWED_HOSTS", " LLM.school.example , other.example");
    expect(allowedLlmHosts().has("llm.school.example")).toBe(true);
    expect(safeLlmBaseUrl("https://LLM.School.example/v1/")).toBe("https://llm.school.example/v1");
  });
});
