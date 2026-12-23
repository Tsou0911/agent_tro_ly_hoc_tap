# Database: schema.sql và migrations

| File | Dùng khi | Cách chạy |
|---|---|---|
| `schema.sql` | **Project mới** (Supabase trống) | Chạy một lần trong SQL Editor, trước khi đăng ký tài khoản |
| `migrations/<version>_<slug>.sql` | **Project đang chạy** cần lên bản mới | Chạy lần lượt theo thứ tự tên file. Mọi file đều chạy lại được, nên chạy lại file đã áp cũng không sao, miễn là chạy tiếp **mọi file sau nó**: chỉ chạy lại một file cũ có thể đưa trạng thái cũ trở lại (ví dụ `202612171101` tạo lại policy tải audio mà `202612230101` đã bỏ) |

`schema.sql` luôn là trạng thái cuối cùng (nguồn sự thật). Chạy `schema.sql` trên DB trống phải cho cùng kết quả với chạy bản cũ rồi chạy hết migration.

## Quy ước khi đổi database (kiểm tra tự động trong `tests/migrations.test.ts`)

1. Mỗi thay đổi = **một migration mới** + **sửa `schema.sql`** trong cùng commit. Không sửa migration đã phát hành.
2. Tên file: `YYYYMMDDNNNN_slug.sql` (12 chữ số, không trùng).
3. Bọc trong `begin; … commit;`.
4. Chạy lại được: `create table|index if not exists`, `add column if not exists`, `create or replace function` (hoặc `drop function if exists` ngay trước), `drop policy|trigger|constraint if exists` trước khi tạo lại.
5. Không phá dữ liệu: cấm `drop table`, `drop column`, `truncate`, `delete from`. Trường hợp thật sự cần thì phải ghi `-- destructive: ok` trên đúng dòng đó, và chủ dự án duyệt.
6. Mọi bảng, hàm, policy, constraint và cột mà migration tạo ra đều phải có trong `schema.sql`, với **cùng tên** (đặt tên constraint rõ ràng, không dựa vào tên tự sinh).
7. Bảng mới bật RLS. Bảng chỉ server ghi thì không có policy insert/update cho `authenticated` (AGENTS.md luật 2).

## Kiểm tra trên Postgres thật

Không cần Docker (Postgres trong bộ nhớ, `auth`/`storage` được giả lập):
`npm i --no-save @electric-sql/pglite @electric-sql/pglite-pgvector && node scripts/db-verify-pglite.mjs`. Chạy lệnh này mỗi khi đổi SQL.

### Khi có Docker

Test tĩnh ở trên không thay được việc chạy thật. Trước khi chủ dự án áp lên DB thật:

`bash scripts/db-verify.sh` làm bước 1 và chạy mọi `supabase/tests/*.sql` trong một transaction rồi rollback (Supabase local phải đang chạy). Dòng `ERROR`/`FAIL` trong output là hỏng.

1. Supabase local trống → chạy `schema.sql` → chạy lại toàn bộ `migrations/` (phải không lỗi).
2. Bản sao DB cũ (hoặc `schema.sql` của tag trước) → chạy các migration mới → so `pg_dump --schema-only` với bước 1.

Agent không chạy SQL lên Supabase thật. Việc đó do chủ dự án làm.
