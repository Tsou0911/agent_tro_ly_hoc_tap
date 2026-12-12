# LinguaCompanion — Roadmap v1: AI bằng key của giáo viên → deploy

Cập nhật 12/12/2026. Vai trò từng AI agent và cách phối hợp xem ở [AI_TEAM.md](AI_TEAM.md). Trạng thái task nằm trong [task-status.json](../.agents/task-status.json).

## 1. Mục tiêu

Đưa app lên mạng cho mọi người dùng, **không tốn tiền API key cho chủ dự án**:

- Giáo viên tự gắn key AI của mình, **miễn phí hoặc trả phí**, cho mọi lớp của họ. Học viên không cần key.
- Chủ dự án chỉ cung cấp một key dùng thử miễn phí, bị giới hạn số lượt.
- Hết key hoặc hết lượt, app vẫn chạy ở chế độ không AI.
- 9router chỉ dùng khi phát triển và demo trên máy. Production không phụ thuộc máy cá nhân.

## 2. Thiết kế "AI của giáo viên"

### 2.1 Thứ tự chọn key cho mỗi request

```
request học viên (group_id)
  → đếm lượt trong DB (llm_usage) theo lớp + ngày
  → 1. key của giáo viên sở hữu lớp  (nếu đã xác minh và còn trong giới hạn/ngày giáo viên đặt)
  → 2. key dùng thử của nền tảng      (env LLM_*, giới hạn LLM_TRIAL_DAILY_CAP lượt/lớp/ngày)
  → 3. chế độ không AI                (trích đoạn tài liệu + trích dẫn + chuyển câu hỏi cho giáo viên)
```

Code không phân biệt key miễn phí hay trả phí. Key chỉ gồm `base_url` + `api_key` + tên model, với endpoint tương thích OpenAI. Nhãn "Miễn phí/Trả phí" chỉ để hiển thị cho giáo viên.

### 2.2 Dữ liệu (C-13, C-14)

| Bảng | Cột chính | Quyền truy cập |
|---|---|---|
| `teacher_llm_settings` | `teacher_id` (PK), `preset`, `base_url`, `model_smart`, `model_fast`, `model_vision?`, `daily_cap_per_group`, `key_ciphertext`, `key_iv`, `key_tag`, `key_version`, `key_last4`, `status` (`unverified`/`ok`/`invalid`/`quota_exhausted`), `verified_at`, `updated_at` | Bật RLS, **không có policy**. Chỉ admin client đọc/ghi sau khi kiểm tra quyền ở route |
| `llm_usage` | `group_id`, `day` (theo giờ VN), `source` (`teacher`/`trial`), `calls`, `prompt_tokens`, `completion_tokens` | Giáo viên đọc được số liệu lớp mình qua route. Chỉ RPC `bump_llm_usage` ghi |

`bump_llm_usage(group_id, source, cap)` là thao tác nguyên tử: tăng `calls` và trả về false khi vượt `cap`. Bộ đếm này dùng chung giữa mọi instance Vercel. Giới hạn trong bộ nhớ hiện có chỉ giữ lại để chặn spam theo phút.

### 2.3 Xử lý lỗi từ nhà cung cấp (C-12)

| Phản hồi | Ý nghĩa | Hành động |
|---|---|---|
| 401, 403 | Key sai hoặc bị thu hồi | Đặt `status=invalid`, hiện banner cho giáo viên, chuyển xuống tầng tiếp theo |
| 402, hoặc 429 kèm `insufficient_quota` | Hết tiền hoặc hết hạn mức | Đặt `status=quota_exhausted`, báo giáo viên, chuyển tầng |
| 429, 503 | Đang bận hoặc bị giới hạn tốc độ | Thử model tiếp theo trong chuỗi (giữ cách làm hiện tại) |
| 5xx, lỗi mạng | Lỗi tạm thời | Thử lại một lần trên cùng model (giữ cách làm hiện tại) |

### 2.4 Kiểm soát chi phí cho key trả phí

- Giáo viên đặt `daily_cap_per_group`, tức số lượt AI tối đa mỗi lớp mỗi ngày.
- Đọc `usage` (số token) từ phản hồi và hiện thống kê 7 ngày trên trang "Kết nối AI". App không tự tính tiền vì giá mỗi nhà cung cấp mỗi khác.
- Giữ nguyên `max_tokens` cố định và giới hạn 16 lượt lịch sử hội thoại đã có.

### 2.5 Bảo mật

- Mã hóa AES-256-GCM bằng `node:crypto`: IV ngẫu nhiên 12 byte, có kiểm tra auth tag, có `key_version` để đổi khóa mã hóa sau này. Khóa mã hóa đặt trong env `LLM_KEY_SECRET` (32 byte, base64), chỉ ở máy chủ.
- API chỉ trả `key_last4`. Không ghi key vào log, lỗi hay `activity_events`.
- Chống SSRF: `base_url` phải là `https://` và host phải nằm trong env `LLM_ALLOWED_HOSTS`. Không gọi tới IP nội bộ.
- Nút "Kiểm tra kết nối" gọi thử một câu chat và một câu JSON trước khi đặt `status=ok`.
- Trang cài đặt cảnh báo: gói miễn phí của một số nhà cung cấp có thể dùng dữ liệu để huấn luyện, còn key trả phí phát sinh chi phí theo lượt dùng.

