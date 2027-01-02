import "server-only";
import { checkDb, readAll, type Session } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import type { IntegrityReportRow, Json } from "@/types/database";
import { integrityReport, type ScoredEvent } from "./score";
import { readAloud, type ReadAloud, type SpeechFeatures } from "./speech";
import { styleFeatures, styleShift, type StyleFeatures } from "./style";

type Db = Session["db"];
type Exam = { id: string; group_id: string };
type ExamSession = Awaited<ReturnType<typeof readSessions>>[number];
/** Sessions per read: keeps the id lists in the URL short. */
const CHUNK = 50;

const readSessions = (db: Db, testId: string) => readAll((a, b) => db.from("exam_sessions")
  .select("id,student_id,status,started_at,deadline,last_seq,draft_answers,recordings,violations,unlocked_at,unlocks").eq("test_id", testId).order("id").range(a, b));

/** Ended or locked, and not reported since it ended: a session reopened after its report has new events. */
const needsReport = (s: ExamSession, report?: IntegrityReportRow) =>
  s.status !== "active" && (!report || (s.unlocked_at !== null && Date.parse(report.computed_at) < Date.parse(s.unlocked_at)));

const answerTexts = (answers: Json, questionIds: string[]) => {
  const byId = answers && typeof answers === "object" && !Array.isArray(answers) ? answers : {};
  return questionIds.map((id) => byId[id]).filter((a): a is string => typeof a === "string").join("\n\n");
};

const hasRecordings = (s: ExamSession) => Object.keys(s.recordings ?? {}).length > 0;

/** M8-07: each spoken answer of this exam against the student's samples from earlier exams. */
function spokenAnswers(s: ExamSession, samples: { session_id: string; student_id: string; features: Json; created_at: string }[]): ReadAloud[] {
  const features = (rows: typeof samples) => rows.map((v) => v.features as unknown as SpeechFeatures);
  const own = features(samples.filter((v) => v.session_id === s.id));
  const earlier = features(samples.filter((v) => v.session_id !== s.id && v.student_id === s.student_id && v.created_at < s.started_at));
  if (!own.length) return hasRecordings(s) ? [{ status: "insufficient", samples: 0 }] : [];
  return own.map((sample) => readAloud(earlier, sample));
}

async function computeReports(db: Db, exam: Exam, essayIds: string[], sessions: ExamSession[]) {
  const admin = createAdminClient();
  const ids = sessions.map((s) => s.id);
  const students = sessions.map((s) => s.student_id);
  const [events, attempts, baselines, voices] = await Promise.all([
    readAll((a, b) => admin.from("exam_events").select("session_id,seq,type,client_at,server_at,meta").in("session_id", ids).order("id").range(a, b)),
    db.from("test_attempts").select("student_id,answers,submitted_at").eq("test_id", exam.id).in("student_id", students),
    essayIds.length
      ? readAll((a, b) => admin.from("writing_baselines").select("student_id,features,created_at").eq("group_id", exam.group_id)
        .in("student_id", students).order("id").range(a, b))
      : [],
    sessions.some(hasRecordings)
      ? readAll((a, b) => admin.from("voice_baselines").select("session_id,student_id,features,created_at").eq("group_id", exam.group_id)
        .in("student_id", students).order("session_id").order("question_id").range(a, b))
      : [],
  ]);
  checkDb(attempts.error);
  const rows = sessions.flatMap((s) => {
    const own = events.filter((e) => e.session_id === s.id);
    // Telemetry came in but the 180-day retention deleted it: an empty report would read as "clean".
    if (!own.length && s.last_seq > 0) return [];
    const attempt = attempts.data?.find((a) => a.student_id === s.student_id);
    const lastEvent = own.reduce<string | null>((last, e) => (!last || e.server_at > last ? e.server_at : last), null);
    const sample = styleFeatures(answerTexts(attempt?.answers ?? s.draft_answers, essayIds));
    const report = integrityReport({
      events: own as ScoredEvent[],
      window: {
        start: s.started_at,
        end: attempt?.submitted_at ?? (s.status === "locked" ? lastEvent : s.deadline) ?? lastEvent ?? s.started_at,
        resumedAt: s.unlocks,
      },
      style: sample && styleShift(baselines
        .filter((b) => b.student_id === s.student_id && b.created_at < s.started_at)
        .map((b) => b.features as unknown as StyleFeatures), sample),
      readAloud: spokenAnswers(s, voices),
    });
    return [{
      session_id: s.id, score: report.score, level: report.level, signals: report.signals as unknown as Json,
      insufficient: report.insufficient, explanation: null, computed_at: new Date().toISOString(),
    }];
  });
  if (!rows.length) return [];
  // Only the computed columns: an earlier teacher decision stays.
  const saved = await admin.from("integrity_reports").upsert(rows).select("*");
  checkDb(saved.error);
  return saved.data ?? [];
}

/**
 * M8-05: every session of a proctored exam with its report (null while the exam runs, or when its telemetry expired).
 * Missing reports are computed here, on the teacher's first view, instead of in a cron. `db` is the client of the
 * group's teacher, already checked: telemetry and baselines are read, and reports written, with the service role.
 */
export async function examReports(db: Db, exam: Exam) {
  const [sessions, essays] = await Promise.all([
    readSessions(db, exam.id),
    db.from("test_questions").select("id").eq("test_id", exam.id).eq("question_type", "essay"),
  ]);
  checkDb(essays.error);
  const reports = new Map<string, IntegrityReportRow>();
  for (let i = 0; i < sessions.length; i += CHUNK) {
    const part = sessions.slice(i, i + CHUNK);
    const stored = await db.from("integrity_reports").select("*").in("session_id", part.map((s) => s.id));
    checkDb(stored.error);
    for (const row of stored.data ?? []) reports.set(row.session_id, row);
    const todo = part.filter((s) => needsReport(s, reports.get(s.id)));
    if (todo.length) for (const row of await computeReports(db, exam, (essays.data ?? []).map((q) => q.id), todo)) reports.set(row.session_id, row);
  }
  return sessions.map((s) => ({ id: s.id, student_id: s.student_id, status: s.status, violations: s.violations, report: reports.get(s.id) ?? null }));
}

export const TIMELINE_LIMIT = 300;

/** M8-10: the recorded events of one session, oldest first, without heartbeats, IP addresses or user agents. */
export async function examTimeline(sessionId: string) {
  const events = await createAdminClient().from("exam_events").select("seq,type,client_at,server_at,meta")
    .eq("session_id", sessionId).neq("type", "heartbeat").order("server_at").order("id").limit(TIMELINE_LIMIT);
  checkDb(events.error);
  return events.data ?? [];
}
