"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { vi } from "@/lib/i18n/vi"

const t = vi.notes
export const MAX_NOTE = 4000
const SAVE_AFTER_MS = 500

export const noteKey = (userId: string, groupId: string, mode: string, materialId?: string) => `lc:note:${userId}:${groupId}:${mode}:${materialId ?? "free"}`

/** M9-03: one private note per exercise, kept in this browser only. Typing still works when storage is blocked or full. */
export function useNote(key: string) {
  const [note, setText] = useState("")
  const [failed, setFailed] = useState(false)
  const pending = useRef<{ key: string; value: string } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const flush = useCallback(() => {
    clearTimeout(timer.current)
    const unsaved = pending.current
    if (!unsaved) return
    pending.current = null
    try {
      if (unsaved.value) localStorage.setItem(unsaved.key, unsaved.value)
      else localStorage.removeItem(unsaved.key)
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [])
  useEffect(() => {
    let saved = ""
    try { saved = localStorage.getItem(key)?.slice(0, MAX_NOTE) ?? "" } catch { /* storage blocked: start empty */ }
    setText(saved)
    window.addEventListener("pagehide", flush)
    return () => { window.removeEventListener("pagehide", flush); flush() } // another exercise or page: keep the last words
  }, [key, flush])
  function setNote(value: string) {
    setText(value)
    pending.current = { key, value }
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, SAVE_AFTER_MS)
  }
  return { note, setNote, failed }
}

export function Notes({ note, setNote, failed }: ReturnType<typeof useNote>) {
  return <div className="learn-form">
    <label>{t.label}<textarea rows={4} maxLength={MAX_NOTE} value={note} onChange={e => setNote(e.target.value)} /></label>
    {failed ? <p className="learn-msg" data-error="true" role="alert">{t.notSaved}</p> : <p className="learn-subtle">{t.where}</p>}
    {note && <div><Button type="button" variant="outline" onClick={() => { if (window.confirm(t.confirmClear)) setNote("") }}>{t.clear}</Button></div>}
  </div>
}
