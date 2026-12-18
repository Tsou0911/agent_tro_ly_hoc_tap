import { classContext } from "@/lib/learning-data"
import { vi } from "@/lib/i18n/vi"
import { Empty, GroupTabs, PageIntro, dateLabel } from "@/components/learning/common"
import { MarkDone } from "@/components/learning/materials"

const P = vi.pages.materials

/** M6-06: released materials open (audio plays inline), locked ones show only their title and why they are locked. */
export default async function MaterialsPage({ searchParams }: { searchParams: Promise<{ group?: string }> }) {
  const params = await searchParams
  const { db, groups, group } = await classContext(params.group)
  const list = group ? await db.rpc("my_materials", { p_group_id: group.id }) : null
  if (list?.error) throw new Error(P.loadError)
  const rows = list?.data ?? []
  const paths = rows.flatMap((m) => (m.file_url ? [m.file_url] : []))
  // The student's own client: Storage RLS (M6-03) only signs objects of materials visible to them.
  const signed = paths.length ? await db.storage.from("materials").createSignedUrls(paths, 3600) : null
  const urls = new Map((signed?.data ?? []).flatMap((item) => (item.path && item.signedUrl ? [[item.path, item.signedUrl] as const] : [])))
  return <main className="learn-page"><PageIntro title={P.heading}>{P.intro}</PageIntro>
    <GroupTabs groups={groups} active={group?.id} href="/student/materials"/>
    {group && <section className="learn-box">{rows.length ? rows.map((m) => {
      const url = m.file_url ? urls.get(m.file_url) : undefined
      const meta = [P.kinds[m.kind] ?? m.kind, m.duration_seconds ? P.minutes(Math.max(1, Math.round(m.duration_seconds / 60))) : null].filter(Boolean).join(" · ")
      if (!m.unlocked) {
        const reason = m.release_at && new Date(m.release_at) > new Date() ? P.opensAt(dateLabel(m.release_at, true)) : m.prerequisite_title ? P.needs(m.prerequisite_title) : P.locked
        return <article key={m.id} className="learn-item">
          <div className="learn-row"><strong>{m.title}</strong><span className="learn-badge">{P.locked}</span></div>
          <p className="learn-subtle">{meta} · {reason}</p>
        </article>
      }
      return <article key={m.id} className="learn-item">
        <div className="learn-row">
          {url ? <a className="learn-link" href={url} target="_blank" rel="noreferrer">{m.title}</a> : <strong>{m.title}</strong>}
          {m.completed && <span className="learn-badge" data-tone="ok">{P.done}</span>}
        </div>
        <p className="learn-subtle">{meta}</p>
        {m.kind === "audio" && url && <audio controls preload="none" src={url} className="w-full">{P.noAudio}</audio>}
        {!m.completed && <MarkDone materialId={m.id}/>}
      </article>
    }) : <Empty title={P.empty}/>}</section>}
  </main>
}
