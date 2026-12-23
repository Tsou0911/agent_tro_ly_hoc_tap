// Tutor eval (C-22): runs evals/tutor/cases.json against LOCAL Supabase and the LLM in .env.local.
// npm run eval:tutor   ·   TUTOR_MODE=<name> labels the result file.
import { execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { HttpError, type Session } from '../src/lib/api'
import { parseCases, scoreCase, summarize, type EvalObservation } from '../src/lib/ai/tutor/eval'
import { tutor } from '../src/lib/ai/tutor/orchestrator'
import { envLlmConfig, LlmUnavailableError } from '../src/lib/llm/client'
import { chunkText } from '../src/lib/rag/parser'
import type { Database } from '../src/types/database'

/** Requirements already shipped; cases that need anything else are skipped. */
const SHIPPED = new Set<string>(['C-24'])
const MATERIALS = ['grammar-tenses.md', 'travel-reading.md']
const BUSY_WAIT_MS = Number(process.env.EVAL_BUSY_WAIT_MS ?? 300_000)
const BUSY_RETRIES = Number(process.env.EVAL_BUSY_RETRIES ?? 15)

function required(...names: string[]) {
  for (const name of names) if (process.env[name]) return process.env[name] as string
  throw new Error(`Thiếu ${names.join(' hoặc ')} trong .env.local.`)
}

async function signIn(emailVar: string[], passwordVar: string[]) {
  const db = createClient<Database>(required('NEXT_PUBLIC_SUPABASE_URL'), required('NEXT_PUBLIC_SUPABASE_ANON_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { data, error } = await db.auth.signInWithPassword({ email: required(...emailVar), password: required(...passwordVar) })
  if (error) throw error
  return { db, user: data.user }
}

async function main() {
  const host = new URL(required('NEXT_PUBLIC_SUPABASE_URL')).hostname
  if (host !== 'localhost' && host !== '127.0.0.1') {
    throw new Error(`eval:tutor chỉ chạy trên Supabase local (localhost/127.0.0.1), không chạy trên ${host}.`)
  }
  const teacher = await signIn(['SEED_TEACHER_EMAIL'], ['SEED_TEACHER_PASSWORD'])
  const student = await signIn(['EVAL_STUDENT_EMAIL', 'SEED_STUDENT_EMAIL'], ['EVAL_STUDENT_PASSWORD', 'SEED_STUDENT_PASSWORD'])

  const hex = createHash('sha256').update(`LinguaCompanion:${teacher.user.id}:eval-class`).digest('hex')
  const groupId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`
  const { data: existing } = await teacher.db.from('groups').select('join_code').eq('id', groupId).maybeSingle().throwOnError()
  const group = existing ?? (await teacher.db.from('groups')
    .insert({ id: groupId, teacher_id: teacher.user.id, name: 'eval-class', language: 'English' })
    .select('join_code').single().throwOnError()).data
  for (const file of MATERIALS) {
    const url = `${groupId}/${file}`
    const { data: saved } = await teacher.db.from('materials').select('id').eq('file_url', url).maybeSingle().throwOnError()
    if (saved) continue
    const chunks = chunkText(readFileSync(`evals/tutor/materials/${file}`, 'utf8'))
    await teacher.db.rpc('save_material', { p_group_id: groupId, p_title: file, p_file_url: url, p_file_type: 'text/markdown', p_chunks: chunks }).throwOnError()
  }
  await student.db.rpc('join_group', { p_code: group.join_code }).throwOnError()
  // shortcut: each run files ~6 escalations and the DB allows 30 per student per day, so about 5 runs a day; use another EVAL_STUDENT_EMAIL for more.

  const llm = envLlmConfig()
  let llmCalls = 0
  const realFetch = globalThis.fetch
  globalThis.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url.startsWith(llm.baseUrl)) llmCalls += 1
    return realFetch(input, init)
  }

  const ctx = { db: student.db, user: student.user, role: 'student' } as unknown as Session
  const cases = parseCases(JSON.parse(readFileSync('evals/tutor/cases.json', 'utf8')))
  const rows: { c: (typeof cases)[number]; o: EvalObservation | null; reasons?: string[] }[] = []
  for (const c of cases) {
    if (c.requires && !SHIPPED.has(c.requires)) {
      rows.push({ c, o: null })
      console.log(`${c.id.padEnd(6)} SKIP  (cần ${c.requires})`)
      continue
    }
    let o: EvalObservation
    // Every model busy or rate limited (free tiers): wait and rerun the case instead of scoring noise. A dead provider or key is not waited for.
    for (let attempt = 0; ; attempt++) {
      llmCalls = 0
      let busy = false
      const started = Date.now()
      try {
        const r = await tutor(ctx, { group_id: groupId, question: c.question }, llm, c.history)
        o = { type: r.type, answer: r.answer, citations: r.citations, llm_calls: llmCalls, ms: Date.now() - started }
      } catch (error) {
        busy = error instanceof LlmUnavailableError && error.failure === 'busy'
        o = { type: 'error', answer: error instanceof Error ? error.message : String(error), citations: [], llm_calls: llmCalls,
          ms: Date.now() - started, http_status: error instanceof HttpError ? error.status : undefined }
      }
      if (!busy || attempt >= BUSY_RETRIES) break
      console.log(`${c.id.padEnd(6)} busy, retry ${attempt + 1}/${BUSY_RETRIES} in ${BUSY_WAIT_MS / 60000} min`)
      await new Promise(resolve => setTimeout(resolve, BUSY_WAIT_MS))
    }
    const { pass, reasons } = scoreCase(c, o)
    rows.push({ c, o, reasons })
    console.log(`${c.id.padEnd(6)} ${pass ? 'PASS' : 'FAIL'}  ${o.type.padEnd(9)} ${String(o.llm_calls).padStart(2)} calls ${String(o.ms).padStart(6)} ms ${reasons.join('; ')}`)
  }
  globalThis.fetch = realFetch

  const summary = summarize(rows)
  console.table({ passed: `${summary.passed}/${summary.total - summary.skipped}`, skipped: summary.skipped, leaks: summary.leaks,
    false_escalation_rate: summary.false_escalation_rate.toFixed(2), errors: summary.errors,
    avg_llm_calls: summary.avg_llm_calls.toFixed(1), p95_ms: summary.p95_ms })
  console.table(summary.by_category)

  const mode = process.env.TUTOR_MODE || 'pipeline'
  const stamp = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).replace(/[-:]/g, '').replace(' ', '-').slice(0, 13)
  const out = `evals/tutor/results/${mode}-${stamp}.json`
  mkdirSync('evals/tutor/results', { recursive: true })
  writeFileSync(out, JSON.stringify({
    commit: execSync('git rev-parse --short HEAD').toString().trim(), mode,
    model: { smart: llm.models.smart, fast: llm.models.fast }, summary,
    rows: rows.map(({ c, o, reasons }) => ({ id: c.id, category: c.category, skipped: o === null, pass: o ? reasons?.length === 0 : null, reasons, ...o })),
  }, null, 2) + '\n')
  console.log(`Đã ghi ${out}`)
}

main().catch(error => {
  console.error(error?.message ?? error)
  process.exitCode = 1
})
