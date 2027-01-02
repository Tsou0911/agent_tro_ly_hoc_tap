import { z } from "zod";
import { readAll, type Session } from "@/lib/api";
import type { SelfLearnLanguageCode } from "@/lib/languages";
import type { KnowledgeItemKind } from "@/types/database";
import { replay, type Memory } from "./memory";

export const trackSchema = z.enum(["grammar", "vocab"]);
export type Track = z.infer<typeof trackSchema>;

const KINDS: Record<Track, KnowledgeItemKind[]> = { grammar: ["grammar", "sentence_pattern"], vocab: ["vocab"] };

/** One part of the practice area in one language: its notes, its questions and what this student did with them. */
export async function loadTrack(ctx: Session, language: SelfLearnLanguageCode, track: Track) {
  const [notes, allQuestions, allAnswers, cards] = await Promise.all([
    readAll((from, to) => ctx.db
      .from("knowledge_items")
      .select("id,language,level_system,display_level,kind,collection,topic,title_vi,title_target,summary_vi,body_vi,examples,search_keywords")
      .eq("domain", "self_learning").eq("status", "verified").eq("language", language).in("kind", KINDS[track])
      .order("display_level").order("collection").order("topic").order("title_vi").order("id").range(from, to)),
    readAll((from, to) => ctx.db
      .from("questions")
      .select("id,knowledge_item_id,display_level,exercise_sets!inner(skill)")
      .eq("domain", "self_learning").eq("status", "verified").eq("language", language).eq("exercise_sets.status", "verified")
      .order("id").range(from, to)),
    readAll((from, to) => ctx.db
      .from("exercise_responses")
      .select("id,attempt_id,question_id,grade_status,score_ratio,created_at,questions!inner(language)")
      .eq("domain", "self_learning").eq("student_id", ctx.user.id).eq("questions.language", language)
      .order("created_at", { ascending: false }).order("id").range(from, to)),
    track === "vocab"
      ? readAll((from, to) => ctx.db
        .from("vocab_memory").select("knowledge_item_id,box,reviewed_at").eq("student_id", ctx.user.id)
        .order("knowledge_item_id").range(from, to))
      : [],
  ]);

  // The linked note decides the part; a question without one follows the skill of its set.
  const itemIds = new Set(notes.map((item) => item.id));
  const questions = allQuestions.filter((q) => (q.knowledge_item_id ? itemIds.has(q.knowledge_item_id) : q.exercise_sets.skill === track));
  const itemOf = new Map(questions.map((q) => [q.id, q.knowledge_item_id]));
  // A grammar lesson without a question can never be practised or remembered, so it stays hidden until it gets one. A word has its card.
  const practised = new Set(itemOf.values());
  const items = track === "vocab" ? notes : notes.filter((item) => practised.has(item.id));
  const answers = allAnswers.filter((a) => itemOf.has(a.question_id)); // newest first

  const byItem = new Map<string, typeof answers>();
  for (const answer of answers) {
    const id = itemOf.get(answer.question_id);
    if (id) byItem.set(id, [...(byItem.get(id) ?? []), answer]);
  }
  const saved = new Map<string, Memory>(cards.map((card) => [card.knowledge_item_id, card]));
  const memory = new Map(items.map((item) => [item.id, replay(saved.get(item.id) ?? null, byItem.get(item.id) ?? [])]));

  // The newest answer of each question decides: answered right later, it is no longer a mistake.
  const newest = new Map<string, (typeof answers)[number]>();
  for (const answer of answers) if (!newest.has(answer.question_id)) newest.set(answer.question_id, answer);
  const mistakes = [...newest.values()].filter((a) => a.grade_status !== "correct");
  const lastSeen = new Map([...newest].map(([id, a]) => [id, a.created_at]));

  return { items, questions, memory, mistakes, lastSeen };
}
