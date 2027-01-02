"use client"
import { useState } from "react"
import { FileUp, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { vi } from "@/lib/i18n/vi"
import type { ImportedQuestion, ImportedTest } from "@/lib/tests/import"
import { Notice, request, useAction } from "../client"

const t = vi.tests.import
export type BuilderImport = { sections: ImportedTest["sections"]; questions: (ImportedQuestion & { ai?: boolean })[]; audio?: File }
type Parsed = BuilderImport & { total: number }

const isMissing = (q: ImportedQuestion) => q.answers.some(answer => !answer)

/** M7-10: exercise PDF + optional key PDF + optional audio → builder form. The AI runs only when the teacher presses its button. */
export function TestImportPanel({ groupId, onImport }: { groupId: string; onImport: (test: BuilderImport) => void }) {
  const op = useAction()
  const [parsed, setParsed] = useState<Parsed | null>(null)
  const missing = parsed?.questions.filter(isMissing).length ?? 0
  const load = (test: Parsed) => { onImport(test); setParsed(null) }

  const askAi = (test: Parsed) => {
    let message = ""
    void op.run(async () => {
      let transcript = ""
      let audioProblem = ""
      if (test.questions.some(q => isMissing(q) && test.sections[q.section].listening)) {
        if (!test.audio) audioProblem = t.noAudio
        else {
          const form = new FormData(); form.append("group_id", groupId); form.append("file", test.audio)
          try { transcript = (await request<{ text: string }>("tests/import/transcript", form)).text }
          catch (err) { audioProblem = err instanceof Error ? err.message : t.sttFailed }
        }
      }
      const contexts: Record<string, string> = {}
      const questions = test.questions.flatMap((q, id) => {
        const section = test.sections[q.section]
        if (!isMissing(q) || (section.listening && !transcript)) return []
        const text = [section.passage, section.listening ? transcript : ""].filter(Boolean).join("\n\n").slice(0, 20000)
        const context = text ? "P" + (q.section + 1) : ""
        if (text) contexts[context] = text
        return [{ id, context, prompt: q.prompt, options: q.options, blanks: q.answers.length }]
      })
      if (!questions.length) throw new Error(t.listeningSkipped(audioProblem))
      const { answers } = await request<{ answers: { id: number; answers: string[] }[] }>("tests/import/answers", { group_id: groupId, contexts, questions })
      const suggested = new Map(answers.map(item => [item.id, item.answers]))
      load({ ...test, questions: test.questions.map((q, id) => {
        const found = suggested.get(id)
        // The teacher's own key always wins; the AI only fills empty places.
        return found ? { ...q, answers: q.answers.map((answer, i) => answer || found[i]), ai: true } : q
      }) })
      message = [t.aiDone(answers.length, missing), audioProblem && t.listeningSkipped(audioProblem)].filter(Boolean).join(" ")
    }, () => message, false)
  }

  return <details className="learn-details">
    <summary>{t.open}</summary>
    <form className="learn-form" onSubmit={e => {
      e.preventDefault(); const data = new FormData(e.currentTarget)
      const audio = data.get("audio"); data.delete("audio")
      const file = audio instanceof File && audio.size ? audio : undefined
      if (file) data.set("has_audio", "1")
      data.set("group_id", groupId)
      let message = ""
      setParsed(null)
      void op.run(async () => {
        const test: Parsed = { ...await request<ImportedTest & { total: number }>("tests/import", data), audio: file }
        const left = test.questions.filter(isMissing).length
        message = [t.read(test.questions.length, test.questions.length - left), test.total > test.questions.length && t.truncated(test.total, test.questions.length), !left && t.loaded].filter(Boolean).join(" ")
        if (left) setParsed(test); else load(test)
      }, () => message, false)
    }}>
      <p className="learn-subtle">{t.intro}</p>
      <label>{t.file}<input name="file" type="file" accept=".pdf,application/pdf" required /></label>
      <label>{t.keyFile}<input name="key_file" type="file" accept=".pdf,application/pdf" /></label>
      <label>{t.audio}<input name="audio" type="file" accept=".mp3,.wav,audio/mpeg,audio/wav" /></label>
      <div><Button type="submit" variant="outline" disabled={op.pending}><FileUp size={16} /> {op.pending ? vi.common.processing : t.submit}</Button></div>
    </form>
    <Notice notice={op.notice} />
    {parsed && <div className="learn-form" role="group" aria-label={t.askTitle(missing)}>
      <strong>{t.askTitle(missing)}</strong>
      <p className="learn-subtle">{t.askBody}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={op.pending} onClick={() => askAi(parsed)}><Sparkles size={16} /> {t.useAi}</Button>
        <Button type="button" variant="outline" disabled={op.pending} onClick={() => load(parsed)}>{t.noThanks}</Button>
      </div>
    </div>}
  </details>
}
