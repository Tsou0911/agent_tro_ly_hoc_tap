"use client"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { vi } from "@/lib/i18n/vi"
import { findLanguage } from "@/lib/languages"
import type { ReplyDraft } from "@/lib/ai/teacher/escalation-assist"
import { citationPlace, type Citation } from "@/lib/rag/citation"
import { Notice, RequestError, Submit, request, useAction, val } from "./client"

const T = vi.tutor
const A = vi.tutorAgent
const TA = vi.teacherAssist

async function readImage(file:File) {
  if (!["image/jpeg","image/png","image/webp"].includes(file.type)) throw new Error(T.imageType)
  if (file.size>8*1024*1024) throw new Error(T.imageSize)
  const bitmap=await createImageBitmap(file).catch(()=>{throw new Error(T.imageUnreadable)})
  try {
    const scale=Math.min(1,1400/Math.max(bitmap.width,bitmap.height))
    const canvas=document.createElement("canvas")
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale))
    const ctx=canvas.getContext("2d")
    if (!ctx) throw new Error(T.imageUnreadable)
    ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
    return canvas.toDataURL("image/jpeg",.82)
  } finally {bitmap.close()}
}

type TurnType = "answer" | "escalated" | "refused" | "offtopic" | "no_ai"
type Card =
  | { kind: "practice"; mode: "listening" | "speaking" | "writing"; topic: string; href: string }
  | { kind: "progress"; aims: { title: string; percent: number; periods_done: number; periods_elapsed: number; streak: number }[] }
interface ChatApiResult {
  type?: TurnType
  answer: string
  citations?: Citation[]
  escalation_id?: string
  trace?: { action: string; detail: string }[]
  cards?: Card[]
}
interface StoredMessage { role: "user" | "assistant"; content: string; response_type: TurnType | null; citations: Citation[] }
interface Exchange {
  question: string
  type: TurnType
  answer: string
  citations: Citation[]
  escalationId?: string
  sentToTeacher?: boolean
  imageName?: string
  searches?: string[]
  cards?: Card[]
}

/** Rebuilds question/answer pairs from GET /api/chat (oldest first); a question without a stored answer is skipped. */
function pairMessages(rows: StoredMessage[]): Exchange[] {
  return rows.flatMap((row, i) => {
    const next = rows[i + 1]
    if (row.role !== "user" || next?.role !== "assistant") return []
    return [{ question: row.content, type: next.response_type ?? "answer", answer: next.content, citations: next.citations ?? [] }]
  })
}

function AgentCard({card}:{card:Card}) {
  if (card.kind==="practice") return <div className="learn-question">
    <strong>{A.practiceCard(vi.practice.modes[card.mode],card.topic)}</strong>
    <div><Button asChild><Link href={card.href}>{A.practiceNow}</Link></Button></div>
  </div>
  return <div className="learn-question"><strong>{A.progressCard}</strong>
    {card.aims.map(aim=><div key={aim.title}><p className="learn-subtle">{aim.title} · {Math.round(aim.percent)}%</p>
      <progress className="learn-progress" value={Math.min(100,aim.percent)} max={100} aria-label={aim.title}/>
      <p className="learn-subtle">{A.progressLine(aim.periods_done,aim.periods_elapsed,aim.streak)}</p></div>)}
  </div>
}

const TURN_TONE: Partial<Record<TurnType, "ok" | "warn">> = { answer: "ok", escalated: "warn", refused: "warn" }

