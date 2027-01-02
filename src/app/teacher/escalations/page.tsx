import { classContext } from "@/lib/learning-data"
import { vi } from "@/lib/i18n/vi"
import { withRequestLocale } from "@/lib/i18n/server"
import { GroupTabs, PageIntro, Empty, dateLabel } from "@/components/learning/common"
import { ReplyForm } from "@/components/learning/tutor"

export default async function InboxPage({searchParams}:{searchParams:Promise<{group?:string}>}) {
  return withRequestLocale(async () => {
  const {db,groups,group}=await classContext((await searchParams).group)
  const [threads,profiles]=group?await Promise.all([
    db.from("escalations").select("*").eq("group_id",group.id).order("status",{ascending:false}).order("created_at",{ascending:false}),
    db.from("profiles").select("id,full_name").eq("role","student")
  ]):[null,null]
  if(threads?.error||profiles?.error)throw new Error(vi.pages.inbox.loadError)
  const names=new Map(profiles?.data?.map(p=>[p.id,p.full_name||vi.teacherGroups.unnamedStudent]))
  return <main className="learn-page"><PageIntro title={vi.pages.inbox.heading}>{vi.pages.inbox.intro}</PageIntro>
    <GroupTabs groups={groups} active={group?.id} href="/teacher/escalations"/>
    {group&&(threads?.data?.length?threads.data.map(t=><article key={t.id} className="learn-box">
      <div className="learn-row"><strong>{names.get(t.student_id)||vi.teacherGroups.unnamedStudent}</strong><span className="learn-badge" data-tone={t.status==="open"?"warn":"ok"}>{t.status==="open"?vi.pages.inbox.open:vi.pages.inbox.answered}</span></div>
      <p className="learn-subtle">{dateLabel(t.created_at,true)}</p><h2>{t.question}</h2>
      {t.ai_context&&<details className="learn-details"><summary>{vi.pages.inbox.aiThread}</summary><p className="learn-quote learn-wrap">{t.ai_context}</p></details>}
      {t.status==="open"?<ReplyForm id={t.id}/>:<p className="learn-feedback">{t.teacher_reply}</p>}
    </article>):<Empty title={vi.pages.inbox.emptyTitle}>{vi.pages.inbox.empty}</Empty>)}</main>
  })
}
