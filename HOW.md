# HOW.md — Eden Novel: Complete File-by-File Architecture

This document describes **every file** in the Eden Novel project, what it does, how it works internally, and exactly which other files it connects to.

---

## Table of Contents

1. [Project Overview & Data Flow](#1-project-overview--data-flow)
2. [Root Workspace Files](#2-root-workspace-files)
3. [Eden Novel Frontend — Entry & Routing](#3-eden-novel-frontend--entry--routing)
4. [Context Providers](#4-context-providers)
5. [Database Layer (IndexedDB via Dexie.js)](#5-database-layer-indexeddb-via-dexiejs)
6. [Services Layer](#6-services-layer)
7. [Core Utilities & Configuration](#7-core-utilities--configuration)
8. [Parsers](#8-parsers)
9. [Preset System (AI Prompt Engineering)](#9-preset-system-ai-prompt-engineering)
10. [Screens (Full-Screen Routes)](#10-screens-full-screen-routes)
11. [Panels (Bottom-Sheet Overlays)](#11-panels-bottom-sheet-overlays)
12. [Overlays (Full-Screen Modal Layers)](#12-overlays-full-screen-modal-layers)
13. [Components](#13-components)
14. [Hooks](#14-hooks)
15. [API Server](#15-api-server)
16. [Shared Libraries (lib/)](#16-shared-libraries-lib)
17. [Connection Map: Who Imports What](#17-connection-map-who-imports-what)

---

## 1. Project Overview & Data Flow

Eden Novel is a **mobile-first, AI-powered interactive narrative engine** presented as a messenger-style chat UI. The player experiences a dark anime story through chat bubbles, makes choices, levels up their character, and can enable Pilot Mode (AI autopilot) to watch the story unfold automatically.

### High-Level Architecture

```
Browser (React SPA)
│
├── IndexedDB (Dexie.js) — LOCAL source of truth for ALL story data
│   ├── novels, chapters, scenes, characters
│   ├── progression_data, skill_registry
│   ├── memories, inventory, world_state, timelines
│
├── AI Provider (streaming SSE) — generates story text
│   ├── HuggingFace Router API (open-source models)
│   ├── Grok (xAI) — uses VITE_GROK_API_KEY env var
│   ├── Gemini (Google) — user provides API key
│   ├── OpenAI — user provides API key
│   ├── Claude (Anthropic) — user provides API key
│   ├── DeepSeek — user provides API key
│   └── Nova by Amazon (Nova 2 Sonic) — routes via nova-server.js backend; bearer token auth
│
├── Nova Server (nova-server.js) — local Node.js backend (port 3001)
│   ├── Express + Socket.IO — handles bidirectional WebSocket streaming
│   ├── Amazon Bedrock API (InvokeModelWithBidirectionalStream)
│   ├── POST /nova/tts — text-to-speech, returns base64 PCM audio
│   ├── POST /nova/generate — SSE story scene generation
│   └── GET /nova/health — key + connectivity check
│
└── API Server (Express) — cloud backup only
    └── MongoDB Atlas — backup/sync of IndexedDB data
```

### Complete Data Flow Per Player Action

```
Player clicks a choice or types an action
    ↓
StoryScreen.handleAction()
    ↓
orchestrationService.generateNextScene()
    ├── Loads world state from IndexedDB (worldStateService)
    ├── Loads memories from IndexedDB (memoryService)
    ├── Loads characters from IndexedDB (characterDB)
    ├── Builds system prompt from presetManager (stacks genre presets)
    ├── Sends prompt to AI via modelService (streaming SSE)
    │   └── Yields tokens → StoryContext.UPDATE_STREAMING (live preview bar)
    ├── parseNarrativeTags() extracts all /tag:value/ events from AI output
    ├── Applies tag side-effects:
    │   ├── /location_change/ → updateWorldStateFields()
    │   ├── /new_char/ → createCharacter() in IndexedDB
    │   ├── /level_up/ → progressionService.triggerLevelUp()
    │   ├── /skill_unlock/ → dispatch ADD_SKILL_UNLOCK
    │   ├── /chapter_end/ → chapterService.closeChapterAndBeginNext()
    │   ├── /inventory_add/ → inventoryDB.addItem()
    │   ├── /character_death/ → characterDB.updateCharacter(status='dead')
    │   └── /pilot_pause/ → dispatch PILOT_PAUSE
    ├── recordMemory() saves scene summary to IndexedDB
    └── incrementScene() updates world state scene counter
        ↓
StoryScreen.processParsedOutput()
    ├── parseBubbles() splits AI text into chat bubbles
    ├── dispatch ADD_BUBBLE for each bubble (narrator or NPC)
    └── dispatch SET_INTERACTION with choices array
        ↓
If actionCount >= 20 → closeChapterAndBeginNext() auto-chapter
If pilotMode → pilotService.makePilotDecision() → handleAction(chosen)
If levelUp → LevelUpOverlay shown
```

---

## 2. Root Workspace Files

### `/package.json`
Root workspace configuration. Defines global scripts:
- `pnpm run typecheck` — typechecks all packages in dependency order
- `pnpm run typecheck:libs` — only typechecks composite lib packages
- Global devDependencies: `typescript@5.9`, `prettier`
- Sets preinstall guard preventing npm/yarn usage

### `/pnpm-workspace.yaml`
Defines which directories are workspace packages:
- `artifacts/*` — deployable apps (eden-novel, api-server, mockup-sandbox)
- `lib/*` — shared TypeScript libraries
- `scripts` — utility scripts
- Defines catalog pins: shared dependency versions like `react`, `vite`, `framer-motion`, etc.

### `/tsconfig.json`
Root TypeScript solution file. Only references composite lib packages (`lib/api-zod`, `lib/api-client-react`, `lib/db`). Does NOT include artifact packages (they are leaves and checked separately).

### `/tsconfig.base.json`
Shared strict TypeScript defaults extended by all packages:
- `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`
- Target: ES2022, module: ESNext
- All packages extend this via `"extends": "../../tsconfig.base.json"`

### `/replit.nix`
Nix environment configuration for Replit. Provides Node.js 24 runtime, pnpm, and system tools.

### `/.replit`
Replit platform configuration. Defines workflows (which commands run per artifact), port mappings, and preview paths.

### `/replit.md`
Human-readable project overview and user preferences. Read by the agent before all tasks. Contains architecture decisions, stack details, file locations, and gotchas.

### `/.npmrc`
Sets `shamefully-hoist=false` (pnpm strict mode) — each package must declare its own dependencies.

### `/nova-server.js` (NEW)
Root-level Express + Socket.IO server that handles Amazon Nova 2 Sonic's bidirectional streaming protocol. Runs alongside the Vite frontend on port 3001 (configurable via `NOVA_SERVER_PORT` secret).

**Auth:** Reads `BEDROCK_API_KEY` from Replit Secrets, sets it as `process.env.AWS_BEARER_TOKEN_BEDROCK`, then injects `Authorization: Bearer <key>` into every Bedrock request via an AWS SDK middleware override — no AWS IAM credentials required.

**Dependencies:** `@aws-sdk/client-bedrock-runtime`, `express`, `socket.io`, `cors`, `uuid`

**Endpoints:**
| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/nova/health` | Health check — confirms key is configured and server is running |
| `POST` | `/nova/tts` | Accepts `{ text, speaker, isNarrator }` → streams Nova Sonic, returns `{ audioChunks: string[] }` (base64 PCM 24 kHz) |
| `POST` | `/nova/generate` | SSE story text generation — streams tokens as `data: {...}` events |

**Socket.IO events (server → client):**
- `nova:token` — individual text token during generation
- `nova:audio` — base64 PCM audio chunk
- `nova:done` — generation complete with `fullText`
- `nova:error` — error during generation

**TTS flow:** `StoryScreen` detects new bubble → calls `novaSonicService.speakBubble()` → fetches `/nova/tts` → decodes PCM → plays via WebAudio API. Deduplication via `Set<bubbleId>` prevents re-reading.

**Model:** `amazon.nova-2-sonic-v1:0` | **Region:** `us-east-1`

---

## 3. Eden Novel Frontend — Entry & Routing

**Location:** `artifacts/eden-novel/src/`

### `main.tsx`
**Entry point.** Mounts the React application.
```
ReactDOM.createRoot(#root) → renders <App />
```
- Imports: `App.tsx`, `index.css`
- Connected to: `App.tsx` (only)
- Loaded by: Vite bundler via `index.html`

---

### `App.tsx`
**Root application component.** Wraps everything in context providers and sets up routing.

**Provider nesting order (outer → inner):**
```
AppProvider (settings/theme)
  └── ModelProvider (AI provider state)
       └── StoryProvider (current story/bubble state)
            └── ProgressionProvider (RPG stats/skills)
                 └── WouterRouter (path-based routing)
                      └── GuardedRoutes (conditional navigation)
```

**`GuardedRoutes`** enforces a setup flow:
1. No provider selected → `/provider-select`
2. Provider = Grok → skip to `/novels` (key embedded in env)
3. Provider = Gemini/OpenAI/Claude/DeepSeek → check API key → `/api-key-setup` if missing
4. Provider = HuggingFace → check HF token → `/token-setup`, then model → `/model-selection`
5. Everything ready → routes proceed normally

**Routes registered:**
| Path | Component |
|------|-----------|
| `/provider-select` | ProviderSelectionScreen |
| `/api-key-setup` | ApiKeySetupScreen |
| `/token-setup` | HFTokenScreen |
| `/model-selection` | ModelSelectionScreen |
| `/novels` | NovelSelectionScreen |
| `/genre-picker` | GenrePickerScreen |
| `/story/:novelId` | StoryScreen |
| `/settings` | SettingsScreen |
| `/chapters/:novelId` | ChapterHistoryScreen |
| `/timeline/:novelId` | TimelineBranchScreen |
| `/` | NovelSelectionScreen |

**Imports from:** `AppContext`, `ModelContext`, `StoryContext`, `ProgressionContext`, all 10 screen components, `wouter`

---

### `index.css`
Global stylesheet. Imports Tailwind CSS base, components, and utilities. Defines custom utilities:
- `.no-scrollbar` — hides scrollbars across browsers
- `.safe-top` / `.safe-bottom` — safe area insets for mobile notch/home-bar
- CSS variable overrides for Tailwind dark theme
- Font imports (if any)

---

## 4. Context Providers

All contexts are in `src/context/`. They use React `createContext` + `useReducer` or `useState` to manage shared state. Consumers access them via custom hooks (e.g., `useStory()`).

---

### `context/AppContext.tsx`
**Purpose:** Stores user-configurable app settings. Persists to `localStorage` automatically on every change.

**State shape:**
```typescript
{
  theme: 'dark' | 'amoled' | 'light'  // UI color scheme
  bubbleDelay: number                   // ms delay between chat bubble animations (default 300)
  maxTokens: number                     // AI generation token limit (default 600)
  temperature: number                   // AI creativity/randomness (default 0.7)
  autoChapterEvery: number              // actions before auto-chapter (default 10)
  textSize: 'small' | 'medium' | 'large'
  pilotSensitivity: 'sensitive' | 'normal' | 'relaxed'
}
```

**How it works:**
- `loadSettings()` reads from `localStorage['eden_settings']` on init
- `reducer()` handles all `SET_*` actions and writes to `localStorage` after every change
- No async operations — purely synchronous state machine

**Consumer:** `StoryScreen` (reads `settings.bubbleDelay`, `maxTokens`, `temperature`, `textSize`), `SettingsScreen` (writes via `dispatch`)

**Exports:** `AppProvider`, `useAppSettings()`

---

### `context/ModelContext.tsx`
**Purpose:** Bridges `modelService` (class singleton) to React component tree. Provides reactive state for AI provider/model/connection status.

**How it works:**
- `modelService` is a class with its own internal `listeners[]` array (observer pattern)
- `ModelProvider` subscribes to `modelService.addListener(update)` on mount
- When any model state changes (token saved, model selected, etc.), `modelService.notifyListeners()` triggers the `update` function, which reads fresh state from the service and calls `setState()`
- All write operations are thin wrappers: `saveToken(t) → modelService.saveToken(t)`

**State exposed:**
```typescript
{
  hfToken, selectedModel, isConnected, connectionError
  availableModels, provider, providerSelected, isProviderReady
}
```

**Imports from:** `services/modelService.ts`
**Consumed by:** `App.tsx` (GuardedRoutes), `HFTokenScreen`, `ModelSelectionScreen`, `ApiKeySetupScreen`, `ProviderSelectionScreen`, `SettingsScreen`

**Exports:** `ModelProvider`, `useModel()`

---

### `context/StoryContext.tsx`
**Purpose:** Central real-time story state during active gameplay. All UI that displays story content reads from here.

**State shape:**
```typescript
{
  novelId: number | null          // active novel's IndexedDB ID
  mcUid: string                   // protagonist's internal_uid
  genre: string                   // e.g. 'zombie', 'fantasy'
  timelineId: string              // active timeline branch
  bubbles: Bubble[]               // all chat messages shown in the scroll area
  interactionMode: 'cinematic' | 'decision' | 'roleplay' | 'passive'
  choices: string[]               // current choice options (decision mode)
  isGenerating: boolean           // true while AI is streaming
  pilotMode: boolean              // AI autopilot active
  pilotPaused: boolean            // autopilot paused for player input
  pilotPauseReason: string        // why autopilot paused
  pendingLevelUp: LevelUpResult | null  // triggers LevelUpOverlay
  pendingSkillUnlocks: string[]   // toast notifications for new skills
  currentChapter: number
  currentLocation: string
  currentArc: string
  streamingText: string           // accumulates tokens during generation (live preview)
  error: string | null
  actionCount: number             // player actions in current chapter
}
```

**Bubble interface:**
```typescript
{
  id: string          // unique ID (from generateId())
  speaker?: string    // NPC name, or undefined for narrator
  content: string
  isNarrator?: boolean
  isUser?: boolean    // player's own action bubble
  isStreaming?: boolean
  bubbleColor?: string // character's unique color from CharacterDB
  timestamp: number
}
```

**Key actions:**
- `ADD_BUBBLE` — appends one bubble to the chat
- `UPDATE_STREAMING` — updates the live preview bar text (not yet committed to bubbles)
- `FINISH_STREAMING` — clears streaming text after commit
- `SET_GENERATING` — blocks player input while AI works
- `INCREMENT_ACTION` — increments chapter action counter
- `SET_PILOT` / `PILOT_PAUSE` / `PILOT_RESUME` — autopilot control

**Imports from:** `services/progressionService.ts` (for `LevelUpResult` type)
**Consumed by:** `StoryScreen.tsx` (primary consumer — reads + dispatches everything)

**Exports:** `StoryProvider`, `useStory()`, `Bubble` (type)

---

### `context/ProgressionContext.tsx`
**Purpose:** Caches the current MC's RPG progression data and skills for display in StatusPanel and LevelUpOverlay. Not a real-time reactive store — must be explicitly reloaded.

**State shape:**
```typescript
{
  progression: ProgressionData | null  // level, rank, stats, unspent points
  skills: SkillRegistry[]              // all unlocked skills
  reload: (novelId, mcUid) => Promise<void>  // re-fetches from IndexedDB
}
```

**How it works:**
- On mount: no data (null)
- `StoryScreen` calls `reload(novelId, mcUid)` after loading a novel and after each level-up
- `reload()` calls `getProgression()` + `getSkills()` from `progressionDB.ts` and updates state

**Imports from:** `database/progressionDB.ts`
**Consumed by:** `StoryScreen.tsx` (calls `reload`), `StatusPanel.tsx`, `LevelUpOverlay.tsx`, `SkillTreeOverlay.tsx`

**Exports:** `ProgressionProvider`, `useProgression()`

---

## 5. Database Layer (IndexedDB via Dexie.js)

**Location:** `src/database/`

All data is stored locally in the browser's IndexedDB. The database is **version 4** and handles migrations automatically.

---

### `database/db.ts`
**Purpose:** Defines the complete IndexedDB schema and all TypeScript interfaces for every table.

**Database class:** `EdenNovelDB extends Dexie`

**Tables and their schemas:**

| Table | Primary Key | Indexes | Description |
|-------|------------|---------|-------------|
| `novels` | `++id` | title, genre, created_at, last_played_at | One record per story |
| `chapters` | `++id` | novel_id, timeline_id, chapter_number | Auto-generated chapter records |
| `scenes` | `++id` | chapter_id, novel_id, timeline_id | Raw AI output per player action |
| `characters` | `++id` | novel_id, internal_uid, status, role | All NPCs + protagonist |
| `character_relationships` | `++id` | novel_id, character_a/b_uid | Relationship graph |
| `world_state` | `++id` | `&novel_id` (unique) | One world state object per novel |
| `progression_data` | `++id` | novel_id, character_uid | Level/rank/stats per character |
| `skill_registry` | `++id` | novel_id, character_uid, skill_name, rarity | Unlocked skills |
| `skill_tree_nodes` | `++id` | novel_id, character_uid, node_name, path_name | Skill tree graph |
| `timelines` | `++id` | novel_id, parent_timeline_id | Branch points |
| `memories` | `++id` | novel_id, timeline_id, importance_score | AI-summarized memory entries |
| `inventory` | `++id` | novel_id, character_uid | Items + currency |
| `presets_registry` | `++id` | preset_name, category | Loaded preset tracker |

**Migration versions:**
- **v1:** Initial schema
- **v2:** Adds `mc_traits_json`, `starting_skills_json`, `action_count` to novels (migration fills blanks with defaults)
- **v3:** Adds `current_location` and `has_introduced_self` to characters
- **v4:** Adds `starting_location` to novels

**Singleton export:** `export const db = new EdenNovelDB()`

**Imported by:** Every `*DB.ts` helper file, `grokContextBuilder.ts`

---

### `database/novelDB.ts`
**Purpose:** CRUD operations for the `novels` and `world_state` tables.

**Functions:**
- `createNovel(input)` — inserts a novel record, creates a blank world state JSON for it, returns the new `id`
- `getAllNovels()` — returns all novels sorted by `last_played_at` descending
- `getNovel(id)` — fetches one novel by primary key
- `deleteNovel(id)` — removes novel + cascades deletes to related tables
- `updateNovelLastPlayed(id)` — touches `last_played_at = Date.now()`
- `incrementNovelActionCount(id)` — increments `action_count` field and returns new value
- `resetNovelActionCount(id)` — sets `action_count = 0`
- `getWorldState(novelId)` — returns the parsed world state JSON object for a novel
- `setWorldState(novelId, state)` — upserts the world_state row

**Imported by:** `novelService.ts`, `worldStateService.ts`, `mongoSync.ts`

---

### `database/characterDB.ts`
**Purpose:** CRUD for the `characters` and `character_relationships` tables.

**Functions:**
- `createCharacter(input)` — generates a unique `internal_uid` (UUID-style), assigns a `bubble_color` from the `BUBBLE_COLORS` constants, inserts the record, returns the created character
- `getCharactersByNovel(novelId)` — all characters for a novel
- `getCharacterByUid(uid, novelId)` — single character lookup
- `updateCharacter(id, changes)` — partial update (e.g., `status: 'dead'`)
- `markCharacterIntroduced(uid, novelId)` — sets `has_introduced_self = true`
- `updateRelationship(novelId, aUid, bUid, type, val)` — upserts a relationship record

**Imported by:** `orchestrationService.ts`, `grokContextBuilder.ts`, `novelService.ts`, `mongoSync.ts`, `CharacterPanel.tsx`

---

### `database/chapterDB.ts`
**Purpose:** CRUD for the `chapters` table.

**Functions:**
- `addChapter(data)` — inserts a chapter record, increments `total_chapters` on the parent novel, returns new chapter `id`
- `getChaptersByNovel(novelId)` — all chapters ordered by `chapter_number`
- `getLastChapter(novelId)` — the most recent chapter

**Imported by:** `chapterService.ts`, `askEdenService.ts`, `mongoSync.ts`, `ChapterHistoryScreen.tsx`, `NovelSelectionScreen.tsx`

---

### `database/sceneDB.ts`
**Purpose:** CRUD for the `scenes` table (raw AI output archives).

**Functions:**
- `addScene(data)` — inserts raw AI output as a scene record
- `getLastScenes(novelId, timelineId, count)` — returns the N most recent scenes for context injection (used by HF/small models that need recent scene history)

**Imported by:** `orchestrationService.ts`, `grokContextBuilder.ts`

---

### `database/progressionDB.ts`
**Purpose:** CRUD for `progression_data` and `skill_registry` tables.

**Functions:**
- `createProgression(data)` — inserts initial progression record
- `getProgression(novelId, characterUid)` — fetches progression for a character
- `updateProgression(id, changes)` — updates level, rank, stats, unspent_points
- `addSkill(data)` — inserts a newly unlocked skill into the registry
- `getSkills(novelId, characterUid)` — all skills for a character

**Imported by:** `progressionService.ts`, `ProgressionContext.tsx`, `mongoSync.ts`

---

### `database/memoryDB.ts`
**Purpose:** CRUD for the `memories` table. Memories are short summaries of key story events.

**Functions:**
- `addMemory(data)` — inserts a new memory record
- `getTopMemories(novelId, timelineId, limit)` — returns highest-importance memories, sorted by `importance_score` descending
- `archiveOldMemories(novelId, timelineId, keepCount)` — marks oldest memories as `archived_at = Date.now()` to prevent unbounded growth (keeps only the top N)

**Imported by:** `memoryService.ts`, `grokContextBuilder.ts`

---

### `database/inventoryDB.ts`
**Purpose:** CRUD for the `inventory` table. Stores items and currency per character.

**Functions:**
- `initInventory(novelId, characterUid)` — creates a blank inventory record
- `getInventory(novelId, characterUid)` — fetches inventory
- `addItem(novelId, characterUid, itemName, qty)` — adds or increments an item in the `items_json` array
- `removeItem(novelId, characterUid, itemName, qty)` — decrements or removes an item

**Imported by:** `orchestrationService.ts`, `novelService.ts`, `InventoryPanel.tsx`

---

## 6. Services Layer

**Location:** `src/services/`

Services contain all business logic. They are plain TypeScript modules (not React), imported by screens, orchestration, and each other.

---

### `services/modelService.ts`
**Purpose:** Central AI provider abstraction. Single class `ModelService` that handles authentication, model selection, connection testing, and streaming generation across all 7 AI providers.

**Singleton:** `export const modelService = new ModelService()`

**State (on instance):**
- `hfToken` — HuggingFace access token (persisted to `localStorage['hf_token']`)
- `selectedModel` — model ID string (persisted to `localStorage['selected_model']`)
- `isConnected` — boolean connection status
- `connectionError` — last error string
- `availableModels` — array of models fetched from HF API
- `listeners[]` — observer callbacks for React context bridge

**AI Providers:**

| Provider | Base URL | Default Model | Auth |
|----------|----------|--------------|------|
| HuggingFace | `https://router.huggingface.co/v1` | User-selected | `hf_token` in localStorage |
| Grok (xAI) | `https://api.x.ai/v1` | `grok-3-fast` | `VITE_GROK_API_KEY` env var |
| Gemini | `https://generativelanguage.googleapis.com/v1beta/openai` | `gemini-2.0-flash` | `gemini_api_key` in localStorage |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` | `openai_api_key` in localStorage |
| Claude | `https://api.anthropic.com/v1` | `claude-3-5-haiku-20241022` | `claude_api_key` in localStorage |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` | `deepseek_api_key` in localStorage |
| Nova | `/nova/generate` (local backend) | `amazon.nova-2-sonic-v1:0` | `bedrock_api_key` in localStorage → `BEDROCK_API_KEY` secret (Bearer token) |

**Core method: `generateStream(systemPrompt, userPrompt, options): AsyncGenerator<string>`**
- Detects current provider and routes to the appropriate private stream method
- All providers (except Claude) use the OpenAI-compatible `/chat/completions` endpoint with `stream: true`
- Claude uses its own `/messages` API with `stream: true` and a different SSE event format (`content_block_delta`)
- `_readSSEStream()` is a shared SSE parser: reads chunks from `ReadableStream`, splits by `\n`, parses `data: {...}` JSON, yields `choices[0].delta.content`

**Fallback logic:** If Gemini returns 404 (model not found), retries with `gemini-1.5-flash`. Same for OpenAI → `gpt-4o`.

**`generateText()` method:** Non-streaming version for background tasks (chapter title generation, skill generation, pilot decisions). Uses the same provider routing but returns the full response text.

**Observer pattern:**
- `addListener(fn)` / `removeListener(fn)` — `ModelContext` subscribes/unsubscribes
- `notifyListeners()` — called after every state change so React re-renders

**Imported by:** `ModelContext.tsx`, `orchestrationService.ts`, `progressionService.ts`, `chapterService.ts`, `pilotService.ts`, `askEdenService.ts`, `presetManager.ts`

---

### `services/presetManager.ts`
**Purpose:** Loads all preset files (`.ts` files in `src/presets/`) and stacks them into system prompts for different AI tasks.

**Singleton:** `export const presetManager = new PresetManager()`

**How loading works:**
1. `loadAll()` uses Vite's `import.meta.glob('../presets/**/*.ts', { eager: true })` to import all preset modules at build time
2. Each preset file exports a `default` string
3. The string is stored in `this.presets[filename_without_extension]`
4. This must be called before any `stackPresets()` calls (called in `StoryScreen` + `GenrePickerScreen` before novel creation)

**Key methods:**

`getGenreSystemPrompt(genre)` — builds the main story system prompt by stacking:
```
base_narrator
+ {genre}_genre          (e.g. zombie_genre, fantasy_genre)
+ messenger_bubble_ui
+ character_metadata_expansion
+ world_state_persistence
+ leveling_system
+ mc_traits_system
+ story_seed_integration
+ story_opening_rules
+ starting_location
+ chapter_system
+ character_introduction_protocol
+ grok_content_policy     (only if provider === 'grok')
```

`getPilotDecisionPrompt()` — returns `pilot_autopilot_decision` preset
`getAskEdenPrompt()` — stacks `ask_eden_core` + `ask_eden_system_explainer`
`getChapterGenerationPrompt()` — stacks `chapter_generation` + `chapter_summary`
`getSkillGenerationPrompt(genre)` — stacks `ai_skill_generation` + `{genre}_progression` + `leveling_system`

**Imported by:** `orchestrationService.ts`, `progressionService.ts`, `chapterService.ts`, `pilotService.ts`, `askEdenService.ts`, `StoryScreen.tsx`, `GenrePickerScreen.tsx`

---

### `services/orchestrationService.ts`
**Purpose:** The brain of the story engine. Coordinates AI generation, tag parsing, and all resulting game state changes. This is the most complex file in the codebase.

**Exports two main functions:**

#### `generateNovelOpening(novelId, genre, mcName, worldName, storySeed, callbacks, mcTraitsJson?, startingLocation?)`
Called once when a new novel's first scene is needed (no prior bubbles).

Steps:
1. Calls `analyzeHook(storySeed, mcName)` to detect if the seed is a regression/rebirth story
2. Builds a detailed opening prompt with:
   - Hook timeline analysis block (tells AI exactly when in time the story starts)
   - MC traits block (personality, attitude, etc.)
   - Starting location constraint
   - 8-12 line scene structure rules
   - Mandatory choice format
3. Streams AI output token by token via `modelService.generateStream()`
4. If no `/choice/` tags appear in output, injects fallback choices automatically
5. Returns full text

#### `generateNextScene(novelId, timelineId, mcUid, mcName, genre, userAction, callbacks, maxTokens, temperature)`
Called for every subsequent player action.

Steps:
1. Loads novel, analyzes story seed for timeline constraints
2. For large-context providers (Grok/Gemini/OpenAI/Claude/Nova): calls `buildFullGrokContext()` — full IndexedDB dump
3. For small-context providers (HuggingFace): uses `buildMemoryContext()` + last 3 scenes
4. Builds character intro nudge (if any NPC hasn't introduced themselves yet)
5. Constructs user prompt with timeline constraints, context, and player action
6. Streams AI output
7. If no choices: injects fallback choices
8. Calls `parseNarrativeTags(fullText)` and fires all callbacks:
   - `onToken` → StoryContext streaming preview
   - `onTagsParsed` → (unused by caller, tags are processed inline)
   - `onLevelUp` → opens LevelUpOverlay
   - `onChapterEnd` → increments chapter counter
   - `onPilotPause` → pauses autopilot
   - `onNewCharacter` → informational
   - `onSkillUnlock` → shows toast
   - `onError` → shows error banner
9. Applies all parsed side-effects to IndexedDB:
   - Location changes → `updateWorldStateFields()`
   - World events → `addWorldEvent()`
   - Introduced speakers → `markCharacterIntroduced()`
   - New characters → `createCharacter()`
   - Inventory changes → `addItem()` / `removeItem()`
   - Character deaths → `updateCharacter({status:'dead'})`
   - Relationship updates → `updateRelationship()`
   - Level ups → `triggerLevelUp()`
   - Chapter ends → `closeChapterAndBeginNext()`
   - Pilot pause → callback
10. Saves memory: `recordMemory()` with first 300 chars of clean text

**`analyzeHook(hook, mcName)` (internal):**
- Detects regression/rebirth keywords (`reborn`, `regression`, `time travel`, etc.)
- Detects future-event references (`before the`, `two months before`, etc.)
- Generates a detailed `openingBlock` string that instructs the AI precisely where in time to begin
- Returns `{ isRegression, hasFutureEvent, timeBefore, futureEvent, openingBlock }`

**`buildTimelineConstraint(hook, mcName)` (internal):**
- For regression/future stories: generates a compact constraint block appended to EVERY scene prompt
- Prevents AI from jumping forward past the established timeline

**`isMCSpeaker(speaker, mcName)` (exported):**
- Used in `StoryScreen.processParsedOutput()` to skip rendering MC dialogue bubbles
- Handles partial name matching (e.g. "Kai" matches "Kai Tanaka")

**Imported by:** `StoryScreen.tsx`
**Imports from:** `modelService`, `presetManager`, `worldStateService`, `memoryService`, `grokContextBuilder`, `tagParser`, `characterDB`, `inventoryDB`, `sceneDB`, `chapterService`, `progressionService`, `novelService`

---

### `services/modelService.ts`
*(Documented in full above — see §6 ModelService)*

---

### `services/novaSonicService.ts` — Nova Sonic Frontend Client (NEW)
**Purpose:** Frontend TypeScript singleton that bridges the React app to the `nova-server.js` backend. Handles TTS audio fetching, PCM decoding, audio queue playback, and deduplication so every chat bubble is read aloud exactly once.

**Singleton:** `export const novaSonicService = new NovaSonicService()`

**Key state:**
- `socket` — Socket.IO client connection (path `/nova/socket.io`)
- `audioContext` — WebAudio `AudioContext` at 24 kHz (created lazily on first TTS call)
- `audioQueue` — `AudioBuffer[]` queue waiting to be played
- `currentSource` — currently playing `AudioBufferSourceNode`
- `isSpeaking` — true while audio is actively playing
- `isPaused` — true when user has pressed Stop
- `alreadySpoken` — `Set<string>` of bubble IDs that have already been sent to TTS (deduplication)

**Key methods:**

`connect()` / `disconnect()` — manages Socket.IO lifecycle; called when Nova provider is selected/deselected.

`speakBubble(bubbleId, text, speaker, isNarrator)`:
1. Checks `alreadySpoken` set — skips if already spoken
2. Adds `bubbleId` to `alreadySpoken`
3. If `isPaused`, returns immediately
4. POSTs to `/nova/tts` with `{ text, speaker, isNarrator }`
5. Receives `{ audioChunks: string[] }` (base64 PCM chunks)
6. Decodes each chunk via `pcmToAudioBuffer()` and pushes to `audioQueue`
7. Calls `playQueue()` if not already speaking

`pcmToAudioBuffer(pcmBytes)` — converts raw Int16 PCM bytes to a WebAudio `AudioBuffer` (divides each sample by 32768 to normalise to float32).

`playQueue()` — recursive: shifts next buffer from queue, creates `AudioBufferSourceNode`, plays it, and on `onended` calls itself again until queue is empty or paused.

`stop()` — sets `isPaused = true`, stops `currentSource`, clears `audioQueue`.

`resume()` — sets `isPaused = false`, restarts `playQueue()` if queue is non-empty.

`clearDedupe()` — clears `alreadySpoken` set; called when a new novel is loaded.

**Audio format:** Nova Sonic outputs raw PCM Int16 mono at 24 kHz. This service does NOT attempt to play it as MP3/WAV.

**Imported by:** `StoryScreen.tsx`

---

### `services/presetManager.ts`
*(Documented in full above — see §6 PresetManager)*

---

### `services/progressionService.ts`
**Purpose:** Manages the RPG leveling system. Handles initial stat allocation from starting skills, level-up calculations, and stat spending.

**Functions:**

`getRankForLevel(level, genre)` — maps level number to a rank string using `RANK_NAMES[genre]`. Every 3 levels = new rank tier (e.g. Level 1-3 → Bronze I, 4-6 → Bronze II, etc.).

`initPlayerProgression(novelId, characterUid, genre, startingSkills)`:
- Called once when a novel is created
- Stats start at 0 for all genre stat keys
- For each `StartingSkillAllocation` with `value > 0`:
  - Finds matching genre stat key (case-insensitive partial match)
  - Applies `value * 2` points (each allocated point = +2 stat value, cap at 30)
  - If no match found, creates a custom stat entry
- Inserts progression record with level=1

`triggerLevelUp(novelId, characterUid, genre)` → returns `LevelUpResult`:
1. Increments level by 1
2. Calculates new rank
3. For each genre stat: adds `floor(random * basePower) + 1` points (basePower scales with level)
4. Adds 3 unspent points to the pool
5. Calls `modelService.generateText()` with `getSkillGenerationPrompt(genre)` to generate an AI skill
6. Parses AI response: `NAME:`, `DESC:`, `RARITY:`, `EVOLVE:` fields
7. Falls back to `SKILL_FALLBACKS[genre]` array if AI generation fails
8. Saves skill to `skill_registry` table
9. Returns `{ oldLevel, newLevel, oldRank, newRank, statsGained, newSkill, unspentPoints }`

`spendStatPoints(novelId, characterUid, allocations)`:
- Called from `LevelUpOverlay` when player manually allocates stats
- Applies allocation to stats JSON, enforces 30 cap, deducts from `unspent_points`

**Imports from:** `progressionDB`, `genreStats`, `constants`, `modelService`, `presetManager`
**Imported by:** `orchestrationService.ts`, `novelService.ts`

---

### `services/chapterService.ts`
**Purpose:** Handles automatic chapter generation — titles, summaries, and chapter record creation.

**Functions:**

`generateChapterTitle(novelId, timelineId)` → string:
- Loads world state for context
- Sends a prompt to AI: "Generate a short chapter title (max 6 words)"
- Strips quotes from result, falls back to `"Chapter N"` on error

`generateChapterSummary(novelId, timelineId)` → string:
- Loads world state + last memories for context
- Sends a prompt: "Generate a 2-3 sentence chapter summary"
- Falls back to `"The story continues..."` on error

`closeChapterAndBeginNext(novelId, timelineId)` → chapterId:
1. Generates title (AI call)
2. Generates summary (AI call)
3. Loads current characters and world state
4. Inserts a chapter record with character + world snapshots
5. Returns new chapter ID

Called by: `StoryScreen` (on `action_count >= 20`) + `orchestrationService` (on `/chapter_end/` tag)

**Imports from:** `chapterDB`, `characterDB`, `worldStateService`, `modelService`, `presetManager`, `memoryService`
**Imported by:** `orchestrationService.ts`, `StoryScreen.tsx`

---

### `services/worldStateService.ts`
**Purpose:** Typed wrapper around the `world_state` IndexedDB table. Provides a structured `WorldStateData` interface and utility functions.

**`WorldStateData` interface** — the single world state object per novel:
```typescript
{
  genre, active_novel_id, active_timeline_id
  current_chapter, current_scene, scene_count_since_chapter
  current_location, current_arc, time_of_day, day_number, weather
  allowed_fields[], forbidden_fields[], enabled_systems[]
  established_locations[], active_factions[], world_events[]
  emotional_state, narrative_pacing
  pilot_mode_active
  progression_state: { current_level, current_rank, unspent_points, active_path, stats }
  active_character_uids[]
}
```

**Functions:**
- `loadWorldState(novelId)` — fetches and parses from IndexedDB
- `saveWorldState(novelId, state)` — serializes and upserts
- `updateWorldStateFields(novelId, updates)` — partial update (loads → merges → saves)
- `incrementScene(novelId)` — increments `current_scene` and `scene_count_since_chapter`
- `addWorldEvent(novelId, event)` — pushes to `world_events[]`, caps at 20 most recent
- `buildContextSummary(ws)` — returns a human-readable string for injection into AI prompts

**Imports from:** `novelDB`
**Imported by:** `orchestrationService`, `chapterService`, `askEdenService`, `StoryScreen`, `WorldPanel`

---

### `services/memoryService.ts`
**Purpose:** Manages the `memories` table. Memories are brief summaries of key story events that get injected into AI prompts to maintain narrative continuity.

**Functions:**

`recordMemory(novelId, timelineId, content, importanceScore, tags)`:
- Inserts a new memory record
- Calls `archiveOldMemories()` to keep total under 30

`buildMemoryContext(novelId, timelineId)` → string:
- Fetches top 10 memories by `importance_score`
- Returns formatted list: `"[Memory] content"`
- Used by `orchestrationService` (HF mode) and `askEdenService`

**Imports from:** `memoryDB`
**Imported by:** `orchestrationService.ts`, `chapterService.ts`, `askEdenService.ts`

---

### `services/pilotService.ts`
**Purpose:** AI Autopilot (Pilot Mode). When pilot mode is enabled, the AI reads the current choices and picks one autonomously.

**`PILOT_PAUSE_REASONS`** — map of pause codes to user-facing messages:
```
major_death → "A character has died. Resume Pilot Mode?"
moral_dilemma → "Major moral decision ahead. Take control?"
relationship_turn → "Relationship turning point. Resume Pilot?"
branch_event → "Story branch detected. Take control?"
```

**`makePilotDecision(choices, storyContext)`** → choice index (0-based):
1. Gets the `pilot_autopilot_decision` preset via `presetManager`
2. Sends prompt: "Given genre, arc, emotional state, recent events, and choices list — output ONLY a single digit"
3. Uses `maxTokens: 5, temperature: 0.4` (very short, low-creativity response)
4. Parses the digit with regex, returns as 0-based index into choices array
5. Falls back to index 0 on any error

**Imported by:** `StoryScreen.tsx`
**Imports from:** `modelService`, `presetManager`

---

### `services/askEdenService.ts`
**Purpose:** The "Ask Eden" feature — a story guide AI that answers questions about past events without changing story state.

**`askEden(novelId, timelineId, question)`** → string:
1. Loads world state, all characters, last 5 chapters, top 10 memories
2. Builds a context-rich prompt
3. Calls `modelService.generateText()` (non-streaming, 400 tokens)
4. Returns Eden's answer as plain text

The AI is instructed: "Answer as Eden, the story guide. Only reference events that have already happened."

**Imports from:** `modelService`, `presetManager`, `worldStateService`, `characterDB`, `chapterDB`, `memoryService`
**Imported by:** `AskEdenPanel.tsx`

---

### `services/novelService.ts`
**Purpose:** High-level novel management operations. The only service that touches multiple DB tables in one operation.

**`startNewNovel(input)`** → `{ novelId, mcUid }`:
1. Creates novel record in `novels` table
2. Creates protagonist character in `characters` table (role='protagonist', `has_introduced_self=true`)
3. Calls `initInventory()` for the MC
4. Calls `initPlayerProgression()` with starting skills
5. Returns both IDs for navigation

**Other functions:**
- `listNovels()` → all novels (sorted by last played)
- `loadNovel(id)` → single novel (also updates `last_played_at`)
- `removeNovel(id)` → deletion cascade
- `incrementActionCount(id)` → returns new count
- `resetActionCount(id)` → resets to 0

**Imports from:** `novelDB`, `characterDB`, `inventoryDB`, `progressionService`
**Imported by:** `StoryScreen.tsx`, `NovelSelectionScreen.tsx`, `GenrePickerScreen.tsx`

---

### `services/mongoSync.ts`
**Purpose:** Cloud backup — syncs local IndexedDB data to MongoDB via the API server. Runs silently; IndexedDB remains the source of truth.

**`syncNovelToMongo(novelId, mcUid)`** → boolean:
1. Reads all data in parallel: novel, characters, chapters, world state, progression, skills
2. POSTs to `/api/mongo/sync/${novelId}` with a complete snapshot
3. Returns `true` on success, `false` on any error (never throws)

**`checkMongoConnection()`** → boolean:
- GETs `/api/mongo/status`
- Returns `true` if `{ status: "connected" }`

**`API_BASE`** = `${import.meta.env.BASE_URL}api` — uses Vite's base URL to properly route through the reverse proxy.

Called by: `chapterService.ts` (after chapter close), `SettingsScreen.tsx` (connection test)

**Imports from:** `novelDB`, `characterDB`, `chapterDB`, `progressionDB`

---

### `services/grokContextBuilder.ts`
**Purpose:** Builds the complete "full context" prompt payload for large-context AI providers (Grok, Gemini, OpenAI, Claude). Instead of just recent memories, sends the ENTIRE story state.

**`buildFullGrokContext(novelId, timelineId)`** → string:
Queries all IndexedDB tables in parallel (10 parallel reads):
- `chapters`, `characters`, `world_state`, `character_relationships`, `memories`, `progression_data`, `skill_registry`, `inventory`, last 20 `scenes`

Formats into labeled sections:
```
=== WORLD STATE ===
=== ALL CHARACTERS (N) ===
=== RELATIONSHIPS ===
=== PROGRESSION ===
=== SKILLS (N) ===
=== INVENTORY ===
=== ALL MEMORIES (N) ===
=== ALL CHAPTERS (N) ===
=== RECENT SCENES (last N) ===
```

Returns the full string for injection into the AI user prompt.

**Imports from:** `db.ts` (direct Dexie access)
**Imported by:** `orchestrationService.ts`

---

### `services/portraitService.ts`
**Purpose:** Generates avatar initials and color for character portrait display.

**Functions:**
- `getPortraitColor(gender, characterUid)` — picks a color from `PORTRAIT_COLORS[gender]` array based on a hash of the UID (consistent per character)
- `getInitials(name)` — extracts first letters of first and last name words

**Imported by:** `CharacterAvatar.tsx`, `CharacterPanel.tsx`

---

### `services/validationService.ts`
**Purpose:** Guards against cross-genre contamination and invalid game state. Prevents AI hallucinations from corrupting game data.

**Functions:**
- `validateCharacterData(data, genre)` — blocks genre-inappropriate fields (e.g. `cultivation_rank` in a zombie novel)
- `validateStatAllocation(stats, genre, spentPoints, maxPoints)` — validates stat keys against `GENRE_STATS[genre]`, checks no negatives, checks point cap
- `sanitizeAIOutput(text)` — strips HTML tags, limits to 4000 chars
- `detectHallucination(text, genre)` — scans AI output for cross-genre keywords (e.g. "zombie horde" in a cultivation story)

**Imports from:** `genreStats.ts`
**Imported by:** (utility service — called defensively where needed)

---

## 7. Core Utilities & Configuration

**Location:** `src/core/`

---

### `core/constants.ts`
**Purpose:** Central store for all static game configuration arrays.

**Exports:**
- `RECOMMENDED_MODELS[]` — 8 curated HuggingFace/Together.ai models with labels, descriptions, speed/quality ratings
- `GENRES[]` — 20 genre definitions: `{ id, name, icon, description, color }`. Color is used as the card gradient tint in `NovelSelectionScreen`.
- `RANK_NAMES{}` — per-genre rank progression arrays (15 tiers each). Special arrays for cultivation, zombie, fantasy, superpower; all others use `default`.
- `BUBBLE_COLORS[]` — 15 dark hex colors assigned to characters at creation time
- `PORTRAIT_COLORS{}` — per-gender portrait background colors

**Imported by:** `App.tsx`, `NovelSelectionScreen.tsx`, `GenrePickerScreen.tsx`, `progressionService.ts`, `portraitService.ts`, `ModelSelectionScreen.tsx`

---

### `core/genreStats.ts`
**Purpose:** Defines the 7 stat keys for each of the 20 genres and fallback skill names for each genre.

**Exports:**
- `GENRE_STATS: Record<string, string[]>` — 7 stat names per genre (e.g. zombie: `['Core Level','Mutation Stability',...]`)
- `SKILL_FALLBACKS: Record<string, string[]>` — 7 skill name strings per genre, used when AI skill generation fails

**Imported by:** `progressionService.ts`, `validationService.ts`

---

### `core/genreStartingSkills.ts`
**Purpose:** Defines the 8 starting skills available for allocation at novel creation for each genre, plus the MC Traits system options.

**Exports:**
- `GENRE_STARTING_SKILLS: Record<string, StartingSkillDef[]>` — 8 skills per genre with name, description, icon, max (all 30)
- `MC_TRAITS` — 4 trait categories (personality, attitude, riskTolerance, altruism) with 6-10 option strings each
- `INITIAL_SKILL_POINTS = 5` — points available to distribute
- `MAX_SKILL_VALUE = 30` — per-skill cap
- TypeScript interfaces: `MCTraits`, `StartingSkillAllocation`, `StartingSkillDef`

**Imported by:** `GenrePickerScreen.tsx`, `progressionService.ts`

---

### `core/genreStartingLocations.ts`
**Purpose:** Pre-written starting location options for each genre's setup step.

**Exports:**
- `GENRE_STARTING_LOCATIONS: Record<string, string[]>` — 8-12 location strings per genre (e.g. zombie: `["Abandoned hospital", "Subway station", ...]`)

**Imported by:** `GenrePickerScreen.tsx`

---

### `core/utils.ts`
**Purpose:** Generic utility functions used across the app.

**Exports:**
- `generateId()` — returns a random UUID-style string (used for Bubble IDs)
- `formatDate(timestamp)` — formats a Unix ms timestamp to human-readable relative string (e.g. "2 days ago")

**Imported by:** `StoryScreen.tsx`, `NovelSelectionScreen.tsx`

---

### `lib/utils.ts`
**Purpose:** Tailwind CSS class merging utility (`cn()`). Combines `clsx` and `tailwind-merge` to safely merge class strings without conflicts.

**Imported by:** Almost all UI components

---

## 8. Parsers

### `parsers/tagParser.ts`
**Purpose:** Parses inline `/tag:value/` markers from AI narrative output. This is the core event-extraction mechanism — everything the AI signals back to the game engine flows through here.

**`parseNarrativeTags(text)`** → `TagParseResult`:

Processes the raw AI text in two passes:

**Pass 1:** Line-by-line scan for choice lines:
- Lines starting with `/choice/` → extract text → push to `result.choices[]`
- Non-choice lines → collected into `processedLines[]`
- If any choices found → `result.interactionMode = 'decision'`

**Pass 2:** Regex scan for inline tags `/ TAG_RE = /\/([a-zA-Z_]+)(?::([^/\n]*))?\//g /`:

| Tag | Effect |
|-----|--------|
| `/interaction_mode:roleplay/` | Sets interaction mode |
| `/location:Name/` or `/location_change:Name/` | Sets `result.locationChange` |
| `/level_up:true/` | Sets `result.levelUp = true` |
| `/chapter_end:true/` | Sets `result.chapterEnd = true` |
| `/new_char:Name\|gender\|role/` | Pushes to `result.newCharacters[]` |
| `/character_update:uid:field:val/` | Pushes to `result.characterUpdates[]` |
| `/skill_unlock:SkillName/` | Pushes to `result.skillUnlocks[]` |
| `/inventory_add:item:qty/` | Pushes to `result.inventoryAdds[]` |
| `/inventory_remove:item:qty/` | Pushes to `result.inventoryRemoves[]` |
| `/character_death:uid/` | Pushes to `result.characterDeaths[]` |
| `/relationship_update:uid:type:val/` | Pushes to `result.relationshipUpdates[]` |
| `/world_event:description/` | Pushes to `result.worldEvents[]` |
| `/pilot_pause:reason/` | Sets `result.pilotPause` |
| `/time_skip:description/` | Sets `result.timeSkip` |
| `/arc_complete/` | Sets `result.chapterEnd = true` |
| `/scene_start/`, `/scene_end/` | Stripped (structural only) |
| `/bold/`, `/endbold/`, `/italic/`, `/enditalic/` | Converted to markdown `**` / `_` |
| All other tags | Stripped from clean text |

**`parseBubbles(text)`** → array of `{ speaker?, content, isNarrator? }`:
- Splits text by newline
- For each line:
  - Matches `[Name]: "dialogue"` → `{ speaker: Name, content: dialogue }`
  - Matches `[Name] some text` → `{ speaker: Name, content: text }`
  - Otherwise → `{ content: line, isNarrator: true }`

**Imported by:** `orchestrationService.ts`, `StoryScreen.tsx`

---

## 9. Preset System (AI Prompt Engineering)

**Location:** `src/presets/`

Every `.ts` file in this directory exports a single `default` string. These strings are system-prompt instructions for the AI. They are loaded by `presetManager.ts` at runtime using `import.meta.glob()` and stacked in different combinations for different AI tasks.

**Rules:**
- Each file MUST have `export default "..."` as a string
- File name = preset key (used in `presetManager.stackPresets([...])`)
- Presets are combined with `\n---\n` separators

### Core Narrative Presets

**`base_narrator.ts`** — Establishes the AI's core narrator persona: dark anime style, immersive third-person perspective, formatting rules for dialogue and narration, forbidden behaviors (no meta-commentary, no addressing the player directly).

**`messenger_bubble_ui.ts`** — Tells the AI to format output for the messenger-style chat UI: `[Name]: "dialogue"` format for NPCs, narrator lines as plain paragraphs, `/choice/` format for player options.

**`story_opening_rules.ts`** — Rules specifically for the first scene of a novel: sensory grounding requirements, NPC introduction protocol, forbidden behaviors (jumping into action, skipping setup).

**`story_seed_integration.ts`** — How the AI should interpret the player's story hook/seed when generating scenes. Instructs the AI to honor the hook's premise without over-explaining or summarizing it.

**`chapter_system.ts`** — Rules about chapter structure: when chapter breaks happen, how to signal them with `/chapter_end:true/`, pacing guidelines.

**`world_state_persistence.ts`** — Instructs the AI to maintain consistency with the established world state: locations, NPCs, faction states, previously established facts.

**`character_introduction_protocol.ts`** — Rules for introducing new characters: physical description first, name revealed naturally in dialogue, `/new_char:Name|gender|role/` tag placement.

**`character_metadata_expansion.ts`** — How to enrich character descriptions with metadata tags for occupation, faction, personality markers.

**`leveling_system.ts`** — Explains the RPG progression system to the AI: when to use `/level_up:true/`, `/skill_unlock:name/`, how to narratively describe power growth.

**`mc_traits_system.ts`** — How the AI should use MC trait data (personality, attitude, risk tolerance, altruism) to shape the narrator's portrayal of the protagonist's inner experience.

**`starting_location.ts`** — Instructs the AI to honor the player's chosen starting location for the opening scene.

**`chapter_generation.ts`** + **`chapter_summary.ts`** — System prompts for the background AI tasks that generate chapter titles and summaries.

**`ai_skill_generation.ts`** — System prompt for generating skill cards at level-up. Defines the NAME/DESC/EFFECT/RARITY/EVOLVE response format.

**`ask_eden_core.ts`** + **`ask_eden_system_explainer.ts`** — Eden's persona and knowledge scope. Eden is a story guide who only speaks about past events.

**`pilot_autopilot_decision.ts`** — Instructions for Pilot Mode: given a story state and choice list, output only a single digit.

**`grok_content_policy.ts`** — Grok-specific content guidelines appended only when the provider is `grok`.

### Genre System Presets (20 files)

Each `{genre}_genre.ts` file defines genre-specific narrative rules:
- Tone and atmosphere
- What kinds of events are possible
- World-building rules
- Forbidden cross-genre elements

**Files:** `zombie_genre.ts`, `cultivation_genre.ts`, `school_genre.ts`, `cyberpunk_genre.ts`, `fantasy_genre.ts`, `mafia_genre.ts`, `romance_genre.ts`, `horror_genre.ts`, `detective_genre.ts`, `space_scifi_genre.ts`, `military_war_genre.ts`, `apocalypse_genre.ts`, `historical_genre.ts`, `survival_genre.ts`, `superpower_genre.ts`, `isekai_genre.ts`, `vampire_genre.ts`, `slice_of_life_genre.ts`, `thriller_genre.ts`, `crime_noir_genre.ts`

### Genre Progression Presets (12 files)

Each `{genre}_progression.ts` defines genre-specific skill naming, power scaling, and ability themes for that genre's level-up skill generation:

**Files:** `zombie_progression.ts`, `cultivation_progression.ts`, `school_progression.ts`, `cyberpunk_progression.ts`, `fantasy_progression.ts`, `mafia_progression.ts`, `romance_progression.ts`, `horror_progression.ts`, `school_progression.ts`, `isekai_progression.ts`, `superpower_progression.ts`, `thriller_progression.ts`, `vampire_progression.ts`

### `presets/types.ts`
Shared TypeScript types used across preset files (if any).

---

## 10. Screens (Full-Screen Routes)

**Location:** `src/screens/`

---

### `screens/ProviderSelectionScreen.tsx`
**Route:** `/provider-select`
**Purpose:** First-time setup — player picks their AI provider.

Shows a grid of provider cards: HuggingFace, Grok, Gemini, OpenAI, Claude, DeepSeek. Each card shows the provider's name, logo/icon, and description. On select: calls `modelContext.setProvider(p)` and navigates.

**Connects to:** `ModelContext`, `modelService.setProvider()`

---

### `screens/HFTokenScreen.tsx`
**Route:** `/token-setup`
**Purpose:** HuggingFace token entry and validation.

Player pastes their HF access token. Screen calls `modelContext.testConnection()` to validate it against the HF API, shows success/error state. On success: `modelContext.saveToken()` persists to localStorage.

**Connects to:** `ModelContext`, `modelService.testConnection()`

---

### `screens/ApiKeySetupScreen.tsx`
**Route:** `/api-key-setup`
**Purpose:** API key entry for Gemini, OpenAI, Claude, or DeepSeek.

Detects current provider, shows appropriate label and help link. On submit: `modelContext.saveApiKey(provider, key)`.

**Connects to:** `ModelContext`

---

### `screens/ModelSelectionScreen.tsx`
**Route:** `/model-selection`
**Purpose:** HuggingFace model selection.

Shows `RECOMMENDED_MODELS` cards and a custom model input. Fetches available models from HF API (`modelContext.fetchModels()`). On select: `modelContext.selectModel(modelId)`.

**Connects to:** `ModelContext`, `constants.RECOMMENDED_MODELS`

---

### `screens/NovelSelectionScreen.tsx`
**Route:** `/novels` and `/`
**Purpose:** Main library screen. Lists all saved novels.

Loads `listNovels()` and `getChaptersByNovel()` for each novel in parallel (to show chapter counts). Renders a card per novel with gradient tinted by genre color. Tap → navigate to `/story/:id`. Has double-confirm delete.

**Connects to:** `novelService.listNovels()`, `chapterDB.getChaptersByNovel()`, `constants.GENRES`

---

### `screens/GenrePickerScreen.tsx`
**Route:** `/genre-picker`
**Purpose:** 4-step novel creation wizard.

**Step 1 — Genre:** Grid of 20 genre cards. Select → advances to step 2.

**Step 2 — Setup:** Form fields:
- Novel Title (required)
- MC Name (required)
- World Name (optional)
- Starting Location (dropdown from `GENRE_STARTING_LOCATIONS[genre]` + custom input)
- Story Seed/Hook (textarea)
  
**Step 3 — MC Traits:** 4 dropdown selectors (Personality, Attitude, Risk Tolerance, Altruism) using `MC_TRAITS` options. Free-form text input fallback per trait. Skippable.

**Step 4 — Starting Skills:** `GENRE_STARTING_SKILLS[genre]` list with +/- buttons. Progress bar per skill. Points left counter. Add custom skill button. Skippable.

On create:
1. `presetManager.loadAll()`
2. `novelService.startNewNovel({title, genre, mcName, worldName, storySeed, startingLocation, mcTraits, startingSkills})`
3. `StoryContext.dispatch SET_NOVEL`
4. Navigate to `/story/:novelId`

**Connects to:** `novelService`, `presetManager`, `StoryContext`, `genreStartingSkills`, `genreStartingLocations`, `constants`

---

### `screens/StoryScreen.tsx`
**Route:** `/story/:novelId`
**Purpose:** The main gameplay screen. The most complex screen in the app.

**Layout (top to bottom):**
1. **Top Bar** — back button, chapter label + location, Pilot Mode toggle
2. **Pilot Pause Banner** — animated yellow bar with resume button
3. **Streaming Bar** — live token preview during AI generation
4. **Skill Unlock Toast** — purple toast for newly unlocked skills
5. **Error Banner** — red error with dismiss
6. **Bubble Scroll Area** — the chat feed (narrator + NPC + player bubbles)
7. **Interaction Area** — choice buttons + custom action input (hidden while generating)
8. **Bottom Navigation** — 4 tabs: Characters, Status, World, Ask Eden
9. **Panels** — 5 slide-up bottom sheets (one per tab + inventory)
10. **Overlays** — LevelUpOverlay, SkillTreeOverlay, LoadingOverlay

**Initialization sequence:**
1. `loadNovel(novelId)` → sets novel state
2. `presetManager.loadAll()` → loads all preset strings
3. `loadWorldState(novelId)` → restores chapter/location/arc
4. `getCharactersByNovel(novelId)` → finds MC uid
5. `StoryContext.dispatch SET_NOVEL`
6. Restores bubbles from `localStorage['eden_bubbles_{novelId}']`
7. `reloadProgression(novelId, mc.internal_uid)`
8. If no bubbles → calls `handleOpeningScene()`

**`handleOpeningScene()`:**
- Sets generating + passive mode
- Adds a streaming bubble placeholder
- Calls `generateNovelOpening()` — streams tokens → `UPDATE_STREAMING`
- After complete: clears bubbles, calls `processParsedOutput()` to render real bubbles
- Saves to localStorage

**`handleAction(action)`:**
- Adds player bubble (isUser=true)
- Calls `generateNextScene()` — streams tokens
- Calls `processParsedOutput()` — renders NPC/narrator bubbles
- `incrementActionCount()` — auto-chapter if ≥ 20
- Saves to localStorage
- If pilot mode + not paused → schedules `runPilotDecision()` after 1.5s

**`processParsedOutput(rawText, genre, mcName)`:**
- Calls `parseNarrativeTags()` + `parseBubbles()`
- For each bubble: checks `isMCSpeaker()` to skip MC dialogue
- Adds each bubble with `settings.bubbleDelay` animation pause between them
- Dispatches SET_INTERACTION with choices from parsed tags

**`runPilotDecision()`:**
- Reads current choices and world state
- Calls `makePilotDecision()` with story context
- Calls `handleAction(chosen_choice)`

**Connects to:** `StoryContext`, `ProgressionContext`, `AppContext`, `novelService`, `orchestrationService`, `chapterService`, `pilotService`, `tagParser`, `characterDB`, `worldStateService`, `presetManager`

---

### `screens/SettingsScreen.tsx`
**Route:** `/settings`
**Purpose:** App configuration and cloud sync controls.

Settings controls (all dispatch to `AppContext`):
- Theme selector
- Bubble delay slider
- Max tokens slider
- Temperature slider
- Text size selector
- Pilot sensitivity
- Auto-chapter interval

Also shows MongoDB connection status and a "Test Connection" button that calls `checkMongoConnection()`.

**Connects to:** `AppContext`, `ModelContext`, `mongoSync.checkMongoConnection()`

---

### `screens/ChapterHistoryScreen.tsx`
**Route:** `/chapters/:novelId`
**Purpose:** Browse all completed chapters of a novel.

Loads `getChaptersByNovel(novelId)` and displays each chapter as a card with title, summary, and chapter number. Tapping a chapter may navigate to a timeline branch.

**Connects to:** `chapterDB`

---

### `screens/TimelineBranchScreen.tsx`
**Route:** `/timeline/:novelId`
**Purpose:** Timeline branching interface for creating alternate story paths.

Displays timeline tree. Allows branching from any past chapter point to create a parallel story without overwriting the original.

**Connects to:** `db.timelines` table, `novelDB`

---

## 11. Panels (Bottom-Sheet Overlays)

**Location:** `src/panels/`

All panels are slide-up bottom sheets that appear over the story screen. They use `AnimatedPanel` wrapper with Framer Motion.

---

### `panels/CharacterPanel.tsx`
**Tab:** Characters
**Purpose:** Displays all characters in the current novel organized by tabs (All / Alive / Dead).

Shows per character:
- Portrait initials + color (from `portraitService`)
- Name, role, status badge
- Location (if tracked)
- Relationship bar (if data exists)
- Genre-specific metadata fields

**Connects to:** `characterDB`, `portraitService`, `genreStats`

---

### `panels/StatusPanel.tsx`
**Tab:** Status
**Purpose:** The RPG stats dashboard. Shows current level, rank, all genre stats with progress bars, unspent points, and skill count.

Has a "Skill Tree" button that closes the panel and opens `SkillTreeOverlay`.

**Connects to:** `ProgressionContext`, `genreStats`, `constants.RANK_NAMES`

---

### `panels/WorldPanel.tsx`
**Tab:** World
**Purpose:** Current world state visualization. Shows location, arc, time of day, weather, day number, recent world events, active factions, established locations.

**Connects to:** `worldStateService.loadWorldState()`

---

### `panels/AskEdenPanel.tsx`
**Tab:** Ask Eden
**Purpose:** Chat interface with the story guide AI. Player types a question, Eden answers about past events.

Maintains local `messages: AskEdenMessage[]` state. On submit: calls `askEdenService.askEden()`, appends response.

**Connects to:** `askEdenService`

---

### `panels/InventoryPanel.tsx`
**Tab:** (accessed from Status or separate tab)
**Purpose:** Shows the MC's inventory items and currency.

**Connects to:** `inventoryDB`

---

## 12. Overlays (Full-Screen Modal Layers)

**Location:** `src/overlays/`

---

### `overlays/LevelUpOverlay.tsx`
**Purpose:** Animated full-screen level-up celebration shown when `StoryContext.pendingLevelUp` is non-null.

Displays:
- Old level → New level
- Old rank → New rank (with glow if rank tier changed)
- Stats gained grid (each stat key + delta)
- Newly unlocked skill card (name, description, rarity badge, evolution hint)
- Unspent points counter
- +/- buttons to allocate unspent points to stats (calls `progressionService.spendStatPoints()`)
- "Continue Story" button that dispatches `SET_LEVEL_UP: null`

**Connects to:** `ProgressionContext`, `progressionService.spendStatPoints()`, `StoryContext`

---

### `overlays/SkillTreeOverlay.tsx`
**Purpose:** Full-screen skill tree display showing all unlocked skills with rarity colors.

Renders a grid of `SkillCard` components. Filter by rarity. Shows evolution hints.

**Connects to:** `ProgressionContext.skills[]`

---

## 13. Components

**Location:** `src/components/`

---

### Chat Components (`components/chat/`)

**`MessageBubble.tsx`** — A single chat message bubble. If `isUser=true`: right-aligned, user color. If speaker present: colored left-aligned bubble with speaker name badge. Renders markdown-lite (bold with `**`, italic with `_`). Animates in via Framer Motion `fadeIn`.

**`NarratorBubble.tsx`** — Narrator text line. Full-width, italic, gray. No speaker badge. Animates in differently from dialogue bubbles. Handles `isStreaming` state (shows cursor blink).

**`TypingIndicator.tsx`** — Three animated dots shown while AI is generating but before any tokens arrive. Pulses in and out.

**`CharacterAvatar.tsx`** — Circle avatar with initials + background color. Used in `CharacterPanel`.

---

### Choice Components (`components/choice/`)

**`ChoiceButton.tsx`** — Styled button for story choice options. Shows choice index badge + text. Animates in from bottom. Disabled while generating.

**`CustomActionInput.tsx`** — Text input + send button at the bottom of the story screen. Player types freeform actions here. Submits on Enter or button press. Disabled while generating.

---

### Common Components (`components/common/`)

**`AnimatedPanel.tsx`** — Bottom-sheet wrapper. Uses Framer Motion `y` animation (slides up from off-screen). Takes `open` + `onClose` props. Renders children inside a styled dark panel with drag handle indicator.

**`LoadingOverlay.tsx`** — Full-screen dark overlay with spinner + message text. Shown during novel initialization.

**`GenreBadge.tsx`** — Small badge chip showing genre name + icon. Used in novel cards.

**`ConnectionChip.tsx`** — Small status chip showing AI connection state (connected/disconnected/loading). Used in settings.

---

### Progression Components (`components/progression/`)

**`StatBar.tsx`** — Horizontal progress bar for a single stat. Shows stat name, value, and a filled bar (value/30 * 100%). Used in StatusPanel and LevelUpOverlay.

**`RankBadge.tsx`** — Styled badge showing current rank tier. Color-coded by tier (bronze/silver/gold/platinum/diamond etc.).

**`SkillCard.tsx`** — Card showing a skill's name, description, rarity badge (common=gray, rare=blue, epic=purple, legendary=orange/gold), and evolution hint. Used in SkillTreeOverlay and LevelUpOverlay.

---

### UI Components (`components/ui/`)

**Purpose:** Shadcn/Radix UI component library. These are pre-built accessible primitives styled with Tailwind CSS. The app uses these for complex UI elements.

Complete list of UI components (each is a separate file):
`accordion`, `alert-dialog`, `alert`, `aspect-ratio`, `avatar`, `badge`, `breadcrumb`, `button-group`, `button`, `calendar`, `card`, `carousel`, `chart`, `checkbox`, `collapsible`, `command`, `context-menu`, `dialog`, `drawer`, `dropdown-menu`, `empty`, `field`, `form`, `hover-card`, `input-group`, `input-otp`, `input`, `item`, `kbd`, `label`, `menubar`, `navigation-menu`, `pagination`, `popover`, `progress`, `radio-group`, `resizable`, `scroll-area`, `select`, `separator`, `sheet`, `sidebar`, `skeleton`, `slider`, `sonner`, `spinner`, `switch`, `table`, `tabs`, `textarea`, `toast`, `toaster`, `toggle-group`, `toggle`, `tooltip`

Most of these are installed but not actively used in the core gameplay loop. The app primarily uses custom-styled Tailwind divs/buttons in screens and panels.

---

## 14. Hooks

**Location:** `src/hooks/`

**`hooks/use-mobile.tsx`** — Returns a boolean `isMobile` based on a CSS media query `(max-width: 768px)`. Used to conditionally adjust layouts.

**`hooks/use-toast.ts`** — Sonner toast notification hook. Provides `toast.success()`, `toast.error()`, etc. Wraps the Sonner library.

---

## 15. API Server

**Location:** `artifacts/api-server/src/`

The API server is an Express 5 application that serves as a backend for MongoDB cloud sync. It is **not required** for gameplay — the game works fully offline without it.

---

### `api-server/src/index.ts`
**Entry point.** Reads `PORT` from environment (injected by Replit workflow), validates it, calls `app.listen(port)`. Logs `"Server listening"` on success.

**Imports:** `app.ts`, `lib/logger.ts`

---

### `api-server/src/app.ts`
**Express application factory.** Configures middleware stack and mounts the router.

**Middleware (in order):**
1. `pino-http` — request/response structured logging (logs method, URL, status code)
2. `cors()` — allows all origins (dev mode)
3. `express.json()` — parses JSON request bodies
4. `express.urlencoded({ extended: true })` — parses form data

**Router:** `app.use("/api", router)` — all routes are prefixed with `/api`

**Imports:** `routes/index.ts`, `lib/logger.ts`

---

### `api-server/src/lib/logger.ts`
**Purpose:** Creates and exports a Pino logger instance configured for the runtime environment (pretty-print in dev, JSON in production).

**Used by:** `index.ts`, `app.ts` (via pino-http)

---

### `api-server/src/routes/index.ts`
**Purpose:** Root router that mounts all sub-routers.

```
router.use(healthRouter)   → /api/healthz
router.use(mongoRouter)    → /api/mongo/*
```

---

### `api-server/src/routes/health.ts`
**Route:** `GET /api/healthz`
**Purpose:** Health check endpoint. Used by the platform to verify the server is running.

Returns `{ status: "ok" }` validated through `HealthCheckResponse` Zod schema from `@workspace/api-zod`.

---

### `api-server/src/routes/mongo.ts`
**Purpose:** All MongoDB synchronization routes. Manages a lazy-initialized `MongoClient` singleton.

**MongoDB connection:** `getDb()` lazily connects to `MONGODB_URI` env var and returns the `"eden_novel"` database.

**Routes:**

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/mongo/status` | Connection health check → `{ status: "connected" \| "disconnected" }` |
| `POST` | `/api/mongo/novel/:novelId` | Upsert a novel document (by `novel_id`) |
| `GET` | `/api/mongo/novel/:novelId` | Fetch a novel document |
| `POST` | `/api/mongo/chapter/:novelId/:chapterNumber` | Upsert a chapter document |
| `GET` | `/api/mongo/chapters/:novelId` | All chapters for a novel, sorted by chapter_number |
| `POST` | `/api/mongo/progression/:novelId` | Upsert progression document |
| `POST` | `/api/mongo/sync/:novelId` | **Batch sync** — accepts `{ novel, chapters[], characters[], progression, skills[], worldState }` and upserts all in parallel |

**Upsert strategy:** All writes use MongoDB `updateOne(..., { $set: data }, { upsert: true })` so the same endpoint safely handles both new and existing records.

---

## 16. Shared Libraries (`lib/`)

---

### `lib/api-spec/`
**Purpose:** The OpenAPI contract definition for the API server.

**`openapi.yaml`:** Defines the API spec:
- One endpoint: `GET /healthz` → `HealthStatus { status: string }`
- This spec is the source of truth for code generation

**`orval.config.ts`:** Code generation configuration. Tells Orval to generate:
- React Query hooks → `lib/api-client-react/src/generated/`
- Zod validation schemas → `lib/api-zod/src/generated/`

Run codegen: `pnpm --filter @workspace/api-spec run codegen`

---

### `lib/api-zod/`
**Purpose:** Auto-generated Zod schemas from the OpenAPI spec.

**`src/generated/types/healthStatus.ts`** — exports `HealthStatus` Zod schema
**`src/generated/api.ts`** — exports `HealthCheckResponse` schema
**`src/index.ts`** — re-exports all schemas

**Used by:** `api-server/src/routes/health.ts` (for response validation)

---

### `lib/api-client-react/`
**Purpose:** Auto-generated React Query hooks from the OpenAPI spec.

**`src/generated/api.ts`** — exports `useHealthCheck` React Query hook
**`src/generated/api.schemas.ts`** — TypeScript types
**`src/custom-fetch.ts`** — custom fetch adapter
**`src/index.ts`** — barrel re-export

Used by any frontend that wants type-safe API calls (currently not heavily used by eden-novel since it talks directly to IndexedDB and uses `mongoSync.ts` for API calls).

---

### `lib/db/`
**Purpose:** Drizzle ORM schema and connection for the PostgreSQL database (used by the API server for relational data if needed).

**`src/schema/index.ts`** — Drizzle table definitions
**`src/index.ts`** — exports `db` client and schema
**`drizzle.config.ts`** — migration and push configuration

Run migrations: `pnpm --filter @workspace/db run push`

Requires: `DATABASE_URL` environment variable

---

## 17. Connection Map: Who Imports What

This section shows the complete import graph in a flat format. Read as: **File** → imports from → **[dependencies]**

### Eden Novel Frontend

```
main.tsx
  → App.tsx, index.css

App.tsx
  → context/AppContext, ModelContext, StoryContext, ProgressionContext
  → screens/* (all 10)
  → wouter

context/AppContext.tsx
  → (no local imports)

context/ModelContext.tsx
  → services/modelService

context/StoryContext.tsx
  → services/progressionService (LevelUpResult type)

context/ProgressionContext.tsx
  → database/progressionDB

services/modelService.ts
  → (no local imports — self-contained class)

services/presetManager.ts
  → services/modelService (to check provider for grok_content_policy)

services/orchestrationService.ts
  → modelService, presetManager, worldStateService, memoryService
  → grokContextBuilder, tagParser
  → database/characterDB, inventoryDB, sceneDB
  → services/chapterService, progressionService, novelService

services/worldStateService.ts
  → database/novelDB

services/memoryService.ts
  → database/memoryDB

services/chapterService.ts
  → database/chapterDB, characterDB
  → services/worldStateService, modelService, presetManager, memoryService

services/progressionService.ts
  → database/progressionDB
  → core/genreStats, core/constants
  → services/modelService, presetManager

services/pilotService.ts
  → services/modelService, presetManager

services/askEdenService.ts
  → services/modelService, presetManager, worldStateService, memoryService
  → database/characterDB, chapterDB

services/novelService.ts
  → database/novelDB, characterDB, inventoryDB
  → services/progressionService

services/mongoSync.ts
  → database/novelDB, characterDB, chapterDB, progressionDB

services/grokContextBuilder.ts
  → database/db (direct Dexie access)

services/validationService.ts
  → core/genreStats

services/portraitService.ts
  → core/constants

parsers/tagParser.ts
  → (no local imports)

core/constants.ts
  → (no local imports)

core/genreStats.ts
  → (no local imports)

core/genreStartingSkills.ts
  → (no local imports)

core/genreStartingLocations.ts
  → (no local imports)

core/utils.ts
  → (no local imports)

screens/StoryScreen.tsx
  → context/StoryContext, ProgressionContext, AppContext
  → services/novelService, orchestrationService, chapterService, pilotService
  → parsers/tagParser
  → database/characterDB
  → services/worldStateService, presetManager
  → core/utils
  → database/db (Novel type)
  → components/chat/*, components/choice/*, components/common/LoadingOverlay
  → panels/*, overlays/*

screens/GenrePickerScreen.tsx
  → context/StoryContext
  → services/novelService, presetManager
  → core/genreStartingSkills, genreStartingLocations, constants

screens/NovelSelectionScreen.tsx
  → services/novelService
  → database/chapterDB
  → core/constants, utils

screens/SettingsScreen.tsx
  → context/AppContext, ModelContext
  → services/mongoSync

panels/AskEdenPanel.tsx
  → services/askEdenService

panels/StatusPanel.tsx
  → context/ProgressionContext
  → core/genreStats, constants

panels/WorldPanel.tsx
  → services/worldStateService

panels/CharacterPanel.tsx
  → database/characterDB
  → services/portraitService

panels/InventoryPanel.tsx
  → database/inventoryDB

overlays/LevelUpOverlay.tsx
  → context/ProgressionContext
  → services/progressionService

overlays/SkillTreeOverlay.tsx
  → context/ProgressionContext

database/db.ts
  → (dexie only — no local imports)

database/novelDB.ts   → database/db
database/characterDB.ts → database/db, core/constants
database/chapterDB.ts → database/db
database/sceneDB.ts   → database/db
database/progressionDB.ts → database/db
database/memoryDB.ts  → database/db
database/inventoryDB.ts → database/db
```

### API Server

```
index.ts → app.ts, lib/logger
app.ts → routes/index, lib/logger
routes/index.ts → routes/health, routes/mongo
routes/health.ts → @workspace/api-zod
routes/mongo.ts → mongodb
lib/logger.ts → pino
```

---

## Quick Reference: File Purposes at a Glance

| File | One-Line Summary |
|------|-----------------|
| `main.tsx` | React DOM mount point |
| `App.tsx` | Context providers + route guarding + navigation |
| `AppContext.tsx` | Settings state (theme, tokens, temperature) → localStorage |
| `ModelContext.tsx` | React bridge to modelService singleton |
| `StoryContext.tsx` | Real-time story state (bubbles, choices, generating, pilot) |
| `ProgressionContext.tsx` | RPG level/stats/skills cache (reloaded on demand) |
| `database/db.ts` | Dexie IndexedDB schema with 13 tables |
| `database/novelDB.ts` | Novel + world_state CRUD |
| `database/characterDB.ts` | Character + relationship CRUD |
| `database/chapterDB.ts` | Chapter CRUD |
| `database/sceneDB.ts` | Scene archive CRUD |
| `database/progressionDB.ts` | RPG data CRUD |
| `database/memoryDB.ts` | Memory CRUD with archive rotation |
| `database/inventoryDB.ts` | Inventory + items CRUD |
| `nova-server.js` | Nova Sonic backend — Express + Socket.IO, TTS + story generation via Amazon Bedrock |
| `services/modelService.ts` | AI provider abstraction (7 providers, streaming) |
| `services/novaSonicService.ts` | Nova Sonic frontend client — TTS fetch, PCM decode, audio queue, deduplication |
| `services/presetManager.ts` | Loads + stacks preset strings into system prompts |
| `services/orchestrationService.ts` | Story generation + tag processing + side-effects |
| `services/worldStateService.ts` | Typed world state load/save/update |
| `services/memoryService.ts` | Record + retrieve story memories |
| `services/chapterService.ts` | AI chapter title/summary + chapter record creation |
| `services/progressionService.ts` | Level-up, stat allocation, skill generation |
| `services/pilotService.ts` | AI autopilot choice selection |
| `services/askEdenService.ts` | Story guide AI Q&A |
| `services/novelService.ts` | Novel creation + management (multi-table) |
| `services/mongoSync.ts` | Cloud backup to MongoDB via API server |
| `services/grokContextBuilder.ts` | Full IndexedDB dump for large-context AI prompts |
| `services/validationService.ts` | Anti-hallucination + data validation |
| `services/portraitService.ts` | Character avatar initials + color |
| `parsers/tagParser.ts` | Extracts /tag:value/ events from AI output |
| `core/constants.ts` | Genres, models, rank names, colors |
| `core/genreStats.ts` | 7 stat keys per genre + skill fallbacks |
| `core/genreStartingSkills.ts` | 8 starting skills per genre + MC traits |
| `core/genreStartingLocations.ts` | Starting location options per genre |
| `core/utils.ts` | generateId(), formatDate() |
| `presets/*.ts` | AI system prompt strings (genre rules, leveling, UI format, etc.) |
| `screens/StoryScreen.tsx` | Main gameplay: bubbles, choices, pilot, panels |
| `screens/GenrePickerScreen.tsx` | 4-step novel creation wizard |
| `screens/NovelSelectionScreen.tsx` | Novel library (list + delete) |
| `screens/SettingsScreen.tsx` | App settings + cloud sync |
| `screens/ProviderSelectionScreen.tsx` | AI provider picker |
| `screens/HFTokenScreen.tsx` | HuggingFace token setup |
| `screens/ApiKeySetupScreen.tsx` | API key setup (Gemini/OpenAI/Claude/DeepSeek/Nova) |
| `screens/ModelSelectionScreen.tsx` | HF model picker |
| `screens/ChapterHistoryScreen.tsx` | Chapter archive browser |
| `screens/TimelineBranchScreen.tsx` | Timeline branching UI |
| `panels/CharacterPanel.tsx` | Character roster sheet |
| `panels/StatusPanel.tsx` | RPG stats dashboard |
| `panels/WorldPanel.tsx` | World state display |
| `panels/AskEdenPanel.tsx` | Story guide chat |
| `panels/InventoryPanel.tsx` | Items + currency |
| `overlays/LevelUpOverlay.tsx` | Level-up celebration + stat allocation |
| `overlays/SkillTreeOverlay.tsx` | All skills grid display |
| `api-server/src/index.ts` | Express server entry point |
| `api-server/src/app.ts` | Express app + middleware |
| `api-server/src/lib/logger.ts` | Pino logger |
| `api-server/src/routes/health.ts` | GET /api/healthz |
| `api-server/src/routes/mongo.ts` | MongoDB sync routes (/api/mongo/*) |
| `lib/api-spec/openapi.yaml` | OpenAPI contract (source of truth for codegen) |
| `lib/api-zod/` | Auto-generated Zod schemas |
| `lib/api-client-react/` | Auto-generated React Query hooks |
| `lib/db/` | Drizzle ORM schema for PostgreSQL |

---

*Generated from full source analysis of Eden Novel v1.0 — May 2026. Updated May 2026 to include Amazon Nova 2 Sonic (nova-server.js backend, novaSonicService.ts, TTS, Stop/Resume, provider integration).*
