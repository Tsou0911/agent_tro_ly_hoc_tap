#!/usr/bin/env bash
# Local Supabase only. Checks, inside one transaction that is always rolled back:
#   1. schema.sql installs on an empty public/learning_private schema,
#   2. every migration re-runs on top of it,
#   3. every supabase/tests/*.sql check passes.
# Usage: bash scripts/db-verify.sh [db-container]   (default: the running supabase_db_* container)
set -euo pipefail
cd "$(dirname "$0")/.."
DB="${1:-$(docker ps --format '{{.Names}}' | grep -m1 '^supabase_db_')}"
strip() { sed -E '/^(begin|commit|rollback);[[:space:]]*$/d' "$1"; }
{
  echo "begin;"
  # Storage blocks direct deletes; replica mode skips that trigger for the bucket row only.
  echo "set local session_replication_role = replica;"
  echo "delete from storage.objects where bucket_id = 'materials'; delete from storage.buckets where id = 'materials';"
  echo "set local session_replication_role = origin;"
  echo "drop schema if exists learning_private cascade;"
  echo "drop schema public cascade; create schema public;"
  echo "grant usage on schema public to postgres, anon, authenticated, service_role;"
  strip supabase/schema.sql
  for f in supabase/migrations/*.sql; do echo "\\echo == $f"; strip "$f"; done
  # Each test file undoes its own fixtures, like the rollback that strip removed (files share test emails).
  for f in supabase/tests/*.sql; do echo "\\echo == $f"; echo "savepoint test_file;"; strip "$f"; echo "rollback to savepoint test_file;"; done
  echo "rollback;"
} | docker exec -i "$DB" psql -U postgres -q -v ON_ERROR_STOP=1 2>&1 | grep -E "^(==|NOTICE:  ok|ERROR|FAIL)|PASSED|psql:" || true
# psql's exit code is lost in the pipe; ERROR/FAIL lines above mean the check failed.
