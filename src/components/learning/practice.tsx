"use client"
import { useEffect, useRef, useState } from "react"
import { AudioLines, Headphones, Mic, PencilLine, Sparkles, Volume2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Notice, RequestError, request, useAction } from "./client"
import { createRecognizer, isRecognitionSupported, type RecognizerHandle } from "@/lib/speech/recognize"
import { voiceEnabled } from "@/lib/speech/enabled"
import { cancelSpeech, isSynthesisSupported, speak } from "@/lib/speech/speak"
import { vi } from "@/lib/i18n/vi"
import type { PracticePick } from "@/lib/progress/adaptive"

const P = vi.practice

type Mode="listening"|"speaking"|"writing"
type Turn={role:"user"|"assistant";content:string}

const choices=[
  {id:"listening" as const,label:P.modes.listening,icon:Headphones},
  {id:"speaking" as const,label:P.modes.speaking,icon:Mic},
  {id:"writing" as const,label:P.modes.writing,icon:PencilLine}
]
const voices=[
  {pattern:/english|tiếng anh/i,code:"en-US",passage:"Excuse me, does this bus stop near the library? Yes, get off after the bridge. The library is on the left, opposite the bakery."},
  {pattern:/chinese|mandarin|trung|中文/i,code:"zh-CN",passage:"请问，这趟车到图书馆吗？过桥以后下车。图书馆在左边，就在面包店的对面。"},
  {pattern:/french|pháp|français/i,code:"fr-FR",passage:"Excusez-moi, où se trouve la bibliothèque ? Traversez le pont. Elle est à gauche, en face de la boulangerie."},
  {pattern:/japan|nhật/i,code:"ja-JP",passage:"すみません、図書館はどこですか。橋を渡ってください。図書館は左側、パン屋の向かいにあります。"},
  {pattern:/korean|hàn/i,code:"ko-KR",passage:"실례합니다. 도서관은 어디에 있나요? 다리를 건너세요. 도서관은 빵집 맞은편 왼쪽에 있어요."},
  {pattern:/spanish|tây ban nha/i,code:"es-ES",passage:"Disculpe, ¿dónde está la biblioteca? Cruce el puente. Está a la izquierda, enfrente de la panadería."}
]
const prompts:Record<Mode,string>=P.prompts

