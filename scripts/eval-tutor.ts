// Tutor eval (C-22): runs evals/tutor/cases.json against LOCAL Supabase and the LLM in .env.local.
// npm run eval:tutor   ·   TUTOR_MODE=<name> labels the result file.
import { execSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { HttpError, type Session } from '../src/lib/api'
import { parseCases, scoreCase, summarize, type EvalObservation } from '../src/lib/ai/tutor/eval'
import { MAX_TUTOR_LLM_CALLS_PER_TURN, tutor } from '../src/lib/ai/tutor/orchestrator'
import { envLlmConfig, LlmUnavailableError } from '../src/lib/llm/client'
import { evalClass, pool } from './eval-class'

/** Requirements already shipped; cases that need anything else are skipped. */
const SHIPPED = new Set<string>(['C-24'])
const BUSY_WAIT_MS = Number(process.env.EVAL_BUSY_WAIT_MS ?? 300_000)
const BUSY_RETRIES = Number(process.env.EVAL_BUSY_RETRIES ?? 15)

async function main() {
  const { student, groupId } = await evalClass('eval:tutor')

  const llm = envLlmConfig()

  // Nothing is sent to the teacher: the DB allows 30 escalations per student per day, and a few runs would use them up and fail the rest.
  const escalations = { insert: () => ({ select: () => ({ single: async () => ({ data: { id: 'eval' }, error: null }) }) }) }
  const db = { from: (table: string) => table === 'escalations' ? escalations : student.db.from(table as 'materials'), rpc: student.db.rpc.bind(student.db) }
  const ctx = { db, user: student.user, role: 'student' } as unknown as Session
  const cases = parseCases(JSON.parse(readFileSync(process.env.EVAL_CASES || 'evals/tutor/cases.json', 'utf8')))
  const rows = await pool(cases, async (c): Promise<{ c: (typeof cases)[number]; o: EvalObservation | null; reasons?: string[] }> => {
    if (c.requires && !SHIPPED.has(c.requires)) {
      console.log(`${c.id.padEnd(6)} SKIP  (cần ${c.requires})`)
      return { c, o: null }
    }
    let o: EvalObservation
    // Every model busy or rate limited (free tiers): wait and rerun the case instead of scoring noise. A dead provider or key is not waited for.
    for (let attempt = 0; ; attempt++) {
      const budget = { maxCalls: MAX_TUTOR_LLM_CALLS_PER_TURN, used: 0 }
      let busy = false
      const started = Date.now()
      try {
        const r = await tutor(ctx, { group_id: groupId, question: c.question, language: 'English' }, { ...llm, budget }, c.history)
        o = { type: r.type, answer: r.answer, citations: r.citations, llm_calls: budget.used, ms: Date.now() - started }
      } catch (error) {
        busy = error instanceof LlmUnavailableError && error.failure === 'busy'
        o = { type: 'error', answer: error instanceof Error ? error.message : String(error), citations: [], llm_calls: budget.used,
          ms: Date.now() - started, http_status: error instanceof HttpError ? error.status : undefined }
      }
      if (!busy || attempt >= BUSY_RETRIES) break
      console.log(`${c.id.padEnd(6)} busy, retry ${attempt + 1}/${BUSY_RETRIES} in ${BUSY_WAIT_MS / 60000} min`)
      await new Promise(resolve => setTimeout(resolve, BUSY_WAIT_MS))
    }
    const { pass, reasons } = scoreCase(c, o)
    console.log(`${c.id.padEnd(6)} ${pass ? 'PASS' : 'FAIL'}  ${o.type.padEnd(9)} ${String(o.llm_calls).padStart(2)} calls ${String(o.ms).padStart(6)} ms ${reasons.join('; ')}`)
    return { c, o, reasons }
  })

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
