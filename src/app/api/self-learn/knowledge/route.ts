import { z } from "zod";
import { checkDb, requireNoActiveTest, respond, session } from "@/lib/api";
import { UNSPACED_SCRIPT } from "@/lib/languages";
import { knowledgeKindSchema, selfLearnLanguageSchema } from "@/lib/exercise/schemas";

const querySchema = z.object({
  language: selfLearnLanguageSchema,
  level: z.string().trim().min(2).max(12).optional(),
  kind: knowledgeKindSchema.optional(),
  q: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(30),
}).strict();

function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/**
 * Tier 0/1 Self-Learning Knowledge Base browse & search (0 LLM calls).
 * Enforces exam lock (423) and returns only verified self_learning items.
 * Supports unspaced Chinese (Hanzi) + tone-stripped Pinyin + Vietnamese via pg_trgm / FTS.
 */
export function GET(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    await requireNoActiveTest(ctx);
    const params = querySchema.parse(Object.fromEntries(new URL(req.url).searchParams));

    const buildBase = () => {
      let query = ctx.db
        .from("knowledge_items")
        .select("id,slug,language,level_system,display_level,cefr_level,kind,topic,title_vi,title_target,summary_vi,body_vi,examples,search_keywords,source_attribution,version")
        .eq("domain", "self_learning")
        .eq("status", "verified")
        .eq("language", params.language);
      if (params.level) query = query.eq("display_level", params.level);
      if (params.kind) query = query.eq("kind", params.kind);
      return query;
    };

    const q = params.q?.trim() ?? "";
    if (!q) {
      const res = await buildBase().order("display_level").order("topic").order("title_vi").limit(params.limit);
      checkDb(res.error);
      return { items: res.data ?? [] };
    }

    // Unspaced scripts (Hanzi) or zh-CN substring queries use pg_trgm-backed ILIKE directly.
    if (UNSPACED_SCRIPT.test(q) || params.language === "zh-CN") {
      const res = await buildBase().ilike("search_text", `%${escapeLike(q)}%`).limit(params.limit);
      checkDb(res.error);
      return { items: res.data ?? [] };
    }

    const fts = await buildBase()
      .textSearch("search_text", q, { type: "websearch", config: "simple" })
      .limit(params.limit);
    checkDb(fts.error);
    if ((fts.data?.length ?? 0) > 0) {
      return { items: fts.data ?? [] };
    }

    // Fallback to trigram substring search when FTS returns 0 hits (e.g. partial word).
    const fallback = await buildBase().ilike("search_text", `%${escapeLike(q)}%`).limit(params.limit);
    checkDb(fallback.error);
    return { items: fallback.data ?? [] };
  });
}
