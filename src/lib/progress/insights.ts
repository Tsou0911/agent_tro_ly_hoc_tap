import type { Citation } from "@/lib/rag/citation";

/** M8-12: insights stay hidden below this many active students, so no single student's questions can be singled out. */
export const MIN_STUDENTS = 5;
export const TOP_SOURCES = 10;

export interface TutorTurn { student_id: string; response_type: string | null; citations: unknown }
export interface SourceCount { title: string; chunkIndex: number; page?: number; startMs?: number; asks: number; students: number }
export type ContentInsights =
  | { hidden: true; students: number }
  | { hidden: false; students: number; questions: number; escalated: number; top: SourceCount[] };

const isCitation = (value: unknown): value is Citation =>
  typeof value === "object" && value !== null &&
  typeof (value as Citation).title === "string" && Number.isInteger((value as Citation).chunkIndex);

/** Deterministic counts over the tutor's answers: how often each cited chunk came up and by how many students. */
export function contentInsights(turns: TutorTurn[], activeStudents: number): ContentInsights {
  if (activeStudents < MIN_STUDENTS) return { hidden: true, students: activeStudents };
  const counts = new Map<string, SourceCount & { askers: Set<string> }>();
  for (const turn of turns) {
    const cited = Array.isArray(turn.citations) ? turn.citations.filter(isCitation) : [];
    // One answer citing the same chunk twice still counts as one ask.
    for (const [key, citation] of new Map(cited.map((c) => [`${c.title}\u0000${c.chunkIndex}`, c]))) {
      const row = counts.get(key) ?? { title: citation.title, chunkIndex: citation.chunkIndex, page: citation.page, startMs: citation.startMs, asks: 0, students: 0, askers: new Set<string>() };
      row.asks += 1;
      row.askers.add(turn.student_id);
      counts.set(key, row);
    }
  }
  const top = [...counts.values()]
    .map(({ askers, ...row }) => ({ ...row, students: askers.size }))
    .sort((a, b) => b.asks - a.asks || b.students - a.students || a.title.localeCompare(b.title) || a.chunkIndex - b.chunkIndex)
    .slice(0, TOP_SOURCES);
  return {
    hidden: false,
    students: activeStudents,
    questions: turns.length,
    escalated: turns.filter((t) => t.response_type === "escalated").length,
    top,
  };
}
