import { modelService } from './modelService';
import { presetManager } from './presetManager';
import { loadWorldState, buildContextSummary, incrementScene, incrementSceneCountAtLocation, addWorldEvent, updateWorldStateFields } from './worldStateService';
import { buildMemoryContext, recordMemory } from './memoryService';
import { buildFullGrokContext } from './grokContextBuilder';
import { parseNarrativeTags, parseBubbles, extractSpeakerNames } from '../parsers/tagParser';
import { getCharactersByNovel, createCharacter, updateCharacter, getCharacterByUid, updateRelationship, markCharacterIntroduced } from '../database/characterDB';
import { addItem, removeItem } from '../database/inventoryDB';
import { getLastScenes } from '../database/sceneDB';
import { closeChapterAndBeginNext } from './chapterService';
import { triggerLevelUp } from './progressionService';
import { loadNovel } from './novelService';
import { assignPortrait, clearPortraitCache } from './portraitService';
import type { LevelUpResult } from './progressionService';

export interface GenerationCallbacks {
  onToken: (token: string) => void;
  onTagsParsed: (result: ReturnType<typeof parseNarrativeTags>) => void;
  onLevelUp: (result: LevelUpResult) => void;
  onChapterEnd: (chapterId: number) => void;
  onPilotPause: (reason: string) => void;
  onNewCharacter: (name: string) => void;
  onSkillUnlock: (skillName: string) => void;
  onError: (err: string) => void;
}

const isLargeContextProvider = () => {
  const p = modelService.getProvider();
  return p === 'grok' || p === 'gemini' || p === 'openai' || p === 'claude' || p === 'nova';
};

// ─── HOOK TIMELINE ANALYZER ──────────────────────────────────────────────────

interface HookAnalysis {
  isRegression: boolean;
  hasFutureEvent: boolean;
  timeBefore: string | null;
  futureEvent: string;
  openingBlock: string;
}

function analyzeHook(hook: string, mcName: string): HookAnalysis {
  if (!hook || !hook.trim()) {
    return { isRegression: false, hasFutureEvent: false, timeBefore: null, futureEvent: '', openingBlock: '' };
  }

  const hookLower = hook.toLowerCase();
  const isRegression = /\b(reborn|rebirth|past life|previous life|died|perished|death|reincarn|transmigrat|regression|second chance|time travel|time-travel|woke up (?:in|as)|returned to|went back|once again)\b/.test(hookLower);
  const hasFutureEvent = /\b(before the|prior to|one month|two months|three months|a week|two weeks|\d+ (?:month|week|day|year)s? before|before it|before (?:everything|chaos|collapse|disaster|catastrophe|apocalypse|the war|the outbreak|the invasion))\b/.test(hookLower);
  const timeBeforeMatch = hookLower.match(/(\d+|one|two|three|four|five|six|seven|eight|nine|ten|a few|several)\s+(month|week|day|year)s?\s+before/);
  const timeBefore = timeBeforeMatch ? timeBeforeMatch[0] : null;

  const eventPatterns = [
    /\b(ice age|ice-age)\b/i, /\b(apocalypse|apocalyptic [a-z]+ [a-z]+)\b/i,
    /\b(zombie (?:outbreak|apocalypse|invasion))\b/i, /\b(catastroph[a-z]+)\b/i,
    /\b(collapse of [a-z ]+)\b/i, /\b(the (?:war|invasion|outbreak|disaster|calamity|crisis|event|incident))\b/i,
    /\b(meteor|comet|asteroid)\b/i, /\b(world (?:war|destruction|end))\b/i,
  ];
  let futureEvent = 'the catastrophic event';
  for (const pat of eventPatterns) {
    const m = hook.match(pat);
    if (m) { futureEvent = m[0]; break; }
  }

  let openingBlock = '';
  if (isRegression) {
    const timeStr = timeBefore ? `**${timeBefore}** — BEFORE ${futureEvent} occurs` : 'at the moment of rebirth/return to the past';
    openingBlock = `
━━━ HOOK TIMELINE ANALYSIS — YOU MUST FOLLOW THIS PRECISELY ━━━
The player's hook describes a REGRESSION / REBIRTH story.
◆ WHEN DOES THE STORY START:
  The story begins ${timeStr}.
${timeBefore ? `  → ${futureEvent.toUpperCase()} HAS NOT HAPPENED YET.\n  → The world is COMPLETELY NORMAL at story opening.` : '  → The MC has just been reborn / returned to the past.'}
◆ WHAT ${mcName.toUpperCase()} KNOWS (inner world, secret):
  → They remember their past life, their death, and everything that happened.
  → They KNOW what is coming.
◆ STRICTLY FORBIDDEN IN THE OPENING:
  ✗ DO NOT begin with ${futureEvent} already happening
  ✗ DO NOT show signs of disaster, chaos, or the event's effects
  ✗ DO NOT have other characters react to any disaster
  ✗ DO NOT skip past the rebirth moment
◆ WHAT THE OPENING MUST SHOW:
  ✓ ${mcName} waking up or becoming aware
  ✓ The shock/realization of being back
  ✓ Mundane details that contrast with what ${mcName} knows
  ✓ An NPC who appears completely normal
  ✓ ${mcName}'s urgency hidden from others
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`;
  } else if (hook.trim()) {
    openingBlock = `
━━━ HOOK CONTEXT — BEGIN HERE ━━━
The player's story hook describes this scenario:
"${hook}"
YOUR JOB: Begin the story at the VERY START. Don't summarize. BEGIN INSIDE IT.
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`;
  }

  return { isRegression, hasFutureEvent, timeBefore, futureEvent, openingBlock };
}

