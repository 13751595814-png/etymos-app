# Etymos Backend & Shared Engine Specification Contract

## Directory Layout
- `shared/types.ts` — Single source of truth for all domain types (DO NOT break exported interfaces).
- `shared/aiPrompts.ts` — The 4 built-in AI system prompt templates (must match user spec verbatim in structure).
- `shared/fsrs.ts` — Isomorphic FSRS + Anti-Frustration Daily Review Percentage Engine + Load Smoothing + Decay Detection.
- `shared/diff.ts` — Isomorphic Confusable Words Diff Highlight Engine (character alignment returning `DiffSegment[]`).
- `backend/` — Node.js + TypeScript (Express + Zod + local JSON/SQLite persistence) companion backend server on `http://localhost:8787`.
- `data/` — Full structured curriculum JSON files (consumed by BOTH `backend/` and `mobile/` offline bundle):
  - `data/units.json` — 160 units total: 120 core Latin/Greek root units + 40 Old English / Basic Life / Nature / Function-word theme units (with honest Old English explanations, zero fake roots; every unit has an 80–120 Chinese char vivid origin story).
  - `data/words.json` — Complete Gaokao 3500-word curriculum mapped cleanly to the 160 units; every word includes all 8 required fields (spelling, pos, usIpa, difficulty, morphemes + morphemeSummary, shortMeaning [2-5 chars] + fullMeaning, evolutionChain, etymologyPath, memoryStory [50-80 chars], examples [clozeEn <=12 words + clozeZh, dailyEn/Zh, examEn/Zh], distractors [3 high-confusion words]).
  - `data/affixes.json` — 100 common high-school prefixes & suffixes (affix, kind, coreMeaning, posEffect, 2 examples).
  - `data/phrases.json` — 560+ high-school high-frequency phrases across all 4 categories (`core_verb`, `prep_collocation`, `root_derived`, `confusable_synonym`), linked to `unitId`, with pattern, shortMeaning, pitfallTip, clozeEn/clozeAnswer/clozeZh, exampleEn/exampleZh.
  - `data/confusables.json` — 110 high-confusion look-alike word groups with diffNote, words (diffLabel, shortContrast 2-4 chars), letter-based mnemonicHook, and unique-context cloze questions (1-2 per word with answer, translationZh, explanationZh).
  - `data/boss_quizzes.json` — 3–5 Boss prefix-spelling quizzes per unit (500+ total).

## REST & SSE API Endpoints (`http://localhost:8787/api`)
- `GET  /api/health` — Health check + dataset stats summary.
- `GET  /api/curriculum/overview` — Units list + user progress summaries + decay warnings.
- `GET  /api/units/:unitId` — Full unit detail (unit metadata, words, phrases, bossQuizzes).
- `GET  /api/words/:wordId` — Single word detail + sibling words in same unit.
- `GET  /api/affixes?q=&kind=` — Searchable affix cheat sheet.
- `GET  /api/phrases?unitId=&category=&q=` — Filterable phrases.
- `GET  /api/confusables?q=` — Confusable groups + computed diff segments.
- `POST /api/confusables/diff` — Body `{ words: string[] }` -> `{ aligned: Record<string, DiffSegment[]> }`.
- `GET  /api/review/today` — Today's locked-denominator `DailyReviewSession` + full word cards in queue.
- `POST /api/review/submit` — Body `{ wordId, grade: 'again'|'hard'|'good', responseMs }` -> updated `DailyReviewSession` + card state.
- `POST /api/review/bonus` — Start bonus consolidation session after 100%.
- `POST /api/review/smooth-load` — Smooth overloaded future days in 7-day forecast.
- `POST /api/units/:unitId/complete-node` — Mark `intro|core|deep|phrase|boss` node completed.
- `GET  /api/snaps?type=&status=` — Error snap records.
- `POST /api/snaps` — Create error snap (persists compressed image + 3-column analysis + extracted vocab).
- `POST /api/snaps/:id/add-vocab` — Push selected extracted vocab terms into tomorrow/today review pool.
- `POST /api/snaps/:id/redo` — Mark redo result (`correct: boolean`), archiving if mastered.
- `GET  /api/stats/dashboard` — Full `StatsDashboardData` for Bento Grid.
- `GET  /api/preferences` / `PUT /api/preferences` — Read/update user settings (API keys returned masked on GET unless raw requested locally).
- `GET  /api/ai/prompts` — Return default + custom 4 AI system prompts.
- `POST /api/ai/test` — Test BYOK provider connectivity & return latency ms.
- `POST /api/ai/snap-analyze` — SSE stream for Error Snap 3-column OCR + diagnosis + vocab extraction (supports BYOK or smart local fallback).
- `POST /api/ai/rewrite-story` — SSE stream for rewriting a word's memory story (60-80 chars, style selectable) + write-through `ai_cache`.
- `POST /api/ai/confusable-variants` — Generate 2 new strong-context cloze variants for a confusable group.
- `POST /api/ai/context-story` — SSE stream stitching 8-10 forgotten words into a <=150-word bilingual micro-story.
- `GET  /api/vault/export` — Export complete `VaultSnapshot` JSON.
- `POST /api/vault/import` — Validate & restore `VaultSnapshot` JSON atomically.
- `POST /api/vault/webdav-sync` — Sync snapshot to configured WebDAV server.
