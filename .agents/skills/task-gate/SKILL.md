---
name: task-gate
description: >-
  Quality gate for the lang-companion project. Use this skill BEFORE starting
  any coding task and AFTER completing it. It defines the acceptance criteria
  every task must pass, the verification commands, and the dependency graph.
  The agent must NOT proceed to the next task until the current one passes all gates.
---

# Task Gate — lang-companion

> **Quy tắc bắt buộc:** Agent phải đọc skill này trước khi bắt đầu BẤT KỲ task nào.
> Nếu task KHÔNG pass tất cả gate → agent PHẢI sửa cho đến khi pass, KHÔNG được chuyển sang task khác.

---

## 1. Gate checks — chạy SAU MỖI task

Mỗi task phải pass **tất cả** 5 gate sau (theo thứ tự). Nếu bất kỳ gate nào fail, agent DỪNG LẠI và sửa.

### Gate 1 — TypeScript compiles
```
npm run typecheck
```
- Exit code phải = 0.
- Nếu fail: đọc lỗi, sửa chính xác file bị lỗi, chạy lại. KHÔNG được skip.

### Gate 2 — Lint passes
```
npm run lint
```
- Exit code phải = 0.
- Nếu fail: sửa lint errors (không dùng eslint-disable trừ khi thực sự cần thiết và comment lý do).

### Gate 3 — Tests pass
```
npm test
```
- Exit code phải = 0.
- Nếu task yêu cầu viết test → phải có test mới.
- Nếu test cũ bị break bởi thay đổi → sửa test HOẶC sửa code, tuỳ cái nào đúng.

### Gate 4 — Chỉ sửa file liên quan
- Kiểm tra `git diff --name-only` — chỉ có file được liệt kê trong prompt.
- Nếu có file ngoài phạm vi → revert file đó bằng `git checkout -- <file>`.

### Gate 5 — Không thêm dependency
- `git diff package.json` — phần `dependencies` và `devDependencies` KHÔNG được thay đổi.
- Nếu task đặc biệt cần dep mới → phải nêu rõ trong prompt. Nếu prompt không nói → KHÔNG thêm.

### Lệnh tổng hợp chạy 1 lần
```bash
npm run typecheck && npm run lint && npm test && git diff --name-only
```

---

## 2. Task dependency graph — KHÔNG được chạy task khi chưa pass task tiền đề

```
PHASE 1 (song song, không phụ thuộc nhau):
  C-01  LLM client thuần fetch
  C-02  Rate-limit LLM routes
  C-03  Progress/aims pure logic lib
  C-04  Speech lib typed stubs

PHASE 2 (cần PHASE 1 pass):
  C-05  Teacher group detail page       ← cần C-01, C-02 pass
  C-06  Agent classify + guardrails     ← cần C-01 pass
  CP-01 Teacher main page              ← cần C-05 pass
  CP-02 Student tests page             ← cần C-05 pass
  CP-03 Skill mastery + reflection UI  ← không phụ thuộc, chạy bất cứ lúc nào

PHASE 3 (cần PHASE 2 pass):
  C-07  RAG hybrid scoring (Astra)     ← cần C-06 pass
  C-08  Security audit (Astra)         ← cần C-05 pass

PHASE 4 (cần PHASE 3 pass):
  C-09  Seed data + guardrail eval     ← cần C-06, C-07 pass
  CP-04 Responsive mobile polish       ← cần CP-01, CP-02, CP-03 pass

PHASE 5 (cuối cùng):
  C-10  Health + deploy + build        ← cần TẤT CẢ task trước pass
```

### Quy trình kiểm tra dependency:
1. Trước khi bắt đầu task X, kiểm tra xem tất cả task tiền đề đã PASS chưa.
2. Nếu chưa → agent in ra: "⛔ Blocked: task X cần [danh sách task tiền đề] pass trước."
3. Nếu rồi → tiến hành.

---

## 3. Task acceptance checklist

Agent phải in ra checklist này SAU MỖI task hoàn thành:

