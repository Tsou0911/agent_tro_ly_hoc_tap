import { z } from "zod";
import { requireNoActiveTest, respond, session } from "@/lib/api";
import { dueAt, isDue, stageOf } from "@/lib/exercise/memory";
import { loadTrack, trackSchema } from "@/lib/exercise/practice";
import { selfLearnLanguageSchema } from "@/lib/exercise/schemas";

const querySchema = z.object({ language: selfLearnLanguageSchema, track: trackSchema }).strict();

/** S2-15: the whole Grammar or Vocabulary part of a language, with this student's memory of each note (0 LLM calls). */
export function GET(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    await requireNoActiveTest(ctx);
    const { language, track } = querySchema.parse(Object.fromEntries(new URL(req.url).searchParams));
    const { items, questions, memory, mistakes } = await loadTrack(ctx, language, track);

    const now = Date.now();
    const perItem: Record<string, number> = {};
    const unlinked: Record<string, number> = {}; // by level: exercises of the level deck that ask no listed word
    for (const q of questions) {
      if (q.knowledge_item_id) perItem[q.knowledge_item_id] = (perItem[q.knowledge_item_id] ?? 0) + 1;
      else unlinked[q.display_level] = (unlinked[q.display_level] ?? 0) + 1;
    }
    return {
      items: items.map((item) => {
        const state = memory.get(item.id) ?? null;
        return { ...item, questions: perItem[item.id] ?? 0, stage: stageOf(state), due: isDue(state, now), due_at: state && dueAt(state) };
      }),
      unlinked,
      mistakes: mistakes.length,
    };
  });
}