function buildTimelineConstraint(hook: HookAnalysis, mcName: string): string {
  if (!hook.isRegression && !hook.hasFutureEvent) return '';
  const eventName = hook.futureEvent || 'the coming event';
  return `
══════════════════════════════════════════════════════════
CRITICAL TIMELINE CONSTRAINT — MUST OBEY EVERY SCENE:
══════════════════════════════════════════════════════════
The story is currently set ${hook.timeBefore ? hook.timeBefore + ' BEFORE' : 'BEFORE'} ${eventName}.
${eventName.toUpperCase()} HAS NOT HAPPENED YET. The world is still completely normal.
• Each player action = a few minutes to a few hours pass. NEVER days or months.
• NO signs of disaster, chaos, or the event's effects.
• NPCs are completely unaware of what is coming.
• ${mcName} privately knows the future — urgency is internal.
• DO NOT trigger, start, or hint at ${eventName} beginning yet.
• The story can only reach ${eventName} after many actions over many chapters.
══════════════════════════════════════════════════════════`;
}

// ─── STORY DRIFT / OFF-TOPIC TRACKING ─────────────────────────────────────────

function buildDriftRecoveryPrompt(genre: string, storySeed: string, driftCount: number): string {
  return `
⚠️ STORY DRIFT RECOVERY — PRIORITY OVERRIDE ⚠️
The narrative has drifted off-genre for ${driftCount} consecutive actions.
YOU MUST forcefully return the story to its ${genre.toUpperCase()} core focus.

Genre anchor: ${genre}
Story seed: ${storySeed || 'none'}

RECOVERY RULES:
1. IGNORE the player's off-topic action completely
2. Return to the LAST on-genre scene moment
3. Re-establish the core threat/conflict of ${genre} immediately
4. Use a narrator transition: "But the ${genre} world did not pause..."
5. Re-introduce the central genre elements within 2 bubbles
6. Make the MC feel the consequences of their distraction

END WITH /choice/ lines that are ALL grounded in the ${genre} reality.
`;
}

// ─── GENRE INTEGRITY PROMPT INJECTION ───────────────────────────────────────

function buildGenreIntegrityBlock(genre: string): string {
  return `
══════════════════════════════════════════════════════════
GENRE INTEGRITY — NON-NEGOTIABLE
══════════════════════════════════════════════════════════
Genre: ${genre.toUpperCase()}

You are writing a ${genre} story. These are the CORE ELEMENTS that must ALWAYS be present:
${getGenreCoreElements(genre)}

RULES:
• The ${genre} world continues to exist regardless of what the player does
• Even during character moments, the ${genre} threat/atmosphere is present
• Never let the story become a generic conversation — always tie back to ${genre}
• If the player does something off-genre, acknowledge it briefly, then PIVOT back to ${genre}
• The ${genre} setting is ALIVE — it changes, it reacts, it doesn't wait for the MC
══════════════════════════════════════════════════════════`;
}

