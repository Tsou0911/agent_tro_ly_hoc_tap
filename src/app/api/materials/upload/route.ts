import { z } from "zod";
import { checkDb, HttpError, requireGroup, respond, session } from "@/lib/api";
import { vi } from "@/lib/i18n/vi";
import { parseDocument, MAX_DOCUMENT_BYTES, type SupportedMaterialExt } from "@/lib/rag/parser";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const MATERIAL_CONTENT_TYPES: Record<SupportedMaterialExt, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain; charset=utf-8",
  md: "text/markdown; charset=utf-8",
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
      throw new HttpError(413, "Tài liệu vượt quá 4 MiB.");
    }
    const form = await req.formData().catch(() => { throw new HttpError(400, "Biểu mẫu tải tệp không hợp lệ."); });
    const groupId = z.string().uuid().parse(form.get("group_id"));
    await requireGroup(ctx, groupId);
    const file = form.get("file");
    if (!(file instanceof File)) throw new HttpError(400, "Hãy chọn một tài liệu.");
    const title = z.string().trim().min(1).max(255).regex(/^[^\[\]\r\n]+$/u).parse(file.name);
    const { chunks, ext } = await parseDocument(file);
    const key = `${groupId}/${crypto.randomUUID()}.${ext}`;
    const bucket = ctx.db.storage.from("materials");
    const upload = await bucket.upload(key, file, { contentType: MATERIAL_CONTENT_TYPES[ext], upsert: false });
    if (upload.error) throw new HttpError(502, "Không thể lưu tệp vào kho tài liệu của lớp.");
    const result = await ctx.db.rpc("save_material", { p_group_id: groupId, p_title: title, p_file_url: key, p_file_type: ext, p_chunks: chunks });
    if (result.error) {
      // A transport failure can occur after commit. Only compensate an explicit database rejection.
      if (/^[0-9A-Z]{5}$/.test(result.error.code) && !result.error.code.startsWith("08")) await bucket.remove([key]);
      checkDb(result.error);
    }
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
        throw new HttpError(502, "Không thể xóa tệp khỏi kho tài liệu của lớp.");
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
