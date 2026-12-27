import { z } from "zod";
import { HttpError, requireGroup, respond, session } from "@/lib/api";
import { vi } from "@/lib/i18n/vi";
import { sttModel, transcribe } from "@/lib/llm/client";
import { MAX_DOCUMENT_BYTES } from "@/lib/rag/parser";
import { requireSttBudget } from "@/lib/llm/stt-budget";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 60;

/** M7-10: text of the listening audio, so the AI can suggest listening answers. The teacher asked for it; nothing is stored. */
export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    const form = await req.formData().catch(() => { throw new HttpError(400, vi.serverErrors.uploadBadForm); });
    const groupId = z.string().uuid().parse(form.get("group_id"));
    await requireGroup(ctx, groupId);
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) throw new HttpError(400, vi.serverErrors.uploadNoFile);
    if (file.size > MAX_DOCUMENT_BYTES) throw new HttpError(413, vi.serverErrors.uploadTooLarge);
    if (!/\.(mp3|wav)$/i.test(file.name)) throw new HttpError(415, vi.tests.exam.audioType);
    if (!sttModel()) throw new HttpError(422, vi.tests.import.sttOff, "STT_OFF");
    enforceRateLimit(`stt:${ctx.user.id}`, { limit: 5 }); // shared with audio materials: same platform cost
    await requireSttBudget(ctx.user.id);
    const result = await transcribe(file, file.name, { groupId });
    const text = result?.segments.map((segment) => segment.text).join(" ").slice(0, 20_000);
    if (!text) throw new HttpError(502, vi.tests.import.sttFailed, "STT_FAILED");
    return { text };
  });
}