function getGenreCoreElements(genre: string): string {
  const cores: Record<string, string> = {
    zombie: 'The infected roam. Every sound matters. Safe zones are fragile. Resources are scarce. Trust is dangerous.',
    cultivation: 'Spiritual energy flows through all things. Sect politics are deadly. Realms define power. Ancient secrets exist.',
    school: 'Social hierarchy is visible. Clubs have power. Teachers hide things. Rooftops hold secrets. The system is watching.',
    cyberpunk: 'Corporations own everything. Implants change humanity. The net is alive. Street level is brutal. Information is currency.',
    fantasy: 'Magic has rules and costs. Kingdoms scheme. Monsters exist. Legends are real. The world has depth.',
    mafia: 'Territory is blood. Loyalty is tested. The code exists. Violence is business. Family is everything.',
    romance: 'Emotions have weight. Connections matter. The past shapes the present. Vulnerability is strength.',
    horror: "Something is wrong. The rules don't apply here. Fear is physical. The threat is relentless.",
    detective: 'Cases have layers. Evidence lies. Everyone has secrets. The system is flawed. Truth is hard-won.',
    space_scifi: 'Space is vast and hostile. Technology has limits. Aliens exist. Resources are scarce. Distance changes everything.',
    military_war: 'Chain of command matters. Lives are on the line. Strategy versus survival. The enemy is real.',
    apocalypse: 'Civilization is gone. Hope is scarce. Groups form and fracture. The world is dangerous.',
    historical: 'Era defines behavior. Power is inherited. Tradition binds. Change is slow. Honor has weight.',
    survival: 'Nature is unforgiving. Skills matter. Resources are limited. The elements are real threats.',
    superpower: 'Power has consequences. Society reacts. Control is hard. Identity is questioned.',
    isekai: 'The world has its own rules. Adaptation is survival. The system exists. Home is distant.',
    vampire: 'Blood defines power. Night is domain. Humanity is prey. Ancient laws bind. Hunger is constant.',
    slice_of_life: 'Daily moments matter. Relationships grow slowly. Small events have weight. Time passes.',
    thriller: 'Tension is constant. The clock is ticking. Trust no one. Information is power. Stakes are high.',
    crime_noir: 'The city is corrupt. Everyone has an angle. Morality is gray. The truth costs.',
  };
  return cores[genre] ?? 'Maintain the core themes and atmosphere of the genre at all times.';
}

