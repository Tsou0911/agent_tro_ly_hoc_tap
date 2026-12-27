/** M8-11: week planner. Pure code (rule 6): no LLM decides what a student studies or whether it is done. */
export const PLAN_SKILLS = ["listening", "speaking", "reading", "writing"] as const;
export type PlanSkill = (typeof PLAN_SKILLS)[number];

export interface PlanMaterial { id: string; kind: string }
export interface PlanItem { day: string; skill: PlanSkill; minutes: number; material_id: string | null }
export interface PlanEvent { event_type: string; created_at: string }

const DAY_MS = 86_400_000;
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
/** Calendar date in Vietnam (UTC+7, no daylight saving). */
export const vnDate = (iso: string | number) => new Date(new Date(iso).getTime() + 7 * 3_600_000).toISOString().slice(0, 10);

/**
 * One skill per remaining day of the week (from today), weakest skill first, round robin. Reading and listening days
 * take the next released material the student has not finished (documents / audio), each material once.
 */
export function planWeek(input: {
  weekStart: string; today: string; minutesPerDay: number;
  mastery: Partial<Record<string, number>>; materials: PlanMaterial[];
}): PlanItem[] {
  const skills = [...PLAN_SKILLS].sort((a, b) => (input.mastery[a] ?? 0) - (input.mastery[b] ?? 0));
  const queues = {
    reading: input.materials.filter((m) => m.kind !== "audio").map((m) => m.id),
    listening: input.materials.filter((m) => m.kind === "audio").map((m) => m.id),
  };
  const items: PlanItem[] = [];
  for (let i = 0; i < 7; i++) {
    const day = addDays(input.weekStart, i);
    if (day < input.today) continue;
    const skill = skills[items.length % skills.length];
    const material_id = skill === "reading" || skill === "listening" ? queues[skill].shift() ?? null : null;
    items.push({ day, skill, minutes: input.minutesPerDay, material_id });
  }
  return items;
}

const EVENTS_FOR: Record<PlanSkill, string[]> = {
  listening: ["listening_done"], speaking: ["speaking_done"], writing: ["writing_done"], reading: ["doc_question", "reading_done"],
};

/** Done = the item's material was marked finished, or the matching practice event happened on that Vietnam day. */
export function isPlanItemDone(item: PlanItem, events: PlanEvent[], completed: ReadonlySet<string>): boolean {
  if (item.material_id && completed.has(item.material_id)) return true;
  return events.some((e) => EVENTS_FOR[item.skill].includes(e.event_type) && vnDate(e.created_at) === item.day);
}
