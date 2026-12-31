import {
  computeAimProgress,
  daysLeft,
  type AimAttemptInput,
  type AimMetric,
  type AimPracticeInput,
  type AimProgressResult,
  type AimPeriod,
  type AimStatus,
} from "@/lib/progress/aims";
import type { AimCadence } from "@/types/database";
import { createClient } from "@/lib/supabase/server";
import { earlyWarnings, INACTIVE_DAYS } from "@/lib/progress/early-warning";
import { vnDate } from "@/lib/progress/planner";
import { readAll } from "@/lib/api";
import { vi } from "@/lib/i18n/vi";
import { dateLabel, Empty } from "./common";

const P = vi.progress;

export interface ProgressAim {
  id: string;
  group_id?: string;
  title: string;
  description: string | null;
  start_date: string;
  end_date: string;
  target_tests: number;
  target_min_score: number;
  target_listening: number;
  target_writing: number;
  target_speaking_mins: number;
  cadence?: AimCadence;
}

export interface ProgressStudent {
  id: string;
  name: string;
}

const STATUS_META: Record<AimStatus, { tone: string; priority: number }> = {
  late: {
    tone: "bad",
    priority: 0,
  },
  at_risk: {
    tone: "warn",
    priority: 1,
  },
  on_track: {
    tone: "ok",
    priority: 2,
  },
  done: {
    tone: "ok",
    priority: 3,
  },
};

const METRIC_LABELS: Record<AimMetric, string> = P.metrics;
const C = vi.aimCadence;
const dayMonth = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

/** Period badge: vi.aimCadence.today for daily aims, thisWeek(from, to) for weekly ones. */
function periodLabel(cadence: AimCadence, period: AimPeriod) {
  return cadence === "daily" ? C.today : C.thisWeek(dayMonth(period.start_date), dayMonth(period.end_date));
}

function formatMetricValue(metric: AimMetric, value: number) {
  return metric === "speaking_mins" ? value.toFixed(1) : String(value);
}

export function sortProgressRows<T extends { student: ProgressStudent; result: Pick<AimProgressResult, "pct" | "status"> }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const priorityDiff = STATUS_META[a.result.status].priority - STATUS_META[b.result.status].priority;
    if (priorityDiff !== 0) return priorityDiff;
    const pctDiff = a.result.pct - b.result.pct;
    if (pctDiff !== 0) return pctDiff;
    return a.student.name.localeCompare(b.student.name, "vi");
  });
}

/** M8-13: teacher-only signals the page already loaded; Progress adds the aim flags it computes. */
export interface EarlySignals { joinedAt: ReadonlyMap<string, string>; activeIds: ReadonlySet<string>; lateCounts: ReadonlyMap<string, number> }

function EarlyWarningList({ students, signals, aimFlagged }: { students: ProgressStudent[]; signals: EarlySignals; aimFlagged: ReadonlySet<string> }) {
  const W = vi.earlyWarning;
  const names = new Map(students.map((s) => [s.id, s.name]));
  const flagged = earlyWarnings({
    students: students.map((s) => ({ id: s.id, joined_at: signals.joinedAt.get(s.id) ?? new Date().toISOString() })),
    now: Date.now(), activeIds: signals.activeIds, lateCounts: signals.lateCounts, aimFlagged,
  });
  return (
    <article className="learn-question" aria-live="polite">
      <h3>{W.heading}</h3>
      {flagged.length ? (
        <ul className="learn-list">
          {flagged.map((w) => (
            <li key={w.studentId} className="learn-row">
              <strong>{names.get(w.studentId)}</strong>
              <span className="learn-subtle">{w.reasons.map((r) => (r === "late_tests" ? W.lateTests(w.lateTests) : r === "inactive" ? W.inactive(INACTIVE_DAYS) : W.aim)).join(" · ")}</span>
            </li>
          ))}
        </ul>
      ) : <p className="learn-subtle">{W.none}</p>}
    </article>
  );
}

