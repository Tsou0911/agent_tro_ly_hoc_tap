import Link from "next/link"
import { classContext } from "@/lib/learning-data"
import { readAll } from "@/lib/api";
import { formatBlanks, formatGapKey } from "@/lib/exam/answers"
import { vi } from "@/lib/i18n/vi"
import { withRequestLocale } from "@/lib/i18n/server"
import { GroupTabs, PageIntro, Empty, dateLabel } from "@/components/learning/common"
import { TestBuilder } from "@/components/learning/tests/test-builder"
import { DeleteTest, FixKey, Grade, Publish } from "@/components/learning/tests/teacher-actions"

export default async function TeacherTests({searchParams}:{searchParams:Promise<{group?:string}>}) {
  return withRequestLocale(async () => {
  const {db,groups,group}=await classContext((await searchParams).group)
  const tests=group?await db.from("tests").select("*").eq("group_id",group.id).order("created_at",{ascending:false}):null
  const ids=tests?.data?.map(t=>t.id)??[]
  const [questions,attempts,students,sessions,sections]=ids.length?await Promise.all([
    readAll((a,b)=>db.from("test_questions").select("*").in("test_id",ids).order("order_index").order("id").range(a,b)),
    readAll((a,b)=>db.from("test_attempts").select("*").in("test_id",ids).order("submitted_at",{ascending:false}).order("id").range(a,b)),
    db.from("profiles").select("id,full_name").eq("role","student"),
    readAll((a,b)=>db.from("exam_sessions").select("id,test_id,student_id,recordings").in("test_id",ids).eq("status","submitted").order("id").range(a,b)),
    readAll((a,b)=>db.from("test_sections").select("id,order_index").in("test_id",ids).order("id").range(a,b))
  ]):[null,null,null,null,null]
  if(tests?.error||students?.error)throw new Error(vi.pages.teacherTests.loadError)
  // M7-05: spoken answers play through 15-minute signed URLs (Storage policy exam_recordings_teacher_read); a missing object just has no player.
  const recordings=new Map((sessions??[]).flatMap(s=>Object.entries(s.recordings&&typeof s.recordings==="object"&&!Array.isArray(s.recordings)?s.recordings:{})
    .flatMap(([q,path])=>typeof path==="string"?[[`${s.test_id}:${s.student_id}:${q}`,path] as const]:[])))
  const signed=recordings.size?await db.storage.from("exam-recordings").createSignedUrls([...new Set(recordings.values())],900):null
  const urls=new Map(signed?.data?.flatMap(u=>u.path&&u.signedUrl&&!u.error?[[u.path,u.signedUrl] as const]:[])??[])
  // Numbered as in the exam: questions outside a section first, then section by section.
  const place=new Map(sections?.map(s=>[s.id,s.order_index]))
  const names=new Map(students?.data?.map(s=>[s.id,s.full_name||vi.teacherGroups.unnamedStudent]))
  return <main className="learn-page"><PageIntro title={vi.pages.teacherTests.heading}>{vi.pages.teacherTests.intro}</PageIntro>
    <GroupTabs groups={groups} active={group?.id} href="/teacher/tests"/>{group&&<>
    <details key={group.id} className="learn-box learn-details"><summary>{vi.pages.teacherTests.newTest}</summary><TestBuilder groupId={group.id}/></details>
    {!ids.length&&<Empty title={vi.pages.teacherTests.empty}/>}
    {tests?.data?.map(t=>{
      const qs=questions?.filter(q=>q.test_id===t.id).sort((a,b)=>(place.get(a.section_id??"")??0)-(place.get(b.section_id??"")??0))??[]
      const submissions=attempts?.filter(a=>a.test_id===t.id)??[]
      return <section key={t.id} className="learn-box"><div className="learn-row"><h2>{t.title}</h2><span className="learn-badge" data-tone={t.is_published?"ok":"warn"}>{t.is_published?vi.pages.teacherTests.published:vi.pages.teacherTests.draft}</span></div>
        <p className="learn-subtle">{vi.pages.teacherTests.meta(qs.length,submissions.length)}{t.due_date&&vi.pages.teacherTests.due(dateLabel(t.due_date,true))}</p>
        {t.lockdown!=="off"&&<div><Link className="learn-link" href={`/teacher/tests/${t.id}/integrity`}>{vi.integrity.link}</Link></div>}
        {!t.is_published&&<Publish id={t.id}/>}<details className="learn-details"><summary>{vi.pages.teacherTests.keyHeading}</summary>{qs.map((q,i)=><article key={q.id} className="learn-item"><strong>{i+1}. {q.prompt}</strong><p>{[q.question_type==="gap_fill"&&q.correct_answer?formatGapKey(q.correct_answer):q.correct_answer,q.rubric].filter(Boolean).join(" · ")} · {vi.pages.teacherTests.points(q.points)}</p>{q.correct_answer!==null&&<FixKey question={q}/>}</article>)}</details>
        {!submissions.length&&<DeleteTest id={t.id} title={t.title}/>}
        {submissions.map(a=>{
          const answers=a.answers&&typeof a.answers==="object"&&!Array.isArray(a.answers)?a.answers:{}
          return <details key={a.id} className="learn-item learn-details"><summary>{names.get(a.student_id)||vi.teacherGroups.unnamedStudent} · {a.teacher_score??a.auto_score}/100 · {a.status==="graded"?vi.pages.teacherTests.graded:vi.pages.teacherTests.awaiting}</summary>
            <div className="learn-list"><p className="learn-subtle">{vi.pages.teacherTests.submittedAt(dateLabel(a.submitted_at,true))}</p>{qs.map((q,i)=>{const audio=urls.get(recordings.get(`${a.test_id}:${a.student_id}:${q.id}`)??"");return <div className="learn-quote" key={q.id}><strong>{i+1}. {q.prompt}</strong>{audio&&<audio controls preload="none" src={audio} aria-label={vi.pages.teacherTests.recording} className="w-full"/>}<p className="learn-wrap">{(q.question_type==="gap_fill"&&formatBlanks(String(answers[q.id]??"")))||String(answers[q.id]??vi.pages.teacherTests.unanswered)}</p>{q.rubric&&<p className="learn-subtle">{q.correct_answer?`${vi.tests.draft.explanation}: ${q.rubric}`:vi.pages.teacherTests.rubric(q.rubric)}</p>}</div>})}
            <Grade id={a.id} score={a.teacher_score}/></div></details>
        })}</section>
    })}</>}</main>
  })
}
