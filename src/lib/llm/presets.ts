/**
 * OpenAI-compatible endpoints a teacher can pick (ROADMAP §2.6). Endpoints live here as data only:
 * there is no provider-specific code path. Model names are typed by the teacher because they change often.
 */
export type LlmPricing = "free_tier" | "paid";
export type LlmPreset = { id: string; label: string; baseUrl: string | null; pricing: LlmPricing[] };

export const LLM_PRESETS: readonly LlmPreset[] = [
  { id: "gemini", label: "Google AI Studio (Gemini)", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", pricing: ["free_tier", "paid"] },
  { id: "groq", label: "Groq", baseUrl: "https://api.groq.com/openai/v1", pricing: ["free_tier", "paid"] },
  { id: "openrouter", label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", pricing: ["free_tier", "paid"] },
  { id: "liquid", label: "Liquid AI", baseUrl: "https://api.liquid.ai/openai/v1", pricing: ["paid"] },
  { id: "cerebras", label: "Cerebras", baseUrl: "https://api.cerebras.ai/v1", pricing: ["free_tier", "paid"] },
  { id: "mistral", label: "Mistral", baseUrl: "https://api.mistral.ai/v1", pricing: ["free_tier", "paid"] },
  { id: "openai", label: "OpenAI", baseUrl: "https://api.openai.com/v1", pricing: ["paid"] },
  { id: "deepseek", label: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", pricing: ["paid"] },
  { id: "custom", label: "Tùy chỉnh", baseUrl: null, pricing: [] },
];

export const findPreset = (id: string) => LLM_PRESETS.find((preset) => preset.id === id);

/** Preset hosts plus env LLM_ALLOWED_HOSTS (comma-separated host names), lowercased. */
export function allowedLlmHosts(): Set<string> {
  const extra = (process.env.LLM_ALLOWED_HOSTS ?? "").split(",").map((host) => host.trim().toLowerCase()).filter(Boolean);
  const presetHosts = LLM_PRESETS.flatMap((preset) => (preset.baseUrl ? [new URL(preset.baseUrl).hostname] : []));
  return new Set([...presetHosts, ...extra]);
}

const IP_LITERAL = /^(\d{1,3}(\.\d{1,3}){3}|\[.*\])$/;

/**
 * SSRF guard for teacher-supplied base URLs: https only, no credentials/query/fragment/port,
 * no IP literals, and the host must be allowlisted. Returns the URL without a trailing slash, or null.
 */
export function safeLlmBaseUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.port) return null;
  const host = url.hostname.toLowerCase();
  if (IP_LITERAL.test(host) || !allowedLlmHosts().has(host)) return null;
  const normalized = `https://${host}${url.pathname.replace(/\/+$/, "")}`;
  return normalized.length <= 300 ? normalized : null;
}
