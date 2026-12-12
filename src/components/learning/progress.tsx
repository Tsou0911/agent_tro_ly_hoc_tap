import {
  computeAimProgress,
  daysLeft,
  type AimAttemptInput,
  type AimMetric,
  type AimPracticeInput,
  type AimProgressResult,
  type AimStatus,
} from "@/lib/progress/aims";
import { createClient } from "@/lib/supabase/server";
import { dateLabel, Empty } from "./common";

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
}

export interface ProgressStudent {
  id: string;
  name: string;
}

const STATUS_META: Record<AimStatus, { label: string; className: string; priority: number }> = {
  late: {
    label: "Quá hạn",
    className: "border-red-200 bg-red-50 text-red-800",
    priority: 0,
  },
  at_risk: {
    label: "Cần chú ý",
    className: "border-amber-200 bg-amber-50 text-amber-900",
    priority: 1,
  },
  on_track: {
    label: "Đúng tiến độ",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800",
    priority: 2,
  },
  done: {
    label: "Hoàn thành",
    className: "border-teal-200 bg-teal-100 text-teal-900",
    priority: 3,
  },
};

const METRIC_LABELS: Record<AimMetric, string> = {
  tests: "Bài kiểm tra đạt",
  listening: "Bài nghe",
  writing: "Bài viết",
  speaking_mins: "Phút nói",
};

function formatMetricValue(metric: AimMetric, value: number) {
  return metric === "speaking_mins" ? value.toFixed(1) : String(value);
}

export function sortProgressRows<T extends { student: ProgressStudent; result: AimProgressResult }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const priorityDiff = STATUS_META[a.result.status].priority - STATUS_META[b.result.status].priority;
    if (priorityDiff !== 0) return priorityDiff;
    const pctDiff = a.result.pct - b.result.pct;
    if (pctDiff !== 0) return pctDiff;
    return a.student.name.localeCompare(b.student.name, "vi");
  });
}

export async function Progress({ aims, students }: { aims: ProgressAim[]; students: ProgressStudent[] }) {
  if (!aims.length) {
    return (
      <Empty title="Chưa có mục tiêu">
        Mục tiêu và chỉ tiêu sẽ hiển thị khi giáo viên thiết lập.
      </Empty>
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
      return <p role="alert">Chưa tải được dữ liệu mục tiêu.</p>;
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
    const [testsRes, sessionsRes] = await Promise.all([
      db.from("tests").select("id,group_id").in("group_id", groupIds),
      db
        .from("practice_sessions")
        .select("student_id,group_id,mode,duration_seconds,created_at")
        .in("group_id", groupIds)
        .in("student_id", studentIds),
    ]);

    if (testsRes.error || sessionsRes.error) {
      return <p role="alert">Chưa tải được dữ liệu tiến độ.</p>;
    }

    for (const session of sessionsRes.data ?? []) {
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
      const attemptsRes = await db
        .from("test_attempts")
        .select("test_id,student_id,status,auto_score,teacher_score,submitted_at")
        .in("test_id", testIds)
        .in("student_id", studentIds);

      if (attemptsRes.error) {
        return <p role="alert">Chưa tải được dữ liệu điểm kiểm tra.</p>;
      }

      for (const attempt of attemptsRes.data ?? []) {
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

  return (
    <div className="learn-list">
      {aims.map((aim) => {
        const remainingDays = daysLeft(aim, now);
        const targetAim = { ...aim, group_id: aimGroupMap.get(aim.id) };
        const rows = sortProgressRows(
          students.map((student) => ({
            student,
            result: computeAimProgress(
              targetAim,
              {
                attempts: attemptsByStudent.get(student.id) ?? [],
                practiceSessions: sessionsByStudent.get(student.id) ?? [],
              },
              now,
            ),
          })),
        );

        return (
          <article className="learn-question" key={aim.id}>
            <div className="learn-row">
              <div>
                <h3>{aim.title}</h3>
                <p className="learn-subtle">
                  {dateLabel(aim.start_date)} – {dateLabel(aim.end_date)}
                </p>
              </div>
              <span className="learn-badge">Còn {remainingDays} ngày</span>
            </div>
            {aim.description && <p>{aim.description}</p>}
            <p className="learn-subtle">
              Chỉ tiêu: {aim.target_tests} bài kiểm tra đạt từ {aim.target_min_score}/100 · {aim.target_listening} bài nghe · {aim.target_writing} bài viết · {aim.target_speaking_mins} phút nói.
            </p>

            {!rows.length ? (
              <p className="learn-subtle">Chưa có sinh viên trong lớp.</p>
            ) : (
              rows.map(({ student, result }) => {
                const pct = Math.min(100, Math.max(0, Math.round(result.pct)));
                const statusMeta = STATUS_META[result.status];

                return (
                  <div className="learn-item" key={student.id}>
                    <div className="learn-row">
                      <div className="learn-actions">
                        <strong>{student.name}</strong>
                        <span className={`learn-badge border ${statusMeta.className}`}>
                          {statusMeta.label}
                        </span>
                      </div>
                      <div className="learn-actions">
                        <span className="learn-subtle">Còn {remainingDays} ngày</span>
                        <strong>{pct}%</strong>
                      </div>
                    </div>

                    <progress
                      className="learn-progress"
                      aria-label={`Tiến độ ${student.name}`}
                      value={pct}
                      max={100}
                    />

                    <details className="learn-details" open={singleStudent}>
                      <summary>Chi tiết chỉ tiêu</summary>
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
