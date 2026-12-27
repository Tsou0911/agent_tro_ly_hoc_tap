"use client"
import { useState, type ReactNode } from "react"
import { Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { vi } from "@/lib/i18n/vi"
import type { DraftQuestion } from "@/lib/ai/test-draft"
import { Notice, request, useAction, val } from "../client"
import type { QuestionKind } from "./types"

const t = vi.tests

/** The teacher says how many questions and what kind; the AI proposes; picked ones go to the builder form (no DB write). */
function ProposalForm({ groupId, materialId, onPick, children }: { groupId: string; materialId?: string; onPick: (questions: DraftQuestion[]) => void; children?: ReactNode }) {
  const op = useAction()
  const [proposals, setProposals] = useState<DraftQuestion[] | null>(null)
  return <>
    <form className="learn-form" onSubmit={e => {
      e.preventDefault(); const data = new FormData(e.currentTarget)
      const count = Number(val(data, "count"))
      let found = 0, unchecked = 0
      void op.run(async () => {
        const material_ids = materialId ? [materialId] : data.getAll("material_ids").map(String)
        const topic = val(data, "topic")
        if (!material_ids.length && !topic) throw new Error(t.draft.needSource)
        const types = data.getAll("types").map(String)
        setProposals(null)
        const result = await request<{ questions: DraftQuestion[]; unchecked?: number }>("tests/draft", {
          group_id: groupId, material_ids: material_ids.length ? material_ids : undefined, topic: topic || undefined,
          count, request: val(data, "request"), types: types.length ? types : undefined,
        })
        found = result.questions.length
        unchecked = result.unchecked ?? 0
        setProposals(result.questions)
      }, () => [t.draft.proposed(found, count), unchecked ? t.draft.unchecked(unchecked) : ""].filter(Boolean).join(" "), false)
    }}>
      {children}
      <label>{t.draft.count}<input name="count" type="number" min={1} max={20} defaultValue={5} required /></label>
      <label>{t.draft.request}<textarea name="request" maxLength={500} placeholder={t.draft.requestExample} /></label>
      <fieldset><legend>{t.questionType}</legend>
        {(Object.keys(t.types) as QuestionKind[]).map(k => <label className="learn-choice" key={k}><input type="checkbox" name="types" value={k} defaultChecked={k !== "essay"} /> {t.types[k]}</label>)}
      </fieldset>
      <div><Button type="submit" variant="outline" disabled={op.pending}><Sparkles size={16} /> {op.pending ? vi.common.processing : t.draft.submit}</Button></div>
      {op.pending && <p className="learn-subtle" role="status">{t.draft.proposing}</p>}
    </form>
    <Notice notice={op.notice} />
    {proposals && <ProposalList questions={proposals} onAdd={questions => void op.run(async () => {
      onPick(questions)
      setProposals(null)
    }, t.draft.loaded, false)} />}
  </>
}

/** C-28: proposals from any materials or topic, inside the builder. */
export function TestDraftPanel({ groupId, onDraft }: { groupId: string; onDraft: (questions: DraftQuestion[]) => void }) {
  const op = useAction()
  const [materials, setMaterials] = useState<{ id: string; title: string }[] | null>(null)
  return <details className="learn-details" onToggle={e => {
    if (e.currentTarget.open && !materials) void op.run(async () => {
      setMaterials((await request<{ materials: { id: string; title: string }[] }>("tests/draft?group_id=" + groupId, undefined, "GET")).materials)
    }, "", false)
  }}>
    <summary>{t.draft.open}</summary>
    <p className="learn-subtle">{t.draft.intro}</p>
    <Notice notice={op.notice} />
    <ProposalForm groupId={groupId} onPick={onDraft}>
      <fieldset><legend>{t.draft.materials}</legend>
        {materials === null ? <p className="learn-subtle">{vi.common.processing}</p>
          : !materials.length ? <p className="learn-subtle">{t.draft.noMaterials}</p>
          : materials.map(m => <label className="learn-choice" key={m.id}><input type="checkbox" name="material_ids" value={m.id} /> {m.title}</label>)}
      </fieldset>
      <label>{t.draft.topic}<input name="topic" minLength={2} maxLength={200} /></label>
    </ProposalForm>
  </details>
}

/** The AI's questions with key point, answer, explanation and source; all start picked. */
function ProposalList({ questions, onAdd }: { questions: DraftQuestion[]; onAdd: (questions: DraftQuestion[]) => void }) {
  const [picked, setPicked] = useState(() => questions.map((_, i) => i))
  return <fieldset className="learn-form"><legend>{t.draft.proposals}</legend>
    {questions.map((q, i) => <label className="learn-choice" key={i}>
      <input type="checkbox" checked={picked.includes(i)} onChange={e => setPicked(e.target.checked ? [...picked, i] : picked.filter(n => n !== i))} />
      <span>
        {q.focus && <><strong>{t.draft.focus(q.focus)}</strong><br /></>}
        {q.prompt}<br />
        {q.options.length > 0 && <>{q.options.join(" · ")}<br /></>}
        {q.question_type === "essay" ? <>{t.rubric}: {q.rubric}<br /></> : <>{t.draft.answer(q.correct_answer)}<br />
          {q.rubric && <>{t.draft.explanation}: {q.rubric}<br /></>}</>}
        <span className="learn-subtle">{t.draft.source(q.sources.map(s => t.draft.chunk(s.title, s.chunk_index)).join(", "))}</span>
      </span>
    </label>)}
    <div><Button type="button" disabled={!picked.length} onClick={() => onAdd(questions.filter((_, i) => picked.includes(i)))}>{t.draft.add(picked.length)}</Button></div>
  </fieldset>
}

/** S2-11: offered right after an upload. Mount with key={materialId}. */
export function UploadProposals({ groupId, materialId, onPick }: { groupId: string; materialId: string; onPick: (questions: DraftQuestion[]) => void }) {
  return <section className="learn-box">
    <h2>{t.draft.uploaded}</h2>
    <ProposalForm groupId={groupId} materialId={materialId} onPick={onPick} />
  </section>
}
