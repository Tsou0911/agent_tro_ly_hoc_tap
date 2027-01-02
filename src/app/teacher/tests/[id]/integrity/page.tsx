import Link from "next/link"
import { notFound } from "next/navigation"
import { Empty, PageIntro, dateLabel } from "@/components/learning/common"
import { Decide, Explain, Resume } from "@/components/learning/tests/integrity-actions"
import { HttpError, requireGroup, session } from "@/lib/api"
import { getActiveLocale, LOCALE_META } from "@/lib/i18n"
import { vi } from "@/lib/i18n/vi"
import { withRequestLocale } from "@/lib/i18n/server"
import { examReports, examTimeline, TIMELINE_LIMIT } from "@/lib/integrity/compute"
import type { Signal, SignalCode } from "@/lib/integrity/score"

// The first view after a big exam computes every report.
export const maxDuration = 60

const t = vi.integrity
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const LEVEL_TONE = { low: "ok", medium: "warn", high: "bad" }

/** M8-05 evidence in words; the numbers come from the stored signal. */
function evidence({ code, count, evidence: e }: Signal) {
  const n = (key: string) => Number(e[key]) || 0
  if (code === "FOCUS_TIME") return t.evidence.away(n("away_seconds"))
  if (code === "HEARTBEAT_GAP") return t.evidence.silence(n("silent_seconds"), n("missing_seq"))
  if (code === "TEXT_INJECTION") return t.evidence.injected((e.chars as (number | null)[]).filter(Boolean).join(", "))
  if (code === "STYLE_SHIFT") return t.evidence.style(n("distance"), n("samples"))
  if (code === "READ_ALOUD") return (e.answers as { wpm: number; baseline_wpm: number }[]).map(a => t.evidence.speech(a.wpm, a.baseline_wpm)).join("; ")
  return t.evidence.times(count)
}

const clock = (iso: string) => new Intl.DateTimeFormat(LOCALE_META[getActiveLocale()].langCode, { timeStyle: "medium", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(iso))

/** The exam and its group, only for the group's own teacher; everyone else gets a 404. */
async function ownExam(id: string) {
  if (!UUID_RE.test(id)) notFound()
  try {
    const ctx = await session("teacher")
    const exam = await ctx.db.from("tests").select("id,group_id,title,lockdown").eq("id", id).maybeSingle()
    if (exam.error) throw new Error(t.loadError)
    if (!exam.data) notFound()
    await requireGroup(ctx, exam.data.group_id)
    return { db: ctx.db, exam: exam.data }
  } catch (err) {
    if (err instanceof HttpError) notFound()
    throw err
  }
}

/** M8-10: review centre of one proctored exam: sessions by risk, evidence, the teacher's decision and reopening. */
export default async function ExamIntegrity({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ session?: string }>
}) {
  return withRequestLocale(async () => {
  const { id } = await params
  const { session: wanted } = await searchParams
  const { db, exam } = await ownExam(id)
  const sessions = exam.lockdown === "off" ? [] : await examReports(db, exam)
  const students = sessions.length ? await db.from("profiles").select("id,full_name").eq("role", "student") : null
  if (students?.error) throw new Error(t.loadError)
  const names = new Map(students?.data?.map(s => [s.id, s.full_name]))
  // A locked student is waiting, so they come first; then the highest risk.
  const rows = [...sessions].sort((a, b) =>
    Number(b.status === "locked") - Number(a.status === "locked") || (b.report?.score ?? -1) - (a.report?.score ?? -1))
  // Only a session of this exam: the timeline is read with the service role.
  const selected = sessions.find(s => s.id === wanted)
  const events = selected ? await examTimeline(selected.id) : []

  return <main className="learn-page">
    <PageIntro title={t.heading(exam.title)}>{t.intro}</PageIntro>
    <div><Link className="learn-link" href={`/teacher/tests?group=${exam.group_id}`}>{t.back}</Link></div>
    {!rows.length && <Empty title={exam.lockdown === "off" ? t.notProctored : t.empty} />}
    {rows.map(({ id: sessionId, student_id, status, report }) => {
      const name = names.get(student_id) || vi.teacherGroups.unnamedStudent
      const signals = (report?.signals ?? []) as unknown as Signal[]
      const insufficient = (report?.insufficient ?? []) as SignalCode[]
      return <section key={sessionId} id={sessionId} className="learn-box" aria-label={name}>
        <div className="learn-row">
          <h2>{name}</h2>
          <div className="learn-actions">
            <span className="learn-badge">{t.statuses[status]}</span>
            {report && <span className="learn-badge" data-tone={LEVEL_TONE[report.level]}>{t.risk(t.levels[report.level], report.score)}</span>}
          </div>
        </div>
        {status === "locked" && <Resume sessionId={sessionId} />}
        {!report && <p className="learn-subtle">{status === "active" ? t.running : t.noData}</p>}
        {report && <>
          {signals.length
            ? <ul className="learn-list">{signals.map(s => <li key={s.code} className="learn-row">
              <span>{t.signals[s.code]} <span className="learn-subtle">({evidence(s)})</span></span>
              <span className="learn-badge">{t.points(s.points)}</span>
            </li>)}</ul>
            : <p className="learn-subtle">{t.clean}</p>}
          {insufficient.length > 0 && <p className="learn-subtle">{t.insufficient(insufficient.map(code => t.signals[code]).join(", "))}</p>}
          {signals.length > 0 && <Explain key={report.computed_at} sessionId={sessionId} initial={report.explanation} />}
          {selected?.id === sessionId
            ? <section aria-label={t.timelineHeading(name)}>
              <h3>{t.timelineHeading(name)}</h3>
              {events.length
                ? <ol className="learn-list">{events.map(e => {
                  const meta = (e.meta ?? {}) as Record<string, string>
                  return <li key={e.seq} className="learn-item">
                    <span><time dateTime={e.client_at ?? e.server_at}>{clock(e.client_at ?? e.server_at)}</time> · {t.events[e.type]}
                      {Number(meta.away_ms) > 0 && ` · ${t.awaySeconds(Math.round(Number(meta.away_ms) / 1000))}`}
                      {meta.added && ` · ${t.addedChars(meta.added)}`}</span>
                  </li>
                })}</ol>
                : <p className="learn-subtle">{t.timelineEmpty}</p>}
              {events.length === TIMELINE_LIMIT && <p className="learn-subtle">{t.timelineLimit(TIMELINE_LIMIT)}</p>}
            </section>
            : <div><Link className="learn-link" prefetch={false} href={`/teacher/tests/${exam.id}/integrity?session=${sessionId}#${sessionId}`}>{t.timeline}</Link></div>}
          {report.teacher_decision && report.decided_at && <p className="learn-feedback">
            {t.decidedAt(t.decisions[report.teacher_decision], dateLabel(report.decided_at, true))}
            {Date.parse(report.computed_at) > Date.parse(report.decided_at) && ` · ${t.newData}`}
          </p>}
          <Decide sessionId={sessionId} decision={report.teacher_decision} note={report.teacher_note} />
        </>}
      </section>
    })}
  </main>
  })
}
