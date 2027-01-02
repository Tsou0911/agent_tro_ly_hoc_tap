"use client"
import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { BookOpen, Columns2, ExternalLink, FileText, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { vi } from "@/lib/i18n/vi"
import { AssistantDrawer } from "./assistant-drawer"
import { Empty, dateLabel } from "./common"
import { MarkDone } from "./materials"
import type { Hint, MewmewMemory } from "./mewmew"
import { Reading, type ReadingPracticeSets } from "./reading"

export interface StudentMaterialItem {
  id: string
  title: string
  kind: string
  fileType: string
  fileUrl: string | null
  signedUrl?: string
  unlocked: boolean
  completed: boolean
  durationSeconds: number | null
  releaseAt: string | null
  prerequisiteTitle: string | null
}

export function isPdfMaterial(item: { fileType: string; title: string; fileUrl: string | null }): boolean {
  if (item.fileType.toLowerCase().includes("pdf")) return true
  if (/\.pdf$/i.test(item.title.trim())) return true
  if (item.fileUrl && /\.pdf$/i.test(item.fileUrl.split("?")[0])) return true
  return false
}

type ViewMode = "read" | "pdf" | "split"

const LINK_FRESH_MS = 50 * 60_000 // links are signed for 60 minutes

export function MaterialsBrowser({
  groupId,
  userId,
  language,
  items: latest,
  practiceSets,
  hints,
  memory,
  examLocked,
  initialOpenId,
}: {
  groupId: string
  userId: string
  language: string
  items: StudentMaterialItem[]
  practiceSets: ReadingPracticeSets
  hints: Hint[]
  memory?: MewmewMemory
  examLocked: boolean
  initialOpenId?: string
}) {
  const P = vi.pages.materials
  const r = vi.studentV2.reader
  const router = useRouter()
  // Every refresh signs new links; a changed src restarts the audio and sends the PDF back to page 1, so the first link stays while it is valid.
  const [links, setLinks] = useState<{ at: number; urls: Record<string, string> }>({ at: 0, urls: {} })
  useEffect(() => {
    const fresh = Object.fromEntries(latest.flatMap(i => i.signedUrl ? [[i.id, i.signedUrl]] : []))
    setLinks(old => Date.now() - old.at > LINK_FRESH_MS ? { at: Date.now(), urls: fresh } : { at: old.at, urls: { ...fresh, ...old.urls } })
  }, [latest])
  const items = latest.map(i => i.signedUrl ? { ...i, signedUrl: links.urls[i.id] ?? i.signedUrl } : i)
  const [openId, setOpenId] = useState<string | null>(() => {
    if (initialOpenId && items.some(i => i.id === initialOpenId && i.unlocked && i.kind !== "audio")) {
      return initialOpenId
    }
    return null
  })
  const [viewMode, setViewMode] = useState<ViewMode>("read")
  const [lockedNow, setLockedNow] = useState(false)
  const locked = examLocked || lockedNow

  const activeItem = openId ? items.find(i => i.id === openId && i.unlocked) ?? null : null
  const activeId = activeItem?.id // The item object is new after every router.refresh(); only another material may reset the view.
  const activeIsPdf = Boolean(activeItem && activeItem.signedUrl && isPdfMaterial(activeItem))

  useEffect(() => {
    if (!activeId) return
    if (activeIsPdf && typeof window !== "undefined" && window.matchMedia("(min-width:1100px)").matches) {
      setViewMode("split")
    } else {
      setViewMode("read")
    }
  }, [activeId, activeIsPdf])

  if (!items.length) {
    return (
      <>
        <section className="learn-box">
          <Empty title={P.empty} />
        </section>
        <AssistantDrawer groupId={groupId} language={language} locked={locked} />
      </>
    )
  }

  const readingMaterials = items
    .filter(i => i.unlocked && i.kind !== "audio")
    .map(({ id, title }) => ({ id, title }))
  const inlineMewmewVisible = Boolean(activeItem && !(activeIsPdf && viewMode === "pdf"))

  return (
    <div className="learn-list">
      {activeItem && (
        <section className="learn-box" aria-label={activeItem.title}>
          <div className="learn-row">
            <div>
              <h2>{activeItem.title}</h2>
              {activeIsPdf && <p className="learn-subtle">{r.pdfFallback}</p>}
            </div>
            <div className="learn-actions">
              {!activeItem.completed && <MarkDone materialId={activeItem.id} />}
              {activeItem.signedUrl && (
                <Button asChild size="sm" variant="outline">
                  <a href={activeItem.signedUrl} target="_blank" rel="noreferrer">
                    <ExternalLink size={15} aria-hidden="true" /> {r.downloadRaw}
                  </a>
                </Button>
              )}
              <Button type="button" size="sm" variant="outline" onClick={() => setOpenId(null)}>
                <X size={15} aria-hidden="true" /> {r.closeWorkspace}
              </Button>
            </div>
          </div>

          {activeIsPdf && (
            <div role="tablist" aria-label={activeItem.title} className="class-tabs">
              <button type="button" role="tab" aria-selected={viewMode === "read"} onClick={() => setViewMode("read")}>
                <BookOpen size={16} aria-hidden="true" /> {r.modeRead}
              </button>
              <button type="button" role="tab" aria-selected={viewMode === "pdf"} onClick={() => setViewMode("pdf")}>
                <FileText size={16} aria-hidden="true" /> {r.modePdf}
              </button>
              <button type="button" role="tab" aria-selected={viewMode === "split"} onClick={() => setViewMode("split")}>
                <Columns2 size={16} aria-hidden="true" /> {r.modeSplit}
              </button>
            </div>
          )}

          <div className="material-split" data-split={activeIsPdf && viewMode === "split" ? "true" : undefined}>
            {activeIsPdf && viewMode !== "read" && activeItem.signedUrl && (
              <iframe
                className="pdf-frame"
                src={`${activeItem.signedUrl}#toolbar=1&navpanes=0`}
                title={r.pdfFrameTitle(activeItem.title)}
              />
            )}
            {/* Hidden, not unmounted: answers and grades survive a look at the PDF. */}
            <div className="min-w-0" hidden={activeIsPdf && viewMode === "pdf"}>
              <Reading
                key={activeItem.id}
                groupId={groupId}
                userId={userId}
                language={language}
                materials={readingMaterials}
                fixedMaterialId={activeItem.id}
                practiceSets={practiceSets}
                locked={locked}
                onLocked={() => setLockedNow(true)}
                hints={hints}
                memory={memory}
              />
            </div>
          </div>
        </section>
      )}

      <section className="learn-box">
        {items.map(m => {
          const meta = [
            P.kinds[m.kind as keyof typeof P.kinds] ?? m.kind,
            m.durationSeconds ? P.minutes(Math.max(1, Math.round(m.durationSeconds / 60))) : null,
          ]
            .filter(Boolean)
            .join(" · ")

          if (!m.unlocked) {
            const reason =
              m.releaseAt && new Date(m.releaseAt) > new Date()
                ? P.opensAt(dateLabel(m.releaseAt, true))
                : m.prerequisiteTitle
                  ? P.needs(m.prerequisiteTitle)
                  : P.locked
            return (
              <article key={m.id} className="learn-item">
                <div className="learn-row">
                  <strong>{m.title}</strong>
                  <span className="learn-badge">{P.locked}</span>
                </div>
                <p className="learn-subtle">{meta} · {reason}</p>
              </article>
            )
          }

          const isOpen = activeItem?.id === m.id
          return (
            <article key={m.id} className="learn-item">
              <div className="learn-row">
                <strong>{m.title}</strong>
                <div className="learn-actions">
                  {isPdfMaterial(m) && <span className="learn-badge">PDF</span>}
                  {m.completed && <span className="learn-badge" data-tone="ok">{P.done}</span>}
                </div>
              </div>
              <p className="learn-subtle">{meta}</p>
              {m.kind === "audio" && m.signedUrl && (
                <audio controls preload="none" src={m.signedUrl} className="w-full" onError={() => router.refresh()}>
                  {P.noAudio}
                </audio>
              )}
              <div className="learn-actions">
                {m.kind !== "audio" && (
                  <Button
                    type="button"
                    size="sm"
                    variant={isOpen ? "outline" : "default"}
                    onClick={() => setOpenId(isOpen ? null : m.id)}
                  >
                    <BookOpen size={15} aria-hidden="true" /> {isOpen ? r.closeWorkspace : r.openWorkspace}
                  </Button>
                )}
                {m.signedUrl && (
                  <Button asChild size="sm" variant="outline">
                    <a href={m.signedUrl} target="_blank" rel="noreferrer">
                      <ExternalLink size={15} aria-hidden="true" /> {r.downloadRaw}
                    </a>
                  </Button>
                )}
                {!m.completed && <MarkDone materialId={m.id} />}
              </div>
            </article>
          )
        })}
      </section>
      {!inlineMewmewVisible && <AssistantDrawer groupId={groupId} language={language} locked={locked} />}
    </div>
  )
}
