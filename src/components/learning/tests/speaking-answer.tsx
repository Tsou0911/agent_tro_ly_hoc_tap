"use client"
import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { vi } from "@/lib/i18n/vi"
import { voiceEnabled } from "@/lib/speech/enabled"
import { Notice, RequestError, request } from "../client"

const r = vi.tests.taking.recorder
const MAX_SECONDS = 120
const canRecord = () =>
  typeof window !== "undefined" && typeof MediaRecorder !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function"
const stopRecorder = (rec: MediaRecorder | null) => { if (rec?.state === "recording") rec.stop() }

/**
 * Rule 9: records a spoken answer with MediaRecorder when the browser allows it (≤ 2 min, uploaded on stop to
 * POST /api/exam/recording) and puts the transcript into the textarea. The textarea always stays for a typed answer.
 */
export function SpeakingAnswer({ sessionId, questionId, value, onChange, over, onBusy }: {
  sessionId: string; questionId: string; value: string | undefined; onChange: (v: string) => void
  /** The section's time is up: stop and save what was said. */
  over: boolean
  /** True while recording or uploading: submitting then would lose the answer. */
  onBusy: (questionId: string, busy: boolean) => void
}) {
  const [supported, setSupported] = useState(() => voiceEnabled() && canRecord())
  const [phase, setPhase] = useState<"idle" | "recording" | "uploading">("idle")
  const [left, setLeft] = useState(MAX_SECONDS)
  const [note, setNote] = useState({ text: "", error: false })
  const recorder = useRef<MediaRecorder | null>(null)
  const starting = useRef(false) // a second press while the browser asks for the microphone would start a second recorder

  // Stops at the time limit; leaving the section mid-recording also stops the mic (and uploads what was said).
  useEffect(() => {
    const rec = recorder.current
    if (phase !== "recording" || !rec) return
    const started = Date.now()
    const timer = setInterval(() => {
      const remaining = Math.max(0, MAX_SECONDS - Math.floor((Date.now() - started) / 1000))
      setLeft(remaining)
      if (remaining === 0) stopRecorder(rec)
    }, 1000)
    return () => { clearInterval(timer); stopRecorder(rec) }
  }, [phase])

  const cannotStart = useRef(false) // time is up or the student left the section while the browser asked for the microphone
  useEffect(() => { if (over) stopRecorder(recorder.current) }, [over, phase])
  useEffect(() => { cannotStart.current = over; return () => { cannotStart.current = true } }, [over])

  async function upload(audio: Blob) {
    setPhase("uploading")
    setNote({ text: r.transcribing, error: false })
    const form = new FormData()
    form.set("session_id", sessionId)
    form.set("question_id", questionId)
    form.set("file", audio, "answer")
    try {
      const result = await request<{ transcript: string }>("exam/recording", form)
      onChange(result.transcript)
      setNote({ text: r.done, error: false })
    } catch (err) {
      setNote({ text: err instanceof RequestError ? err.message : vi.common.requestFailed, error: true })
    } finally {
      setPhase("idle")
      onBusy(questionId, false) // not on unmount: the upload goes on after the student moves to the next section
    }
  }

  async function start() {
    if (starting.current) return
    starting.current = true
    setNote({ text: "", error: false })
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      setSupported(false)
      setNote({ text: r.micDenied, error: true })
      return
    } finally {
      starting.current = false
    }
    if (cannotStart.current) { stream.getTracks().forEach(track => track.stop()); return }
    const rec = new MediaRecorder(stream, { audioBitsPerSecond: 64_000 })
    const chunks: Blob[] = []
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
    rec.onstop = () => {
      stream.getTracks().forEach(track => track.stop())
      void upload(new Blob(chunks, { type: rec.mimeType || chunks[0]?.type }))
    }
    rec.start()
    onBusy(questionId, true)
    recorder.current = rec
    setLeft(MAX_SECONDS)
    setPhase("recording")
  }

  return <>
    {supported && <div className="learn-row">
      <Button type="button" variant="outline" disabled={phase === "uploading" || (over && phase === "idle")} onClick={() => (phase === "recording" ? stopRecorder(recorder.current) : void start())}>
        {phase === "recording" ? r.stop : r.start}
      </Button>
      {/* Outside the button and hidden: a name changing every second would be read aloud into the recording. */}
      {phase === "recording" && <span className="learn-subtle" aria-hidden="true">{r.left(left)}</span>}
      <span className="learn-subtle">{r.limit(MAX_SECONDS / 60)}</span>
    </div>}
    <Notice notice={note} />
    <label>{supported ? r.label : vi.tests.taking.speakingTyped}
      <textarea value={value ?? ""} onChange={e => onChange(e.target.value)} maxLength={10000} rows={6} disabled={phase === "uploading"} />
    </label>
  </>
}
