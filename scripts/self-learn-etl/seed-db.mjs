#!/usr/bin/env node
/**
 * Phase C ETL Step 3: Idempotent upsert of verified Self-Learning seeds into Supabase.
 *
 * Uses two distinct designated system UUIDs for `author_id` vs `reviewed_by` to satisfy
 * the DB no-self-approval constraint:
 *   CHECK (status <> 'verified' OR (reviewed_by IS NOT NULL AND reviewed_by <> author_id))
 *
 * Usage:
 *   node --env-file=.env.local scripts/self-learn-etl/seed-db.mjs
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

const SYSTEM_AUTHOR_ID = "00000000-0000-4000-8000-00000000a001";
const SYSTEM_REVIEWER_ID = "00000000-0000-4000-8000-00000000a002";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error("[seed-db] Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
// One bank per language in several files, one per builder (S2-12, S2-14, S2-16).
const seedFiles = ["self-learn-en.json", "self-learn-zh.json", ...readdirSync(join(process.cwd(), "supabase", "seeds")).filter((f) => /^self-learn-(en|zh|ja|ko|de)-.+\.json$/.test(f)).sort()];

const inSeeds = { knowledge_items: new Set(), exercise_sets: new Set(), questions: new Set() };

for (const file of seedFiles) {
  const seed = JSON.parse(readFileSync(join(process.cwd(), "supabase", "seeds", file), "utf8"));
  const reviewedAt = new Date().toISOString();
  for (const table in inSeeds) for (const row of seed[table]) inSeeds[table].add(row.slug);

  // 1. Upsert knowledge_items by slug
  const kbRows = seed.knowledge_items.map((item) => ({
    ...item,
    collection: item.collection ?? "", // rows of one upsert share their columns: a missing key would be sent as null
    domain: "self_learning",
    group_id: null,
    status: "verified",
    author_id: SYSTEM_AUTHOR_ID,
    reviewed_by: SYSTEM_REVIEWER_ID,
    reviewed_at: reviewedAt,
    updated_at: reviewedAt,
  }));
  const kbRes = await admin.from("knowledge_items").upsert(kbRows, { onConflict: "slug" }).select("id,slug");
  if (kbRes.error) throw new Error(`[seed-db] knowledge_items failed (${file}): ${kbRes.error.message}`);
  const kbIdBySlug = new Map((kbRes.data ?? []).map((r) => [r.slug, r.id]));

  // 2. Upsert exercise_sets by slug
  const setRows = seed.exercise_sets.map((s) => ({
    ...s,
    domain: "self_learning",
    group_id: null,
    status: "verified",
    author_id: SYSTEM_AUTHOR_ID,
    reviewed_by: SYSTEM_REVIEWER_ID,
    reviewed_at: reviewedAt,
    updated_at: reviewedAt,
  }));
  const setRes = await admin.from("exercise_sets").upsert(setRows, { onConflict: "slug" }).select("id,slug");
  if (setRes.error) throw new Error(`[seed-db] exercise_sets failed (${file}): ${setRes.error.message}`);
  const setIdBySlug = new Map((setRes.data ?? []).map((r) => [r.slug, r.id]));

  // 3. Upsert questions by slug (strictly after knowledge_items and exercise_sets)
  const qRows = seed.questions.map((q) => {
    const exerciseSetId = setIdBySlug.get(q.exercise_set_slug);
    if (!exerciseSetId) throw new Error(`[seed-db] Missing exercise_set_id for slug "${q.exercise_set_slug}"`);
    return {
      slug: q.slug,
      exercise_set_id: exerciseSetId,
      knowledge_item_id: q.knowledge_item_slug ? (kbIdBySlug.get(q.knowledge_item_slug) ?? null) : null,
      domain: "self_learning",
      group_id: null,
      language: q.language,
      level_system: q.level_system,
      display_level: q.display_level,
      cefr_level: q.cefr_level,
      question_type: q.question_type,
      order_index: q.order_index,
      prompt_vi: q.prompt_vi,
      prompt_target: q.prompt_target,
      passage: q.passage ?? null,
      audio_url: q.audio_url ?? null,
      options: q.options,
      points: q.points,
      version: 1,
      status: "verified",
      author_id: SYSTEM_AUTHOR_ID,
      reviewed_by: SYSTEM_REVIEWER_ID,
      reviewed_at: reviewedAt,
      updated_at: reviewedAt,
    };
  });
  const qRes = await admin.from("questions").upsert(qRows, { onConflict: "slug" }).select("id,slug");
  if (qRes.error) throw new Error(`[seed-db] questions failed (${file}): ${qRes.error.message}`);
  const qIdBySlug = new Map((qRes.data ?? []).map((r) => [r.slug, r.id]));

  // 4. Upsert private answer keys via service_role-only SECURITY DEFINER RPC (avoids PostgREST PGRST106 on learning_private).
  const answerRows = seed.questions.map((q) => {
    const questionId = qIdBySlug.get(q.slug);
    if (!questionId) throw new Error(`[seed-db] Missing question_id for slug "${q.slug}"`);
    return {
      question_id: questionId,
      version: 1,
      accepted_answers: q.answer.accepted_answers,
      normalizer_profile: q.answer.normalizer_profile,
      static_explanation_vi: q.answer.static_explanation_vi,
      distractor_notes_vi: q.answer.distractor_notes_vi ?? {},
      updated_at: reviewedAt,
    };
  });
  const ansRes = await admin.rpc("upsert_question_answers", { p_rows: answerRows });
  if (ansRes.error) throw new Error(`[seed-db] upsert_question_answers failed (${file}): ${ansRes.error.message}`);

  console.log(`[seed-db] ${file}: upserted ${kbRows.length} KB, ${setRows.length} sets, ${qRows.length} questions + private answers`);
}

// What left the seeds leaves the practice area; archived, not deleted, because students' past answers point at it.
for (const [table, slugs] of Object.entries(inSeeds)) {
  const retired = [];
  for (let from = 0; ; from += 1000) { // the API gives at most 1000 rows a request
    const live = await admin.from(table).select("id,slug").eq("author_id", SYSTEM_AUTHOR_ID).eq("status", "verified").order("id").range(from, from + 999);
    if (live.error) throw new Error(`[seed-db] reading live ${table} failed: ${live.error.message}`);
    retired.push(...live.data.filter((row) => !slugs.has(row.slug)).map((row) => row.id));
    if (live.data.length < 1000) break;
  }
  for (let i = 0; i < retired.length; i += 100) { // ids travel in the URL
    const res = await admin.from(table).update({ status: "archived", updated_at: new Date().toISOString() }).in("id", retired.slice(i, i + 100));
    if (res.error) throw new Error(`[seed-db] archiving dropped ${table} failed: ${res.error.message}`);
  }
  console.log(`[seed-db] ${table}: archived ${retired.length} no longer in the seeds`);
}
