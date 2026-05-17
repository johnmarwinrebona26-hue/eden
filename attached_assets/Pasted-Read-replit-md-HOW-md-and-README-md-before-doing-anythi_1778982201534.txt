Read replit.md, HOW.md, and README.md before doing anything. Then do a full audit of the codebase to check whether the following features were actually implemented. For each one, open the actual file and read its contents. Do not assume anything was done. Report what exists and what is missing, then fix everything that is missing or incomplete.

---

AUDIT ITEM 1 — scene_awareness_engine.ts

Open artifacts/eden-novel/src/presets/ and check if scene_awareness_engine.ts exists.

If it does not exist, create it now.

If it exists, open it and read the full contents. Verify it contains all of the following sections. If any section is missing or empty, rewrite the entire file with all sections included:

Section 1: THE 3-SCENE LOCK RULE — after 3 consecutive scenes in the same location the AI must transition to a new location or time skip. This must be stated as a hard rule, not a suggestion.

Section 2: CHOICE MOMENTUM RULE — at least one of the three player choices must always be a scene-exit, location-change, or time-advance option. Must include genre-specific examples for school, isekai, zombie, mafia, fantasy, military, romance, horror, cyberpunk, cultivation, vampire, and thriller.

Section 3: UNKNOWN CHARACTER RULE — any new character appearing for the first time must receive a physical description before their name is revealed, the name must emerge naturally through dialogue or narration, a /new_char:Name|gender|role/ tag must be emitted at the end of the scene, and one of the player choices must be a "who are you" style option.

Section 4: REBORN AND ISEKAI MC RULE — if the MC is reborn, isekai, or has no prior knowledge of this world, every person they meet is a stranger until introduced in-scene. The narrator must reflect MC ignorance. Choices must reflect MC ignorance. This applies to every genre where the MC is new to the world.

Section 5: WHO ARE YOU CHOICE RULE — a who-are-you style choice must be generated whenever a new character is present, the MC has no established relationship with them, and they have not yet introduced themselves in this scene. Wording must adapt to genre: formal, casual, suspicious, isekai, cultivation, zombie, horror, reborn, mafia, military, and vampire variants must all be listed.

Section 6: ENVIRONMENT-AWARE CHOICES RULE — every choice must be physically possible in the current location. Choices cannot reference items the MC does not have, exits that do not exist, or people who are not present.

Section 7: CHOICE VARIETY FORBIDDEN PATTERNS — the AI is forbidden from generating the same choice list twice in a row. The AI is forbidden from always defaulting to the three archetypes of attack or confront, talk or reason, and wait or observe. Include four examples of bad generic choices rewritten as good specific choices.

Section 8: NARRATIVE QUALITY RULES — every scene must open with a sensory detail. Every scene must end on a beat. Minimum scene length is 120 words. Target is 200 to 350 words. NPC dialogue must carry subtext. The narrator voice is dry, precise, and slightly fatalistic. MC inner monologue must appear at least once per scene using italic tags.

Section 9: GENRE PROGRESSION TRIGGERS — for each of the following genres include a specific rule about what must happen within a chapter or after a certain number of scenes: school, isekai, zombie, cultivation, romance, horror, military, superpower, mafia, and cyberpunk.

Section 10: TAG EMISSION RULES — proactive rules for when to emit /location_change:/, /world_event:/, /new_char:/, /relationship_update:/, and /time_skip:/ tags.

Section 11: NARRATOR SELF-AUDIT — a checklist of at least 12 items the AI must verify before finalizing every output. Include: did the story move forward, did new characters get introduced, are choices specific to this scene, is at least one choice a scene exit, does the narrator reflect MC knowledge state, are choices physically possible, is there a who-are-you option if needed, were all tags emitted, is the scene at least 120 words, does it open with sensory detail, does it end on a beat, is NPC dialogue specific to that character.

---

AUDIT ITEM 2 — presetManager.ts STACK ORDER

Open artifacts/eden-novel/src/services/presetManager.ts and read the full file.

Find the method or function that assembles the system prompt stack for main story generation. It will be a call to stackPresets or a similar method that assembles an array of preset keys.

Check whether scene_awareness_engine is included in that array.

If it is not included, add it now. It must appear after base_narrator and messenger_bubble_ui but before the genre preset. The correct order is:

1. base_narrator
2. messenger_bubble_ui
3. scene_awareness_engine
4. world_state_persistence
5. character_introduction_protocol
6. character_metadata_expansion
7. leveling_system
8. mc_traits_system
9. the genre preset for the current novel
10. the progression preset for the current novel
11. pilot_autopilot_decision only when in pilot mode

