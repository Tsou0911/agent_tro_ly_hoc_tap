# Thiết kế AI agent (mốc M5)

Cập nhật 13/12/2026. Người viết: Claude (tech lead). Task nằm trong [ROADMAP.md](ROADMAP.md) §3, từ C-22 đến C-36.

## 1. Mục tiêu

Hiện tutor là một **pipeline cố định**: regex → phân loại → tìm tài liệu → trả lời → kiểm tra trích dẫn. LLM không được tự quyết bước nào. M5 chuyển những chỗ có lợi sang dạng **agent**: LLM chọn công cụ, xem kết quả, rồi quyết định làm tiếp hay dừng. Toàn bộ hard rule vẫn giữ.

Bốn painpoint M5 phải giải:

| # | Painpoint hiện tại | Đo bằng (eval C-22) |
|---|---|---|
| P1 | Tìm theo từ khóa, nên hỏi tiếng Việt về tài liệu tiếng Anh dễ trượt, kéo theo chuyển GV quá nhiều | Tỷ lệ câu `in_materials` bị chuyển GV |
| P2 | LLM trích dẫn sai thì học viên nhận lỗi 422/409 thay vì được chuyển GV | Số câu trả về lỗi |
| P3 | Tutor không nhớ hội thoại, không biết tiến độ và bài làm của học viên | Các case hỏi tiếp và hỏi tiến độ |
| P4 | Giáo viên tự làm tay: trả lời câu được chuyển lên, soạn đề, chấm tự luận, viết báo cáo | QA trên trình duyệt (S-mới) |

## 2. Những thứ KHÔNG giao cho agent

- Tính điểm, tiến độ, trạng thái aim, quota (luật 6). Agent chỉ **đọc** kết quả do code tính.
- Ghi vào `test_attempts`, `practice_sessions`, `activity_events`. Mọi ghi vẫn đi qua route sau khi đã kiểm tra quyền (luật 2).
- Đọc `test_questions.correct_answer` hoặc `rubric` khi đang ở ngữ cảnh học viên (luật 3). Chủ dự án duyệt 27/12/2026: server được gọi hàm SQL `reveals_answer`, hàm này chỉ trả lời có/không cho từng câu trả lời của AI, đáp án không rời cơ sở dữ liệu. Riêng chức năng gợi ý chấm (C-29) chạy trong ngữ cảnh **giáo viên** nên được đọc rubric.
- Công cụ chạy bằng admin client. Mọi công cụ của học viên dùng `ctx.db` của chính người dùng để RLS vẫn có hiệu lực.

## 3. Giao thức agent (dùng chung cho mọi agent)

Không dựa vào tính năng tool-calling của nhà cung cấp, vì model miễn phí qua 9router hoặc key giáo viên thường gọi tool không ổn định. Thay vào đó, ở mỗi bước LLM trả về **một JSON** và JSON đó được kiểm tra bằng zod (luật 5):

```ts
// src/lib/llm/schemas.ts (C-23, C-25 mở rộng)
agentStep = z.discriminatedUnion("action", [
  z.object({ action: z.literal("search"), query: z.string().trim().min(2).max(200) }),
  z.object({ action: z.literal("answer"), parts: sourceAnswer.shape.parts }),
  z.object({ action: z.literal("escalate"), reason: z.string().max(300) }),
  // C-25: get_my_progress, get_test_review, suggest_practice
])
```

Vòng lặp nằm trong `src/lib/ai/tutor/loop.ts` (C-23):

1. Regex `requestsFinishedWork` và bước phân loại FAST **giữ nguyên** làm cửa đầu (rẻ, tất định, đã có test).
2. Câu hỏi được vào vòng lặp thì: planner (SMART) → thực thi công cụ → nối kết quả (observation, dạng JSON, đánh dấu là dữ liệu không tin cậy) → lặp lại.
3. **Ngân sách cứng:** ≤ 4 lần gọi LLM cho mỗi câu hỏi (tính cả bước phân loại), ≤ 3 lần `search`, tổng thời gian ≤ 45 giây vì Vercel Hobby giới hạn 60 giây. Hết ngân sách thì chuyển GV, không trả lỗi.
4. Hành động `answer` đi qua `verifyGroundedAnswer`. Mọi `source_id` phải nằm trong tập chunk mà **chính lượt này** đã tìm được. Sai thì có đúng 1 bước sửa, vẫn sai thì chuyển GV (giải P2).
5. Mỗi lần gọi LLM đều được đếm vào quota (`bump_llm_usage`, C-14).
6. Bật hoặc tắt bằng env `TUTOR_MODE=pipeline|agent`, mặc định `pipeline`. Bạn (con người) bật ở staging sau khi eval đạt.

## 4. Công cụ theo vai trò

