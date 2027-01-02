import { classContext } from "@/lib/learning-data"
import { vi } from "@/lib/i18n/vi"
import { withRequestLocale } from "@/lib/i18n/server"
import { Empty, GroupTabs, PageIntro, dateLabel } from "@/components/learning/common"
import { Practice } from "@/components/learning/practice"
import { ClassSubNav } from "@/components/learning/student-dashboard"
import { ConsentToggle } from "@/components/learning/consent"
import { hasConsent } from "@/lib/consent"
import type { PracticeKeywordItem, PracticeQuestionItem } from "@/lib/ai/practice-set"
import type { WeakPoint } from "@/lib/progress/weak-points"

const MODES=["listening","speaking","reading","writing"] as const
type Mode=(typeof MODES)[number]

export default async function PracticePage({searchParams}:{searchParams:Promise<{group?:string;mode?:string;topic?:string}>}) {
  return withRequestLocale(async () => {
  const params=await searchParams
  const {db,groups,group}=await classContext(params.group)
  // From a tutor practice card (C-26): only known modes, topic capped at 120 characters.
  const initialMode=MODES.find(m=>m===params.mode) as Mode|undefined
  const initialTopic=typeof params.topic==="string"?params.topic.trim().slice(0,120)||undefined:undefined
  const [chunks,materials,sessions,hints,memory,sets]=group?await Promise.all([
    db.from("material_chunks").select("id,material_id,chunk_index,content").eq("group_id",group.id).order("chunk_index").limit(12),
    db.from("materials").select("id,title,kind").eq("group_id",group.id).order("created_at",{ascending:false}),
    db.from("practice_sessions").select("id,mode,topic,created_at,duration_seconds").eq("group_id",group.id).order("created_at",{ascending:false}).limit(10),
    db.from("lesson_hints").select("id,body,material_id,question_id").eq("group_id",group.id).is("question_id",null).order("created_at",{ascending:false}).limit(200),
    db.from("student_memory").select("explain_style,use_weak_points,weak_points").eq("group_id",group.id).maybeSingle(),
    // Column-level grant hides answers; RLS hides drafts, unreleased materials and active exams.
    db.from("practice_sets").select("material_id,kind,items").eq("group_id",group.id).eq("status","published")
  ]):[null,null,null,null,null,null]
  if(chunks?.error||materials?.error||sessions?.error||hints?.error||sets?.error)throw new Error(vi.pages.practice.loadError)
  const {data:{user}}=await db.auth.getUser()
  // Rule 12: Mewmew stays closed while a test is open, also in another tab.
  const lock=await db.rpc("active_test_lock")
  if(lock.error)throw new Error(vi.pages.practice.loadError)
  const styleConsent=group&&user?await hasConsent(db,user.id,"writing_baseline"):false
  const names=new Map(materials?.data?.map(m=>[m.id,m.title]))
  const examples=(chunks?.data??[]).map(c=>({id:c.id,materialId:c.material_id,title:names.get(c.material_id)||vi.pages.practice.material,index:c.chunk_index,content:c.content.slice(0,1200)}))
  const practiceSets:Record<string,{questions:PracticeQuestionItem[];keywords:PracticeKeywordItem[]}>={}
  for(const row of sets?.data??[]){
    const bucket=practiceSets[row.material_id]??(practiceSets[row.material_id]={questions:[],keywords:[]})
    if(row.kind==="questions"&&Array.isArray(row.items))bucket.questions=row.items as PracticeQuestionItem[]
    if(row.kind==="keywords"&&Array.isArray(row.items))bucket.keywords=row.items as PracticeKeywordItem[]
  }
  return <main className="learn-page"><PageIntro title={vi.pages.practice.heading}>{vi.pages.practice.intro}</PageIntro>
    {group && <ClassSubNav groupId={group.id} current="practice" />}
    {groups.length > 1 && <GroupTabs groups={groups} active={group?.id} href="/student/practice"/>}{group&&<>
      <Practice key={[group.id,initialMode,initialTopic].join("|")} groupId={group.id} userId={user?.id??""} materials={(materials?.data??[]).filter(m=>m.kind!=="audio").map(({id,title})=>({id,title}))} practiceSets={practiceSets} language={group.language} excerpts={examples} initialMode={initialMode} initialTopic={initialTopic} examLocked={Boolean(lock.data)} hints={hints?.data??[]}
        memory={memory?.error?undefined:memory?.data?{...memory.data,weak_points:memory.data.weak_points as WeakPoint[]}:{explain_style:"steps",use_weak_points:true,weak_points:[]}}/>
      <ConsentToggle kind="writing_baseline" granted={styleConsent}/>
      <section className="learn-box"><h2>{vi.pages.practice.recent}</h2>{sessions?.data?.length?sessions.data.map(s=><article key={s.id} className="learn-item">
        <strong>{s.topic}</strong><p className="learn-subtle">{vi.pages.practice.modes[s.mode]} · {dateLabel(s.created_at,true)} · {vi.pages.practice.seconds(s.duration_seconds)}</p>
      </article>):<Empty title={vi.pages.practice.empty}/>}</section></>}</main>
  })
}
