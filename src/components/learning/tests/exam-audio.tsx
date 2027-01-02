"use client"
import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import type { ExamSectionView } from "@/lib/exam/answers"
import { vi } from "@/lib/i18n/vi"
import { Notice, RequestError, request, useAction } from "../client"

const x = vi.tests.taking
const LINK_MS = 55_000 // the signed link lives 60 seconds
type Play = { url: string; until: number; audio?: HTMLAudioElement }

/**
 * The server counts a play before any sound is heard, so a counted play is kept until it has been heard to the end:
 * after a failed download or an interruption the button goes on with it instead of using another one.
 * Its own useAction: a slow download must not block answering or the automatic submit. Render with key={section.id}.
 */
export function ExamAudio({ sessionId, sectionId, section, disabled, onPlays }: {
  sessionId: string; sectionId: string; section: ExamSectionView; disabled: boolean; onPlays: (used: number) => void
}) {
  const op = useAction()
  const play = useRef<Play | null>(null)
  const alive = useRef(true)
  const [held, setHeld] = useState(false) // a counted play is not finished yet
  const [playing, setPlaying] = useState(false)
  const left = Math.max(0, (section.max_plays ?? 0) - section.plays_used)

  const drop = () => {
    if (play.current?.audio) URL.revokeObjectURL(play.current.audio.src)
    play.current = null
    setHeld(false)
  }
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      const audio = play.current?.audio
      if (audio) { audio.pause(); URL.revokeObjectURL(audio.src) }
    }
  }, [])

  const listen = () => op.run(async () => {
    if (!play.current) {
      try {
        const result = await request<{ url: string; plays_used: number }>("exam/audio", { session_id: sessionId, section_id: sectionId })
        play.current = { url: result.url, until: performance.now() + LINK_MS }
        setHeld(true)
        onPlays(result.plays_used)
      } catch (err) {
        if (err instanceof RequestError && err.code === "NO_PLAYS_LEFT") onPlays(section.max_plays ?? 0)
        throw err
      }
    }
    const current = play.current
    if (!current.audio) {
      // The whole file first: a network failure while it plays can then no longer cut it off.
      const file = await fetch(current.url).then(res => (res.ok ? res.blob() : null)).catch(() => null)
      if (!alive.current) return
      if (!file) {
        if (performance.now() > current.until) drop()
        throw new Error(x.audioFailed)
      }
      const audio = new Audio(URL.createObjectURL(file))
      audio.onplay = () => setPlaying(true)
      audio.onpause = () => setPlaying(false) // also headphones pulled out or a media key; fires before onended
      audio.onended = drop
      current.audio = audio
    }
    await current.audio.play().catch(() => { setPlaying(false); throw new Error(x.audioFailed) })
  }, "", false)

  return <div>
    <Button type="button" variant="outline" disabled={disabled || op.pending || playing || (!held && left === 0)} onClick={() => void listen()}>
      {op.pending ? x.audioLoading : playing ? x.audioPlaying : held ? x.listenAgain : left > 0 ? x.listen(left) : x.noPlaysLeft}
    </Button>
    <Notice notice={op.notice} />
  </div>
}