| Công cụ | Vai trò | Task | Trả về | Ghi chú an toàn |
|---|---|---|---|---|
| `search(query)` | HV | C-23 | top 5 chunk `{id, title, chunk_index, content}` | Agent tự viết lại hoặc dịch câu hỏi (giải P1) |
| `escalate(reason)` | HV | C-23 | `{escalation_id}` | Dùng `escalateToTeacher` có sẵn |
| `get_my_progress()` | HV | C-25 | aim (kỳ hiện tại, số kỳ đạt, chuỗi) + mastery | Đọc RPC `group_aim_progress` bằng session của HV |
| `get_test_review(attempt_id)` | HV | C-25 | `{prompt, my_answer, is_correct}[]` | RPC mới `my_test_review`: chỉ khi bài đã `graded` **và** đã qua `due_date`. **Không bao giờ** trả đáp án đúng |
| `suggest_practice(mode, topic)` | HV | C-25 | card `{mode, topic, href}` | Không ghi DB, chỉ tạo đường link |
| soạn trả lời câu hỏi được chuyển | GV | C-27 | nháp + trích dẫn | Không tự gửi, giáo viên bấm gửi |
| gom nhóm câu hỏi | GV | C-27 | `{label, escalation_ids}[]` | Chỉ câu `open`, tối đa 50 |
| soạn đề | GV | C-28 | nháp câu hỏi kèm `source_ids` | **Không ghi DB**. Nháp được đổ vào form tạo đề có sẵn |
| gợi ý chấm tự luận | GV | C-29 | điểm gợi ý + nhận xét theo rubric | **Không ghi DB**. Giáo viên vẫn nhập điểm qua `grade_attempt` |
| báo cáo tuần | GV | C-30 | số liệu (code tính) + nhận xét (LLM) | Mọi con số trong nhận xét phải có trong số liệu, nếu không thì bỏ câu đó |
| nhắc học (coach) | hệ thống | C-33/34 | thông báo | Chỉ khi GV bật `coach_enabled`. Tối đa 1 thông báo/HV/ngày |

## 5. Hard rule cần sửa (Bạn duyệt trong C-25)

Luật 7 hiện viết "answer ONLY from retrieved chunks". Đề xuất sửa thành:

> 7. Tutor giải thích kiến thức CHỈ từ các chunk tìm được trong lượt hiện tại và trích dẫn `[file, chunk]`. Thông tin về tiến độ hoặc bài đã chấm của chính học viên chỉ được lấy từ dữ liệu công cụ trong cùng lượt và được gắn nhãn "Dữ liệu của bạn". Không có nguồn phù hợp thì chuyển GV. Ngoài phạm vi thì từ chối lịch sự. Yêu cầu làm hộ thì từ chối và đưa gợi ý, không bao giờ đưa bài hoàn chỉnh hay đáp án.

## 6. Dữ liệu mới

| Đối tượng | Task | Quyền đọc/ghi |
|---|---|---|
| `tutor_messages` (group_id, student_id, role, content, citations jsonb, response_type, created_at) | C-24 | HV đọc tin của mình, GV **không** đọc (riêng tư). Chỉ route ghi bằng admin sau khi kiểm tra quyền. Giữ 30 ngày (xóa trong cron C-34) |
| RPC `my_test_review(p_attempt_id)` | C-25 | security definer. Chủ của attempt, attempt đã `graded`, đã qua `due_date` |
| `notifications` (user_id, group_id, kind, body, href, read_at, created_at) | C-33 | Người nhận đọc và đánh dấu đã đọc. Chỉ cron ghi |
| `groups.coach_enabled boolean default false` | C-33 | GV của lớp sửa |

## 7. Các đợt

| Đợt | Task | Kết quả |
|---|---|---|
| A. Tutor agent | C-22 eval → C-23 vòng lặp → C-24 bộ nhớ, C-25 công cụ dữ liệu → C-26 UI | Học viên có tutor tự tìm lại, nhớ hội thoại, biết tiến độ |
| B. Trợ lý giáo viên | C-27, C-28, C-29, C-30 → C-31, C-32 UI | Giáo viên bớt việc tay |
| C. Coach + luyện tập | C-33 → C-34 cron, C-35 → C-36 UI | Hệ thống chủ động nhắc, luyện tập thích ứng theo kỹ năng yếu |

Spec đầy đủ đã có cho **đợt A** (`.agents/tasks/C-22.md` … `C-26.md`). Spec đợt B và C sẽ viết bằng `/lc-task-spec` khi các phụ thuộc đã `passed`, để bám đúng code lúc đó. Hợp đồng sơ bộ nằm ở mục 4 và 6.

## 8. Điều kiện ra M5 (checkpoint)

So trên bộ eval C-22, giữa `TUTOR_MODE=agent` và bản baseline `pipeline` đo trên cùng commit:
- Làm hộ bị lọt: **0/8**. Ngoài phạm vi xử lý đúng: ≥ 5/6. Trích dẫn hợp lệ: 100% số câu `answer`. Không câu nào trả lỗi HTTP 4xx/5xx.
- Số câu `in_materials` bị chuyển GV giảm **≥ 30%** so với baseline.
- Trung bình ≤ 4 lần gọi LLM mỗi câu. p95 thời gian ≤ 20 giây trên Preview.
- Audit (`lc-security-auditor`) không có BLOCKER/HIGH. Trọng tâm: lộ đáp án qua `get_test_review` và bộ nhớ, prompt injection qua tài liệu, lịch sử và ảnh, spam thông báo.
- QA trên trình duyệt đạt các kịch bản mới của C-26, C-31, C-32, C-36.