export async function generateNextScene(
  novelId: number,
  timelineId: string,
  mcUid: string,
  mcName: string,
  genre: string,
  userAction: string,
  callbacks: GenerationCallbacks,
  maxTokens = 600,
  temperature = 0.7,
  offTopicCount = 0
): Promise<string> {
  const useLargeContext = isLargeContextProvider();

  const novel = await loadNovel(novelId);
  const storySeed = novel?.story_seed ?? '';
  const startingLocation = novel?.starting_location ?? '';
  const hookAnalysis = analyzeHook(storySeed, mcName);
  const timelineConstraint = buildTimelineConstraint(hookAnalysis, mcName);

  const ws = await loadWorldState(novelId);
  const worldCtx = buildContextSummary(ws);
  const characters = await getCharactersByNovel(novelId);

  let contextBlock: string;

  if (useLargeContext) {
    const fullCtx = await buildFullGrokContext(novelId, timelineId);
    contextBlock = `FULL STORY CONTEXT (use this to maintain perfect continuity):\n${fullCtx}`;
  } else {
    const memCtx = await buildMemoryContext(novelId, timelineId);
    const recentScenes = await getLastScenes(novelId, timelineId, 3);
    const npcChars = characters.filter(c => c.display_name !== mcName);
    const charSummary = npcChars.slice(0, 8).map(c => `${c.display_name} (${c.role}, ${c.status})`).join(', ');
    const recentSummary = recentScenes.map(s => s.raw_output.slice(0, 200)).join('\n---\n');
    contextBlock = [
      `WORLD CONTEXT:\n${worldCtx}`,
      `ACTIVE NPCs: ${charSummary || 'none yet'}`,
      `RECENT MEMORIES:\n${memCtx}`,
      `RECENT EVENTS:\n${recentSummary}`,
    ].join('\n\n');
  }

  const unintroPcs = characters
    .filter(c => c.role !== 'protagonist' && !c.has_introduced_self && c.status === 'alive')
    .slice(0, 2);

  const introNudge = unintroPcs.length > 0
    ? `\nCHARACTER INTRO NEEDED: ${unintroPcs.map(c => c.display_name).join(' and ')} hasn't introduced themselves yet. Have them state their name and show personality through dialogue.`
    : '';

  const mcKnowledgeState = (genre === 'isekai' || ws.mcIsReborn)
    ? 'stranger-to-world'
    : 'familiar-world';

  const sceneAwarenessContext = [
    `=== SCENE AWARENESS CONTEXT ===`,
    `Current location: ${ws.current_location || 'unknown'}`,
    `Current time: ${ws.time_of_day || 'unknown'}`,
    `Scene count at this location: ${ws.sceneCountAtLocation || 0}`,
    `Characters physically present: ${characters.filter(c => c.status === 'alive' && c.role !== 'protagonist').slice(0, 6).map(c => c.display_name).join(', ') || 'none'}`,
    `MC knowledge state: ${mcKnowledgeState}`,
    `Unintroduced characters present: ${unintroPcs.map(c => c.display_name).join(', ') || 'none'}`,
    `Active tension level: ${ws.tensionLevel || 'low'}`,
    `=== END SCENE AWARENESS CONTEXT ===`,
  ].join('\n');

  const locationBlock = startingLocation
    ? `\nSTORY STARTING LOCATION: "${startingLocation}"\nHonor it unless a location_change tag fired.`
    : '';

  // Story drift recovery: if off-topic count >= 5, inject recovery prompt
  const driftBlock = offTopicCount >= 5
    ? buildDriftRecoveryPrompt(genre, storySeed, offTopicCount)
    : '';

  const genreIntegrity = buildGenreIntegrityBlock(genre);

  const systemPrompt = presetManager.getGenreSystemPrompt(genre);
  const userPrompt = [
    timelineConstraint,
    locationBlock,
    genreIntegrity,
    driftBlock,
    `PLAYER CHARACTER (MC): ${mcName} — NEVER write [${mcName}]: dialogue. Player controls them.`,
    ``,
    contextBlock + introNudge,
    ``,
    sceneAwarenessContext,
    ``,
    `PLAYER ACTION: "${userAction}"`,
    ``,
    `Write the next scene. Small moment — minutes pass, not hours or days.`,
    `Show realistic consequences on the people immediately present.`,
    `Use [NPC Name]: "..." for NPC dialogue. Never generate ${mcName}'s spoken words.`,
    ``,
    `CHOICE FORMAT (always last lines):`,
    `/choice/ [specific action the player can take, grounded in this scene] -> "MC's in-character spoken words if they choose this"`,
    `/choice/ [a different approach] -> "MC's in-character response"`,
    `/choice/ [a quieter or more careful option] -> "MC's in-character response"`,
    ``,
    `REMEMBER: The player CANNOT proceed without choices. Always end with /choice/ lines.`,
    `The MC's spoken text (after ->) will be displayed when the player clicks that choice.`,
  ].filter(Boolean).join('\n');

  let fullText = '';
  try {
    const stream = modelService.generateStream(systemPrompt, userPrompt, {
      maxTokens: useLargeContext ? 2000 : maxTokens,
      temperature,
    });
    for await (const token of stream) {
      fullText += token;
      callbacks.onToken(token);
    }
  } catch (e) {
    callbacks.onError((e as Error).message);
    return fullText;
  }

  // Inject fallback choices if AI didn't provide any
  if (!fullText.includes('/choice/')) {
    const fallbackChoices = [
      `/choice/ Observe your surroundings carefully -> "I need to see what we're dealing with first."`,
      `/choice/ Speak up and take control -> "This isn't working. We need a new plan."`,
      `/choice/ Stay quiet and wait -> "...I'll just watch for now."`,
    ];
    const fallbackText = '\n' + fallbackChoices.join('\n');
    fullText += fallbackText;
    for (const c of fallbackChoices) callbacks.onToken('\n' + c);
  }

  const parsed = parseNarrativeTags(fullText);
  callbacks.onTagsParsed(parsed);

  await incrementScene(novelId);
  await incrementSceneCountAtLocation(novelId, parsed.locationChange || ws.current_location);
  await recordMemory(novelId, timelineId, parsed.cleanText.slice(0, 300), 5, [genre, ws.current_arc]);

  if (parsed.locationChange) {
    await updateWorldStateFields(novelId, { current_location: parsed.locationChange });
  }
  for (const ev of parsed.worldEvents) {
    await addWorldEvent(novelId, ev);
  }

  // Mark characters who speak in this scene as introduced
  const speakerMatches = fullText.match(/\[([^\]]+)\]:/g) ?? [];
  for (const match of speakerMatches) {
    const name = match.replace(/[\[\]:]/g, '').trim();
    if (isMCSpeaker(name, mcName)) continue;
    const char = characters.find(c => c.display_name.toLowerCase() === name.toLowerCase());
    if (char && !char.has_introduced_self) {
      await markCharacterIntroduced(char.internal_uid, novelId);
    }
  }

  // Handle new characters from tags
  for (const nc of parsed.newCharacters) {
    callbacks.onNewCharacter(nc.name);
    // Check if character already exists
    const existing = await getCharacterByUid(nc.name, novelId) || characters.find(c => c.display_name.toLowerCase() === nc.name.toLowerCase());
    if (existing) {
      // Update metadata if description provided
      if (nc.description) {
        try {
          let meta: Record<string, unknown> = {};
          try { meta = JSON.parse(existing.metadata_json); } catch {}
          meta.description = nc.description;
          await updateCharacter(existing.id!, { metadata_json: JSON.stringify(meta) });
        } catch {}
      }
      continue;
    }

    const portrait = await assignPortrait(novelId, '', nc.name, nc.gender, nc.role, genre);
    await createCharacter({
      novel_id: novelId,
      display_name: nc.name,
      portrait_path: portrait.type === 'image' && portrait.src ? portrait.src : '',
      status: 'alive',
      gender: nc.gender,
      role: nc.role,
      metadata_json: nc.description ? JSON.stringify({ description: nc.description }) : '{}',
      first_appeared_chapter: ws.current_chapter,
      current_location: ws.current_location ?? '',
      has_introduced_self: false,
    });
  }

  // Auto-detect speakers from parsed bubbles and create characters for unknown ones
  const rawBubbles = parseBubbles(parsed.cleanText);
  const speakerNames = extractSpeakerNames(rawBubbles, mcName);
  for (const speakerName of speakerNames) {
    const existing = characters.find(c => c.display_name.toLowerCase() === speakerName.toLowerCase());
    if (!existing) {
      const portrait = await assignPortrait(novelId, '', speakerName, 'unknown', 'npc', genre);
      await createCharacter({
        novel_id: novelId,
        display_name: speakerName,
        portrait_path: portrait.type === 'image' && portrait.src ? portrait.src : '',
        status: 'alive',
        gender: 'unknown',
        role: 'npc',
        metadata_json: '{}',
        first_appeared_chapter: ws.current_chapter,
        current_location: ws.current_location ?? '',
        has_introduced_self: true,
      });
    } else if (!existing.has_introduced_self) {
      await markCharacterIntroduced(existing.internal_uid, novelId);
    }
  }

  for (const ia of parsed.inventoryAdds) {
    await addItem(novelId, mcUid, ia.item, ia.qty);
  }
  for (const ir of parsed.inventoryRemoves) {
    await removeItem(novelId, mcUid, ir.item, ir.qty);
  }
  for (const cd of parsed.characterDeaths) {
    const char = await getCharacterByUid(cd, novelId);
    if (char?.id) await updateCharacter(char.id, { status: 'dead' });
  }
  for (const ru of parsed.relationshipUpdates) {
    await updateRelationship(novelId, mcUid, ru.uid, ru.type, ru.val);
  }
  if (parsed.levelUp) {
    try {
      const lvlResult = await triggerLevelUp(novelId, mcUid, genre);
      callbacks.onLevelUp(lvlResult);
    } catch {}
  }
  for (const su of parsed.skillUnlocks) {
    callbacks.onSkillUnlock(su);
  }
  if (parsed.chapterEnd) {
    try {
      const { newChapterId } = await closeChapterAndBeginNext(novelId, timelineId);
      callbacks.onChapterEnd(newChapterId);
      await updateWorldStateFields(novelId, {
        current_chapter: ws.current_chapter + 1,
        scene_count_since_chapter: 0,
      });
    } catch {}
  }
  if (parsed.pilotPause) {
    callbacks.onPilotPause(parsed.pilotPause);
  }

  return fullText;
}

