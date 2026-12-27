"use client"
import { useEffect, useRef, useState } from "react"
import { MessageSquareText, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { vi } from "@/lib/i18n/vi"
import { findLanguage } from "@/lib/languages"
import { addHighlight, COLORS, findUnmarked, parseHighlights, rangeWithin, removeHighlight, segments, serializeHighlights, type Color, type Highlight } from "@/lib/progress/highlights"
import { MAX_PART_CHARS } from "@/lib/rag/passage"
import type { PracticeAnswerResult, PracticeKeywordItem, PracticeQuestionItem } from "@/lib/ai/practice-set"
import { Notice, RequestError, request, useAction } from "./client"
import {
  clampPopoverPosition,
  findPinnedLog,
  logMatchesText,
  matchTierZeroKeywords,
  parsePinnedLogs,
  pinnedLogsKey,
  removePinnedLog,
  serializePinnedLogs,
  upsertPinnedLog,
  type PinnedAiLog,
} from "./highlight-ai"
import { Mewmew, type Hint, type MewmewMemory } from "./mewmew"
import { MAX_NOTE, noteKey, Notes, useNote } from "./notes"

const t = vi.reading
const ps = vi.practiceSets
const r = vi.studentV2.reader
const FREE = "free"
const MAX_KEYWORDS = 20

export type ReadingMaterial = { id: string; title: string }
export type ReadingPracticeSets = Record<string, { questions: PracticeQuestionItem[]; keywords: PracticeKeywordItem[] }>
type Passage = { material: string; title: string; parts: { text: string; chunk_from: number; chunk_to: number }[] }

/**
 * M9-03 + Student V2: read a class material or pasted text, mark words with an inline floating toolbar,
 * ask AI right at the highlighted position, and pin AI explanations onto each highlight for 0-token replay.
 */
export function Reading({ groupId, userId, language, materials, practiceSets, locked, onLocked, hints, memory, fixedMaterialId }: {
  groupId: string
  userId: string
  language: string
  materials: ReadingMaterial[]
  practiceSets?: ReadingPracticeSets
  locked: boolean
  onLocked: () => void
  hints: Hint[]
  memory?: MewmewMemory
  fixedMaterialId?: string
}) {
  const op = useAction()
  const [source, setSource] = useState(fixedMaterialId ?? materials[0]?.id ?? FREE)
  const [passage, setPassage] = useState<Passage | null>(null)
  const [loadError, setLoadError] = useState("")
  const [part, setPart] = useState(0)
  const [pasted, setPasted] = useState("")
  const [marks, setMarks] = useState<{ view: string; list: Highlight[] }>({ view: "", list: [] })
  const [aiLogs, setAiLogs] = useState<{ view: string; list: PinnedAiLog[] }>({ view: "", list: [] })
  const [marksFailed, setMarksFailed] = useState(false)
  const [selected, setSelected] = useState<{ start: number; end: number } | null>(null)
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number } | null>(null)
  const [pinnedRange, setPinnedRange] = useState<{ start: number; end: number } | null>(null)
  const [asked, setAsked] = useState(0)
  const [word, setWord] = useState("")
  const [color, setColor] = useState<Color>(COLORS[0])
  const [status, setStatus] = useState("")
  const [sessionId, setSessionId] = useState("")
  const [feedback, setFeedback] = useState("")
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [graded, setGraded] = useState<{ results: PracticeAnswerResult[]; score: number | null } | null>(null)
  const since = useRef(0)
  const box = useRef<HTMLDivElement>(null)
  const wrapper = useRef<HTMLDivElement>(null)
  const lock = useRef(onLocked)
  useEffect(() => { lock.current = onLocked })
  useEffect(() => {
    if (fixedMaterialId && fixedMaterialId !== source) {
      setSource(fixedMaterialId)
      setPart(0)
      setPinnedRange(null)
    }
  }, [fixedMaterialId, source])

  const free = source === FREE
  const loaded = passage?.material === source ? passage : null
  const current = free ? null : loaded?.parts[part]
  const text = free ? pasted : current?.text ?? ""
  const view = `${source}:${part}`
  const storageKey = free ? null : `lc:hl:${userId}:${source}:${part}`
  const aiLogStorageKey = free ? `lc:hl-ai:${userId}:free:0` : pinnedLogsKey(userId, source, part)
  const list = marks.view === view ? marks.list : []
  const pinnedLogs = aiLogs.view === view ? aiLogs.list.filter(log => logMatchesText(log, text)) : []
  const notes = useNote(noteKey(userId, groupId, "reading", free ? undefined : source))
  const phrase = ({ start, end }: { start: number; end: number }) => text.slice(start, end).replace(/\s+/gu, " ").trim()

  useEffect(() => {
    setSessionId(crypto.randomUUID())
    since.current = Date.now()
    setFeedback("")
    setAnswers({})
    setGraded(null)
    setLoadError("")
    setPinnedRange(null)
    if (source === FREE || locked) return
    let live = true
    request<Omit<Passage, "material">>(`materials/passage?${new URLSearchParams({ group_id: groupId, material_id: source })}`, undefined, "GET").then(body => {
      if (!live) return
      setPassage({ ...body, material: source })
      since.current = Date.now()
    }, err => {
      if (!live) return
      if (err instanceof RequestError && err.code === "EXAM_LOCKED") lock.current()
      else setLoadError(err instanceof Error ? err.message : vi.common.unexpectedError)
    })
    return () => { live = false }
  }, [source, groupId, locked])

  useEffect(() => {
    if (!text) return
    if (storageKey) {
      let raw: string | null = null
      try { raw = localStorage.getItem(storageKey) } catch { /* storage blocked: marks live until page closes */ }
      setMarks({ view, list: parseHighlights(raw, text.length) })
    }
    let rawLogs: string | null = null
    try { rawLogs = localStorage.getItem(aiLogStorageKey) } catch { /* storage blocked */ }
    setAiLogs({ view, list: parsePinnedLogs(rawLogs) })
  }, [storageKey, aiLogStorageKey, view, text])

  useEffect(() => {
    const onSelect = () => {
      const selection = document.getSelection()
      if (!box.current || !selection?.rangeCount) return
      const range = selection.getRangeAt(0)
      const inside = box.current.contains(range.commonAncestorContainer)
      if (range.collapsed) {
        if (inside) { setSelected(null); setPopoverPos(null) }
        return
      }
      if (!inside) { setSelected(null); setPopoverPos(null); return }
      const nextRange = rangeWithin(box.current, range, text)
      setSelected(nextRange)
      if (nextRange && wrapper.current) {
        const selRect = range.getBoundingClientRect()
        const boxRect = wrapper.current.getBoundingClientRect()
        // On a phone the buttons wrap and would cover the words: the bar under the text is used instead.
        if (window.innerWidth > 800 && (selRect.width > 0 || selRect.height > 0)) {
          setPopoverPos(clampPopoverPosition(
            { top: selRect.top, bottom: selRect.bottom, left: selRect.left, width: selRect.width },
            { top: boxRect.top, left: boxRect.left, width: boxRect.width, height: boxRect.height },
          ))
        } else {
          setPopoverPos(null)
        }
      } else {
        setPopoverPos(null)
      }
    }
    document.addEventListener("selectionchange", onSelect)
    return () => document.removeEventListener("selectionchange", onSelect)
  }, [text])

  function save(next: Highlight[]) {
    setMarks({ view, list: next })
    if (!storageKey) return
    try {
      localStorage.setItem(storageKey, serializeHighlights(next, text.length))
      setMarksFailed(false)
    } catch { setMarksFailed(true) }
  }

  // A reply may arrive after the student moved to another part: write to the part it was asked in, and leave the open one alone.
  function saveAiLogs(update: (logs: PinnedAiLog[]) => PinnedAiLog[]) {
    setAiLogs(cur => cur.view === view ? { view, list: update(cur.list) } : cur)
    try { localStorage.setItem(aiLogStorageKey, serializePinnedLogs(update(parsePinnedLogs(localStorage.getItem(aiLogStorageKey))))) } catch { /* ignore quota */ }
  }

  function clearSelection() {
    setSelected(null)
    setPopoverPos(null)
    document.getSelection()?.removeAllRanges()
  }

  function mark(range: { start: number; end: number }, withColor: Color) {
    const next = addHighlight(list, { ...range, color: withColor })
    if (next === list) return setStatus(t.full)
    save(next)
    setStatus(t.marked(phrase(range), t.colors[withColor]))
  }

  function unmark({ start, end }: { start: number; end: number }) {
    save(list.filter(h => h.start < end && h.end > start).reduce((rest, h) => removeHighlight(rest, h.start), list))
    saveAiLogs(logs => removePinnedLog(logs, { start, end }))
    if (pinnedRange && pinnedRange.start < end && pinnedRange.end > start) setPinnedRange(null)
    setStatus(t.unmarked)
  }

  function toNote(range: { start: number; end: number }) {
    const next = `${notes.note}${notes.note && !notes.note.endsWith("\n") ? "\n" : ""}- ${phrase(range)}`
    if (next.length > MAX_NOTE) return setStatus(vi.notes.full)
    notes.setNote(next)
    setStatus(t.noted(phrase(range)))
  }

  function askAiAt(range: { start: number; end: number }) {
    const alreadyMarked = list.some(h => h.start <= range.start && h.end >= range.end)
    if (!alreadyMarked) {
      const next = addHighlight(list, { ...range, color: COLORS[0] })
      if (next !== list) save(next)
    }
    setPinnedRange({ start: range.start, end: range.end })
    setAsked(n => n + 1)
    clearSelection()
  }

  function open(next: string) {
    setSource(next)
    setPart(0)
    setMarksFailed(false)
    setPinnedRange(null)
    clearSelection()
    setStatus("")
  }

  const tooLong = free && pasted.length > MAX_PART_CHARS
  const topic = free ? t.freeTopic : loaded?.title ?? materials.find(m => m.id === source)?.title ?? t.freeTopic
  const activeQuote = pinnedRange && text ? phrase(pinnedRange) : ""
  const keywords = [...new Set([
    ...(activeQuote ? [activeQuote.slice(0, 100)] : []),
    ...list.map(h => phrase(h).slice(0, 100).trim()),
  ].filter(Boolean))].slice(0, MAX_KEYWORDS)

  const materialSet = !free && practiceSets ? practiceSets[source] : undefined
  const inCurrentPart = (chunkIndex: number) => !loaded || loaded.parts.length <= 1 || !current || (chunkIndex >= current.chunk_from && chunkIndex <= current.chunk_to)
  const partKeywords = (materialSet?.keywords ?? []).filter(k => inCurrentPart(k.chunk_index))
  const partQuestions = (materialSet?.questions ?? []).filter(q => inCurrentPart(q.chunk_index))
  const resultById = new Map((graded?.results ?? []).map(r => [r.id, r]))

  function jumpToChunk(chunkIndex: number) {
    if (loaded) {
      const targetPart = loaded.parts.findIndex(p => chunkIndex >= p.chunk_from && chunkIndex <= p.chunk_to)
      if (targetPart >= 0 && targetPart !== part) { setPart(targetPart); setMarksFailed(false); setPinnedRange(null); clearSelection() }
    }
    box.current?.scrollIntoView({ behavior: "smooth", block: "start" })
    box.current?.focus()
    setStatus(ps.jumpedTo(chunkIndex))
  }

  const pinnedSelection = pinnedRange && activeQuote ? {
    quote: activeQuote,
    savedLog: findPinnedLog(pinnedLogs, pinnedRange, activeQuote),
    keywords: matchTierZeroKeywords(activeQuote, partKeywords),
    onClear: () => setPinnedRange(null),
    onSaveReply: (question: string, answer: string) => {
      saveAiLogs(logs => upsertPinnedLog(logs, {
        start: pinnedRange.start,
        end: pinnedRange.end,
        quote: activeQuote,
        question,
        answer,
        updatedAt: new Date().toISOString(),
      }))
    },
  } : null

  const mewmew = <Mewmew
    groupId={groupId}
    language={language}
    locked={locked}
    onLocked={onLocked}
    memory={memory}
    asked={asked}
    pinned={pinnedSelection}
    mood={feedback ? { kind: "practice_done" } : null}
    hints={[...hints.filter(h => h.material_id && h.material_id === source), ...hints.filter(h => !h.material_id)]}
    blocked={tooLong ? vi.mewmew.pastedTooLong(pasted.length, MAX_PART_CHARS) : undefined}
    context={sessionId ? {
      kind: "practice", session_id: sessionId, mode: "reading", topic, work: "",
      ...(free ? pasted.trim() && { pasted } : { material_id: source, ...(current && { chunk_index: current.chunk_from }) }),
      ...(keywords.length > 0 && { keywords }), ...(notes.note.trim() && { note: notes.note.slice(-2000) }),
    } : null}
  />
  if (locked) return <div className="mewmew-layout">{mewmew}</div>

  const toolbarButtons = selected && <>
    {COLORS.map(c => (
      <Button key={c} type="button" size="sm" variant="outline" aria-label={t.markWith(t.colors[c])} onClick={() => { mark(selected, c); clearSelection() }}>
        <span className="reading-swatch" data-color={c}>{t.colors[c]}</span>
      </Button>
    ))}
    <Button type="button" size="sm" variant="outline" onClick={() => { toNote(selected); clearSelection() }}>{t.toNote}</Button>
    <Button type="button" size="sm" onClick={() => askAiAt(selected)}>
      <Sparkles size={14} aria-hidden="true" /> {r.askAiHere}
    </Button>
    {list.some(h => h.start < selected.end && h.end > selected.start) && (
      <Button type="button" size="sm" variant="outline" onClick={() => { unmark(selected); clearSelection() }}>{t.unmark}</Button>
    )}
  </>

  return <div className="mewmew-layout"><div className="learn-form">
    {!fixedMaterialId && (
      <>
        {materials.length === 0 && <p className="learn-subtle">{t.noMaterials}</p>}
        <label>{t.source}<select value={source} disabled={op.pending} onChange={e => open(e.target.value)}>
          {materials.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}<option value={FREE}>{t.free}</option>
        </select></label>
      </>
    )}
    {loaded && loaded.parts.length > 1 && <label>{t.partLabel}<select value={part} onChange={e => { setPart(Number(e.target.value)); setMarksFailed(false); setPinnedRange(null); clearSelection() }}>
      {loaded.parts.map((_, i) => <option key={i} value={i}>{t.part(i + 1, loaded.parts.length)}</option>)}
    </select></label>}
    {free && <><label>{t.paste}<textarea rows={5} value={pasted} aria-invalid={tooLong} onChange={e => { setPasted(e.target.value); setMarks({ view, list: [] }); setPinnedRange(null); setSelected(null) }} /></label>
      {tooLong && <p className="learn-msg" data-error="true" role="alert">{vi.mewmew.pastedTooLong(pasted.length, MAX_PART_CHARS)}</p>}</>}
    {!free && !loaded && (loadError ? <p className="learn-msg" data-error="true" role="alert">{loadError}</p> : <p className="learn-subtle" role="status">{t.loading}</p>)}
    {text && <>
      <div ref={wrapper} className="reading-box">
        {selected && popoverPos && (
          <div
            className="reading-popover"
            role="toolbar"
            aria-label={t.tools}
            style={{ top: `${popoverPos.top}px`, left: `${popoverPos.left}px` }}
            onMouseDown={e => e.preventDefault()}
          >
            {toolbarButtons}
          </div>
        )}
        <div ref={box} className="reading-text" lang={findLanguage(language)?.code} role="region" aria-label={t.textLabel(topic)} tabIndex={0}>
          {segments(text, list).map(piece => {
            if (!piece.color) return <span key={piece.start}>{piece.text}</span>
            const pieceRange = { start: piece.start, end: piece.start + piece.text.length }
            const saved = findPinnedLog(pinnedLogs, pieceRange, piece.text)
            const isActive = Boolean(pinnedRange && pinnedRange.start < pieceRange.end && pinnedRange.end > pieceRange.start)
            return (
              <mark
                key={piece.start}
                data-color={piece.color}
                data-clickable="true"
                data-active={isActive ? "true" : undefined}
                title={saved ? r.hasAiLog : r.askAiHere}
                onClick={() => {
                  const sel = document.getSelection()
                  if (sel && !sel.isCollapsed) return
                  setPinnedRange(pieceRange)
                  setAsked(n => n + 1)
                }}
              >
                {piece.text}
                {saved && <span className="reading-ai-chip" aria-hidden="true"><MessageSquareText size={12} /></span>}
              </mark>
            )
          })}
        </div>
        {selected && !popoverPos && (
          <div className="reading-tools" role="toolbar" aria-label={t.tools} onMouseDown={e => e.preventDefault()}>
            {toolbarButtons}
          </div>
        )}
      </div>
      <p className="learn-subtle">{vi.studentV2.assistant.contextHint}</p>
      <form className="learn-form" onSubmit={e => {
        e.preventDefault()
        const found = findUnmarked(text, list, word)
        if (!found) return setStatus(t.notFound(word.trim()))
        mark(found, color)
      }}>
        <label>{t.word}<input value={word} maxLength={100} required onChange={e => setWord(e.target.value)} /></label>
        <label>{t.color}<select value={color} onChange={e => setColor(e.target.value as Color)}>{COLORS.map(c => <option key={c} value={c}>{t.colors[c]}</option>)}</select></label>
        <div><Button type="submit" variant="outline" disabled={!word.trim()}>{t.mark}</Button></div>
      </form>
      <p role="status" className="learn-subtle">{status}</p>
      {marksFailed && <p className="learn-msg" data-error="true" role="alert">{t.notSaved}</p>}
      {list.length > 0 && <details className="learn-details"><summary>{t.list(list.length)}</summary><ul className="reading-marks">
        {list.map(h => {
          const hasLog = Boolean(findPinnedLog(pinnedLogs, h, phrase(h)))
          return (
            <li key={h.start}>
              <span>
                <mark data-color={h.color}>{phrase(h)}</mark> <span className="learn-subtle">({t.colors[h.color]})</span>
              </span>
              <div className="learn-actions">
                <Button type="button" size="sm" variant={hasLog ? "default" : "outline"} onClick={() => askAiAt(h)}>
                  <Sparkles size={14} aria-hidden="true" /> {hasLog ? r.hasAiLog : r.askAiHere}
                </Button>
                <Button type="button" size="sm" variant="outline" aria-label={t.removeLabel(phrase(h))} onClick={() => unmark(h)}>{t.unmark}</Button>
              </div>
            </li>
          )
        })}
      </ul></details>}
    </>}
    <Notes {...notes} />
    {partKeywords.length > 0 && <details className="learn-details"><summary>{ps.studentKeywords(partKeywords.length)}</summary>
      <ul className="learn-list">{partKeywords.map(k => <li key={k.id}><strong>{k.term}</strong> — {k.meaning_vi}</li>)}</ul>
    </details>}
    {partQuestions.length > 0 && <section className="learn-list" aria-label={ps.studentQuestions(partQuestions.length)}>
      <h3>{ps.studentQuestions(partQuestions.length)}</h3>
      {graded && graded.score !== null && <p className="learn-feedback" role="status">{ps.scoreBanner(graded.results.filter(r => r.correct).length, graded.results.length, graded.score)}</p>}
      {partQuestions.map((q, idx) => {
        const res = resultById.get(q.id)
        return <article key={q.id} className="learn-item">
          <p><strong>{idx + 1}. {q.prompt}</strong></p>
          {q.question_type === "mcq" ? <div className="learn-list" role="radiogroup" aria-label={q.prompt}>
            {q.options.map(opt => <label key={opt} className="learn-choice">
              <input type="radio" name={`ps-${q.id}`} value={opt} checked={(answers[q.id] ?? "") === opt} disabled={Boolean(feedback)} onChange={() => setAnswers(prev => ({ ...prev, [q.id]: opt }))} />
              <span>{opt}</span>
            </label>)}
          </div> : <input aria-label={q.prompt} value={answers[q.id] ?? ""} maxLength={500} placeholder={ps.shortPlaceholder} disabled={Boolean(feedback)} onChange={e => setAnswers(prev => ({ ...prev, [q.id]: e.target.value }))} />}
          {res && <div className="learn-row">
            <span className="learn-badge" data-tone={res.correct ? "ok" : "warn"}>{res.correct ? ps.correct : ps.wrong}</span>
            {!res.correct && <Button type="button" size="sm" variant="outline" onClick={() => jumpToChunk(res.chunk_index)}>{ps.jumpSource(res.chunk_index)}</Button>}
          </div>}
        </article>
      })}
    </section>}
    {feedback ? <><p className="learn-feedback" role="status">{feedback}</p><div><Button type="button" variant="outline" onClick={() => { setFeedback(""); setAnswers({}); setGraded(null); setSessionId(crypto.randomUUID()); since.current = Date.now() }}>{t.again}</Button></div></>
      : <div><Button type="button" disabled={op.pending || !text.trim()} onClick={() => void op.run(async () => {
        try {
          // Every part the student worked on counts, not only the open one; an untouched part is not marked wrong. The route takes 20 answers.
          const answered = (q: PracticeQuestionItem) => (answers[q.id] ?? "").trim().length > 0
          const partOf = (q: PracticeQuestionItem) => loaded?.parts.findIndex(p => q.chunk_index >= p.chunk_from && q.chunk_index <= p.chunk_to)
          const all = materialSet?.questions ?? []
          const worked = new Set(all.filter(answered).map(partOf))
          const submitted = Object.fromEntries(all.filter(q => worked.has(partOf(q))).sort((x, y) => Number(answered(y)) - Number(answered(x))).slice(0, 20).map(q => [q.id, answers[q.id] ?? ""]))
          const hasAnswers = worked.size > 0
          const result = await request<{ feedback: string; results?: PracticeAnswerResult[]; score?: number | null }>("practice", {
            mode: "reading", group_id: groupId, session_id: sessionId, topic, duration_seconds: Math.max(0, Math.min(14_400, Math.floor((Date.now() - since.current) / 1000))),
            ...(!free && { material_id: source }), ...(hasAnswers && { answers: submitted }),
          })
          setFeedback(result.feedback)
          if (result.results) setGraded({ results: result.results, score: result.score ?? null })
        } catch (err) {
          if (err instanceof RequestError && err.code === "EXAM_LOCKED") onLocked()
          throw err
        }
      })}>{op.pending ? vi.common.processing : t.finish}</Button></div>}
    <Notice notice={op.notice} />
  </div>{mewmew}</div>
}
