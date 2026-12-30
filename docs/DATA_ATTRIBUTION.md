# Self-Learning Open Data Attribution

Written by hand: the scripts in `scripts/self-learn-etl/` no longer overwrite this file.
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
- **Tatoeba** (https://tatoeba.org): sentences under CC BY 2.0 FR. Used by `self-learn-zh-tatoeba.json` and `self-learn-en-b2.json` (S2-14). Each explanation names the sentence number and its author; gaps, options, Vietnamese translations and explanations were added by this project. Levels come from Complete HSK Vocabulary (MIT) and the CEFR-J Wordlist Version 1.5, compiled by Yukio Tono, Tokyo University of Foreign Studies.

## Generated Seed Counts

- **English core (`en-US`, CEFR A1–B1):** 63 knowledge items, 3 exercise sets, 12 questions (`supabase/seeds/self-learn-en.json`).
- **Original English content (A1–B1, TOEIC-style):** `supabase/seeds/self-learn-en-a1-a2.json` and `self-learn-en-b1.json`, same bank as above. Written for this project; course books gave only the lesson plan, no text was copied.
- **Simplified Chinese (`zh-CN`, HSK 1–3):** 51 knowledge items, 3 exercise sets, 12 questions (`supabase/seeds/self-learn-zh.json`).
- **Tatoeba (S2-14):** Chinese HSK 1–6: 126 notes, 18 sets, 428 questions; English B2: 24 notes, 2 sets, 95 questions.
- **Vocabulary decks (IELTS, specialised) and Chinese word-order lessons (S2-15):** `supabase/seeds/self-learn-{en,zh}-collections.json`, `scripts/self-learn-etl/zh-word-order.mjs`. Original, AI-written for this project. Checked on 2026-12-29: 32 of 32 words passed the blind solver and the reviewer; the 6 lessons were read by both models, no error found.

## Open content in five languages (S2-16, S2-17)

For the practice area only. Files: `supabase/seeds/self-learn-{ja,ko,de,en,zh}-open.json`.

### Source registry and licence matrix

Every licence was read at the source on 2026-12-29. Commercial use matters because the project may stop being non-commercial later (D6).

`VERIFIED_OPEN`, used:

| Source | Author | Licence | Commercial | Share alike | Used for |
|---|---|---|---|---|---|
| [Tatoeba](https://tatoeba.org) (text only) | named per sentence | CC BY 2.0 FR | yes | no | ja, de, en, zh sentences |
| [Wiktionary, Appendix:JLPT](https://en.wiktionary.org/wiki/Appendix:JLPT) | Wiktionary editors | CC BY-SA 4.0 | yes | yes | ja words, readings, level estimate |
| [Kaikki](https://kaikki.org/dictionary/German/) (Wiktionary extract) | Wiktionary editors, Tatu Ylonen | CC BY-SA 4.0 and GFDL | yes | yes | de gender, plural, pronunciation |
| [hanabira.org Japanese content](https://github.com/tristcoil/hanabira.org-japanese-content) | hanabira.org | CC BY 4.0 | yes | no | ja grammar patterns and examples |
| [Basic Korean Dictionary](https://krdict.korean.go.kr) (text, via [this mirror](https://github.com/spellcheck-ko/korean-dict-nikl-krdict), export of 2019-08-02) | National Institute of Korean Language | CC BY-SA 2.0 KR | yes | yes | ko words, Vietnamese meanings, sentences, grammar, idioms, collocations, synonyms, derived words |
| [Grimm Grammar](https://coerll.utexas.edu/gg/) | COERLL, University of Texas at Austin | CC BY 4.0 | yes | no | de grammar |
| [MERLIN, German part](https://huggingface.co/datasets/UniversalCEFR/merlin_de) | MERLIN project, UniversalCEFR | CC BY-SA 4.0 | yes | yes | de level estimate only; no learner text is copied |
| [NAWL, TSL, BSL, NGSL-Spoken](https://www.newgeneralservicelist.com) | Browne, Culligan, Phillips | CC BY-SA 4.0 | yes | yes | en word choice |
| [CEFR-J 1.5](https://github.com/openlanguageprofiles/olp-en-cefrj) | Yukio Tono, TUFS | free with citation | yes | no | en levels A1–B2 |
| [Octanove C1/C2](https://github.com/openlanguageprofiles/olp-en-cefrj) | Octanove Labs | CC BY-SA 4.0 | yes | yes | en level C1 |
| [Open English WordNet 2026](https://github.com/globalwordnet/english-wordnet) | Open English WordNet team, on Princeton WordNet (its licence applies too) | CC BY 4.0 | yes | no | en synonyms and word families |
| [Wiktionary](https://en.wiktionary.org) idiom and collocation categories, and Kaikki per word | Wiktionary editors | CC BY-SA 4.0 | yes | yes | en, de, ja, zh idioms; en, de, zh collocations; de, ja, zh synonyms and word families |
| [Google ML Glossary](https://developers.google.com/machine-learning/glossary) (text) | Google | CC BY 4.0 | yes | no | en AI definitions, shortened |

`VERIFIED_OPEN`, not used yet: JMdict (EDRDG, CC BY-SA 4.0), CVDICT Chinese–Vietnamese (CC BY-SA 4.0), Vietnamese Wiktionary on Kaikki (CC BY-SA).

`LINK_ONLY` (nothing copied): [ÖIF A1 curriculum](https://www.integrationsfonds.at) (which topics belong to A1), [NIKL teaching centre](https://klp.korean.go.kr) (grade of each Korean pattern; all rights reserved and it refuses automated clients, so do not script it).

`REVIEW_REQUIRED` (nothing taken): tanos.co.uk JLPT lists (site did not answer), Goethe-Institut word lists (refused the request), MERLIN at Eurac (bot check, not bypassed), Common Voice and Deutsche Welle (terms not read), Universal Dependencies (licence differs per treebank). Not looked at: OER Commons, Open Textbook Library, BCcampus, Project Gutenberg.

`REJECTED`: GerVLPro (non-commercial research only, no redistribution), DAFlex (CC BY-NC-SA), UniversalCEFR `elg_cefr_de` (CC BY-NC), hanabira.org **Korean** grammar (open licence, but invented forms and levels that contradict each other).

Rows built from a share-alike source (CC BY-SA) stay under that licence when they are passed on. Each word and lesson shows its source line to the learner.

### Levels

No exam board publishes a word list we may use, so every level is an estimate and the pages say so. Nothing is converted between systems.

| Language | Rule |
|---|---|
| ja-JP | Wiktionary's JLPT appendix; grammar: level file of hanabira.org |
| ko-KR | dictionary grade beginner → TOPIK I; intermediate and advanced → TOPIK II; grammar outside ㄱ: ungraded |
| de-DE | lowest level at which at least 3 texts and 2% of the MERLIN texts use the word; grammar past the A1 list: ungraded |
| en-US | CEFR-J 1.5, then Octanove; an AI definition takes the level of its hardest word |

Where no open source gives a level, the item says "Chưa xếp cấp" (`UNGRADED`) and has no CEFR level: German grammar past A1, Korean grammar outside ㄱ, every idiom and collocation.

### Run it

```
node scripts/self-learn-etl/fetch-raw.mjs open                         # download, checksum; keeps what is there
python -I scripts/self-learn-etl/open-pick.py .cache <ja|ko|de|en>     # code picks and grades, once per language
python -I scripts/self-learn-etl/open-pick.py .cache <..|zh>_phrases   # idioms and collocations; one language at a time (Wiktionary limits requests)
node scripts/self-learn-etl/tatoeba-write.mjs open                     # Claude writes the Vietnamese; finished batches are kept
node scripts/self-learn-etl/tatoeba-check.mjs blind .cache/open        # Gemini solves without the key
node scripts/self-learn-etl/tatoeba-check.mjs review .cache/open       # Claude looks for errors
node scripts/self-learn-etl/open-build.mjs                             # seeds from what passed both; prints every reason for a drop
node --env-file=.env.local scripts/self-learn-etl/seed-db.mjs          # upsert by slug; safe to run again
```

Synonyms and word families come last: `open-pick.py .cache <..|zh>_related` reads the built seeds, then write, check, `tatoeba-build.mjs` and `open-build.mjs` once more.

Staging is `.cache/open` (not in git): an item that misses a check stays there and never reaches the database. `.cache/open/manifest.json` holds URL, licence, size, SHA-256 and date of each file that `fetch-raw.mjs` downloads. Kaikki and Wiktionary answers, which `open-pick.py` asks for word by word, are kept in `.cache/open` but are not in that list. To undo a bank, take its file out of `supabase/seeds` and run `seed-db.mjs`, which archives its rows; do not delete them, students' answers point at them.

**Add a source:** read its licence and robots.txt at the source, add a row above, add the file to `OPEN` in `fetch-raw.mjs`, pick from it in `open-pick.py`, add its credit line in `open-build.mjs`, run the steps, then `npm test`. A source that is not `VERIFIED_OPEN` gives no content.

### Ingestion and quality report (2026-12-29, both rounds)

| Language | Words by level | Idioms | Collocations | Lessons | Questions | Words with synonyms or relatives |
|---|---|---|---|---|---|---|
| ja-JP | 325 (N5 64, N4 62, N3 61, N2 66, N1 72) | 21 | none: no open source found | 32 | 506 | 81 |
| ko-KR | 210 (TOPIK I 72, TOPIK II 138) | 25 | 25 | 66 (47 ungraded) | 588 | 61 |
| de-DE | 228 (A1 21, A2 70, B1 72, B2 65) | 21 | 22 | 40 (26 ungraded) | 471 | 127 |
| en-US | 101 | 24 | 27 | none planned | 152 | 55, with those of `self-learn-en-b2.json` |
| zh-CN | in `self-learn-zh-tatoeba.json` | 17 | 14 | as before | 31 | 32, in `self-learn-zh-tatoeba.json` |

- Of 1,439 words and phrases that were written, the writer dropped 344, the reviewer 17 and the blind solver 2; 14 English words were withheld by hand because the sentence used a sense outside the deck's topic (`OFF_TOPIC` in `open-build.mjs`), and 2 stood alone in a deck. Synonym entries: 356 of 515 kept. All lessons were kept.
- What the reviewer reported in lessons and in the first round was corrected in `open-fixes.json` and read again by both checks. So was what an independent test agent found when it read 100 items and 40 word families: no wrong answer key; one wrong translation, one outdated German comma rule, punctuation of 15 German lessons, and missing pinyin on the 31 Chinese phrases. A review on 2026-12-30 led to nine more corrected word cards (3 German, 3 Japanese, 3 Korean), read again by both checks.
- German A1 has 21 words, not 60: only 28 words meet the MERLIN rule for A1, and lowering the rule would only make the level less true.
- `exercise.test.ts` checks every row of the five files: Vietnamese meaning and explanation, part of speech, example with translation, kana reading for Japanese, source line, no duplicate, one right option.
- Loaded into the **local** database only (58 MB in all). Storage: 0 files added.

**Known limits.** Two AI models checked the content, no native speaker did; every item says so. The blind check covers whether a question has one answer, not whether the example is the best one. Some collocations are ordinary phrases (`birthday present`), as Wiktionary lists them. No audio files. No open list exists for IELTS. Most items were reviewed before the check refused replies with an unknown id; the kept logs show no lost report, but not every log was kept.