export function TutorChat({
  groupId,
  language,
  compact = false,
  onLocked,
  onAskMewmew,
}: {
  groupId: string
  language: string
  compact?: boolean
  onLocked?: () => void
  onAskMewmew?: () => void
}) {
  const chat=useAction()
  const escalation=useAction()
  const [messages,setMessages]=useState<Exchange[]>([])
  const [phase,setPhase]=useState("")
  const [historyError,setHistoryError]=useState(false)
  // Callers pass a new function on every render; the history must be read once per class.
  const lock=useRef(onLocked)
  useEffect(()=>{lock.current=onLocked})
  useEffect(()=>{
    let live=true
    fetch(`/api/chat?group_id=${encodeURIComponent(groupId)}`).then(async res=>{
      if (res.status===423) {lock.current?.();throw new Error("423")}
      if (!res.ok) throw new Error(String(res.status))
      const body=await res.json() as {messages:StoredMessage[]}
      if (live) setMessages(prev=>[...pairMessages(body.messages),...prev])
    }).catch(()=>{if (live) setHistoryError(true)})
    return ()=>{live=false}
  },[groupId])
  const content = <>
    {!compact&&<h2>{T.heading}</h2>}
    <div className="flex flex-wrap items-center gap-2" aria-label={T.quickActionsLabel}>
      <Button asChild variant="outline" size="sm">
        <Link href={`/student/materials?group=${encodeURIComponent(groupId)}`}>{T.quickMaterials}</Link>
      </Button>
      <Button asChild variant="outline" size="sm">
        <Link href={`/student/practice?group=${encodeURIComponent(groupId)}`}>{T.quickPractice}</Link>
      </Button>
      {onAskMewmew ? (
        <Button type="button" variant="secondary" size="sm" onClick={onAskMewmew}>
          {T.askMewmew}
        </Button>
      ) : (
        <Button asChild variant="secondary" size="sm">
          <Link href={`/student/materials?group=${encodeURIComponent(groupId)}`}>{T.askMewmew}</Link>
        </Button>
      )}
    </div>
    {historyError&&<p role="status" className="learn-subtle">{A.historyError}</p>}
    <div role="log" className="learn-list">{messages.map((turn,i)=>{
      const tone=TURN_TONE[turn.type]
      const autoEscalated=turn.type==="escalated"||Boolean(turn.escalationId)
      const manuallyEscalated=turn.sentToTeacher
      return <article key={i} className="learn-item">
        <div><span className="learn-badge">{T.you}</span><p className="learn-wrap mt-2">{turn.question}</p>{turn.imageName&&<p className="learn-subtle">{T.image(turn.imageName)}</p>}</div>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <span className="learn-badge" data-tone={tone}>{T.turns[turn.type]}</span>
          {(turn.type==="answer"||turn.type==="no_ai")&&turn.citations.map((c,idx)=>c.chunkIndex===-1
            ?<span key={`data-${idx}`} className="learn-badge">{A.yourData}</span>
            :<span key={`${c.title}-${c.chunkIndex}-${idx}`} className="learn-badge">
            {T.citation(c.title,c.chunkIndex,citationPlace(c))}
          </span>)}
        </div>
        <p className="learn-feedback" data-tone={tone}>{turn.answer}</p>
        {turn.searches?.length?<details className="learn-subtle"><summary>{A.searchedCount(turn.searches.length)}</summary><p className="learn-wrap">{A.searched(turn.searches.join(", "))}</p></details>:null}
        {turn.cards?.map((card,idx)=><AgentCard key={idx} card={card}/>)}
        <div><Button variant="outline" type="button" disabled={escalation.pending||autoEscalated||manuallyEscalated} onClick={()=>void escalation.run(async()=>{
          await request("escalations",{group_id:groupId,question:turn.question,ai_context:turn.answer.slice(0,4000)})
          setMessages(list=>list.map(m=>m===turn?{...m,sentToTeacher:true}:m))
        },T.escalatedNotice)}>{autoEscalated?T.autoEscalated:manuallyEscalated?T.sentToTeacher:T.askTeacher}</Button></div>
      </article>
    })}</div>
    <Notice notice={escalation.notice}/>
    <form className="learn-form" onSubmit={e=>{
      e.preventDefault();const form=e.currentTarget;const data=new FormData(form);const question=val(data,"question");const file=data.get("image")
      void chat.run(async()=>{
        try {
          setPhase(T.searching)
          const upload=file instanceof File&&file.size?file:undefined
          const image=upload?await readImage(upload):undefined
          let res:ChatApiResult
          try {res=await request<ChatApiResult>("chat",{group_id:groupId,question,image})}
          catch (err) {
            if (err instanceof RequestError&&err.code==="EXAM_LOCKED") {onLocked?.();throw err}
            if (!(err instanceof RequestError)||err.code!=="OCR_REQUIRED"||!image) throw err
            setPhase(T.ocrRunning)
            const {createWorker}=await import("tesseract.js")
            const ocr=findLanguage(language)?.ocr??"eng"
            const lang=ocr==="eng"?"eng+vie":ocr+"+eng"
            const worker=await createWorker(lang)
            let extracted=""
            try {extracted=(await worker.recognize(image)).data.text.trim().slice(0,3500)} finally {await worker.terminate()}
            if (!extracted) throw new Error(T.ocrEmpty)
            setPhase(T.ocrMatching)
            res=await request<ChatApiResult>("chat",{group_id:groupId,question,ocr_text:extracted})
          }
          setMessages(prev=>[...prev,{
            question,
            type:res.type??"answer",
            answer:res.answer,
            citations:res.citations??[],
            escalationId:res.escalation_id,
            imageName:upload?.name,
            searches:res.trace?.filter(step=>step.action==="search").map(step=>step.detail),
            cards:res.cards,
          }])
          form.reset()
        } finally {setPhase("")}
      },"",false)
    }}>
      <label>{T.question}<textarea name="question" rows={compact?2:3} required maxLength={1600} placeholder={T.placeholder}/></label>
      <label>{T.attach}<input type="file" name="image" accept="image/jpeg,image/png,image/webp"/></label>
      <Submit pending={chat.pending}>{T.send}</Submit>{phase&&<p role="status" className="learn-subtle">{phase}</p>}
      <Notice notice={chat.notice}/>
    </form>
    {compact&&<details className="learn-details"><summary>{vi.pages.tutor.newQuestion}</summary><EscalationForm groupId={groupId}/></details>}
  </>
  return compact ? <div className="learn-form">{content}</div> : <section className="learn-box">{content}</section>
}