export async function Progress({ aims, students, early }: { aims: ProgressAim[]; students: ProgressStudent[]; early?: EarlySignals }) {
  if (!aims.length) {
    return (
      <>
        {early && <EarlyWarningList students={students} signals={early} aimFlagged={new Set()} />}
        <Empty title={P.noAimsTitle}>{P.noAims}</Empty>
      </>
    );
  }

  const db = await createClient();
  const aimGroupMap = new Map<string, string>();
  const missingGroupAimIds: string[] = [];

  for (const aim of aims) {
    if (aim.group_id) aimGroupMap.set(aim.id, aim.group_id);
    else missingGroupAimIds.push(aim.id);
  }

  if (missingGroupAimIds.length > 0) {
    const aimRows = await db.from("aims").select("id,group_id").in("id", missingGroupAimIds);
    if (aimRows.error) {
      return <p role="alert">{P.aimsError}</p>;
    }
    for (const row of aimRows.data ?? []) {
      aimGroupMap.set(row.id, row.group_id);
    }
  }

  const groupIds = Array.from(new Set(aimGroupMap.values()));
  const studentIds = students.map((s) => s.id);
  const attemptsByStudent = new Map<string, AimAttemptInput[]>();
  const sessionsByStudent = new Map<string, AimPracticeInput[]>();

  if (studentIds.length > 0 && groupIds.length > 0) {
    const [testsRes, sessions] = await Promise.all([
      db.from("tests").select("id,group_id").in("group_id", groupIds),
      readAll((from, to) => db
        .from("practice_sessions")
        .select("student_id,group_id,mode,duration_seconds,created_at")
        .in("group_id", groupIds)
        .in("student_id", studentIds).order("id").range(from, to)).catch(() => null),
    ]);

    if (testsRes.error || !sessions) {
      return <p role="alert">{P.progressError}</p>;
    }

    for (const session of sessions) {
      const list = sessionsByStudent.get(session.student_id) ?? [];
      list.push({
        mode: session.mode,
        duration_seconds: session.duration_seconds,
        created_at: session.created_at,
        group_id: session.group_id,
      });
      sessionsByStudent.set(session.student_id, list);
    }

    const testGroupMap = new Map((testsRes.data ?? []).map((t) => [t.id, t.group_id]));
    const testIds = Array.from(testGroupMap.keys());

    if (testIds.length > 0) {
      const attempts = await readAll((from, to) => db
        .from("test_attempts")
        .select("test_id,student_id,status,auto_score,teacher_score,submitted_at")
        .in("test_id", testIds)
        .in("student_id", studentIds).order("id").range(from, to)).catch(() => null);

      if (!attempts) {
        return <p role="alert">{P.scoresError}</p>;
      }

      for (const attempt of attempts) {
        const list = attemptsByStudent.get(attempt.student_id) ?? [];
        list.push({
          status: attempt.status,
          auto_score: attempt.auto_score,
          teacher_score: attempt.teacher_score,
          submitted_at: attempt.submitted_at,
          group_id: testGroupMap.get(attempt.test_id),
        });
        attemptsByStudent.set(attempt.student_id, list);
      }
    }
  }

  const now = new Date();
  const singleStudent = students.length === 1;
  const ended = (aim: { end_date: string }) => aim.end_date < vnDate(now.getTime());
  // Once it is over, a daily or weekly aim is judged by all its periods, not by the last one alone.
  const overall = (result: AimProgressResult): AimProgressResult => {
    const { periods_done, periods_total } = result.periods;
    return { ...result, pct: periods_total ? (periods_done / periods_total) * 100 : 0, status: periods_total > 0 && periods_done === periods_total ? "done" : "late" };
  };
  const progressByAim = aims.map((aim) => ({
    aim,
    rows: sortProgressRows(
      // An aim that was over before the student joined is not one they missed.
      students.filter((student) => aim.end_date >= vnDate(early?.joinedAt.get(student.id) ?? 0)).map((student) => ({
        student,
        result: computeAimProgress(
          { ...aim, group_id: aimGroupMap.get(aim.id) },
          {
            attempts: attemptsByStudent.get(student.id) ?? [],
            practiceSessions: sessionsByStudent.get(student.id) ?? [],
          },
          now,
        ),
      })).map((row) => (ended(aim) && (aim.cadence ?? "once") !== "once" ? { ...row, result: overall(row.result) } : row)),
    ),
  }));
  // A warning is about now: not an aim that ended over a week ago.
  const weekAgo = vnDate(now.getTime() - 7 * 86_400_000);
  const threeDaysAgo = vnDate(now.getTime() - 3 * 86_400_000);
  const aimFlagged = new Set(
    progressByAim.filter(({ aim }) => aim.end_date >= weekAgo).flatMap(({ aim, rows }) => rows
      // One day is never "behind", so a daily aim warns after three missed days in a row.
      .filter((r) => (aim.cadence !== "daily" && (r.result.status === "at_risk" || r.result.status === "late"))
        || (aim.cadence === "daily" && r.result.periods.missed >= 3 && vnDate(early?.joinedAt.get(r.student.id) ?? 0) <= threeDaysAgo))
      .map((r) => r.student.id)),
  );

  return (
    <div className="learn-list">
      {early && <EarlyWarningList students={students} signals={early} aimFlagged={aimFlagged} />}
      {progressByAim.map(({ aim, rows }) => {
        const remainingDays = daysLeft(aim, now);
        const cadence = aim.cadence ?? "once";
        const recurring = cadence !== "once";
        const unit = cadence === "daily" ? C.unitDay : C.unitWeek;

        return (
          <article className="learn-question" key={aim.id}>
            <div className="learn-row">
              <div>
                <h3>{aim.title}</h3>
                <p className="learn-subtle">
                  {dateLabel(aim.start_date)} – {dateLabel(aim.end_date)}
                </p>
              </div>
              <span className="learn-badge">
                {recurring && rows[0] && !ended(aim) ? periodLabel(cadence, rows[0].result.periods.period) : P.daysLeft(remainingDays)}
              </span>
            </div>
            {recurring && <p className="learn-subtle">{C[cadence]} · {P.daysLeft(remainingDays)}</p>}
            {aim.description && <p>{aim.description}</p>}
            <p className="learn-subtle">
              {P.targets(aim.target_tests, aim.target_min_score, aim.target_listening, aim.target_writing, aim.target_speaking_mins)}
            </p>

            {!rows.length ? (
              <p className="learn-subtle">{students.length ? P.endedBeforeJoin : P.noStudents}</p>
            ) : (
              rows.map(({ student, result }) => {
                const pct = Math.min(100, Math.max(0, Math.round(result.pct)));
                const statusMeta = STATUS_META[result.status];

                return (
                  <div className="learn-item" key={student.id}>
                    <div className="learn-row">
                      <div className="learn-actions">
                        <strong>{student.name}</strong>
                        <span className="learn-badge" data-tone={statusMeta.tone}>
                          {P.status[result.status]}
                        </span>
                      </div>
                      <div className="learn-actions">
                        {recurring ? (
                          <>
                            <span className="learn-subtle">{C.doneOf(result.periods.periods_done, result.periods.periods_elapsed, unit)}</span>
                            <span className={result.periods.streak >= 3 ? "learn-badge" : "learn-subtle"}>
                              {C.streak(result.periods.streak, unit)}
                            </span>
                          </>
                        ) : (
                          <span className="learn-subtle">{P.daysLeft(remainingDays)}</span>
                        )}
                        <strong>{pct}%</strong>
                      </div>
                    </div>

                    <progress
                      className="learn-progress"
                      aria-label={P.aria(student.name)}
                      value={pct}
                      max={100}
                    />

                    <details className="learn-details" open={singleStudent}>
                      <summary>{P.details}</summary>
                      <dl className="learn-stats">
                        {result.parts.map((part) => (
                          <div key={part.metric}>
                            <dt>{METRIC_LABELS[part.metric]}</dt>
                            <dd>
                              {formatMetricValue(part.metric, part.value)}/{part.target} ({Math.round(part.pct)}%)
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </details>
                  </div>
                );
              })
            )}
          </article>
        );
      })}
    </div>
  );
}
