import { z } from "zod";
import { checkDb, jsonBody, requireGroup, respond, session } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { tutor } from "@/lib/ai/tutor/orchestrator";
import { withLlm } from "@/lib/llm/resolve";
import { noAiTutor } from "@/lib/ai/tutor/no-ai";
import { enforceRateLimit } from "@/lib/rate-limit";

// LLM routes: tutor runs up to 4 model calls with a 30 s timeout each (Vercel default is lower).
export const maxDuration = 60;

const input = z.object({
  group_id: z.string().uuid(), question: z.string().trim().min(1).max(3000),
  image: z.string().max(4_000_000).regex(/^data:image\/(?:png|jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/u).optional(),
  ocr_text: z.string().trim().max(5000).optional(),
}).strict();

export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    enforceRateLimit(`chat:${ctx.user.id}`);
    const data = input.parse(await jsonBody(req));
    const group = await requireGroup(ctx, data.group_id);
    const result = await withLlm(group, ctx.user.id, (llm) => tutor(ctx, data, llm), () => noAiTutor(ctx, data));
    const admin = createAdminClient();
    const log = await admin.from("activity_events").insert({
      group_id: data.group_id,
      student_id: ctx.user.id,
      event_type: "doc_question",
      numeric_value: 1,
      metadata: {
        response_type: result.type,
        citation_count: result.citations.length,
        ...(result.escalation_id ? { escalation_id: result.escalation_id } : {}),
      },
    });
    checkDb(log.error);
    return {
      type: result.type,
      answer: result.answer,
      citations: result.citations,
      escalation_id: result.escalation_id,
    };
  });
}