### 2.6 Danh sách endpoint gợi ý (dữ liệu cho `presets.ts`, kiểm tra lại khi làm C-15)

| Preset | Base URL | Nhãn |
|---|---|---|
| Google AI Studio (Gemini) | `https://generativelanguage.googleapis.com/v1beta/openai` | Miễn phí có hạn mức / trả phí |
| Groq | `https://api.groq.com/openai/v1` | Miễn phí có hạn mức / trả phí |
| OpenRouter | `https://openrouter.ai/api/v1` | Model `:free` / trả phí |
| Cerebras | `https://api.cerebras.ai/v1` | Miễn phí có hạn mức / trả phí |
| Mistral | `https://api.mistral.ai/v1` | Miễn phí có hạn mức / trả phí |
| OpenAI | `https://api.openai.com/v1` | Trả phí |
| DeepSeek | `https://api.deepseek.com/v1` | Trả phí |
| Tùy chỉnh | Giáo viên tự nhập (host phải nằm trong allowlist) | — |

Không ghi cứng tên model vì chúng thay đổi thường xuyên. Giáo viên tự nhập hoặc chọn từ `/models` nếu endpoint hỗ trợ. C-15 sửa rule 4 trong AGENTS.md: *endpoint chỉ được xuất hiện dưới dạng dữ liệu trong `src/lib/llm/presets.ts`, không có nhánh code riêng cho từng nhà cung cấp.*

## 3. Danh sách task

Owner là người làm. Reviewer phải khác owner. QA = Antigravity kiểm tra trên trình duyệt. "Bạn" = con người (PM/chủ dự án).

| ID | Mốc | Việc | Owner | Reviewer | QA | Phụ thuộc |
|---|---|---|---|---|---|---|
| OPS-01 | M0 | Push `release/day-1`, mở PR vào `main`, merge sau khi 4 lệnh kiểm tra trên máy đạt (lúc này chưa có CI) | Bạn | Claude | — | — |
| C-11 | M0 | GitHub Actions CI (`npm ci`, typecheck, lint, test, build với env giả) + ghim Node 22 (`engines`, `.nvmrc`) | Codex | Claude | — | OPS-01 |
| C-12 | M1 | `complete()` nhận `LlmConfig`. Phân loại lỗi theo mục 2.3, đọc `usage`. Truyền cấu hình qua orchestrator, classify, answer, practice | Claude | Codex | — | C-11 |
| C-13 | M1 | Kho key: migration + `schema.sql` cho 2 bảng mục 2.2, `src/lib/crypto/secret-box.ts`, RLS không policy, test RLS trên Supabase local | Claude | Codex + audit | — | C-11 |
| C-14 | M1 | `resolveLlmConfig(groupId)` theo 3 tầng + RPC `bump_llm_usage` + giới hạn trial từ env + ghi token | Codex | Claude | — | C-12, C-13 |
| C-15 | M2 | API `/api/teacher/llm-settings` (GET/PUT/DELETE) + `/test`, `LLM_ALLOWED_HOSTS`, `presets.ts`, sửa rule 4 | Codex | Claude + audit | — | C-14 |
| C-16 | M2 | Trang giáo viên "Kết nối AI": preset, key (ô mật khẩu), model, giới hạn/ngày, nút kiểm tra, trạng thái, thống kê 7 ngày, cảnh báo. Banner trên dashboard khi key lỗi | Antigravity | Claude | Antigravity | C-15 (có thể dựng giao diện với dữ liệu giả từ spec C-15) |
| C-17 | M2 | Chế độ không AI: tutor trả đoạn tài liệu + trích dẫn + chuyển giáo viên (`type: "no_ai"`), luyện tập phản hồi theo checklist cố định, có nhãn trên giao diện | Claude | Codex | Antigravity | C-14 |
| CP-04 | M3 | Giao diện điện thoại 360/390px cho mọi trang | Antigravity | Claude | Antigravity | — (**bắt đầu được ngay**) |
| C-18 | M3 | Sửa lỗi còn tồn: `api/tests` theo rule 2, `skill_mastery` ở `api/practice` khớp schema, `maxDuration` cho route LLM | Codex | Claude | — | C-11 |
| C-10 | M3 | Deploy: `vercel.json` (cron keep-alive gọi `/api/health?deep=1` có `CRON_SECRET`), health kiểm tra DB, `.env.example` có biến mới, cập nhật README/DEPLOYMENT. Bạn tạo Vercel, 2 project Supabase, SMTP | Codex + Bạn | Claude | Antigravity (Preview) | tất cả task trên |
| REL-01 | M4 | Chạy thử thật rồi mở đăng ký | Bạn | Claude (theo dõi) | Antigravity | C-10 |

### Thứ tự và các luồng song song

