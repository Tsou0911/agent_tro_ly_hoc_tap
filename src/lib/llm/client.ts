import "server-only";
import type { ZodType } from "zod";
import { HttpError } from "../api";
import { vi } from "../i18n/vi";
import { chatCompletionResponse } from "./schemas";

export type Tier = "FAST" | "SMART" | "VISION";
export type ContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string; detail?: "auto" | "low" | "high" } };
export type ChatMessage = { role: "system" | "user" | "assistant"; content: string | ContentPart[] };

const TIMEOUT_MS = 30_000;

function modelChain(tier: Tier) {
  const primary = tier === "FAST" ? process.env.LLM_MODEL_FAST ?? "" : process.env.LLM_MODEL ?? "";
  const secondary = tier === "SMART" ? process.env.LLM_MODEL_FAST ?? "" : "";
  return [...new Set([primary, secondary].flatMap(value => value.split(",")).map(value => value.trim()).filter(Boolean))];
}

type Attempt = { kind: "ok"; content: string } | { kind: "busy" } | { kind: "retryable" } | { kind: "fatal" };

async function callModel(model: string, messages: ChatMessage[], json: boolean): Promise<Attempt> {
  const baseUrl = (process.env.LLM_BASE_URL || "http://localhost:20128/v1").replace(/\/+$/, "");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.LLM_API_KEY || "local"}` },
      body: JSON.stringify({
        model, messages, temperature: 0.25, max_tokens: 1100,
        ...(json && { response_format: { type: "json_object" } }),
      }),
      signal: controller.signal,
    });
    if (res.status === 429 || res.status === 503) return { kind: "busy" };
    if (res.status >= 500) return { kind: "retryable" };
    if (!res.ok) return { kind: "fatal" };
    const parsed = chatCompletionResponse.safeParse(await res.json().catch(() => null));
    if (!parsed.success) return { kind: "fatal" };
    const content = parsed.data.choices[0]?.message.content?.trim();
    if (!content) throw new HttpError(502, vi.llm.emptyResponse);
    return { kind: "ok", content };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    return { kind: "retryable" }; // network error or timeout
  } finally {
    clearTimeout(timer);
  }
}

/** Chat completion over the model chain. 429/503 → next model; network/5xx → retry once on same model. */
export async function complete(tier: Tier, messages: ChatMessage[], json = false): Promise<string> {
  const models = modelChain(tier);
  if (!models.length) {
    if (tier === "VISION") throw new HttpError(422, vi.llm.ocrRequired, "OCR_REQUIRED");
    throw new HttpError(503, vi.llm.noModelConfigured);
  }
  for (const model of models) {
    let result = await callModel(model, messages, json);
    if (result.kind === "retryable") result = await callModel(model, messages, json);
    if (result.kind === "ok") return result.content;
    if (result.kind === "busy") continue;
    throw new HttpError(502, vi.llm.connectionFailed);
  }
  if (tier === "VISION") throw new HttpError(422, vi.llm.visionUnavailable, "OCR_REQUIRED");
  throw new HttpError(503, vi.llm.modelsBusy);
}

/** JSON-mode completion validated with zod; retries the call once on parse/validation failure. */
export async function completeJson<T>(tier: Tier, messages: ChatMessage[], schema: ZodType<T>): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await complete(tier, messages, true);
    try {
      const parsed = schema.safeParse(JSON.parse(raw));
      if (parsed.success) return parsed.data;
    } catch {
      // invalid JSON — retry below
    }
  }
  throw new HttpError(502, vi.llm.invalidResponse);
}
