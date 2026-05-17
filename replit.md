# Eden Novel

An AI-powered messenger-style interactive narrative engine where players experience dark anime-style stories through a chat bubble UI, complete with leveling, skill trees, Pilot AI autopilot mode, and MongoDB cloud backup.

## Run & Operate

- `pnpm --filter @workspace/eden-novel run dev` — run Eden Novel (port 18436)
- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string (API server only)
- Required env: `MONGODB_URI` — MongoDB Atlas URI for cloud backup sync

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Eden Novel: React 19 + Vite + TypeScript + Tailwind CSS + Framer Motion + Wouter routing
- DB: IndexedDB via Dexie.js (local, no server needed for stories)
- Cloud backup: MongoDB Atlas (via API server proxy — `src/services/mongoSync.ts`)
- AI: HuggingFace Inference API via router.huggingface.co/v1 (streaming SSE)
- API Server: Express 5 + MongoDB driver (for cloud sync)
- Build: esbuild (CJS bundle) for API; Vite for Eden Novel

## Where things live

- `artifacts/eden-novel/src/` — all Eden Novel source code
- `artifacts/eden-novel/src/core/genreStartingSkills.ts` — genre skill defs, MC_TRAITS, INITIAL_SKILL_POINTS
- `artifacts/eden-novel/src/presets/` — all AI narrative prompt presets (44+ files)
- `artifacts/eden-novel/src/database/` — Dexie.js IndexedDB schema and table helpers
- `artifacts/eden-novel/src/services/` — AI model, orchestration, progression, memory, chapters, pilot, mongoSync
- `artifacts/eden-novel/src/context/` — React context providers (App, Model, Story, Progression)
- `artifacts/eden-novel/src/screens/` — full-screen routes
- `artifacts/eden-novel/src/panels/` — slide-up bottom sheet panels
- `artifacts/eden-novel/src/overlays/` — full-screen overlays (level up, skill tree)
- `artifacts/eden-novel/src/components/` — shared UI components
- `artifacts/eden-novel/src/parsers/tagParser.ts` — parses /tag:value/ narrative tags from AI output
- `artifacts/api-server/src/routes/mongo.ts` — MongoDB sync API routes (/api/mongo/*)

## Architecture decisions

- **IndexedDB (Dexie.js)** for all story data — source of truth, works offline, all data stays on device
- **MongoDB Atlas** for cloud backup — syncs via API server (`/api/mongo/sync/:novelId`) after chapter close
- **HuggingFace Router API** for AI inference — streaming SSE, compatible with many open-source models
- **Preset-stacked system prompts** — presets are `.ts` files loaded via `import.meta.glob()` and stacked to build context-rich prompts
- **Tag-based narrative parsing** — AI uses `/tag_name:value/` inline tags to signal game events (level up, new characters, location changes, etc.)
- **Wouter** for routing instead of React Router — minimal, no history API conflicts with Vite base path
- **Framer Motion** for all animation — slide-up panels, bubble-in chat, level-up overlays

## Product

- 20 genres (zombie, cultivation, school, cyberpunk, fantasy, mafia, romance, horror, detective, space sci-fi, military, apocalypse, historical, survival, superpower, isekai, vampire, slice of life, thriller, crime noir)
- **4-step novel creation**: Genre → Setup (title/name/world/story seed) → MC Traits → Starting Skill Allocation (5 pts, max 30/skill, custom skills supported)
- **MC Traits system**: Personality, Attitude, Risk Tolerance, Altruism — shapes AI narration and NPC reactions
- **Genre-specific starting skills**: 8 skills per genre, player allocates 5 points at creation
- **Custom skills**: Players can add any skill not on the genre list
- Messenger-style chat bubble UI for story playback
- Streaming AI generation with token-by-token display
- Level-up overlays with stat allocation (+3 pts/level, max 30/stat) and skill unlock (AI-generated, rarity system)
- **Skill Tree overlay** with legendary/epic/rare/common rarity display and evolution hints
- **Status panel** with genre-specific status cards and live point allocation (+/- buttons)
- **Auto chapter every 20 actions** — chapter auto-closes with title/summary generation
- Pilot Mode: AI autopilot that makes story decisions autonomously
- Ask Eden panel: query the story guide about past events
- **Character panel** with tabs (All/Alive/Dead), location tracking, introduction status, genre-specific fields, relationship bars
- Chapter system with auto-generated titles and summaries
- Timeline branching for alternate story paths
- All data stored locally in IndexedDB — no server, no login required
- MongoDB cloud backup via API server for cross-device sync

## User preferences

- Mobile-first, dark anime aesthetic
- TypeScript everywhere (no .js files)
- Preset system for prompt engineering — all prompts live in `src/presets/*.ts`

## Gotchas

- Preset files must `export default` a string — the glob loader expects `.default` to be a string
- `world_state` table uses `&novel_id` (unique index) in Dexie — there's only one world state per novel
- presetManager must call `loadAll()` before any `stackPresets()` calls
- HF API base: `https://router.huggingface.co/v1` — streaming uses SSE with `data:` prefix lines
- Do NOT run `pnpm dev` at workspace root — use workflow or `pnpm --filter`
- Starting skill allocations map to genre stat keys (case-insensitive partial match); unmatched skills become custom stats
- `action_count` on Novel is incremented per player action; resets to 0 after chapter close
- Characters: `has_introduced_self` = true for protagonist (auto), false for NPCs until they speak
- `current_location` on Character tracks where they are; updated via orchestrationService when location tag fires
- DB is version 3 — upgrades automatically handle migration of existing novels/characters

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
- MongoDB routes: GET/POST `/api/mongo/novel/:id`, `/api/mongo/chapters/:id`, `/api/mongo/sync/:id`
- `mongoSync.ts` exports `syncNovelToMongo(novelId, mcUid)` — call after chapter close for cloud backup
- New presets added: `mc_traits_system.ts`, `story_seed_integration.ts`, `chapter_system.ts`
