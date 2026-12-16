import { classContext } from "@/lib/learning-data"
import { vi } from "@/lib/i18n/vi"
import { Empty, GroupTabs, PageIntro, dateLabel } from "@/components/learning/common"
import { Practice } from "@/components/learning/practice"

export default async function PracticePage({searchParams}:{searchParams:Promise<{group?:string}>}) {
  const {db,groups,group}=await classContext((await searchParams).group)
  const [chunks,materials,sessions]=group?await Promise.all([
    db.from("material_chunks").select("id,material_id,chunk_index,content").eq("group_id",group.id).order("chunk_index").limit(12),
    db.from("materials").select("id,title").eq("group_id",group.id),
    db.from("practice_sessions").select("id,mode,topic,created_at,duration_seconds").eq("group_id",group.id).order("created_at",{ascending:false}).limit(10)
  ]):[null,null,null]
  if(chunks?.error||materials?.error||sessions?.error)throw new Error(vi.pages.practice.loadError)
  const names=new Map(materials?.data?.map(m=>[m.id,m.title]))
  const examples=(chunks?.data??[]).map(c=>({id:c.id,title:names.get(c.material_id)||vi.pages.practice.material,index:c.chunk_index,content:c.content.slice(0,1200)}))
  return <main className="learn-page"><PageIntro title={vi.pages.practice.heading}>{vi.pages.practice.intro}</PageIntro>
    <GroupTabs groups={groups} active={group?.id} href="/student/practice"/>{group&&<>
      <Practice key={group.id} groupId={group.id} language={group.language} excerpts={examples}/>
      <section className="learn-box"><h2>{vi.pages.practice.recent}</h2>{sessions?.data?.length?sessions.data.map(s=><article key={s.id} className="learn-item">
        <strong>{s.topic}</strong><p className="learn-subtle">{vi.pages.practice.modes[s.mode]} · {dateLabel(s.created_at,true)} · {vi.pages.practice.seconds(s.duration_seconds)}</p>
      </article>):<Empty title={vi.pages.practice.empty}/>}</section></>}</main>
}