```
✅/❌ Gate 1 — typecheck
✅/❌ Gate 2 — lint
✅/❌ Gate 3 — tests
✅/❌ Gate 4 — only relevant files changed
✅/❌ Gate 5 — no new dependencies
📝 Files changed: [danh sách]
📝 Tests added: [danh sách file test]
📝 Summary: [1-2 câu mô tả thay đổi]
```

Nếu tất cả ✅ → task PASS → commit.
Nếu có bất kỳ ❌ → agent PHẢI sửa, KHÔNG được tự đánh PASS.

---

## 4. Commit convention

Mỗi task tạo đúng 1 commit:
```
git add -A && git commit -m "<task-id>: <mô tả ngắn>"
```

Ví dụ:
```
git add -A && git commit -m "C-01: replace openai SDK with pure fetch LLM client"
git add -A && git commit -m "C-05: add teacher group detail page with 6 tabs"
```

---

## 5. Rescue protocol — khi agent fail cùng lỗi 2 lần

Nếu agent chạy cùng 1 fix 2 lần mà vẫn fail:
1. DỪNG LẠI, in ra: "🚨 Rescue needed — switching to Astra"
2. Chuyển model: `/model astra` trong Codex
3. Dán prompt R2 (bug rescue) với thông tin lỗi chính xác
4. Sau khi Astra fix xong → chuyển lại `/model sol`

---

## 6. Task status tracker

Agent nên duy trì file `.agents/task-status.json` để theo dõi:

```json
{
  "tasks": {
    "C-01": { "status": "pending", "passed_at": null, "commit": null },
    "C-02": { "status": "pending", "passed_at": null, "commit": null },
    "C-03": { "status": "pending", "passed_at": null, "commit": null },
    "C-04": { "status": "pending", "passed_at": null, "commit": null },
    "C-05": { "status": "pending", "passed_at": null, "commit": null, "depends": ["C-01", "C-02"] },
    "C-06": { "status": "pending", "passed_at": null, "commit": null, "depends": ["C-01"] },
    "C-07": { "status": "pending", "passed_at": null, "commit": null, "depends": ["C-06"] },
    "C-08": { "status": "pending", "passed_at": null, "commit": null, "depends": ["C-05"] },
    "C-09": { "status": "pending", "passed_at": null, "commit": null, "depends": ["C-06", "C-07"] },
    "C-10": { "status": "pending", "passed_at": null, "commit": null, "depends": ["C-01","C-02","C-03","C-04","C-05","C-06","C-07","C-08","C-09","CP-01","CP-02","CP-03","CP-04"] },
    "CP-01": { "status": "pending", "passed_at": null, "commit": null, "depends": ["C-05"] },
    "CP-02": { "status": "pending", "passed_at": null, "commit": null, "depends": ["C-05"] },
    "CP-03": { "status": "pending", "passed_at": null, "commit": null, "depends": [] },
    "CP-04": { "status": "pending", "passed_at": null, "commit": null, "depends": ["CP-01","CP-02","CP-03"] }
  }
}
```

Statuses: `pending` → `in_progress` → `passed` / `failed` / `blocked`

Sau mỗi task pass:
```json
{ "status": "passed", "passed_at": "2026-11-26T13:30:00+07:00", "commit": "abc1234" }
```

---

## 7. Hard rules — AGENTS.md compliance

Mỗi task phải tuân thủ 10 hard rules trong AGENTS.md. Đặc biệt kiểm tra:

| Rule | Kiểm tra gì |
|------|-------------|
| 1 | session("teacher"/"student") ở ĐẦU mỗi handler |
| 2 | Writes qua admin client SAU auth + membership check |
| 3 | Không trả question_keys cho student |
| 4 | LLM calls qua src/lib/llm/client.ts, không SDK |
| 5 | Mọi LLM JSON output qua zod, retry 1 lần |
| 6 | Progress/grading = code thuần, không LLM |
| 7 | Tutor chỉ trả lời từ chunks, cite [file, chunk] |
| 8 | Auth → zod → logic → response. Rate-limit LLM routes |
| 9 | Speech = Web Speech API, feature-detect, typed fallback |
| 10 | Log learning actions vào activity_events |
