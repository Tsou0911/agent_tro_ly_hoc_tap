// The checks of scripts/db-verify.sh without Docker, on an in-memory Postgres (PGlite):
//   1. schema.sql installs on an empty database, 2. every migration re-runs on top of it (and what that changes is
//   listed), 3. every supabase/tests/*.sql check passes. Supabase's auth/storage schemas and roles are minimal stand-ins.
// Usage: npm i --no-save @electric-sql/pglite @electric-sql/pglite-pgvector && node scripts/db-verify-pglite.mjs [test-name-filter]
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";

const filter = process.argv[2] ?? "";
const sqlFiles = (dir) => readdirSync(dir).filter((f) => f.endsWith(".sql")).sort().map((f) => `${dir}/${f}`);
const db = await PGlite.create({ extensions: { vector, pgcrypto, pg_trgm } });

await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create role supabase_auth_admin nologin;
create schema extensions; create schema auth; create schema storage;
create extension pgcrypto with schema extensions;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}');
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
create function auth.role() returns text language sql stable as $$ select auth.jwt() ->> 'role' $$;
create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text,
  metadata jsonb, created_at timestamptz default now(), unique (bucket_id, name));
alter table storage.objects enable row level security;
grant usage on schema auth, storage, extensions, public to anon, authenticated, service_role;
grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
-- Like a Supabase project: new public objects are open to every API role until the schema revokes them.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`);

let failed = 0;
async function run(file) {
  const ok = [];
  try {
    await db.exec(readFileSync(file, "utf8"), { onNotice: (n) => n.message?.startsWith("ok") && ok.push(n.message) });
    console.log(`PASS ${file}${ok.length ? ` (${ok.length} ok)` : ""}`);
  } catch (err) {
    failed++;
    console.log(`FAIL ${file}: ${err.message}\n     after: ${ok.at(-1) ?? "nothing"}\n     ${err.where ?? ""}`);
    await db.exec("rollback");
  }
}

/** Functions, columns, constraints, indexes, policies, triggers and grants of the app's schemas, one line each. */
const snapshot = async () => new Set((await db.query(`
  select 'function ' || p.oid::regprocedure || ' ' || md5(pg_get_functiondef(p.oid)) || ' ' || coalesce(p.proacl::text, '') as line
  from pg_proc p where p.pronamespace::regnamespace::text in ('public', 'learning_private') and p.prokind = 'f'
  union all select 'column ' || table_name || '.' || column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '')
  from information_schema.columns where table_schema in ('public', 'learning_private')
  union all select 'constraint ' || conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid) from pg_constraint
  where connamespace::regnamespace::text in ('public', 'learning_private')
  union all select 'index ' || indexdef from pg_indexes where schemaname in ('public', 'learning_private')
  union all select 'policy ' || tablename || ' ' || policyname || ' ' || cmd || ' ' || coalesce(qual, '') || ' ' || coalesce(with_check, '') from pg_policies
  union all select 'trigger ' || pg_get_triggerdef(oid) from pg_trigger where not tgisinternal
  union all select 'table ' || oid::regclass || ' rls=' || relrowsecurity || ' ' || coalesce(relacl::text, '') from pg_class
  where relnamespace::regnamespace::text in ('public', 'learning_private') and relkind = 'r'`)).rows.map((r) => r.line));

await run("supabase/schema.sql");
if (failed) process.exit(1);
const before = await snapshot();
for (const file of sqlFiles("supabase/migrations")) await run(file);
const after = await snapshot();
for (const line of before) if (!after.has(line)) console.log(`DIFF only schema.sql:     ${line}`);
for (const line of after) if (!before.has(line)) console.log(`DIFF only after migrations: ${line}`);
for (const file of sqlFiles("supabase/tests")) if (file.includes(filter)) await run(file);
console.log(failed ? `${failed} FAILED` : "ALL PASSED");
process.exit(failed ? 1 : 0);
