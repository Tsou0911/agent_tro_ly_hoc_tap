import { z } from "zod";
import { HttpError, requireGroup, respond, session } from "@/lib/api";
import { vi } from "@/lib/i18n/vi";
import { MAX_DOCUMENT_BYTES, readPdf } from "@/lib/rag/parser";
import { enforceRateLimit } from "@/lib/rate-limit";
import { MAX_IMPORTED, parseTest } from "@/lib/tests/import";

export const runtime = "nodejs";

async function pdfText(file: FormDataEntryValue | null, name: string) {
  if (!(file instanceof File) || !file.size) throw new HttpError(400, vi.serverErrors.uploadNoFile);
  if (!/\.pdf$/i.test(file.name)) throw new HttpError(415, vi.tests.import.pdfOnly);
  const text = (await readPdf(file)).join("\n");
  if (!text.trim()) throw new HttpError(422, vi.tests.import.scanned(name), "NO_TEXT");
  return text;
}

/** M7-10: exercise PDF + optional answer-key PDF → questions for the builder form. No LLM call, nothing is stored. */
export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    enforceRateLimit(`test-import:${ctx.user.id}`, { limit: 10 });
    if (Number(req.headers.get("content-length")) > MAX_DOCUMENT_BYTES + 64000) throw new HttpError(413, vi.tests.import.tooLarge);
    const form = await req.formData().catch(() => { throw new HttpError(400, vi.serverErrors.uploadBadForm); });
    await requireGroup(ctx, z.string().uuid().parse(form.get("group_id")));
    const keyFile = form.get("key_file");
    const total = [form.get("file"), keyFile].reduce((sum, f) => sum + (f instanceof File ? f.size : 0), 0);
    if (total > MAX_DOCUMENT_BYTES) throw new HttpError(413, vi.tests.import.tooLarge);
    const exercise = await pdfText(form.get("file"), vi.tests.import.file);
    const key = keyFile instanceof File && keyFile.size ? await pdfText(keyFile, vi.tests.import.keyFile) : undefined;
    const test = parseTest(exercise, key, form.get("has_audio") === "1");
    if (!test.questions.length) throw new HttpError(422, vi.tests.import.noQuestions, "NO_QUESTIONS");
    return { sections: test.sections, questions: test.questions.slice(0, MAX_IMPORTED), total: test.questions.length };
  });
}
