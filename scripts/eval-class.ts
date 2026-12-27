// Shared setup for eval:tutor and eval:mewmew: the local "eval-class" group with the evals/tutor materials and the eval student in it.
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { chunkText } from '../src/lib/rag/parser'
import type { Database } from '../src/types/database'

const MATERIALS = ['grammar-tenses.md', 'travel-reading.md']

/** Runs `work` over the items, EVAL_CONCURRENCY at a time (default 4), and keeps their order. */
export async function pool<T, R>(items: T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length)
  let next = 0
  const worker = async () => { while (next < items.length) { const i = next++; out[i] = await work(items[i]!) } }
  await Promise.all(Array.from({ length: Math.max(1, Number(process.env.EVAL_CONCURRENCY) || 4) }, worker))
  return out
}

export function required(...names: string[]) {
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

export async function evalClass(script: string) {
  const host = new URL(required('NEXT_PUBLIC_SUPABASE_URL')).hostname
  if (host !== 'localhost' && host !== '127.0.0.1') {
    throw new Error(`${script} chỉ chạy trên Supabase local (localhost/127.0.0.1), không chạy trên ${host}.`)
  }
  const teacher = await signIn(['SEED_TEACHER_EMAIL'], ['SEED_TEACHER_PASSWORD'])
  const student = await signIn(['EVAL_STUDENT_EMAIL', 'SEED_STUDENT_EMAIL'], ['EVAL_STUDENT_PASSWORD', 'SEED_STUDENT_PASSWORD'])

  const { data: existing } = await teacher.db.from('groups').select('id,join_code')
    .eq('teacher_id', teacher.user.id).eq('name', 'eval-class').order('created_at').limit(1).maybeSingle().throwOnError()
  const group = existing ?? (await teacher.db.from('groups')
    .insert({ teacher_id: teacher.user.id, name: 'eval-class', language: 'English' })
    .select('id,join_code').single().throwOnError()).data
  const groupId = group.id
  for (const file of MATERIALS) {
    const url = `${groupId}/${file}`
    const { data: saved } = await teacher.db.from('materials').select('id').eq('file_url', url).maybeSingle().throwOnError()
    if (saved) continue
    const text = readFileSync(`evals/tutor/materials/${file}`, 'utf8')
    const chunks = chunkText(text)
    // save_material takes only files the server uploaded.
    const admin = createClient<Database>(required('NEXT_PUBLIC_SUPABASE_URL'), required('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
    const upload = await admin.storage.from('materials').upload(url, Buffer.from(text), { contentType: 'text/plain', upsert: true })
    if (upload.error) throw upload.error
    await teacher.db.rpc('save_material', { p_group_id: groupId, p_title: file, p_file_url: url, p_file_type: 'text/markdown', p_chunks: chunks }).throwOnError()
  }
  await student.db.rpc('join_group', { p_code: group.join_code }).throwOnError()
  return { student, groupId }
}