If the presets are loaded via import.meta.glob and the key is derived from the filename, confirm that scene_awareness_engine.ts is in the presets directory so it will be auto-loaded. If the stack is built by explicit key array, add the key manually.

---

AUDIT ITEM 3 — character_introduction_protocol.ts

Open artifacts/eden-novel/src/presets/character_introduction_protocol.ts and read the full contents.

Check whether the file contains all of the following as hard mandatory rules and not suggestions:

Rule A: Physical description of a new character must appear before their name is revealed. Minimum two sentences covering build, clothing, one distinctive feature, and the feeling they project.

Rule B: The character name must never be revealed in the opening sentence. It must emerge through another character addressing them, a visible insignia, or the character stating it in dialogue.

Rule C: The /new_char:Name|gender|role/ tag must be emitted at the end of the scene containing their first appearance. Role defaults to unknown when MC cannot determine alignment.

Rule D: One of the player choices in that scene must be a who-are-you style option phrased naturally for the genre.

Rule E: THE STRANGER PROTOCOL — if the MC is in a new world, has been reborn, or has no prior relationship with this world, every character is a stranger. The narrator must reflect MC ignorance completely. Choices must reflect MC ignorance until introduction is complete.

Rule F: A character may not stand silently in the background across multiple exchanges without being introduced or the MC noticing them. If a character is physically present they are part of the scene. The narrator must acknowledge their presence within the first three exchanges.

If any of these rules are missing, rewrite the entire file to include all of them stated as hard mandatory rules.

---

AUDIT ITEM 4 — base_narrator.ts CHOICE QUALITY RULES

Open artifacts/eden-novel/src/presets/base_narrator.ts and read the full contents.

Find the section that covers how player choices are generated. Check whether the following rules are present:

Choice rule A: Choices must never repeat the same set from the previous scene.
Choice rule B: Choices must never default to the generic triad of attack, talk, and wait.
Choice rule C: Choices must be specific to the physical moment, location, and people present.
Choice rule D: At least one choice per scene must advance the story in time or space.
Choice rule E: Choice text must be between 4 and 12 words. Never a single word. Never a full sentence with explanation.
Choice rule F: Choice text must be written in first-person action phrasing or as quoted dialogue the player is considering saying.

Find the section that covers narrative quality. Check whether the following rules are present:

Narrative rule A: Every scene must open with a sensory detail — a sound, a smell, a temperature, a texture, or a visual that grounds the reader in the physical space.
Narrative rule B: Every scene must end on a beat — a question, a revelation, a shift in mood, or a physical action with narrative weight.
Narrative rule C: Dialogue must carry subtext. Characters do not explain themselves unless it serves their own purpose. What is left unsaid is as important as what is said.
Narrative rule D: The narrator voice is dry, precise, and slightly fatalistic. It does not editorialize. It does not comfort the reader. It observes with dark clarity.
Narrative rule E: Minimum scene length is 120 words. Target is 200 to 350 words.
Narrative rule F: MC inner monologue must appear at least once per scene using /italic/ and /enditalic/ tags.

If any of these rules are missing from base_narrator.ts, append them to the existing string. Do not replace the existing content. Add them as a new clearly labeled section at the end of the preset string.

---

AUDIT ITEM 5 — database/db.ts WORLD STATE FIELDS

Open artifacts/eden-novel/src/database/db.ts and read the full contents.

Find the world_state table definition. Check whether the following fields exist:

Field A: sceneCountAtLocation — type number — default value 0 — tracks how many consecutive scenes have occurred in the current location
Field B: timeOfDay — type string — default value morning — tracks current time of day in the story
Field C: tensionLevel — type string — default value low — tracks current narrative tension level
Field D: mcIsReborn — type boolean — default value false — flags whether the MC is a reborn or isekai protagonist with no prior world knowledge

If any of these fields are missing from the world_state table schema, add them now. Make sure they have default values so existing novels that were created before this change do not break. If Dexie requires a schema version bump to add new fields, increment the version number and handle the upgrade.

---

AUDIT ITEM 6 — worldStateService.ts NEW FUNCTION

Open artifacts/eden-novel/src/services/worldStateService.ts and read the full contents.

Check whether a function called incrementSceneCountAtLocation exists.

