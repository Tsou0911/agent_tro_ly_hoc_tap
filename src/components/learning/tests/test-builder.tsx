"use client"
import { useImperativeHandle, useRef, useState, type Ref } from "react"
import { Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { countBlanks } from "@/lib/exam/answers"
import { vi } from "@/lib/i18n/vi"
import { Notice, Submit, request, useAction, val } from "../client"
import type { DraftQuestion } from "@/lib/ai/test-draft"
import { TestDraftPanel } from "./test-draft"
import { TestImportPanel, type BuilderImport } from "./test-import"
import type { QuestionKind } from "./types"

const t = vi.tests
const ex = t.exam
type Kind = QuestionKind | keyof typeof t.examTypes
const RUBRIC_KINDS: readonly Kind[] = ["essay", "speaking"]
type Filled = Pick<DraftQuestion, "prompt" | "options" | "correct_answer" | "rubric" | "sources"> & { section?: number; ai?: boolean }
interface Draft { id: number; kind: Kind; value?: Filled }
/** `value` holds what an imported file filled in (M7-10). */
interface Section { id: number; value?: { title: string; passage: string; audio?: File } }
const FIRST: Draft[] = [{ id: 0, kind: "mcq" }]
const lines = (text: string) => text.split("\n").map(s => s.trim()).filter(Boolean)

export type AddProposals = (questions: DraftQuestion[]) => void

/** `addRef` lets the materials tab send picked proposals into this form (S2-11). */
export function TestBuilder({ groupId, addRef }: { groupId: string; addRef?: Ref<AddProposals> }) {
  const kinds = { ...t.types, ...t.examTypes } as Record<Kind, string>
  const op = useAction()
  const [drafts, setDrafts] = useState<Draft[]>(FIRST)
  // Stable ids, so removing a section never re-points a question's "Thuộc phần" choice (M7-03).
  const [sections, setSections] = useState<Section[]>([])
  const [lockdown, setLockdown] = useState("off")
  const formRef = useRef<HTMLFormElement>(null)
  // New ids remount the fields so their defaultValues show the draft; a lone empty question is replaced, never typed work.
  const addDrafts = (items: Omit<Draft, "id">[]) => setDrafts(prev => {
    const next = items.map((item, i) => ({ ...item, id: Math.max(...prev.map(q => q.id)) + 1 + i }))
    const blank = prev.length === 1 && formRef.current && !val(new FormData(formRef.current), "q" + prev[0].id)
    return blank ? next : [...prev, ...next]
  })
  const addImport = ({ sections: found, questions, audio }: BuilderImport) => {
    const first = Math.max(0, ...sections.map(s => s.id)) + 1
    const audioAt = found.findIndex(s => s.listening)
    const added = found.slice(0, 20 - sections.length).map((s, i) => ({ id: first + i, value: { title: s.title || ex.sectionN(sections.length + i + 1), passage: s.passage, audio: i === audioAt ? audio : undefined } }))
    setSections([...sections, ...added])
    addDrafts(questions.map(q => ({ kind: q.kind, value: {
      prompt: q.prompt, options: q.options, rubric: "", sources: [], section: added[q.section]?.id, ai: q.ai,
      // Empty places between the bars show which blank still needs an answer.
      correct_answer: q.kind === "gap_fill" ? (q.answers.some(Boolean) ? q.answers.join(" | ") : "")
        : q.options.length ? q.answers[0] : (q.answers[0] ?? "").replaceAll(" / ", " | "),
    } })))
  }
  const addProposals: AddProposals = questions => addDrafts(questions.map(value => ({ kind: value.question_type, value })))
  useImperativeHandle(addRef, () => questions => {
    addProposals(questions)
    const box = formRef.current?.closest("details")
    if (box) box.open = true
  })
  return <><TestImportPanel groupId={groupId} onImport={addImport} />
  <TestDraftPanel groupId={groupId} onDraft={addProposals} />
  <form ref={formRef} className="learn-form" onSubmit={e => {
    e.preventDefault(); const form = e.currentTarget; const data = new FormData(form)
    void op.run(async () => {
      const questions = drafts.map(({ id, kind }, index) => {
        const invalid = (message: string) => {
          const field = form.elements.namedItem("key" + id)
          if (field instanceof HTMLElement) field.focus()
          return new Error(`${t.questionN(index + 1)}: ${message}`)
        }
        const listed = kind === "mcq" || kind === "reading" || kind === "listening" ? lines(val(data, "opts" + id)) : []
        const options = listed.length ? listed : undefined
        let answer = val(data, "key" + id)
        if (kind === "gap_fill") {
          // " / " separates accepted answers of one blank; grading expects "|" there.
          const blanks = answer.split("|").map(s => s.trim().split(/\s+\/\s+/).join(" | "))
          if (blanks.some(s => !s) || blanks.length !== countBlanks(val(data, "q" + id))) throw invalid(ex.blanksInvalid)
          answer = JSON.stringify(blanks)
        }
        if ((kind === "mcq" || options) && (!options || new Set(options).size !== options.length || options.length < 2 || !options.includes(answer))) throw invalid(t.mcqInvalid)
        const section = sections.findIndex(s => s.id === Number(val(data, "sec" + id))) + 1
        return { question_type: kind, prompt: val(data, "q" + id), options, correct_answer: RUBRIC_KINDS.includes(kind) ? undefined : answer, rubric: val(data, "rubric" + id) || undefined, points: Number(val(data, "pts" + id)), section: section || undefined }
      })
      const used = new Set(questions.map(q => q.section))
      if (sections.some(({ id: sid, value }, i) => {
        const picked = data.get("audio" + sid)
        return !used.has(i + 1) && (val(data, "passage" + sid) || value?.audio || (picked instanceof File && picked.size))
      })) throw new Error(ex.sectionEmpty)
      // shortcut: audio is uploaded before the test is saved. After a network error or 5xx the test may exist, so the files stay; sweep unused ones once the owner approves automatic deletion.
      const uploaded: string[] = []
      // Best effort: the teacher must see why saving failed, not that the cleanup failed too.
      const discardAudio = async () => { if (uploaded.length) await request("tests/audio", { group_id: groupId, paths: uploaded }, "DELETE").catch(() => {}) }
      const sectionData = []
      for (const { id: sid, value } of sections) {
        const picked = data.get("audio" + sid)
        const file = picked instanceof File && picked.size ? picked : value?.audio
        let audio_path: string | undefined
        if (file) {
          const upload = new FormData(); upload.append("group_id", groupId); upload.append("file", file)
          try { audio_path = (await request<{ path: string }>("tests/audio", upload)).path } catch (err) { await discardAudio(); throw err }
          uploaded.push(audio_path)
        }
        const minutes = val(data, "stime" + sid)
        sectionData.push({ title: val(data, "stitle" + sid), time_limit_mins: minutes ? Number(minutes) : undefined, passage: val(data, "passage" + sid) || undefined, audio_path, max_plays: audio_path ? Number(val(data, "plays" + sid) || 2) : undefined })
      }
      const due = val(data, "due_date")
      const limit = val(data, "time_limit_mins")
      // Not request(): the status decides whether the audio may go.
      const saved = await fetch("/api/tests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        group_id: groupId, title: val(data, "title"), description: val(data, "description"), due_date: due ? new Date(due).toISOString() : undefined, time_limit_mins: limit ? Number(limit) : undefined, is_published: data.has("publish"), questions,
        sections: sectionData, shuffle_questions: data.has("shuffle_questions"), shuffle_options: data.has("shuffle_options"),
        lockdown: val(data, "lockdown"), violation_policy: val(data, "violation_policy"), max_violations: Number(val(data, "max_violations")),
        seb_config_key: val(data, "seb_config_key") || undefined,
      }) })
      if (!saved.ok) {
        if (saved.status < 500) await discardAudio()
        const { error } = await saved.json().catch(() => ({}))
        throw new Error(error || vi.common.requestFailed)
      }
      form.reset(); setDrafts(FIRST); setSections([]); setLockdown("off")
    }, t.saved)
  }}>
    <label>{t.title}<input name="title" required maxLength={180} /></label>
    <label>{t.instructions}<textarea name="description" maxLength={1600} /></label>
    <div className="learn-columns"><label>{t.dueOptional}<input name="due_date" type="datetime-local" max="9999-12-31T23:59" /></label>
      <label>{t.timeLimit}<input name="time_limit_mins" type="number" min={1} max={1440} placeholder={t.noLimit} /></label></div>
    <fieldset className="learn-question"><legend className="px-1 font-semibold">{ex.settings}</legend>
      <label className="learn-choice"><input type="checkbox" name="shuffle_questions" /> {ex.shuffleQuestions}</label>
      <label className="learn-choice"><input type="checkbox" name="shuffle_options" /> {ex.shuffleOptions}</label>
      <div className="learn-columns"><label>{ex.lockdown}<select name="lockdown" value={lockdown} onChange={ev => setLockdown(ev.target.value)}>{Object.entries(ex.lockdownModes).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></label>
        <label>{ex.violationPolicy}<select name="violation_policy" defaultValue="warn">{Object.entries(ex.violationPolicies).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></label></div>
      <label>{ex.maxViolations}<input name="max_violations" type="number" min={1} max={100} defaultValue={3} required /></label>
      {lockdown === "strict" && <label>{ex.sebKey}<input name="seb_config_key" required pattern="[0-9a-fA-F]{64}" maxLength={64} autoComplete="off" spellCheck={false} title={ex.sebKeyInvalid} /></label>}
    </fieldset>
    <fieldset className="learn-question"><legend className="px-1 font-semibold">{ex.sections}</legend>
      {sections.map(({ id: sid, value }, i) => <div className="learn-form" key={sid}><strong>{ex.sectionN(i + 1)}</strong>
        <div className="learn-columns"><label>{ex.sectionTitle}<input name={"stitle" + sid} required maxLength={200} defaultValue={value?.title} /></label>
          <label>{ex.sectionTime}<input name={"stime" + sid} type="number" min={1} max={1440} placeholder={t.noLimit} /></label></div>
        <label>{ex.passage}<textarea name={"passage" + sid} maxLength={20000} defaultValue={value?.passage} /></label>
        <div className="learn-columns"><label>{ex.audio}<input name={"audio" + sid} type="file" accept=".mp3,.wav,audio/mpeg,audio/wav" />{value?.audio && <span className="learn-subtle">{t.import.audioAttached(value.audio.name)}</span>}</label>
          <label>{ex.maxPlays}<input name={"plays" + sid} type="number" min={1} max={5} defaultValue={2} /></label></div>
        <div><Button type="button" variant="outline" onClick={() => setSections(list => list.filter(s => s.id !== sid))}><Trash2 size={16} /> {ex.removeSection}</Button></div>
      </div>)}
      <div><Button type="button" variant="outline" disabled={sections.length >= 20} onClick={() => setSections(list => [...list, { id: Math.max(0, ...list.map(s => s.id)) + 1 }])}><Plus size={16} /> {ex.addSection}</Button></div>
    </fieldset>
    {drafts.map(({ id, kind, value }, index) => <fieldset className="learn-question" key={id}><legend className="px-1 font-semibold">{t.questionN(index + 1)}</legend>
      {value?.ai && <p className="learn-subtle">{t.import.aiNote}</p>}
      {!!value?.sources.length && <p className="learn-subtle">{t.draft.source(value.sources.map(s => t.draft.chunk(s.title, s.chunk_index)).join(", "))}</p>}
      <div className="learn-columns"><label>{t.questionType}<select value={kind} onChange={ev => { const type = ev.target.value as Kind; setDrafts(list => list.map(q => q.id === id ? { ...q, kind: type } : q)) }}>
        {(Object.keys(kinds) as Kind[]).map(k => <option key={k} value={k}>{kinds[k]}</option>)}</select></label>
        <label>{t.maxPoints}<input name={"pts" + id} type="number" step=".1" min=".1" max={100} defaultValue={1} required /></label></div>
      <label>{t.prompt}<textarea name={"q" + id} required maxLength={2000} defaultValue={value?.prompt} /></label>
      {sections.length > 0 && <label>{ex.inSection}<select name={"sec" + id} defaultValue={value?.section ?? ""}><option value="">{ex.noSection}</option>{sections.map(({ id: sid }, i) => <option key={sid} value={sid}>{ex.sectionN(i + 1)}</option>)}</select></label>}
      {(kind === "mcq" || kind === "reading" || kind === "listening") && <label>{kind === "mcq" ? t.options : ex.optionsOptional}<textarea name={"opts" + id} required={kind === "mcq"} maxLength={2400} defaultValue={value?.options.join("\n")} /></label>}
      {RUBRIC_KINDS.includes(kind) ? <label>{t.rubric}<textarea name={"rubric" + id} required maxLength={2000} defaultValue={value?.rubric} /></label>
        : <label>{kind === "gap_fill" ? ex.blanksKey : t.correctAnswer}<input name={"key" + id} required maxLength={500} defaultValue={value?.correct_answer} /></label>}
      {!RUBRIC_KINDS.includes(kind) && value?.rubric && <label>{t.draft.explanation}<textarea name={"rubric" + id} maxLength={2000} defaultValue={value.rubric} /></label>}
      {drafts.length > 1 && <div><Button type="button" variant="outline" onClick={() => setDrafts(list => list.filter(q => q.id !== id))}><Trash2 size={16} /> {t.removeQuestion}</Button></div>}
    </fieldset>)}
    <div><Button type="button" variant="outline" disabled={drafts.length >= 80} onClick={() => setDrafts(prev => [...prev, { id: Math.max(...prev.map(q => q.id)) + 1, kind: "mcq" }])}><Plus size={16} /> {t.addQuestion}</Button></div>
    <label className="learn-choice"><input type="checkbox" name="publish" defaultChecked /> {t.publishNow}</label>
    <Submit pending={op.pending}>{t.save}</Submit><Notice notice={op.notice} />
  </form></>
}