export function EscalationForm({groupId}:{groupId:string}) {
  const op=useAction()
  return <form className="learn-form" onSubmit={e=>{
    e.preventDefault();const form=e.currentTarget;const data=new FormData(form)
    void op.run(async()=>{await request("escalations",{group_id:groupId,question:val(data,"question")});form.reset()},T.questionSent)
  }}><label>{T.teacherQuestion}<textarea name="question" required maxLength={1600}/></label><Submit pending={op.pending}>{T.sendTeacher}</Submit><Notice notice={op.notice}/></form>
}
export function ReplyForm({id}:{id:string}) {
  const op=useAction()
  const assist=useAction()
  const [reply,setReply]=useState("")
  const [draft,setDraft]=useState<ReplyDraft|null>(null)
  return <form className="learn-form" onSubmit={e=>{
    e.preventDefault();const data=new FormData(e.currentTarget)
    void op.run(async()=>{await request("escalations",{id,teacher_reply:val(data,"reply")},"PATCH");setReply("");setDraft(null)},T.replySent)
  }}><label>{T.teacherReply}<textarea name="reply" required maxLength={5000} value={reply} onChange={e=>setReply(e.target.value)}/></label>
    {draft&&<div className="flex flex-wrap items-center gap-2" role="status"><span className="learn-subtle">{TA.draftNotes[draft.mode]}</span>
      {draft.citations.map((c,idx)=><span key={`${c.title}-${c.chunkIndex}-${idx}`} className="learn-badge">{T.citation(c.title,c.chunkIndex,citationPlace(c))}</span>)}</div>}
    <div><Button type="button" variant="outline" disabled={assist.pending} onClick={()=>void assist.run(async()=>{
      const res=await request<ReplyDraft>("escalations/assist",{action:"draft",escalation_id:id})
      // Appended, so a reply the teacher already typed is never lost; nothing is sent until the teacher presses send.
      if(res.draft)setReply(r=>r.trim()?`${r}\n\n${res.draft}`:res.draft)
      setDraft(res)
    },"",false)}>{assist.pending?vi.common.processing:TA.draft}</Button></div>
    <Notice notice={assist.notice}/>
    <Submit pending={op.pending}>{T.sendReply}</Submit><Notice notice={op.notice}/></form>
}