This function must do the following:
- Accept novelId and currentLocation as parameters
- Load the current world state from IndexedDB
- If the current world state location matches currentLocation, increment sceneCountAtLocation by 1
- If the current world state location does not match currentLocation, reset sceneCountAtLocation to 1 because the location changed
- Save the updated world state back to IndexedDB
- Return the new sceneCountAtLocation value

If this function does not exist, create it now in worldStateService.ts following the same async pattern as the existing functions in that file.

---

AUDIT ITEM 7 — orchestrationService.ts CONTEXT INJECTION AND FUNCTION CALL

Open artifacts/eden-novel/src/services/orchestrationService.ts and read the full contents.

Check A: Find where incrementScene is called after a scene is generated. Check whether incrementSceneCountAtLocation is also called immediately after or before incrementScene. If it is not called there, add the call now. Pass the novelId and the current location from world state.

Check B: Find where the user prompt is assembled before the AI call. This is the section that includes world state, memories, recent scenes, and character list. Check whether a SCENE AWARENESS CONTEXT block is injected into the user prompt. This block must include:

- Current location pulled from worldState.currentLocation
- Current time of day pulled from worldState.timeOfDay
- Scene count at this location pulled from worldState.sceneCountAtLocation
- A list of characters who are currently active or present
- MC knowledge state — if worldState.mcIsReborn is true or the genre is isekai then this value is stranger-to-world, otherwise it is familiar-world
- A list of characters where has_introduced_self is false or where the character has not been seen before
- Current tension level pulled from worldState.tensionLevel

If this block is not present in the user prompt assembly, add it now. Place it after the world state block and before the player action line.

Check C: Verify that scene_awareness_engine is included in the preset stack call inside orchestrationService. If orchestrationService calls presetManager.stackPresets directly rather than relying on presetManager to include it, make sure the key is in the array.

---

AUDIT ITEM 8 — GenrePickerScreen.tsx MCISREBORN DETECTION

Open artifacts/eden-novel/src/screens/GenrePickerScreen.tsx and read the full contents.

Find where a new novel is created. This is where novelService.startNewNovel or a similar function is called with the genre, MC name, and story seed.

Check whether there is any logic that sets mcIsReborn to true on the novel or world state when the genre is isekai or when the story seed contains reborn-related keywords.

If this logic does not exist, add it now. The detection must work as follows:

If the selected genre is isekai, set mcIsReborn to true automatically.

If the story seed text entered by the player contains any of these words or phrases — reborn, transmigrated, another world, isekai, past life, died and, second life, woke up in, transported to — then set mcIsReborn to true regardless of genre.

The mcIsReborn value must be saved to the world_state record for this novel so that orchestrationService can read it later.

---

AUDIT ITEM 9 — has_introduced_self FIELD ON CHARACTERS

Open artifacts/eden-novel/src/database/db.ts and check whether the characters table has a field called has_introduced_self of type boolean.

Open artifacts/eden-novel/src/database/characterDB.ts and check whether createCharacter sets has_introduced_self to false by default for all new characters except the protagonist.

Check whether there is any logic that sets has_introduced_self to true after a character has been properly introduced in a scene. This would likely be in orchestrationService.ts where /new_char:/ tags are processed.

If has_introduced_self does not exist on the character schema, add it to db.ts with a default of false. If the DB version needs to be bumped to support this, do so.

If createCharacter does not set has_introduced_self to false by default, update it.

If there is no logic to flip has_introduced_self to true after a /new_char:/ tag is processed and the character has spoken or been addressed in a scene, add that logic to the tag processing section in orchestrationService.ts. After a /new_char:/ tag is processed and the character record is created, set has_introduced_self to false. After the character appears in a second scene, flip has_introduced_self to true to indicate the introduction is complete.

---

AUDIT ITEM 10 — VERIFY TYPESCRIPT COMPILES

After completing all audit items and fixes, run pnpm typecheck from the root of the workspace.

If there are any TypeScript errors, read each error carefully and fix it. Common issues to watch for:

- New fields added to database tables must also be added to the corresponding TypeScript interface or type in db.ts
- New function parameters must match their type signatures
- The worldState type must include the new fields sceneCountAtLocation, timeOfDay, tensionLevel, and mcIsReborn
- Any optional fields must be marked with a question mark or have a defined default
- If Dexie schema version was bumped, verify the upgrade handler does not break existing records

Do not mark this task complete until pnpm typecheck passes with zero errors.

---

FINAL INSTRUCTION

After all ten audit items are fixed and typecheck passes, summarize exactly what was already in place before you started, what was missing and needed to be created, and what was partially done and needed to be completed. Be specific about which files were changed and what was added to each one.