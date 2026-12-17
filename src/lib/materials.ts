/**
 * M6-06: true when making `prerequisiteId` the prerequisite of `id` closes a loop (A needs B needs … needs A),
 * which would keep every material in it locked for good. A loop that does not pass through `id` is not this change's.
 */
export function createsCycle(
  rows: readonly { id: string; prerequisite_id: string | null }[],
  id: string,
  prerequisiteId: string | null,
): boolean {
  const next = new Map(rows.map((row) => [row.id, row.prerequisite_id]));
  next.set(id, prerequisiteId);
  const seen = new Set<string>();
  for (let at = prerequisiteId; at; at = next.get(at) ?? null) {
    if (at === id) return true;
    if (seen.has(at)) return false;
    seen.add(at);
  }
  return false;
}
