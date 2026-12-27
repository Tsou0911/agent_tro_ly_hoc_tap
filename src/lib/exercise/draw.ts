import { orderOptions, seedKey } from "@/lib/exam/shuffle";

export const DEFAULT_DRAW = 20;

/** S2-13: writing a text or answering aloud takes minutes, so an exam of only such tasks is short. */
export const drawSize = (skill: string, pool: readonly { question_type: string }[]) =>
  pool.length > 0 && pool.every((q) => q.question_type === "open_response") ? (skill === "speaking" ? 5 : 2) : DEFAULT_DRAW;

type Drawable = { id: string; passage: string | null; options: string[] };

// S2-12: options that are bare letters, e.g. TOEIC Part 2 "(A)", name replies heard in order on the audio.
const isLetterLabels = (options: readonly string[]) => options.length > 0 && options.every((o) => /^\(?[A-D]\)?$/.test(o.trim()));

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * S2-06: draws one exam from a question pool (0 LLM). Questions of one passage stay together and in pool order;
 * never-seen groups go first, then the ones seen longest ago; whole groups are taken until `size` is reached.
 * lastSeen: question id → ISO time of the student's latest response.
 */
export function drawExam<T extends Drawable>(seed: string, pool: readonly T[], lastSeen: ReadonlyMap<string, string>, size = DEFAULT_DRAW): T[] {
  const byPassage = new Map<string, T[]>();
  for (const question of pool) {
    const key = question.passage?.trim() ? `passage:${question.passage.trim()}` : `id:${question.id}`;
    byPassage.set(key, [...(byPassage.get(key) ?? []), question]);
  }
  const groups = [...byPassage.values()].map((questions) => {
    const seen = questions.map((q) => lastSeen.get(q.id) ?? "");
    return {
      questions,
      // "" (a never-seen question) sorts before every ISO time.
      seenAt: seen.includes("") ? "" : seen.sort(compare).at(-1)!,
      pick: seedKey(seed, questions[0].id),
      place: seedKey(seed, "place", questions[0].id),
    };
  });
  groups.sort((a, b) => compare(a.seenAt, b.seenAt) || compare(a.pick, b.pick));

  const chosen: typeof groups = [];
  let count = 0;
  for (const group of groups) {
    if (count >= size) break;
    chosen.push(group);
    count += group.questions.length;
  }
  return chosen
    .sort((a, b) => compare(a.place, b.place))
    .flatMap((group) => group.questions.map((q) => ({ ...q, options: orderOptions(seed, q.id, q.options, !isLetterLabels(q.options)) })));
}
