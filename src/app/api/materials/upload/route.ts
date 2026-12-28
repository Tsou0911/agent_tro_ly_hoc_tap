import { z } from "zod";
import { checkDb, HttpError, requireGroup, respond, session } from "@/lib/api";
import { vi } from "@/lib/i18n/vi";
import { parseDocument, MAX_DOCUMENT_BYTES, type SupportedMaterialExt } from "@/lib/rag/parser";
import { createAdminClient } from "@/lib/supabase/admin";
import { embed, embeddingModel } from "@/lib/llm/client";
import { requireSttBudget } from "@/lib/llm/stt-budget";
import { vectorLiteral } from "@/lib/rag/hybrid";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
// Parsing plus embedding batches (P1-01) can outlast the default function limit.
export const maxDuration = 60;

const EMBED_BATCH = 96;
// shortcut: embeds at most the first 2000 chunks of a file; the rest are found by FTS only. Queue it if files grow.
const EMBED_MAX_CHUNKS = 2000;

/** Best effort (P1-01): any failure leaves embeddings null and the chunks stay searchable by FTS. */
async function storeEmbeddings(materialId: string, chunks: string[]) {
  const model = embeddingModel();
  if (!model) return;
  const vectors: string[] = [];
  for (let start = 0; start < Math.min(chunks.length, EMBED_MAX_CHUNKS); start += EMBED_BATCH) {
    const batch = await embed(chunks.slice(start, Math.min(start + EMBED_BATCH, EMBED_MAX_CHUNKS)));
    if (!batch) break;
    vectors.push(...batch.map(vectorLiteral));
  }
  if (!vectors.length) return;
  const saved = await createAdminClient().rpc("save_chunk_embeddings", { p_material_id: materialId, p_model: model, p_embeddings: vectors });
  if (saved.error) console.warn("chunk embeddings not saved", saved.error.code);
}

const MATERIAL_CONTENT_TYPES: Record<SupportedMaterialExt, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain; charset=utf-8",
  md: "text/markdown; charset=utf-8",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  vtt: "text/vtt; charset=utf-8",
  srt: "application/x-subrip; charset=utf-8",
};

const removeMaterial = z.object({
  group_id: z.string().uuid(),
  material_id: z.string().uuid(),
}).strict();

async function readDeleteInput(req: Request): Promise<unknown> {
  const url = new URL(req.url);
  const groupId = url.searchParams.get("group_id");
  const materialId = url.searchParams.get("material_id");
  const raw = await req.text();
  if (raw.trim().length > 0) {
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      throw new HttpError(400, vi.api.invalidJson);
    }
  }
  if (groupId !== null || materialId !== null) {
    return {
      ...(groupId !== null ? { group_id: groupId } : {}),
      ...(materialId !== null ? { material_id: materialId } : {}),
    };
  }
  return {};
}

export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    if (Number(req.headers.get("content-length")) > MAX_DOCUMENT_BYTES + 64000) {
      throw new HttpError(413, vi.serverErrors.uploadTooLarge);
    }
    // One budget for both upload routes: a test holds up to 20 audio sections, and a refused save uploads them again.
    enforceRateLimit(`storage-upload:${ctx.user.id}`, { limit: 40 });
    const form = await req.formData().catch(() => { throw new HttpError(400, vi.serverErrors.uploadBadForm); });
    // The id as stored: the folder must match it exactly, or the file escapes the quota.
    const { id: groupId } = await requireGroup(ctx, z.string().uuid().parse(form.get("group_id")));
    const file = form.get("file");
    if (!(file instanceof File)) throw new HttpError(400, vi.serverErrors.uploadNoFile);
    const title = z.string().trim().min(1).max(255).regex(/^[^\r\n]+$/u)
      .transform((name) => name.replaceAll("[", "(").replaceAll("]", ")")).parse(file.name); // brackets mark citations
    // Before parsing, so a full teacher spends no speech-to-text.
    const admin = createAdminClient();
    const room = await admin.rpc("storage_quota_left", { p_group_id: groupId, p_bytes: file.size });
    checkDb(room.error);
    if (!room.data) throw new HttpError(413, vi.serverErrors.storageQuota, "STORAGE_QUOTA");
    // Audio costs one platform STT call per upload (M6-04).
    // shortcut: audio is capped at the 4 MiB upload limit (~4 min MP3); longer files need a direct Storage upload + queued STT.
    if (/\.(mp3|wav)$/i.test(file.name)) {
      enforceRateLimit(`stt:${ctx.user.id}`, { limit: 5 });
      await requireSttBudget(ctx.user.id);
    }
    const { chunks, meta, ext, kind, durationSeconds } = await parseDocument(file, { groupId });
    const key = `${groupId}/${crypto.randomUUID()}.${ext}`;
    const bucket = admin.storage.from("materials"); // no INSERT policy: only the server uploads (AUD-04)
    // Bytes, not the File: storage-js ignores contentType for a File and would store the browser's MIME type.
    const upload = await bucket.upload(key, await file.arrayBuffer(), { contentType: MATERIAL_CONTENT_TYPES[ext], upsert: false });
    if (upload.error) throw new HttpError(502, vi.serverErrors.uploadStoreFailed);
    const result = await ctx.db.rpc("save_material", { p_group_id: groupId, p_title: title, p_file_url: key, p_file_type: ext, p_chunks: chunks,
      p_chunk_meta: meta, p_kind: kind, p_duration_seconds: durationSeconds });
    if (result.error) {
      // Only a definite refusal frees the file: an SQL error, or PostgREST refusing the token (3xx) or not finding the function (2xx).
      // After any other failure the save may still commit, even if no row is there yet, so the file stays.
      const { code } = result.error;
      if ((/^[0-9A-Z]{5}$/.test(code) && !code.startsWith("08")) || /^PGRST[23]\d\d$/.test(code)) await bucket.remove([key]);
      else console.warn("material save not confirmed, file kept", key, code);
      checkDb(result.error);
    }
    if (result.data) await storeEmbeddings(result.data, chunks);
    return { id: result.data, chunks: chunks.length };
  });
}

export function DELETE(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    const input = removeMaterial.parse(await readDeleteInput(req));
    await requireGroup(ctx, input.group_id);

    const material = await ctx.db
      .from("materials")
      .select("id,file_url,group_id")
      .eq("id", input.material_id)
      .eq("group_id", input.group_id)
      .maybeSingle();
    checkDb(material.error);
    if (!material.data || material.data.group_id !== input.group_id) {
      throw new HttpError(404, vi.api.notFound);
    }

    const admin = createAdminClient(); // no DELETE policy: a file removed alone would free the quota but keep its text
    const removedStorage = await admin.storage.from("materials").remove([material.data.file_url]);
    if (removedStorage.error) {
      const msg = removedStorage.error.message.toLowerCase();
      const statusCode = "statusCode" in removedStorage.error ? String(removedStorage.error.statusCode) : "";
      const isNotFound = statusCode === "404" || msg.includes("not found") || msg.includes("no such");
      if (!isNotFound) {
        throw new HttpError(502, vi.serverErrors.uploadRemoveFailed);
      }
    }

    const deleted = await admin
      .from("materials")
      .delete()
      .eq("id", material.data.id)
      .eq("group_id", input.group_id);
    checkDb(deleted.error);

    return { removed: true };
  });
}