```
Claude      : spec C-12,C-13 ─► C-12 ─► C-13 ────────────► C-17 ───────────► checkpoint
Codex       : C-11 ─► review C-12/C-13 ─► C-14 ─► C-15 ─► C-18 ─► C-10
Antigravity : CP-04 (từ ngày 1) ───────────────► C-16 ─► QA C-17 ─► QA Preview
Bạn         : OPS-01 · duyệt spec · merge · cấu hình dashboard · ký checkpoint
```

| Ngày (ước lượng) | Việc chính | Checkpoint |
|---|---|---|
| 1 | OPS-01 → C-11. Song song: Claude viết spec C-12/C-13, Antigravity bắt đầu CP-04 (nhánh tạo từ `main` sau OPS-01) | **M0** |
| 2–3 | C-12, C-13, C-18 | **M1** |
| 4–6 | C-14 → C-15 → C-16, C-17 | **M2** |
| 7–8 | Xong CP-04, C-10, Preview + Supabase staging | **M3** |
| 9–15 | Chạy thử với 1 giáo viên + 3–5 học viên, mở đăng ký | **M4** |

Lịch này áp dụng khi một người điều phối ba agent. Thời gian chờ duyệt và cấu hình dashboard có thể kéo dài thêm.

## 4. Checkpoint

### 4.1 Mỗi task phải qua 5 cửa

| Cửa | Ai | Điều kiện qua | Bằng chứng |
|---|---|---|---|
| G1 Spec | Claude viết, Bạn duyệt | `.agents/tasks/<ID>.md` có Scope (danh sách file được sửa), Acceptance, Test plan | `status: spec_ready` |
| G2 Máy kiểm tra | Owner | typecheck, lint, test đạt. Có `build` nếu task chạm route/config. Chỉ sửa file trong Scope, không thêm dependency | Mục *Handoff* trong spec |
| G3 Review chéo | Reviewer ≠ owner | `APPROVE`. Tối đa 2 vòng; quá 2 vòng thì Claude quyết, hoặc Bạn quyết nếu Claude là owner | Mục *Review* |
| G4 QA trình duyệt | Antigravity | Chỉ áp dụng cho task có giao diện/luồng người dùng: các kịch bản trong spec đều PASS | Mục *QA* + ảnh trong `docs/checkpoints/evidence/<ID>/` |
| G5 Ký | Bạn | Merge PR vào `main`, CI xanh | `task-status.json`: `passed` + SHA |

### 4.2 Checkpoint theo mốc (M0–M4)

Khi mọi task của một mốc đã `passed`, chạy `/lc-checkpoint M<n>` trong Claude Code. Claude sẽ:

1. Chạy các bước kiểm tra trên `main` sạch.
2. Gọi agent kiểm toán bảo mật trên phần thay đổi kể từ tag trước.
3. Tổng hợp bằng chứng QA.
4. Ghi `docs/checkpoints/M<n>.md` với kết luận **GO / NO-GO**.

Bạn đọc, ký tên vào file, rồi gắn tag `m<n>`. Tag này là điểm quay lui. NO-GO thì tạo task `FIX-<n>` và làm lại checkpoint.

| Mốc | Điều kiện ra (GO) |
|---|---|
| **M0 Baseline** | `release/day-1` đã vào `main`. CI xanh trên `main`. Node 22 được ghim. `task-status.json` đúng thực tế |
| **M1 Lõi key** | Unit test: truyền cấu hình, ánh xạ lỗi 401/402/429, mã hóa rồi giải mã đúng, sai khóa thì lỗi, chọn tầng đúng thứ tự, bộ đếm nguyên tử. RLS chặn user đọc `teacher_llm_settings` (thử trên Supabase local). Audit không có BLOCKER/HIGH |
| **M2 Giáo viên tự kết nối** | Trên máy với Supabase Docker và không dùng 9router: (a) giáo viên lưu key miễn phí → học viên hỏi, nhận câu trả lời có trích dẫn; (b) đổi sang key sai → có banner, học viên vẫn dùng được qua tầng 2/3; (c) hết lượt → chế độ không AI; (d) key không xuất hiện trong Network/HTML/log; (e) đường key trả phí: chạy thật nếu có key, nếu không thì có unit test giả lập 402/`insufficient_quota` |
| **M3 Bản phát hành thử** | Preview HTTPS + Supabase staging. Toàn bộ checklist mục 5 [DEPLOYMENT.md](DEPLOYMENT.md) đạt. Đạt ở 360/390px. Cron keep-alive chạy. **Tắt máy dev vẫn dùng được** |
| **M4 Công khai** | 24 giờ chạy thử không có lỗi chặn. Giáo viên xác nhận điểm, tài liệu và câu trả lời AI đúng. Đã có trang hướng dẫn "Lấy key miễn phí trong 3 phút" |

### 4.3 Quay lui

- **Code:** dùng Instant Rollback trên Vercel về deployment của tag gần nhất.
- **DB:** migration chỉ đi tiến. Trước khi áp dụng lên Production, sao lưu và thử trên staging. Nếu cần lùi, viết migration sửa mới, không xóa dữ liệu bài nộp.
- **Key:** nếu nghi lộ `LLM_KEY_SECRET`, tăng `key_version` và yêu cầu giáo viên nhập lại key.
