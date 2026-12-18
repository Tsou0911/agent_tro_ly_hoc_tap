import Link from "next/link"
import { AudioLines, MessagesSquare, NotebookPen } from "lucide-react"
import { classContext, mondayInVietnam } from "@/lib/learning-data"
import { GroupTabs, PageIntro, dateLabel } from "@/components/learning/common"
import { JoinClass } from "@/components/learning/groups"
import { Progress } from "@/components/learning/progress"
import { SkillMastery } from "@/components/learning/mastery"
import { ReflectionForm } from "@/components/learning/reflection"
import { StudyPlan } from "@/components/learning/study-plan"
import { isPlanItemDone, vnDate } from "@/lib/progress/planner"
import { vi } from "@/lib/i18n/vi"

export default async function StudentPage({searchParams}:{searchParams:Promise<{group?:string}>}) {
  const {db,groups,group}=await classContext((await searchParams).group)
  const {data:{user}}=await db.auth.getUser()
  const week=mondayInVietnam()
  const [aims,reflection,history,mastery]=group&&user?await Promise.all([
    db.from("aims").select("*").eq("group_id",group.id).order("end_date",{ascending:false}),
    db.from("weekly_reflections").select("*").eq("group_id",group.id).eq("student_id",user.id).eq("week_start",week).maybeSingle(),
    db.from("weekly_reflections").select("week_start,strengths,weaknesses,next_week_action,plan_goals").eq("group_id",group.id).eq("student_id",user.id).lt("week_start",week).order("week_start",{ascending:false}).limit(8),
    db.from("skill_mastery").select("skill,mastery_prob,updated_at").eq("group_id",group.id).eq("student_id",user.id)
  ]):[null,null,null,null]
  if (aims?.error||reflection?.error||history?.error||mastery?.error) throw new Error(vi.studentHome.loadFailed)
  const plan=group&&user?await studyPlan(db,group.id,user.id,week):[]
  return <main className="learn-page"><PageIntro title={vi.studentHome.title}>{vi.studentHome.intro}</PageIntro>
    <section className="learn-box" aria-label={vi.studentHome.joinNewClass}><JoinClass/></section>
    <GroupTabs groups={groups} active={group?.id} href="/student"/>
    {group&&user&&<>
      <div className="learn-two"><section className="learn-box"><h2>{vi.studentHome.aims}</h2><Progress aims={aims?.data??[]} students={[{id:user.id,name:vi.studentHome.progress}]}/></section>
        <ReflectionForm key={group.id+week} groupId={group.id} row={reflection?.data??null} week={week}/></div>
      <StudyPlan groupId={group.id} rows={plan} today={vnDate(Date.now())}/>
      <SkillMastery rows={mastery?.data??[]}/>
      <section className="learn-box"><h2>{vi.studentHome.doHeading}</h2><div className="learn-grid">{[
        {url:"tutor",icon:MessagesSquare,title:vi.studentHome.askMaterials,desc:vi.studentHome.askMaterialsDescription},
        {url:"practice",icon:AudioLines,title:vi.studentHome.skills,desc:vi.studentHome.skillsDescription},
        {url:"tests",icon:NotebookPen,title:vi.studentHome.tests,desc:vi.studentHome.testsDescription}
      ].map(({url,icon:Icon,title,desc})=><Link key={url} className="learn-question learn-card-link" href={"/student/"+url+"?group="+group.id}><Icon size={23}/><h3>{title}</h3><p className="learn-subtle">{desc}</p></Link>)}</div></section>
      {!!history?.data?.length&&<details className="learn-box learn-details"><summary>{vi.studentHome.previousWeeks}</summary>{history.data.map(r=><article className="learn-item" key={r.week_start}><strong>{vi.studentHome.weekOf}{dateLabel(r.week_start)}</strong>
        {Array.isArray(r.plan_goals)&&<p>{r.plan_goals.filter(x=>typeof x==="string").join(" · ")}</p>}
        {r.strengths&&<p>{vi.studentHome.strengths}{r.strengths}</p>}{r.weaknesses&&<p>{vi.studentHome.weaknesses}{r.weaknesses}</p>}{r.next_week_action&&<p>{vi.studentHome.nextWeek}{r.next_week_action}</p>}
      </article>)}</details>}
    </>}
  </main>
}

/** M8-11: this week's plan items with titles and done marks (events and completions read through the student's RLS). */
async function studyPlan(db:Awaited<ReturnType<typeof classContext>>["db"],groupId:string,studentId:string,week:string){
  const items=await db.from("study_plan_items").select("day,skill,minutes,material_id").eq("group_id",groupId).eq("student_id",studentId).eq("week_start",week).order("day")
  if (items.error) throw new Error(vi.studentHome.loadFailed)
  if (!items.data.length) return []
  const ids=items.data.flatMap(i=>i.material_id?[i.material_id]:[])
  const [events,completions,titles]=await Promise.all([
    db.from("activity_events").select("event_type,created_at").eq("group_id",groupId).eq("student_id",studentId).gte("created_at",new Date(Date.parse(week+"T00:00:00+07:00")).toISOString()),
    db.from("material_completions").select("material_id").eq("student_id",studentId).eq("group_id",groupId),
    ids.length?db.from("materials").select("id,title").in("id",ids):Promise.resolve({data:[],error:null}),
  ])
  if (events.error||completions.error||titles.error) throw new Error(vi.studentHome.loadFailed)
  const done=new Set((completions.data??[]).map(c=>c.material_id))
  const title=new Map((titles.data??[]).map(m=>[m.id,m.title]))
  return items.data.map(i=>({day:i.day,skill:i.skill,minutes:i.minutes,title:i.material_id?title.get(i.material_id)??null:null,
    done:isPlanItemDone(i,events.data??[],done)}))
}
