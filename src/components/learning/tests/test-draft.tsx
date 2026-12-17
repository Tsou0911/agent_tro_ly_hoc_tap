"use client"
import { useState } from "react"
import { Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { vi } from "@/lib/i18n/vi"
import type { DraftQuestion } from "@/lib/ai/test-draft"
import { Notice, request, useAction, val } from "../client"
import type { QuestionKind } from "./types"

const t = vi.tests

/** C-28: asks the AI for draft questions from chosen materials/topic and hands them to the builder form (no DB write). */
export function TestDraftPanel({ groupId, onDraft }: { groupId: string; onDraft: (questions: DraftQuestion[]) => void }) {
  const op = useAction()
  const [materials, setMaterials] = useState<{ id: string; title: string }[] | null>(null)
  return <details className="learn-details" onToggle={e => {
    if (e.currentTarget.open && !materials) void op.run(async () => {
      setMaterials((await request<{ materials: { id: string; title: string }[] }>("tests/draft?group_id=" + groupId, undefined, "GET")).materials)
    }, "", false)
  }}>
    <summary>{t.draft.open}</summary>
    <form className="learn-form" onSubmit={e => {
      e.preventDefault(); const data = new FormData(e.currentTarget)
      void op.run(async () => {
        const material_ids = data.getAll("material_ids").map(String)
        const topic = val(data, "topic")
        if (!material_ids.length && !topic) throw new Error(t.draft.needSource)
        const types = data.getAll("types").map(String)
        const result = await request<{ questions: DraftQuestion[] }>("tests/draft", {
          group_id: groupId, material_ids: material_ids.length ? material_ids : undefined, topic: topic || undefined,
          count: Number(val(data, "count")), types: types.length ? types : undefined,
        })
        onDraft(result.questions)
      }, t.draft.loaded, false)
    }}>
      <p className="learn-subtle">{t.draft.intro}</p>
      <fieldset><legend>{t.draft.materials}</legend>
        {materials === null ? <p className="learn-subtle">{vi.common.processing}</p>
          : !materials.length ? <p className="learn-subtle">{t.draft.noMaterials}</p>
          : materials.map(m => <label className="learn-choice" key={m.id}><input type="checkbox" name="material_ids" value={m.id} /> {m.title}</label>)}
      </fieldset>
      <div className="learn-columns"><label>{t.draft.topic}<input name="topic" minLength={2} maxLength={200} /></label>
        <label>{t.draft.count}<input name="count" type="number" min={1} max={10} defaultValue={5} required /></label></div>
      <fieldset><legend>{t.questionType}</legend>
        {(Object.keys(t.types) as QuestionKind[]).map(k => <label className="learn-choice" key={k}><input type="checkbox" name="types" value={k} defaultChecked={k !== "essay"} /> {t.types[k]}</label>)}
      </fieldset>
      <div><Button type="submit" variant="outline" disabled={op.pending}><Sparkles size={16} /> {op.pending ? vi.common.processing : t.draft.submit}</Button></div>
      <Notice notice={op.notice} />
    </form>
  </details>
}
