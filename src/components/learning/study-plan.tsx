"use client"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { vi } from "@/lib/i18n/vi"
import { Notice, request, useAction, val } from "./client"
import { dateLabel } from "./common"

const t = vi.studyPlan

export interface StudyPlanRow { day: string; skill: string; minutes: number; title: string | null; done: boolean }

/** M8-11: this week's plan (built by code in POST /api/plan) with done marks computed on the server. */
export function StudyPlan({ groupId, rows, today }: { groupId: string; rows: StudyPlanRow[]; today: string }) {
  const op = useAction()
  return <section className="learn-box">
    <h2>{t.heading}</h2>
    <p className="learn-subtle">{t.intro}</p>
    {rows.length ? <ul className="learn-list">{rows.map((r) => <li key={r.day} className="learn-item">
      <div className="learn-row">
        <strong>{r.day === today ? t.today : dateLabel(r.day)}</strong>
        <span className="learn-badge" data-tone={r.done ? "ok" : undefined}>{r.done ? t.done : t.todo}</span>
      </div>
      <p>{t.item(t.skills[r.skill] ?? r.skill, r.minutes)}{r.title ? ` · ${r.title}` : ""}</p>
      {!r.done && r.day >= today && <Link className="learn-link" href={`/student/${r.title ? "materials" : "practice"}?group=${groupId}`}>{r.title ? t.openMaterials : t.practice}</Link>}
    </li>)}</ul> : <p className="learn-subtle">{t.empty}</p>}
    <form className="learn-form" onSubmit={(e) => {
      e.preventDefault()
      const minutes = Number(val(new FormData(e.currentTarget), "minutes"))
      void op.run(async () => { await request("plan", { group_id: groupId, minutes_per_day: minutes }) }, t.created)
    }}>
      <label>{t.minutes}<input name="minutes" type="number" min={5} max={240} step={5} defaultValue={rows[0]?.minutes ?? 30} required /></label>
      <div><Button type="submit" disabled={op.pending}>{op.pending ? vi.common.processing : rows.length ? t.recreate : t.create}</Button></div>
      <Notice notice={op.notice} />
    </form>
  </section>
}
