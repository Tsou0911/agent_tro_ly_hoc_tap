import { z } from "zod";
import { HttpError, requireGroup, respond, session } from "@/lib/api";
import { vi } from "@/lib/i18n/vi";

export const runtime = "nodejs";
const MAX_AUDIO_BYTES = 4 * 1024 * 1024; // same cap as the exam-audio bucket and the upload body limit
const TYPES = { mp3: "audio/mpeg", wav: "audio/wav" } as const;

/** M7-03: the owning teacher stores a listening section's audio; the exam builder sends back the returned path. */
export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    const form = await req.formData().catch(() => { throw new HttpError(400, vi.serverErrors.uploadBadForm); });
    const groupId = z.string().uuid().parse(form.get("group_id"));
    await requireGroup(ctx, groupId);
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) throw new HttpError(400, vi.serverErrors.uploadNoFile);
    if (file.size > MAX_AUDIO_BYTES) throw new HttpError(413, vi.serverErrors.uploadTooLarge);
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (ext !== "mp3" && ext !== "wav") throw new HttpError(415, vi.tests.exam.audioType);
    const path = `${groupId}/${crypto.randomUUID()}.${ext}`;
    // Teacher's own client: Storage RLS (exam_audio_teacher_upload) re-checks the group folder.
    const saved = await ctx.db.storage.from("exam-audio").upload(path, file, { contentType: TYPES[ext], upsert: false });
    if (saved.error) throw new HttpError(502, vi.serverErrors.uploadStoreFailed);
    return { path };
  });
}
