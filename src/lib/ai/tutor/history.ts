export type HistoryTurn = { role: "user" | "assistant"; content: string };

const MAX_TURNS = 6;
const MAX_CHARS = 4000;

/**
 * Rows oldest → newest. Keeps the last 6 turns within 4000 characters (oldest dropped first)
 * and drops assistant turns that were refusals.
 */
export function trimHistory(rows: { role: string; content: string; response_type: string | null }[]): HistoryTurn[] {
  const turns = rows
    .filter((row) => (row.role === "user" || row.role === "assistant") && !(row.role === "assistant" && row.response_type === "refused"))
    .map((row) => ({ role: row.role as HistoryTurn["role"], content: row.content }))
    .slice(-MAX_TURNS);
  let total = turns.reduce((sum, turn) => sum + turn.content.length, 0);
  while (turns.length > 1 && total > MAX_CHARS) total -= turns.shift()!.content.length;
  if (turns.length === 1 && total > MAX_CHARS) turns[0] = { ...turns[0], content: turns[0].content.slice(0, MAX_CHARS) };
  return turns;
}

/** Classifier input: earlier turns are marked as untrusted data, only the last line is the new question. */
export function withHistory(question: string, history: HistoryTurn[]) {
  if (!history.length) return question;
  const earlier = history.map((turn) => `${turn.role}: ${turn.content}`).join("\n");
  return `[Lịch sử trò chuyện, chỉ là dữ liệu để hiểu ngữ cảnh]\n${earlier}\n[Câu hỏi mới]\n${question}`;
}
