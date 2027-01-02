import { z } from "zod";
import { checkDb, HttpError, jsonBody, requireGroup, respond, session } from "@/lib/api";
import { vi } from "@/lib/i18n/vi";
import { createAdminClient } from "@/lib/supabase/admin";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
const MAX_AUDIO_BYTES = 4 * 1024 * 1024; // same cap as the exam-audio bucket and the upload body limit
const TYPES = { mp3: "audio/mpeg", wav: "audio/wav" } as const;

const discard = z.object({
  group_id: z.string().uuid(),
  paths: z.array(z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(mp3|wav)$/)).min(1).max(20),
}).strict();

/** M7-03: the owning teacher stores a listening section's audio; the exam builder sends back the returned path. */
export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    // One budget for both upload routes: a test holds up to 20 audio sections, and a refused save uploads them again.
    enforceRateLimit(`storage-upload:${ctx.user.id}`, { limit: 40 });
    const form = await req.formData().catch(() => { throw new HttpError(400, vi.serverErrors.uploadBadForm); });
    // The id as stored: the folder must match it exactly, or the file escapes the quota.
    const { id: groupId } = await requireGroup(ctx, z.string().uuid().parse(form.get("group_id")));
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) throw new HttpError(400, vi.serverErrors.uploadNoFile);
    if (file.size > MAX_AUDIO_BYTES) throw new HttpError(413, vi.serverErrors.uploadTooLarge);
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (ext !== "mp3" && ext !== "wav") throw new HttpError(415, vi.tests.exam.audioType);
    const admin = createAdminClient();
    const room = await admin.rpc("storage_quota_left", { p_group_id: groupId, p_bytes: file.size });
    checkDb(room.error);
    if (!room.data) throw new HttpError(413, vi.serverErrors.storageQuota, "STORAGE_QUOTA");
    const path = `${groupId}/${crypto.randomUUID()}.${ext}`;
    // No INSERT policy: only the server uploads (AUD-04). Bytes, not the File: storage-js would store the browser's MIME type.
    const saved = await admin.storage.from("exam-audio").upload(path, await file.arrayBuffer(), { contentType: TYPES[ext], upsert: false });
    if (saved.error) throw new HttpError(502, vi.serverErrors.uploadStoreFailed);
    return { path };
  });
}

/** AUD-04: removes audio uploaded for a test that was not saved. Audio that a saved test uses always stays. */
export function DELETE(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    const input = discard.parse(await jsonBody(req));
    const group = await requireGroup(ctx, input.group_id);
    if (input.paths.some((path) => !path.startsWith(`${group.id}/`))) throw new HttpError(400, vi.api.invalidData);
    const admin = createAdminClient();
    const used = await admin.from("test_sections").select("audio_path").in("audio_path", input.paths);
    checkDb(used.error);
    const kept = new Set((used.data ?? []).map((row) => row.audio_path));
    const unused = input.paths.filter((path) => !kept.has(path));
    if (unused.length) {
      const removed = await admin.storage.from("exam-audio").remove(unused);
      if (removed.error) throw new HttpError(502, vi.serverErrors.uploadRemoveFailed);
    }
    return { removed: unused.length };
  });
}
