/** Reciprocal rank fusion (k = 60): ids ranked high in either list rise; ids in both lists rise most. */
export function fuseRanks(lists: string[][], k = 60): string[] {
  const score = new Map<string, number>();
  for (const list of lists) {
    list.forEach((id, rank) => score.set(id, (score.get(id) ?? 0) + 1 / (k + rank + 1)));
  }
  // Stable on ties: first appearance (lexical list first) wins.
  return [...score.keys()].sort((a, b) => score.get(b)! - score.get(a)!);
}

/** pgvector text literal for an embedding. */
export const vectorLiteral = (vector: number[]) => `[${vector.join(",")}]`;
