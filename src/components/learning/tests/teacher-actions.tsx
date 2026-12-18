"use client"
import { Button } from "@/components/ui/button"
import { vi } from "@/lib/i18n/vi"
import { Notice, Submit, request, useAction, val } from "../client"

const t = vi.tests

export function Publish({ id }: { id: string }) {
  const op = useAction()
  return <div className="learn-list"><div><Button type="button" variant="outline" disabled={op.pending} onClick={() => void op.run(async () => { await request("tests", { test_id: id, is_published: true }, "PATCH") }, t.published)}>{t.publish}</Button></div><Notice notice={op.notice} /></div>
}

export function Grade({ id, score }: { id: string; score: number | null }) {
  const op = useAction()
  return <form className="learn-form" onSubmit={e => {
    e.preventDefault(); const data = new FormData(e.currentTarget)
    void op.run(async () => { await request("tests", { id, teacher_score: Number(val(data, "score")) }, "PATCH") }, t.scoreSaved)
  }}><label>{t.wholeScore}<input type="number" name="score" min={0} max={100} step=".01" required defaultValue={score ?? ""} /></label>
    <Submit pending={op.pending}>{t.saveScore}</Submit><Notice notice={op.notice} /></form>
}
