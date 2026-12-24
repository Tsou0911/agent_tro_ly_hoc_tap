# Self-Learning Open Data Attribution

Generated offline by `scripts/self-learn-etl/build-seed.mjs` at `2026-12-24T06:26:20.944Z`.
Runtime Next.js routes **never** call external dataset APIs; all verified items are served from Supabase Postgres.

## Datasets & Licenses

| Source ID | Repository | License | ETL Fetch Status |
|---|---|---|---|
| `hsk-vocab` | https://github.com/drkameleon/complete-hsk-vocabulary | MIT | downloaded (2974371 B) |
| `hsk-sentences-1` | https://github.com/no7z/hsk-sentences-audio | MIT / CC-BY-SA 4.0 | unavailable (0 B) |
| `cefrj-vocab` | https://github.com/openlanguageprofiles/olp-en-cefrj | CEFR-J / OLP Open Research | downloaded (233214 B) |
| `cefrj-grammar` | https://github.com/openlanguageprofiles/olp-en-cefrj | CEFR-J / OLP Open Research | downloaded (72272 B) |

## License Notes

- **Complete HSK Vocabulary** (`drkameleon/complete-hsk-vocabulary`): MIT License. Used for Simplified Chinese (`zh-CN`) HSK 1–3 Hanzi, Pinyin, and base definitions.
- **HSK Sentences Audio** (`no7z/hsk-sentences-audio`): MIT License (code) / CC-BY-SA 4.0 (sentence data). Text/segmentation only in MVP; heavy MP3 assets are excluded to stay within Supabase Free 1 GB Storage.
- **CEFR-J Vocabulary & Grammar Profile** (`openlanguageprofiles/olp-en-cefrj`): Open research resource (Tono Lab, Tokyo University of Foreign Studies). Used for `en-US` CEFR A1–B1 vocabulary headwords, parts of speech, and grammar taxonomy.

## Generated Seed Counts

- **English core (`en-US`, CEFR A1–B1):** 63 knowledge items, 3 exercise sets, 12 questions (`supabase/seeds/self-learn-en.json`).
- **Original English content (A1–B1, TOEIC-style):** `supabase/seeds/self-learn-en-a1-a2.json` and `self-learn-en-b1.json`, same bank as above. Written for this project; course books gave only the lesson plan, no text was copied.
- **Simplified Chinese (`zh-CN`, HSK 1–3):** 51 knowledge items, 3 exercise sets, 12 questions (`supabase/seeds/self-learn-zh.json`).