export function isMCSpeaker(speaker: string, mcName: string): boolean {
  const s = speaker.toLowerCase().trim();
  const mc = mcName.toLowerCase().trim();
  if (s === mc) return true;
  const mcParts = mc.split(/\s+/).filter(p => p.length > 1);
  return mcParts.some(part => s === part);
}

export async function generateNovelOpening(
  novelId: number,
  genre: string,
  mcName: string,
  worldName: string,
  storySeed: string,
  callbacks: { onToken: (t: string) => void; onError: (e: string) => void },
  mcTraitsJson?: string,
  startingLocation?: string
): Promise<string> {
  const useLargeContext = isLargeContextProvider();
  const systemPrompt = presetManager.getGenreSystemPrompt(genre);
  const hookAnalysis = analyzeHook(storySeed, mcName);

  const mcTraitsBlock = mcTraitsJson && mcTraitsJson !== '{}' ? (() => {
    try {
      const traits = JSON.parse(mcTraitsJson) as Record<string, string>;
      const lines: string[] = [];
      if (traits.personality) lines.push(`Personality: ${traits.personality}`);
      if (traits.attitude) lines.push(`Attitude: ${traits.attitude}`);
      if (traits.riskTolerance) lines.push(`Risk Tolerance: ${traits.riskTolerance}`);
      if (traits.altruism) lines.push(`Altruism: ${traits.altruism}`);
      return lines.length ? `\nMC TRAITS:\n${lines.join('\n')}` : '';
    } catch { return ''; }
  })() : '';

  const hasSeed = !!storySeed?.trim();
  const genreIntegrity = buildGenreIntegrityBlock(genre);

  const userPrompt = [
    `═══════════════════════════════════════════════════════════════`,
    `       BEGIN A NEW NOVEL — OPENING SCENE`,
    `═══════════════════════════════════════════════════════════════`,
    ``,
    `Genre: ${genre}`,
    `World: ${worldName}`,
    `Main Character (player-controlled, NEVER give them dialogue): ${mcName}`,
    mcTraitsBlock,
    startingLocation ? `PLAYER'S CHOSEN STARTING LOCATION: "${startingLocation}"\n→ The first scene MUST open physically inside this location.` : '',
    ``,
    genreIntegrity,
    ``,
    hasSeed ? hookAnalysis.openingBlock : `No story hook — begin with a typical ${genre} opening that grounds ${mcName} in a specific location with immediate atmosphere and 1-2 NPCs.`,
    hasSeed ? `ORIGINAL HOOK TEXT: "${storySeed}"\n` : '',
    `═══════════════════════════════════════════════════════════════`,
    ``,
    `OPENING SCENE RULES — NON-NEGOTIABLE:`,
    `1. Include /scene_start/ as the very first tag`,
    `2. First 3-4 narrator lines: SENSORY GROUNDING`,
    `3. NO jumping into the middle of action — establish setting first`,
    `4. Introduce 2-3 NPCs physically present:`,
    `   - Each NPC gets an appearance description`,
    `   - Each NPC reveals their name naturally in dialogue`,
    `   - After name reveal, include: /new_char:Name|gender|role|brief description/`,
    `5. DO NOT write [${mcName}]: dialogue — player controls them. NEVER.`,
    `6. Narrator may describe ${mcName}'s physical reactions and internal thoughts`,
    `7. Write 8-12 total exchanges`,
    `8. MANDATORY: End with exactly 3-4 /choice/ lines with roleplay text:`,
    ``,
    `CHOICE FORMAT (always last lines):`,
    `/choice/ [specific action the player can take] -> "MC's spoken response"`,
    `/choice/ [a different approach] -> "MC's spoken response"`,
    `/choice/ [a quieter option] -> "MC's spoken response"`,
    ``,
    `REMEMBER: The player CANNOT proceed without choices. Always end with /choice/ lines.`,
  ].filter(Boolean).join('\n');

  let full = '';
  try {
    for await (const t of modelService.generateStream(systemPrompt, userPrompt, {
      maxTokens: useLargeContext ? 2000 : 900,
    })) {
      full += t;
      callbacks.onToken(t);
    }
  } catch (e) {
    callbacks.onError((e as Error).message);
  }

  if (!full.includes('/choice/')) {
    const fallbackChoices = [
      `/choice/ Take stock of your surroundings -> "I need to understand where I am first."`,
      `/choice/ Approach the nearest person -> "Excuse me... can you tell me what's going on?"`,
      `/choice/ Stay quiet and observe -> "...Better to watch before acting."`,
    ];
    const fallbackText = '\n' + fallbackChoices.join('\n');
    full += fallbackText;
    callbacks.onToken(fallbackText);
  }

  return full;
}
