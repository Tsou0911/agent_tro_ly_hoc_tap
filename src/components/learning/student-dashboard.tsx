"use client"
import { useId, useRef } from "react"
import Link from "next/link"
import { AlertTriangle, ArrowRight, BookOpen, ClipboardList, Mic, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { vi } from "@/lib/i18n/vi"
import { classLanguage } from "@/lib/languages"
import { Empty, dateLabel } from "./common"
import { JoinClass } from "./groups"
import type { ClassSummary, UrgentItem } from "./student-dashboard-data"

export function JoinClassModal() {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const headingId = useId()
  const d = vi.studentV2.dashboard
  return <>
    <Button type="button" variant="outline" onClick={() => dialogRef.current?.showModal()}>
      <Plus size={16} aria-hidden="true" /> {d.joinButton.replace(/^\+\s*/, "")}
    </Button>
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      className="m-auto w-[min(92vw,30rem)] rounded-lg border border-border bg-white p-5 text-foreground backdrop:bg-black/40"
    >
      <div className="learn-list">
        <div className="learn-row">
          <h2 id={headingId} className="text-lg font-semibold">{d.joinDialogTitle}</h2>
          <Button type="button" size="sm" variant="outline" onClick={() => dialogRef.current?.close()}>{d.closeDialog}</Button>
        </div>
        <JoinClass onJoined={() => dialogRef.current?.close()} />
      </div>
    </dialog>
  </>
}

export function StudentClassesOverview({ classes, urgent }: { classes: ClassSummary[]; urgent: UrgentItem[] }) {
  const d = vi.studentV2.dashboard
  if (!classes.length) {
    return <>
      <section className="learn-box">
        <Empty title={vi.commonUi.emptyGroups}>{vi.commonUi.emptyGroupsDescription}</Empty>
      </section>
      <section className="learn-box" aria-label={vi.studentHome.joinNewClass}>
        <h2>{d.joinDialogTitle}</h2>
        <JoinClass />
      </section>
    </>
  }

  return <>
    {urgent.length > 0 && (
      <section className="learn-box" aria-label={d.urgentHeading}>
        <div className="learn-row">
          <h2 className="inline-flex items-center gap-2"><AlertTriangle size={18} aria-hidden="true" /> {d.urgentHeading}</h2>
        </div>
        {urgent.map(item => (
          <div key={`${item.kind}-${item.testId}`} className="learn-item">
            <div className="learn-row">
              <span className="learn-badge" data-tone={item.kind === "overdue" ? "bad" : "warn"}>
                {item.kind === "overdue"
                  ? d.urgentOverdue(item.groupName, item.testTitle)
                  : d.urgentDueSoon(item.groupName, item.testTitle, dateLabel(item.dueAt, true))}
              </span>
              {item.kind === "due_soon" && <Button asChild size="sm">
                <Link href={`/student/tests/${item.testId}`}>{d.openTest}</Link>
              </Button>}
            </div>
          </div>
        ))}
      </section>
    )}

    <section className="learn-list" aria-label={d.classesHeading(classes.length)}>
      <div className="learn-row">
        <h2>{d.classesHeading(classes.length)}</h2>
        <JoinClassModal />
      </div>

      <div className="student-classes-grid">
        {classes.map(c => {
          const isUrgent = c.overdueCount > 0 || c.dueSoonCount > 0
          const allClear = c.overdueCount === 0 && c.dueSoonCount === 0 && c.unsubmittedCount === 0
          return (
            <article key={c.group.id} className="student-class-card" data-urgent={isUrgent ? "true" : undefined}>
              <div className="learn-list">
                <div className="learn-row">
                  <h3>
                    <Link className="learn-link" href={`/student?group=${c.group.id}`}>{c.group.name}</Link>
                  </h3>
                  <span className="learn-badge">{classLanguage(c.group.language)}</span>
                </div>

                <div className="student-class-badges">
                  {c.overdueCount > 0 && <span className="learn-badge" data-tone="bad">{d.badgeOverdue(c.overdueCount)}</span>}
                  {c.dueSoonCount > 0 && <span className="learn-badge" data-tone="bad">{d.badgeDueSoon(c.dueSoonCount)}</span>}
                  {c.unsubmittedCount > 0 && <span className="learn-badge" data-tone="warn">{d.badgeUnsubmitted(c.unsubmittedCount)}</span>}
                  {c.newItemsCount > 0 && <span className="learn-badge" data-tone="warn">{d.badgeNew(c.newItemsCount)}</span>}
                  {allClear && <span className="learn-badge" data-tone="ok">{d.badgeAllClear}</span>}
                </div>

                <p className="learn-subtle">
                  {c.nextDeadline
                    ? d.nextDeadline(c.nextDeadline.title, dateLabel(c.nextDeadline.dueAt, true))
                    : d.noUpcomingDeadline}
                </p>
              </div>

              <div className="learn-actions">
                <Button asChild size="sm">
                  <Link href={`/student?group=${c.group.id}`}>{d.enterClass} <ArrowRight size={15} aria-hidden="true" /></Link>
                </Button>
                <Button asChild size="sm" variant="outline">
                  <Link href={`/student/materials?group=${c.group.id}`}><BookOpen size={15} aria-hidden="true" /> {d.quickMaterials}</Link>
                </Button>
                <Button asChild size="sm" variant="outline">
                  <Link href={`/student/practice?group=${c.group.id}`}><Mic size={15} aria-hidden="true" /> {d.quickPractice}</Link>
                </Button>
                <Button asChild size="sm" variant="outline">
                  <Link href={`/student/tests?group=${c.group.id}${c.unsubmittedCount > 0 ? "&filter=todo" : ""}`}>
                    <ClipboardList size={15} aria-hidden="true" /> {d.quickTests}
                  </Link>
                </Button>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  </>
}

export function ClassSubNav({ groupId, current }: { groupId: string; current: "overview" | "materials" | "practice" | "tests" }) {
  const d = vi.studentV2.dashboard
  const tabs = [
    { id: "overview" as const, label: d.tabOverview, href: `/student?group=${groupId}` },
    { id: "materials" as const, label: d.quickMaterials, href: `/student/materials?group=${groupId}` },
    { id: "practice" as const, label: d.quickPractice, href: `/student/practice?group=${groupId}` },
    { id: "tests" as const, label: d.quickTests, href: `/student/tests?group=${groupId}` },
  ]
  return (
    <div className="learn-list">
      <div className="learn-row">
        <Link className="learn-link" href="/student">{d.allClasses}</Link>
        <JoinClassModal />
      </div>
      <nav aria-label={d.classNavLabel} className="class-tabs">
        {tabs.map(tab => (
          <Link key={tab.id} href={tab.href} aria-current={current === tab.id ? "page" : undefined}>
            {tab.label}
          </Link>
        ))}
      </nav>
    </div>
  )
}
