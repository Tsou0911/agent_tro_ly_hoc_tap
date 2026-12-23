/**
 * Exam time is server time. The offset is added to performance.now(), so neither a wrong device clock nor changing it
 * during the exam moves the deadline.
 */
export const clockOffset = (serverIso: string) => Date.parse(serverIso) - performance.now();
export const serverNow = (offset: number) => offset + performance.now();
export const secondsLeft = (endMs: number, now: number) => Math.max(0, Math.ceil((endMs - now) / 1000));

/** Pause between two syncs, and between two automatic submits (POST /api/exam allows 10 per minute). */
export const RETRY_MS = 10_000;

/** Device clock minus monotonic clock: only a change matters (sleep paused performance.now(), or the clock was set). Never used as the time. */
export const clockDrift = () => Date.now() - performance.now();
export const clockJumped = (before: number, after: number) => Math.abs(after - before) > 3000;

export const syncDue = (s: { needed: boolean; running: boolean; finished: boolean; sinceSyncMs: number }) =>
  s.needed && !s.running && !s.finished && s.sinceSyncMs >= RETRY_MS;

export type SessionTimes = { deadline: string | null; unlocked_at: string | null };
/** The open section. startedAt and seenAt (last tick of the page) are server time; deadline is the session's when they were stored. */
export type Step = { index: number; startedAt: number; deadline: string | null; seenAt: number };
const ms = (iso: string | null | undefined) => Date.parse(iso ?? "") || 0;

/**
 * The step to continue with after a reload or a sync. Time spent locked does not count for the section: the deadline moves by it,
 * but not past the due date, so the gap between the page's last tick and the unlock counts too.
 * A step without deadline/seenAt is from the old page, in device time: its section starts again.
 */
export function restoreStep(raw: unknown, sections: number, session: SessionTimes, now: number): Step {
  const saved = raw as Partial<Step> | null;
  const known = Number.isInteger(saved?.index) && saved!.index! >= 0 && saved!.index! < sections;
  const step = { index: known ? saved!.index! : 0, startedAt: now, deadline: session.deadline, seenAt: now };
  if (!known || saved!.deadline === undefined || !Number.isFinite(saved!.startedAt) || !Number.isFinite(saved!.seenAt)) return step;
  const shift = Math.max(0, ms(session.deadline) - ms(saved!.deadline), ms(session.unlocked_at) - saved!.seenAt!);
  return { ...step, startedAt: Math.min(now, saved!.startedAt! + shift) };
}

/** What the page does by itself now. It waits for a pending sync, which may bring a later deadline. */
export function autoAction(s: {
  expired: boolean; sectionOver: boolean; last: boolean; pending: boolean; syncPending: boolean; sinceSubmitMs: number;
}): "submit" | "advance" | null {
  if (s.syncPending) return null;
  if (s.expired || (s.sectionOver && s.last)) return s.pending || s.sinceSubmitMs < RETRY_MS ? null : "submit";
  return s.sectionOver ? "advance" : null;
}
