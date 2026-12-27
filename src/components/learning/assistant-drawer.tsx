"use client"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { MessagesSquare, Sparkles, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { vi } from "@/lib/i18n/vi"
import { EscalationForm, TutorChat } from "./tutor"

export interface AssistantGroup {
  id: string
  name: string
  language: string
}

export function AssistantDrawer({
  groupId,
  language,
  groups,
  locked = false,
}: {
  groupId?: string
  language?: string
  groups?: AssistantGroup[]
  locked?: boolean
}) {
  const available = groups?.length
    ? groups
    : groupId && language
      ? [{ id: groupId, name: "", language }]
      : []

  const [selectedId, setSelectedId] = useState(groupId ?? available[0]?.id ?? "")
  const [open, setOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const [tab, setTab] = useState<"chat" | "teacher">("chat")
  const [lockedNow, setLockedNow] = useState(false)
  const a = vi.studentV2.assistant
  const isLocked = locked || lockedNow

  const active = available.find(g => g.id === selectedId) ?? available[0]

  useEffect(() => {
    if (groupId && groupId !== selectedId) setSelectedId(groupId)
  }, [groupId, selectedId])

  // showModal keeps focus inside, closes on Escape and gives focus back to the button.
  useEffect(() => {
    const el = dialog.current
    if (open && el && !el.open) el.showModal()
    if (!open) el?.close()
  }, [open])

  if (isLocked || !active) return null

  return (
    <>
      <div className="assistant-fab">
        <Button type="button" onClick={() => { setMounted(true); setOpen(true) }}>
          <Sparkles size={16} aria-hidden="true" /> {a.toggleButton}
        </Button>
      </div>
      {mounted && (
        <dialog
          ref={dialog}
          className="assistant-backdrop"
          aria-label={a.drawerLabel}
          onClose={() => setOpen(false)}
          onClick={e => {
            if (e.target === e.currentTarget) setOpen(false)
          }}
        >
          <div className="assistant-drawer">
            <div className="learn-row">
              <h2 className="inline-flex items-center gap-2">
                <Sparkles size={18} aria-hidden="true" /> {a.drawerLabel}
              </h2>
              <Button type="button" size="sm" variant="outline" onClick={() => setOpen(false)}>
                <X size={15} aria-hidden="true" /> {a.closeDrawer}
              </Button>
            </div>

            {available.length > 1 && (
              <label className="learn-label">
                {vi.commonUi.selectClass}
                <select
                  className="learn-input"
                  value={active.id}
                  onChange={e => setSelectedId(e.target.value)}
                >
                  {available.map(g => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </select>
              </label>
            )}

            <div role="tablist" aria-label={a.drawerLabel} className="class-tabs">
              <button type="button" role="tab" aria-selected={tab === "chat"} onClick={() => setTab("chat")}>
                <Sparkles size={15} aria-hidden="true" /> {a.tabClassTutor}
              </button>
              <button type="button" role="tab" aria-selected={tab === "teacher"} onClick={() => setTab("teacher")}>
                <MessagesSquare size={15} aria-hidden="true" /> {vi.pages.tutor.teacherThread}
              </button>
            </div>

            {/* Hidden, not unmounted: an unsent message survives a look at the other tab. */}
            <div className={tab === "chat" ? "contents" : "hidden"}>
              <TutorChat
                key={active.id}
                compact
                groupId={active.id}
                language={active.language}
                onLocked={() => {
                  setLockedNow(true)
                  setOpen(false)
                }}
              />
            </div>
            <div className={tab === "teacher" ? "contents" : "hidden"}>
              <div className="learn-form">
                <EscalationForm key={active.id} groupId={active.id} />
                <p className="learn-subtle">
                  <Link className="learn-link" href={`/student/tutor?group=${active.id}`} onClick={() => setOpen(false)}>
                    {vi.pages.tutor.teacherThread}
                  </Link>
                </p>
              </div>
            </div>
          </div>
        </dialog>
      )}
    </>
  )
}
