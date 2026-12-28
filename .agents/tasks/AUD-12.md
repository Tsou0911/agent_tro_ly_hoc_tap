# AUD-12 — Whole-project security audit, 2026-12-28

| Owner | Reviewer | QA | Milestone | Depends | Branch |
|---|---|---|---|---|---|
| Claude | `lc-reviewer` | Claude | S2 | none | working tree of feat/S2-01-connected-data |

Requested by the owner on 2026-12-28. Two `lc-security-auditor` runs (database, application) and one independent Gemini run through the Antigravity CLI. No cross-user leak, role escalation or answer-key leak found.

## Fixed
| Severity | Problem | Fix |
|---|---|---|
| HIGH | `save_exam_answers` had no size or rate limit (143 MB on disk after 60 saves) | 300,000 bytes a draft; 60 saves + 15 a minute (the page makes 6) |
| HIGH | A teacher could delete a material's file alone and keep its text, freeing the quota | No DELETE policy; the server deletes both; 10 million characters of text per teacher |
| HIGH | A docx with a false entry count skipped the size check and crashed the process | `checkDocxSize` measures exactly what the zip reader reads, ZIP64 refused; at most 400,000 tags |
| HIGH | `.srt`/`.vtt` regexes took quadratic time (over 55 s for 1 MB) | Linear regexes |
| MEDIUM | 277 KB PDF took 44 s and 2 GB | Stops at 1 million characters, 20 s or 5,000 pages |
| MEDIUM | Answer key with one huge line blocked `/api/tests/import` for 16 s | Column check only for lines up to 2,000 characters |
| MEDIUM | `/api/tests/draft`: one counted use could become about 48 AI calls | At most 24 |
| MEDIUM | `weekly_reflections` written directly without a daily limit | 20 new rows a day per student |
| MEDIUM | Reading practice (no AI) could be saved without a daily limit | 100 practice sessions a day per student |
| MEDIUM | Consent refusals with changing versions added rows without limit | A second refusal adds no row |

Second `lc-reviewer` pass (2026-12-28) reproduced four more ways around these limits; all fixed the same day, not reviewed a third time:
| Severity | Problem | Fix |
|---|---|---|
| HIGH | A 373 KB docx of attributes without a value passed the size check and used 2.5 GB | mammoth now reads the zip through `openDocx`, which measures every part each time it is read |
| HIGH | A 180 KB PDF whose pages cannot be found blocked the server for 34 s | Own page loop: time checked before each page, stops after 20 broken pages |
| HIGH | `save_material` with one-character chunks: about 254 bytes a row for 1 counted character | A chunk counts as at least 500 characters |
| MEDIUM | `save_exam_recording` with a transcript was an autosave without limits | Only the server can send a transcript |

Worst files measured after the fix: 20 s (the time limit) and under 550 MB.

Migration `202612280401_write_limits.sql`. Deploy the app first, then the migration.

## Open
- Anyone can register as a teacher; 10 such accounts can use up the shared AI quota of a day (1,500). Owner's decision.
- `strict` exams: the SEB Config Key can be computed from the `.seb` file students receive. Comment corrected; encrypt the `.seb`.
- A student can stop telemetry and later send heartbeats with invented times; using server times instead would flag students who really lost the network. Owner's decision.
- Embeddings on upload use the platform key without a daily quota (only when `LLM_MODEL_EMBED` is set).
- With backup providers set, parallel lanes can lose count of a few calls in the 24-call cap of `/api/tests/draft`.
- Editing a reflection is refused after 20 new ones in a day (a student in 20 classes).
- One huge stream on a single PDF page still runs to its end (needs a worker).
- Repeated UPDATEs of one's own reflection are not limited.