export function Practice({groupId,language,excerpts,initialMode="listening",initialTopic}:{groupId:string;language:string;excerpts:{id:string;content:string;title:string;index:number}[];initialMode?:Mode;initialTopic?:string}) {
  const [mode,setMode]=useState<Mode>(initialMode)
  const [pick,setPick]=useState<PracticePick|null>(null)
  const [picks,setPicks]=useState(0)
  const suggestOp=useAction()
  // C-35: the suggestion (level + topic) applies only while its mode is selected.
  const picked=pick?.mode===mode?pick:null
  return <section className="learn-box"><h2>{P.chooseSkill}</h2><div className="learn-actions">
    {choices.map(({id,label,icon:Icon})=><Button key={id} type="button" variant={mode===id?"default":"outline"} aria-pressed={mode===id} onClick={()=>setMode(id)}><Icon size={17}/>{label}</Button>)}
    <Button type="button" variant="outline" disabled={suggestOp.pending} onClick={()=>void suggestOp.run(async()=>{
      const next=await request<PracticePick>(`practice?group_id=${encodeURIComponent(groupId)}`,undefined,"GET")
      setPick(next);setPicks(n=>n+1);setMode(next.mode)
    },"",false)}><Sparkles size={17}/>{P.suggest}</Button>
  </div>{picked&&<p className="learn-subtle" role="status">{P.suggestLine(P.modes[picked.mode],vi.mastery.levels[picked.level],P.suggestReasons[picked.reason_code])}</p>}<Notice notice={suggestOp.notice}/>
  <Exercise key={groupId+mode+(picked?"pick"+picks:"")} groupId={groupId} language={language} excerpts={excerpts} mode={mode} level={picked?.level} initialTopic={picked?picked.topic??undefined:mode===initialMode?initialTopic:undefined}/></section>
}
function Exercise({groupId,language,excerpts,mode,level,initialTopic}:{groupId:string;language:string;excerpts:{id:string;content:string;title:string;index:number}[];mode:Mode;level?:PracticePick["level"];initialTopic?:string}) {
  const op=useAction()
  const sample=voices.find(v=>v.pattern.test(language))
  const [lang,setLang]=useState(sample?.code??"en-US")
  const [source,setSource]=useState(excerpts[0]?.id??"sample")
  const [custom,setCustom]=useState(sample?.passage??"")
  const [topic,setTopic]=useState(initialTopic||prompts[mode])
  const [input,setInput]=useState("")
  const [turns,setTurns]=useState<Turn[]>([])
  const [speaking,setSpeaking]=useState(false)
  const [heard,setHeard]=useState(false)
  const [recognizing,setRecognizing]=useState(false)
  const [supported,setSupported]=useState({speaker:false,mic:false})
  const [voiceError,setVoiceError]=useState("")
  const [feedback,setFeedback]=useState("")
  const [noAi,setNoAi]=useState(false)
  const [started,setStarted]=useState(false)
  const capture=useRef<RecognizerHandle|null>(null)
  const segment=useRef<number|null>(null)
  const seconds=useRef(0)
  const since=useRef(0)
  const session=useRef("")
  const speakingNow=useRef(false)
  const playToken=useRef(0)
  const mounted=useRef(true)
  const excerpt=excerpts.find(e=>e.id===source)
  const passage=excerpt?.content??custom
  function sessionId(){if(!session.current)session.current=crypto.randomUUID();return session.current}
  useEffect(()=>{
    mounted.current=true
    setSupported({speaker:isSynthesisSupported(),mic:isRecognitionSupported()})
    since.current=Date.now()
    return ()=>{mounted.current=false;capture.current?.stop();capture.current=null;cancelSpeech()}
  },[])
  async function begin() {
    if(started)return
    await request("practice",{action:"begin",group_id:groupId,session_id:sessionId()})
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
  function reset() {
    setFeedback("");setInput("");setTurns([]);setHeard(false);setStarted(false);setVoiceError("")
    session.current="";since.current=Date.now();seconds.current=0
  }
  if(feedback)return <div className="learn-list"><h3>{P.feedbackHeading}</h3>{noAi&&<p className="learn-subtle" role="note">{P.noAiLabel}</p>}<p className="learn-feedback">{feedback}</p><div><Button type="button" variant="outline" onClick={reset}>{P.again}</Button></div></div>
  const fullText=turns.map(t=>(t.role==="user"?P.me:P.partnerPrefix)+t.content).concat(input.trim()?[P.me+input.trim()]:[]).join("\n")
  return <div className="learn-form">
    <label>{P.topic(language)}<textarea value={topic} onChange={e=>setTopic(e.target.value)} maxLength={500} rows={2}/></label>
    {mode!=="writing"&&<label>{P.voiceLanguage}<select value={lang} onChange={e=>setLang(e.target.value)}>{[["en-US","English"],["zh-CN","中文"],["fr-FR","Français"],["ja-JP","日本語"],["ko-KR","한국어"],["es-ES","Español"],["de-DE","Deutsch"],["vi-VN","Tiếng Việt"]].map(([v,l])=><option value={v} key={v}>{l}</option>)}</select></label>}
    {mode==="listening"&&<>
      <label>{P.listenSource}<select value={source} onChange={e=>{if(supported.speaker)stopSound();setSource(e.target.value);setHeard(false)}}>{excerpts.map(ex=><option key={ex.id} value={ex.id}>{P.excerptOption(ex.title,ex.index)}</option>)}<option value="sample">{P.customOption}</option></select></label>
      {source==="sample"&&<details className="learn-details" open={!sample||undefined}><summary>{P.customSummary}</summary><label>{P.customText}<textarea value={custom} onChange={e=>{setCustom(e.target.value);setHeard(false)}} maxLength={1600}/></label></details>}
      <div><Button type="button" variant="outline" disabled={!supported.speaker||!passage.trim()} onClick={()=>speaking?stopSound():play(passage)}><Headphones size={17}/>{speaking?P.stop:heard?P.replay:P.play}</Button></div>
      {!supported.speaker&&<p className="learn-subtle">{P.noSynthesis}</p>}
      {excerpt&&<details className="learn-details"><summary>{P.transcript}</summary><p className="learn-quote">{excerpt.content}</p></details>}
    </>}
    {mode==="speaking"&&!started&&<div><Button type="button" disabled={op.pending} onClick={()=>void op.run(begin,"",false)}><AudioLines size={17}/> {P.startConversation}</Button></div>}
    {turns.map((t,i)=><div key={i} className={t.role==="assistant"?"learn-feedback":"learn-quote"}><strong>{t.role==="user"?P.you:P.partner}</strong><p>{t.content}</p>
      {t.role==="assistant"&&supported.speaker&&<button type="button" className="learn-link inline-flex items-center gap-1" onClick={()=>play(t.content)}><Volume2 size={16}/> {P.listenReply}</button>}</div>)}
    {(mode!=="speaking"||started)&&<>
      <label>{mode==="writing"?P.yourWriting:mode==="listening"?P.yourNotes:P.yourLine}<textarea value={input} onChange={e=>setInput(e.target.value)} maxLength={3500} rows={4}/></label>
      {mode==="speaking"&&<><div className="learn-actions">{voiceEnabled()&&<Button type="button" variant="outline" disabled={op.pending||!supported.mic} onClick={()=>void op.run(async()=>mic(),"",false)}><Mic size={16}/>{recognizing?P.stopRecording:P.useMic}</Button>}
        <Button type="button" variant="outline" disabled={op.pending||recognizing||!input.trim()||!topic.trim()||turns.length>=16} onClick={()=>void op.run(async()=>{
          const content=input.trim()
          const {reply}=await request<{reply:string}>("practice",{action:"roleplay",group_id:groupId,topic,level,input_summary:content,history:turns.slice(-8)})
          setTurns(list=>[...list,{role:"user",content},{role:"assistant",content:reply}]);setInput("")
        },"",false)}>{P.sendLine}</Button></div>
        {voiceEnabled()&&<p className="learn-subtle">{supported.mic?P.micCounts:P.noRecognition}</p>}</>}
      <div><Button type="button" disabled={op.pending||recognizing||!topic.trim()||(!input.trim()&&!turns.length)||(mode==="listening"&&!heard)} onClick={()=>void op.run(async()=>{
        const result=await request<{feedback:string;no_ai?:boolean}>("practice",{group_id:groupId,session_id:sessionId(),mode,topic,level,input_summary:mode==="speaking"?fullText.slice(-3500):input.trim(),duration_seconds:Math.floor(mode==="speaking"?seconds.current:(Date.now()-since.current)/1000)})
        if(!result.feedback)throw new RequestError(P.noFeedback)
        setNoAi(Boolean(result.no_ai))
        setFeedback(result.feedback)
      })}>{op.pending?P.processing:P.finish}</Button></div>
    </>}
    {voiceError&&<p role="alert" className="learn-msg" data-error="true">{voiceError}</p>}<Notice notice={op.notice}/>
  </div>
}
