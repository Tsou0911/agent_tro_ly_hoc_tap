"use client"
import { useState } from "react"
import { Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { vi } from "@/lib/i18n/vi"
import { Notice, Submit, request, useAction, val } from "../client"
import type { QuestionKind } from "./types"

const t = vi.tests
interface Draft { id: number; kind: QuestionKind }
const FIRST: Draft[] = [{ id: 0, kind: "mcq" }]

export function TestBuilder({ groupId }: { groupId: string }) {
  const op = useAction()
  const [drafts, setDrafts] = useState<Draft[]>(FIRST)
  return <form className="learn-form" onSubmit={e => {
    e.preventDefault(); const form = e.currentTarget; const data = new FormData(form)
    void op.run(async () => {
      const questions = drafts.map(({ id, kind }) => {
        const options = kind === "mcq" ? val(data, "opts" + id).split("\n").map(s => s.trim()).filter(Boolean) : undefined
        const answer = val(data, "key" + id)
        if (options && (new Set(options).size !== options.length || options.length < 2 || !options.includes(answer))) throw new Error(t.mcqInvalid)
        return { question_type: kind, prompt: val(data, "q" + id), options, correct_answer: kind === "essay" ? undefined : answer, rubric: val(data, "rubric" + id) || undefined, points: Number(val(data, "pts" + id)) }
      })
      const due = val(data, "due_date")
      const limit = val(data, "time_limit_mins")
      await request("tests", { group_id: groupId, title: val(data, "title"), description: val(data, "description"), due_date: due ? new Date(due).toISOString() : undefined, time_limit_mins: limit ? Number(limit) : undefined, is_published: data.has("publish"), questions })
      form.reset(); setDrafts(FIRST)
    }, t.saved)
  }}>
    <label>{t.title}<input name="title" required maxLength={180} /></label>
    <label>{t.instructions}<textarea name="description" maxLength={1600} /></label>
    <div className="learn-columns"><label>{t.dueOptional}<input name="due_date" type="datetime-local" /></label>
      <label>{t.timeLimit}<input name="time_limit_mins" type="number" min={1} max={1440} placeholder={t.noLimit} /></label></div>
    {drafts.map(({ id, kind }, index) => <fieldset className="learn-question" key={id}><legend className="px-1 font-semibold">{t.questionN(index + 1)}</legend>
      <div className="learn-columns"><label>{t.questionType}<select value={kind} onChange={e => { const type = e.target.value as QuestionKind; setDrafts(list => list.map(q => q.id === id ? { id, kind: type } : q)) }}>
        {(Object.keys(t.types) as QuestionKind[]).map(k => <option key={k} value={k}>{t.types[k]}</option>)}</select></label>
        <label>{t.maxPoints}<input name={"pts" + id} type="number" step=".1" min=".1" max={100} defaultValue={1} required /></label></div>
      <label>{t.prompt}<textarea name={"q" + id} required maxLength={2000} /></label>
      {kind === "mcq" && <label>{t.options}<textarea name={"opts" + id} required maxLength={2400} /></label>}
      {kind !== "essay" ? <label>{t.correctAnswer}<input name={"key" + id} required maxLength={500} /></label> : <label>{t.rubric}<textarea name={"rubric" + id} required maxLength={2000} /></label>}
      {drafts.length > 1 && <div><Button type="button" variant="outline" onClick={() => setDrafts(list => list.filter(q => q.id !== id))}><Trash2 size={16} /> {t.removeQuestion}</Button></div>}
    </fieldset>)}
    <div><Button type="button" variant="outline" disabled={drafts.length >= 50} onClick={() => setDrafts(prev => [...prev, { id: Math.max(...prev.map(q => q.id)) + 1, kind: "mcq" }])}><Plus size={16} /> {t.addQuestion}</Button></div>
    <label className="learn-choice"><input type="checkbox" name="publish" defaultChecked /> {t.publishNow}</label>
    <Submit pending={op.pending}>{t.save}</Submit><Notice notice={op.notice} />
  </form>
}
