"use client"
import { useCallback, useEffect, useRef, useState, type RefObject } from "react"
import { AudioLines, BookOpen, Headphones, Mic, PencilLine, Sparkles, Volume2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Notice, RequestError, request, useAction } from "./client"
import { createRecognizer, isRecognitionSupported, type RecognizerHandle } from "@/lib/speech/recognize"
import { voiceEnabled } from "@/lib/speech/enabled"
import { cancelSpeech, isSynthesisSupported, speak } from "@/lib/speech/speak"
import { vi } from "@/lib/i18n/vi"
import { LANGUAGES, SAMPLE_PASSAGES, classLanguage, findLanguage } from "@/lib/languages"
import { MAX_PART_CHARS } from "@/lib/rag/passage"
import { Mewmew, type Hint, type MewmewMemory } from "./mewmew"
import { noteKey, Notes, useNote } from "./notes"
import { Reading, type ReadingMaterial, type ReadingPracticeSets } from "./reading"
import { Translatable } from "./translatable"
import type { PracticePick } from "@/lib/progress/adaptive"

const P = vi.practice

type Mode="listening"|"speaking"|"writing"
type Excerpt={id:string;materialId:string;content:string;title:string;index:number}
type Turn={role:"user"|"assistant";content:string}

export function Practice({groupId,userId,materials,practiceSets,language,excerpts,initialMode="listening",initialTopic,examLocked,hints,memory}:{groupId:string;userId:string;materials:ReadingMaterial[];practiceSets?:ReadingPracticeSets;language:string;excerpts:Excerpt[];hints:Hint[];memory?:MewmewMemory;initialMode?:Mode|"reading";initialTopic?:string;examLocked:boolean}) {
  const choices=[
    {id:"listening" as const,label:P.modes.listening,icon:Headphones},
    {id:"speaking" as const,label:P.modes.speaking,icon:Mic},
    {id:"reading" as const,label:P.modes.reading,icon:BookOpen},
    {id:"writing" as const,label:P.modes.writing,icon:PencilLine}
  ]
  const [mode,setMode]=useState<Mode|"reading">(initialMode)
  const [pick,setPick]=useState<PracticePick|null>(null)
  const unsaved=useRef(false)
  const mayLeave=()=>!unsaved.current||window.confirm(P.confirmLeave)
  const [picks,setPicks]=useState(0)
  const suggestOp=useAction()
  const [lockedNow,setLockedNow]=useState(false) // here, not in Exercise: changing skill must not bring the hints back during an exam
  // C-35: the suggestion (level + topic) applies only while its mode is selected.
  const picked=pick?.mode===mode?pick:null
  return <section className="learn-box"><h2>{P.chooseSkill}</h2><div className="learn-actions">
    {choices.map(({id,label,icon:Icon})=><Button key={id} type="button" variant={mode===id?"default":"outline"} aria-pressed={mode===id} onClick={()=>{if(id!==mode&&mayLeave())setMode(id)}}><Icon size={17}/>{label}</Button>)}
    <Button type="button" variant="outline" disabled={suggestOp.pending} onClick={()=>mayLeave()&&void suggestOp.run(async()=>{
      const next=await request<PracticePick>(`practice?group_id=${encodeURIComponent(groupId)}`,undefined,"GET")
      setPick(next);setPicks(n=>n+1);setMode(next.mode)
    },"",false)}><Sparkles size={17}/>{P.suggest}</Button>
  </div>{picked&&<p className="learn-subtle" role="status">{P.suggestLine(P.modes[picked.mode],vi.mastery.levels[picked.level],P.suggestReasons[picked.reason_code])}</p>}<Notice notice={suggestOp.notice}/>
  {mode==="reading"?<Reading groupId={groupId} userId={userId} language={language} materials={materials} practiceSets={practiceSets} locked={examLocked||lockedNow} onLocked={()=>setLockedNow(true)} hints={hints} memory={memory}/>
  :<Exercise key={groupId+mode+(picked?"pick"+picks:"")} groupId={groupId} userId={userId} language={language} excerpts={excerpts} mode={mode} unsaved={unsaved} level={picked?.level} initialTopic={picked?picked.topic??undefined:mode===initialMode?initialTopic:undefined} examLocked={examLocked||lockedNow} onLocked={()=>setLockedNow(true)} hints={hints} memory={memory}/>}</section>
}
function Exercise({groupId,userId,language,excerpts,mode,unsaved,level,initialTopic,examLocked,onLocked,hints,memory}:{groupId:string;userId:string;language:string;excerpts:Excerpt[];hints:Hint[];memory?:MewmewMemory;onLocked:()=>void;mode:Mode;unsaved:RefObject<boolean>;level?:PracticePick["level"];initialTopic?:string;examLocked:boolean}) {
  const prompts:Record<Mode,string>=P.prompts
  const op=useAction()
  const classLang=findLanguage(language)?.code??"en-US"
  const sample=findLanguage(language)?SAMPLE_PASSAGES[classLang]:undefined
  const [lang,setLang]=useState<string>(classLang)
  const [source,setSource]=useState(excerpts[0]?.id??"sample")
  const [custom,setCustom]=useState(sample??"")
  const [topic,setTopic]=useState(initialTopic||prompts[mode])
  const [input,setInput]=useState("")
  const [turns,setTurns]=useState<Turn[]>([])
  const [speaking,setSpeaking]=useState(false)
  const [heard,setHeard]=useState(false)
  const [recognizing,setRecognizing]=useState(false)
  const [supported,setSupported]=useState({speaker:false,mic:false})
  const [voiceError,setVoiceError]=useState("")
  const [feedback,setFeedback]=useState("")
  const [feedbackVi,setFeedbackVi]=useState<string|null>(null)
  const [noAi,setNoAi]=useState(false)
  const [started,setStarted]=useState(false)
  const [recorded,setRecorded]=useState(false)
  const [pasted,setPasted]=useState("")
  const [sessionId,setSessionId]=useState("")
  const capture=useRef<RecognizerHandle|null>(null)
  const segment=useRef<number|null>(null)
  const seconds=useRef(0)
  const since=useRef(0)
  const speakingNow=useRef(false)
  const playToken=useRef(0)
  const mounted=useRef(true)
  const excerpt=excerpts.find(e=>e.id===source)
  const passage=excerpt?.content??custom
  useEffect(()=>{
    mounted.current=true
    setSupported({speaker:isSynthesisSupported(),mic:isRecognitionSupported()})
    since.current=Date.now()
    setSessionId(crypto.randomUUID())
    return ()=>{mounted.current=false;capture.current?.stop();capture.current=null;cancelSpeech()}
  },[])
  useEffect(()=>{unsaved.current=!feedback&&Boolean(input.trim()||turns.length);return ()=>{unsaved.current=false}},[unsaved,feedback,input,turns])
  async function begin() {
    if(started)return
    await request("practice",{action:"begin",group_id:groupId,session_id:sessionId})
    setStarted(true)
  }
  function play(text:string) {
    if(!supported.speaker||!text)return
    const token=++playToken.current
    setVoiceError("")
    speakingNow.current=true
    setSpeaking(true)
    void speak(text,{lang,rate:0.92}).then(
      completed=>{
        if(!mounted.current||playToken.current!==token)return
        speakingNow.current=false
        setSpeaking(false)
        if(completed&&mode==="listening")setHeard(true)
      },
      ()=>{
        if(!mounted.current||playToken.current!==token)return
        speakingNow.current=false
        setSpeaking(false)
        setVoiceError(P.playFailed)
      },
    )
  }
  function stopSound(){playToken.current+=1;cancelSpeech();speakingNow.current=false;setSpeaking(false)}
  function mic(){
    if(recognizing){capture.current?.stop();return}
    if(!isRecognitionSupported())return
    if(speakingNow.current)stopSound()
    let recognized=false
    const rec=createRecognizer({
      lang,
      onResult:transcript=>{
        if(!mounted.current)return
        recognized=true
        setInput(prev=>(prev+" "+transcript).trim().slice(0,3500))
      },
      onEnd:()=>{
        capture.current=null
        if(!mounted.current)return
        if(segment.current!==null&&recognized)seconds.current+=(Date.now()-segment.current)/1000
        segment.current=null
        setRecognizing(false)
      },
      onError:error=>{
        if(!mounted.current)return
        setVoiceError(error==="not-allowed"?P.micDenied:P.noSpeech)
      },
    })
    if(!rec)return
    capture.current=rec
    setVoiceError("")
    rec.start()
    segment.current=Date.now()
    setRecognizing(true)
  }
  // The form with the button just pressed is gone: go on from the feedback.
  const feedbackHeading=useCallback((el:HTMLHeadingElement|null)=>el?.focus(),[])
  function reset() {
    setFeedback("");setInput("");setTurns([]);setHeard(false);setStarted(false);setVoiceError("")
    setSessionId(crypto.randomUUID());setRecorded(false);since.current=Date.now();seconds.current=0
  }
  const fullText=turns.map(t=>(t.role==="user"?P.me:P.partnerPrefix)+t.content).concat(input.trim()?[P.me+input.trim()]:[]).join("\n")
  const material=mode==="listening"?excerpt:undefined
  const notes=useNote(noteKey(userId,groupId,mode,material?.materialId))
  const ownText=mode==="listening"?(excerpt?"":custom):pasted
  const mewmew=<Mewmew groupId={groupId} language={language} locked={examLocked} onLocked={onLocked} memory={memory} hints={[...hints.filter(h=>h.material_id&&h.material_id===material?.materialId),...hints.filter(h=>!h.material_id)]} mood={recorded?{kind:"practice_done"}:null}
    blocked={ownText.length>MAX_PART_CHARS?vi.mewmew.pastedTooLong(ownText.length,MAX_PART_CHARS):undefined}
    context={sessionId?{kind:"practice",session_id:sessionId,mode,topic:topic.trim()||prompts[mode],work:mode==="speaking"?fullText.slice(-3500):input,
      ...(material?{material_id:material.materialId,chunk_index:material.index}:ownText.trim()&&{pasted:ownText}),...(notes.note.trim()&&{note:notes.note.slice(-2000)})}:null}/>
  return <div className="mewmew-layout">{feedback?<div className="learn-list"><h3 tabIndex={-1} ref={feedbackHeading}>{P.feedbackHeading}</h3>{noAi&&<p className="learn-subtle" role="note">{P.noAiLabel}</p>}<Translatable className="learn-feedback" text={feedback} translation={feedbackVi} lang={feedbackVi?findLanguage(language)?.code:undefined}/><div><Button type="button" variant="outline" onClick={reset}>{P.again}</Button></div></div>
  :<div className="learn-form">
    <label>{P.topic(classLanguage(language))}<textarea value={topic} onChange={e=>setTopic(e.target.value)} maxLength={500} rows={2}/></label>
    {mode!=="writing"&&<label>{P.voiceLanguage}<select value={lang} onChange={e=>setLang(e.target.value)}>{LANGUAGES.map(l=><option value={l.code} key={l.code}>{l.native}</option>)}</select></label>}
    {mode==="listening"&&<>
      <label>{P.listenSource}<select value={source} onChange={e=>{if(supported.speaker)stopSound();setSource(e.target.value);setHeard(false)}}>{excerpts.map(ex=><option key={ex.id} value={ex.id}>{P.excerptOption(ex.title,ex.index)}</option>)}<option value="sample">{P.customOption}</option></select></label>
      {source==="sample"&&<details className="learn-details" open={!sample||undefined}><summary>{P.customSummary}</summary><label>{P.customText}<textarea value={custom} onChange={e=>{setCustom(e.target.value);setHeard(false)}} maxLength={1600}/></label></details>}
      <div><Button type="button" variant="outline" disabled={!supported.speaker||!passage.trim()} onClick={()=>speaking?stopSound():play(passage)}><Headphones size={17}/>{speaking?P.stop:heard?P.replay:P.play}</Button></div>
      {!supported.speaker&&<p className="learn-subtle">{P.noSynthesis}</p>}
      {excerpt&&<details className="learn-details"><summary>{P.transcript}</summary><p className="learn-quote">{excerpt.content}</p></details>}
    </>}
    {mode!=="listening"&&!examLocked&&<details className="learn-details"><summary>{vi.mewmew.pasted}</summary><label>{vi.mewmew.pastedHint}<textarea value={pasted} onChange={e=>setPasted(e.target.value)} rows={4} aria-invalid={pasted.length>MAX_PART_CHARS}/></label>
      {pasted.length>MAX_PART_CHARS&&<p className="learn-msg" data-error="true" role="alert">{vi.mewmew.pastedTooLong(pasted.length,MAX_PART_CHARS)}</p>}</details>}
    {mode==="speaking"&&!started&&<div><Button type="button" disabled={op.pending} onClick={()=>void op.run(begin,"",false)}><AudioLines size={17}/> {P.startConversation}</Button></div>}
    {turns.map((t,i)=><div key={i} className={t.role==="assistant"?"learn-feedback":"learn-quote"}><strong>{t.role==="user"?P.you:P.partner}</strong><p>{t.content}</p>
      {t.role==="assistant"&&supported.speaker&&<button type="button" className="learn-link inline-flex items-center gap-1" onClick={()=>play(t.content)}><Volume2 size={16}/> {P.listenReply}</button>}</div>)}
    {(mode!=="speaking"||started)&&<>
      <label>{mode==="writing"?P.yourWriting:mode==="listening"?P.yourNotes:P.yourLine}<textarea value={input} onChange={e=>setInput(e.target.value)} maxLength={3500} rows={4}/></label>
      {mode==="speaking"&&<><div className="learn-actions">{voiceEnabled()&&<Button type="button" variant="outline" disabled={op.pending||!supported.mic} onClick={()=>void op.run(async()=>mic(),"",false)}><Mic size={16}/>{recognizing?P.stopRecording:P.useMic}</Button>}
        <Button type="button" variant="outline" disabled={op.pending||recognizing||!input.trim()||!topic.trim()||turns.length>=16} onClick={()=>void op.run(async()=>{
          const content=input.trim()
          const {reply}=await request<{reply:string}>("practice",{action:"roleplay",group_id:groupId,topic,level,input_summary:content,history:turns.slice(-8).map(t=>({...t,content:t.content.slice(0,2000)}))})
          setTurns(list=>[...list,{role:"user",content},{role:"assistant",content:reply}]);setInput("")
        },"",false)}>{P.sendLine}</Button></div>
        {voiceEnabled()&&<p className="learn-subtle">{supported.mic?P.micCounts:P.noRecognition}</p>}</>}
      <div><Button type="button" disabled={op.pending||recognizing||!topic.trim()||(!input.trim()&&!turns.length)||(mode==="listening"&&supported.speaker&&!heard&&!voiceError)} onClick={()=>void op.run(async()=>{
        const result=await request<{feedback:string;feedback_vi?:string|null;no_ai?:boolean;recorded:boolean}>("practice",{group_id:groupId,session_id:sessionId,mode,topic,level,input_summary:mode==="speaking"?fullText.slice(-3500):input.trim(),duration_seconds:Math.max(0,Math.min(14_400,Math.floor(mode==="speaking"?seconds.current:(Date.now()-since.current)/1000)))})
        if(!result.feedback)throw new RequestError(P.noFeedback)
        setNoAi(Boolean(result.no_ai))
        setFeedbackVi(result.feedback_vi??null)
        setRecorded(result.recorded)
        setFeedback(result.feedback)
      })}>{op.pending?P.processing:P.finish}</Button></div>
    </>}
    {!examLocked&&<Notes {...notes}/>}
    {voiceError&&<p role="alert" className="learn-msg" data-error="true">{voiceError}</p>}<Notice notice={op.notice}/>
  </div>}{mewmew}</div>
}
