import Link from "next/link"
import { Button } from "@/components/ui/button"
import { classContext } from "@/lib/learning-data"
import { vi } from "@/lib/i18n/vi"
import { withRequestLocale } from "@/lib/i18n/server"
import { GroupTabs, PageIntro, Empty, dateLabel } from "@/components/learning/common"
import { ClassSubNav } from "@/components/learning/student-dashboard"
import { TutorChat, EscalationForm } from "@/components/learning/tutor"

export default async function TutorPage({searchParams}:{searchParams:Promise<{group?:string}>}) {
  return withRequestLocale(async () => {
  const {db,groups,group}=await classContext((await searchParams).group)
  const [files,threads,lock]=group?await Promise.all([
    db.from("materials").select("id,title").eq("group_id",group.id).order("created_at",{ascending:false}),
    db.from("escalations").select("id,question,teacher_reply,created_at,status").eq("group_id",group.id).order("created_at",{ascending:false}),
    db.rpc("active_test_lock") // rule 12: RLS hides the materials and the history, so the page would look empty
  ]):[null,null,null]
  if(files?.error||threads?.error||lock?.error)throw new Error(vi.pages.tutor.loadError)
  return <main className="learn-page"><PageIntro title={vi.pages.tutor.heading}>{vi.pages.tutor.intro}</PageIntro>
    {group && <ClassSubNav groupId={group.id} current="overview" />}
    {groups.length > 1 && <GroupTabs groups={groups} active={group?.id} href="/student/tutor"/>}{lock?.data?<section className="learn-box" role="alert"><p>{vi.api.examLocked}</p>
      <div><Button asChild size="sm"><Link href={`/student/tests?group=${group?.id}`}>{vi.selfLearn.examLockedCta}</Link></Button></div></section>:group&&<>
    <div className="learn-two"><TutorChat key={group.id} groupId={group.id} language={group.language}/>
      <section className="learn-box"><h2>{vi.pages.tutor.library}</h2>
      {files?.data?.length?files.data.map(f=><p className="learn-item" key={f.id}>{f.title}</p>):<Empty title={vi.pages.tutor.noMaterialsTitle}>{vi.pages.tutor.noMaterials}</Empty>}</section></div>
    <section className="learn-box"><h2>{vi.pages.tutor.teacherThread}</h2>
      <details className="learn-details"><summary>{vi.pages.tutor.newQuestion}</summary><EscalationForm groupId={group.id}/></details>
      {threads?.data?.map(t=><article className="learn-item" key={t.id}><div className="learn-row"><strong>{t.question}</strong><span className="learn-badge" data-tone={t.status==="answered"?"ok":"warn"}>{t.status==="answered"?vi.pages.tutor.answered:vi.pages.tutor.waiting}</span></div>
        <p className="learn-subtle">{dateLabel(t.created_at,true)}</p>{t.teacher_reply&&<p className="learn-feedback">{t.teacher_reply}</p>}</article>)}
    </section></>}</main>
  })
}
