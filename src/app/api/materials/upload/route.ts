import { z } from "zod";
import { checkDb, HttpError, requireGroup, respond, session } from "@/lib/api";
import { vi } from "@/lib/i18n/vi";
import { parseDocument, MAX_DOCUMENT_BYTES, type SupportedMaterialExt } from "@/lib/rag/parser";
import { createAdminClient } from "@/lib/supabase/admin";
import { embed, embeddingModel } from "@/lib/llm/client";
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
    const form = await req.formData().catch(() => { throw new HttpError(400, vi.serverErrors.uploadBadForm); });
    const groupId = z.string().uuid().parse(form.get("group_id"));
    await requireGroup(ctx, groupId);
    const file = form.get("file");
    if (!(file instanceof File)) throw new HttpError(400, vi.serverErrors.uploadNoFile);
    const title = z.string().trim().min(1).max(255).regex(/^[^\[\]\r\n]+$/u).parse(file.name);
    // Audio costs one platform STT call per upload (M6-04).
    // shortcut: audio is capped at the 4 MiB upload limit (~4 min MP3); longer files need a direct Storage upload + queued STT.
    if (/\.(mp3|wav)$/i.test(file.name)) enforceRateLimit(`stt:${ctx.user.id}`, { limit: 5 });
    const { chunks, meta, ext, kind, durationSeconds } = await parseDocument(file, { groupId });
    const key = `${groupId}/${crypto.randomUUID()}.${ext}`;
    const bucket = ctx.db.storage.from("materials");
    const upload = await bucket.upload(key, file, { contentType: MATERIAL_CONTENT_TYPES[ext], upsert: false });
    if (upload.error) throw new HttpError(502, vi.serverErrors.uploadStoreFailed);
    const result = await ctx.db.rpc("save_material", { p_group_id: groupId, p_title: title, p_file_url: key, p_file_type: ext, p_chunks: chunks,
      p_chunk_meta: meta, p_kind: kind, p_duration_seconds: durationSeconds });
    if (result.error) {
      // A transport failure can occur after commit. Only compensate an explicit database rejection.
      if (/^[0-9A-Z]{5}$/.test(result.error.code) && !result.error.code.startsWith("08")) await bucket.remove([key]);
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

    const removedStorage = await ctx.db.storage.from("materials").remove([material.data.file_url]);
    if (removedStorage.error) {
      const msg = removedStorage.error.message.toLowerCase();
      const statusCode = "statusCode" in removedStorage.error ? String(removedStorage.error.statusCode) : "";
      const isNotFound = statusCode === "404" || msg.includes("not found") || msg.includes("no such");
      if (!isNotFound) {
        throw new HttpError(502, vi.serverErrors.uploadRemoveFailed);
      }
    }

    const admin = createAdminClient();
    const deleted = await admin
      .from("materials")
      .delete()
      .eq("id", material.data.id)
      .eq("group_id", input.group_id);
    checkDb(deleted.error);

    return { removed: true };
  });
}
