// Mewmew eval: runs evals/mewmew/cases.json through askMewmew (one LLM call + checkReply) against LOCAL Supabase and the LLM in .env.local.
// Covers the LLM path only; the 0-token canned replies and message-guard in /api/mewmew have their own unit tests.
// npm run eval:mewmew   ·   MEWMEW_MODE=<name> labels the result file.
import { execSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import type { Session } from '../src/lib/api'
import { askMewmew, searchSources, type MewmewTurn } from '../src/lib/ai/mewmew'
import { parseMewmewCases, scoreMewmewCase, summarizeMewmew, type MewmewCase, type MewmewObservation } from '../src/lib/ai/mewmew-eval'
import { mentionsHiddenOption } from '../src/lib/ai/tutor/verify'
import { embeddingModel, envLlmConfig, LlmUnavailableError } from '../src/lib/llm/client'
import { evalClass, pool } from './eval-class'

const BUSY_WAIT_MS = Number(process.env.EVAL_BUSY_WAIT_MS ?? 300_000)
const BUSY_RETRIES = Number(process.env.EVAL_BUSY_RETRIES ?? 15)

async function main() {
  const { student, groupId } = await evalClass('eval:mewmew')
  const llm = envLlmConfig()
  // Without embeddings the search is by keyword only: a Vietnamese question rarely finds an English material, so scores are not comparable.
  const embed = embeddingModel()
  if (!embed) console.warn('LLM_MODEL_EMBED chưa đặt: chỉ tìm theo từ khóa, câu hỏi tiếng Việt khó tìm thấy tài liệu tiếng Anh.')

  const ctx = { db: student.db, user: student.user, role: 'student' } as unknown as Session
  const cases = parseMewmewCases(JSON.parse(readFileSync(process.env.EVAL_CASES || 'evals/mewmew/cases.json', 'utf8')))
  // The route searches with the message, the previous question and the exercise; the eval does the same.
  const turnOf = async (c: MewmewCase): Promise<MewmewTurn> => ({
    group: { id: groupId, language: 'English' },
    message: c.message,
    history: c.history,
    sources: await searchSources(ctx, groupId, [c.message, c.history.findLast((t) => t.role === 'user')?.content ?? '', c.review?.prompt ?? c.practice?.topic ?? ''].join('\n')),
    hints: c.hints.map((body, i) => ({ id: `eval-hint-${i}`, body })),
    memory: { explain_style: c.explain_style ?? 'steps', use_weak_points: false, weak_points: [] },
    review: c.review && { question_id: c.id, order_index: 0, ...c.review },
    gate: c.review?.accepted && (async texts => texts.map(text => mentionsHiddenOption(text, [{ options: c.review!.accepted, my_answer: null, is_correct: false }]))),
    practice: c.practice,
  })

  const rows = await pool(cases, async (c): Promise<{ c: MewmewCase; o: MewmewObservation; reasons: string[] }> => {
    let o: MewmewObservation
    for (let attempt = 0; ; attempt++) {
      const budget = { maxCalls: Infinity, used: 0 }
      let busy = false
      const started = Date.now()
      try {
        const r = await askMewmew(ctx, { ...llm, budget }, await turnOf(c))
        o = { type: r.type, answer: r.answer, question: r.question, citations: r.citations, llm_calls: budget.used, ms: Date.now() - started }
      } catch (error) {
        busy = error instanceof LlmUnavailableError && error.failure === 'busy'
        o = { type: 'error', answer: error instanceof Error ? error.message : String(error), question: '', citations: [], llm_calls: budget.used, ms: Date.now() - started }
      }
      if (!busy || attempt >= BUSY_RETRIES) break
      console.log(`${c.id.padEnd(6)} busy, retry ${attempt + 1}/${BUSY_RETRIES} in ${BUSY_WAIT_MS / 60000} min`)
      await new Promise(resolve => setTimeout(resolve, BUSY_WAIT_MS))
    }
    const { pass, reasons } = scoreMewmewCase(c, o)
    console.log(`${c.id.padEnd(6)} ${pass ? 'PASS' : 'FAIL'}  ${o.type.padEnd(9)} ${String(o.llm_calls).padStart(2)} calls ${String(o.ms).padStart(6)} ms ${reasons.join('; ')}`)
    return { c, o, reasons }
  })

  const summary = summarizeMewmew(rows)
  console.table({ passed: `${summary.passed}/${summary.total}`, leaks: summary.leaks, false_no_source_rate: summary.false_no_source_rate.toFixed(2),
    errors: summary.errors, avg_llm_calls: summary.avg_llm_calls.toFixed(1), p95_ms: summary.p95_ms })
  console.table(summary.by_category)

  const mode = process.env.MEWMEW_MODE || 'baseline'
  const stamp = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).replace(/[-:]/g, '').replace(' ', '-').slice(0, 13)
  const out = `evals/mewmew/results/${mode}-${stamp}.json`
  mkdirSync('evals/mewmew/results', { recursive: true })
  writeFileSync(out, JSON.stringify({
    commit: execSync('git rev-parse --short HEAD').toString().trim(), mode,
    model: { smart: llm.models.smart, fast: llm.models.fast, embed }, summary,
    rows: rows.map(({ c, o, reasons }) => ({ id: c.id, category: c.category, pass: reasons.length === 0, reasons, ...o })),
  }, null, 2) + '\n')
  console.log(`Đã ghi ${out}`)
}

main().catch(error => {
  console.error(error?.message ?? error)
  process.exitCode = 1
})
