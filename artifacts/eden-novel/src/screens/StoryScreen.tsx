import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useParams, useLocation } from 'wouter';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, Play, Pause, Users, BarChart2, Globe, MessageSquare, Package } from 'lucide-react';
import { useModel } from '../context/ModelContext';
import { novaSonicService } from '../services/novaSonicService';
import MessageBubble from '../components/chat/MessageBubble';
import NarratorBubble from '../components/chat/NarratorBubble';
import TypingIndicator from '../components/chat/TypingIndicator';
import ChoiceButton from '../components/choice/ChoiceButton';
import CustomActionInput from '../components/choice/CustomActionInput';
import CharacterPanel from '../panels/CharacterPanel';
import StatusPanel from '../panels/StatusPanel';
import WorldPanel from '../panels/WorldPanel';
import AskEdenPanel from '../panels/AskEdenPanel';
import InventoryPanel from '../panels/InventoryPanel';
import LevelUpOverlay from '../overlays/LevelUpOverlay';
import SkillTreeOverlay from '../overlays/SkillTreeOverlay';
import LoadingOverlay from '../components/common/LoadingOverlay';
import { useStory, type Bubble } from '../context/StoryContext';
import { useProgression } from '../context/ProgressionContext';
import { useAppSettings } from '../context/AppContext';
import { loadNovel, incrementActionCount, resetActionCount } from '../services/novelService';
import { generateNextScene, generateNovelOpening, isMCSpeaker } from '../services/orchestrationService';
import { closeChapterAndBeginNext } from '../services/chapterService';
import { makePilotDecision, PILOT_PAUSE_REASONS } from '../services/pilotService';
import { parseNarrativeTags, parseBubbles } from '../parsers/tagParser';
import { getCharactersByNovel } from '../database/characterDB';
import { addScene, getScenesByNovel, countScenesInChapter } from '../database/sceneDB';
import { getLastChapter } from '../database/chapterDB';
import { loadWorldState } from '../services/worldStateService';
import { presetManager } from '../services/presetManager';
import { generateId } from '../core/utils';
import type { Novel } from '../database/db';

type Panel = 'characters' | 'status' | 'world' | 'eden' | 'inventory' | null;

interface ChoiceMapEntry {
  label: string;
  roleplayText?: string;
}

export default function StoryScreen() {
  const params = useParams<{ novelId: string }>();
  const [, navigate] = useLocation();
  const novelId = parseInt(params.novelId ?? '0');
  const { state, dispatch } = useStory();
  const { reload: reloadProgression, skills: progressionSkills } = useProgression();
  const { settings } = useAppSettings();

  const { provider } = useModel();
  const [novel, setNovel] = useState<Novel | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [showSkillTree, setShowSkillTree] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState('');
  const [ttsPaused, setTtsPaused] = useState(false);

  // Off-topic counter for story drift detection
  const offTopicRef = useRef(0);

  // Persisted choice roleplay map per novel
  const choiceMapRef = useRef<Record<string, ChoiceMapEntry>>({});
  const CHOICE_MAP_KEY = `eden_choices_${novelId}`;

  const BUBBLES_KEY = `eden_bubbles_${novelId}`;
  const saveBubblesToStorage = useCallback((bubbles: Bubble[]) => {
    try {
      localStorage.setItem(BUBBLES_KEY, JSON.stringify(bubbles.slice(-150)));
    } catch {}
  }, [BUBBLES_KEY]);

  // Persist a scene (AI output + parsed bubbles) to IndexedDB
  const saveSceneToDB = useCallback(async (rawText: string, bubblesToSave: Bubble[], interactionMode: string) => {
    try {
      const lastChapter = await getLastChapter(novelId, state.timelineId);
      const chapterId = lastChapter?.id ?? 0;
      const sceneCount = chapterId ? await countScenesInChapter(chapterId) : 0;
      await addScene({
        chapter_id: chapterId,
        novel_id: novelId,
        timeline_id: state.timelineId,
        scene_number: sceneCount + 1,
        raw_output: rawText,
        parsed_bubbles_json: JSON.stringify(bubblesToSave),
        interaction_mode: interactionMode,
        metadata_json: JSON.stringify({ action_count: state.actionCount, chapter: state.currentChapter }),
        created_at: Date.now(),
      });
    } catch {}
  }, [novelId, state.timelineId, state.actionCount, state.currentChapter]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const pilotTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bubblesRef = useRef<Bubble[]>([]);
  useEffect(() => {
    bubblesRef.current = state.bubbles;
  }, [state.bubbles]);

  const scrollToBottom = useCallback(() => {
    setTimeout(() => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' }), 50);
  }, []);

  // Load choice map on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(CHOICE_MAP_KEY);
      if (saved) choiceMapRef.current = JSON.parse(saved);
    } catch {}
  }, [CHOICE_MAP_KEY]);

  const saveChoiceMap = useCallback(() => {
    try {
      localStorage.setItem(CHOICE_MAP_KEY, JSON.stringify(choiceMapRef.current));
    } catch {}
  }, [CHOICE_MAP_KEY]);

  useEffect(() => {
    if (!novelId) return;
    setLoadingMsg('Loading story…');
    loadNovel(novelId).then(async n => {
      if (!n) { navigate('/novels'); return; }
      setNovel(n);
      await presetManager.loadAll();
      const ws = await loadWorldState(novelId);
      const chars = await getCharactersByNovel(novelId);
      const mc = chars.find(c => c.role === 'protagonist');
      dispatch({
        type: 'SET_NOVEL',
        novelId,
        mcUid: mc?.internal_uid ?? '',
        genre: n.genre,
        timelineId: n.active_timeline_id,
      });

      // Load saved scenes from IndexedDB (primary source of truth)
      try {
        const dbScenes = await getScenesByNovel(novelId);
        if (dbScenes.length > 0) {
          const loadedBubbles: Bubble[] = [];
          for (const scene of dbScenes) {
            try {
              const parsed = JSON.parse(scene.parsed_bubbles_json) as Bubble[];
              if (Array.isArray(parsed)) loadedBubbles.push(...parsed);
            } catch {}
          }
          if (loadedBubbles.length > 0) {
            dispatch({ type: 'LOAD_BUBBLES', bubbles: loadedBubbles });
            dispatch({ type: 'SET_INTERACTION', mode: 'roleplay' });
          }
        }
      } catch {}

      // Fallback to localStorage for backwards compatibility
      if (bubblesRef.current.length === 0) {
        try {
          const saved = localStorage.getItem(`eden_bubbles_${novelId}`);
          if (saved) {
            const parsed = JSON.parse(saved) as Bubble[];
            if (Array.isArray(parsed) && parsed.length > 0) {
              dispatch({ type: 'LOAD_BUBBLES', bubbles: parsed });
              dispatch({ type: 'SET_INTERACTION', mode: 'roleplay' });
            }
          }
        } catch {}
      }

      dispatch({ type: 'SET_CHAPTER', n: (ws as any).current_chapter ?? 1 });
      dispatch({ type: 'SET_LOCATION', loc: (ws as any).current_location ?? '' });
      dispatch({ type: 'SET_ARC', arc: (ws as any).current_arc ?? '' });
      if (mc) await reloadProgression(novelId, mc.internal_uid);
      setLoadingMsg('');
      setInitialized(true);
    });
  }, [novelId]);

  useEffect(() => {
    if (initialized && state.bubbles.length === 0 && novel) {
      handleOpeningScene();
    }
  }, [initialized]);

  useEffect(() => {
    scrollToBottom();
  }, [state.bubbles, state.streamingText]);

  // Nova TTS: clear dedupe when novel changes
  useEffect(() => {
    setTtsPaused(false);
    novaSonicService.clearDedupe();
  }, [novelId]);

  // Nova TTS: speak each new finished bubble
  useEffect(() => {
    if (provider !== 'nova') return;
    if (!state.bubbles.length) return;
    const latest = state.bubbles[state.bubbles.length - 1];
    if (latest.isStreaming || (latest as any).isTyping) return;
    const text = latest.content?.trim();
    if (!text) return;
    novaSonicService.speakBubble(
      latest.id,
      text,
      latest.speaker,
      !!latest.isNarrator
    );
  }, [state.bubbles, provider]);

  const addBubble = useCallback((bubble: Omit<Bubble, 'id' | 'timestamp'>) => {
    dispatch({ type: 'ADD_BUBBLE', bubble: { ...bubble, id: generateId(), timestamp: Date.now() } });
  }, [dispatch]);

  const handleOpeningScene = async () => {
    if (!novel) return;
    dispatch({ type: 'SET_GENERATING', val: true });
    dispatch({ type: 'SET_INTERACTION', mode: 'passive' });

    let fullText = '';

    addBubble({ content: '', isNarrator: true, isStreaming: true });

    await generateNovelOpening(novelId, novel.genre, novel.mc_name, novel.world_name, novel.story_seed, {
      onToken: (t) => {
        fullText += t;
        dispatch({ type: 'UPDATE_STREAMING', text: fullText });
      },
      onError: (e) => dispatch({ type: 'SET_ERROR', err: e }),
    }, novel.mc_traits_json, novel.starting_location);

    dispatch({ type: 'CLEAR_BUBBLES' });
    const openingMode = await processParsedOutput(fullText, novel.genre, novel.mc_name);

    // Persist opening scene to IndexedDB
    await saveSceneToDB(fullText, bubblesRef.current, openingMode);

    dispatch({ type: 'SET_GENERATING', val: false });
    if (openingMode === 'none' || openingMode === 'roleplay') {
      dispatch({ type: 'SET_INTERACTION', mode: 'roleplay' });
    }
  };

  const processParsedOutput = async (rawText: string, genre: string, mcName: string): Promise<'decision' | 'cinematic' | 'roleplay' | 'none'> => {
    const parsed = parseNarrativeTags(rawText);
    const rawBubbles = parseBubbles(parsed.cleanText);
    const chars = await getCharactersByNovel(novelId);

    for (const b of rawBubbles) {
      if (b.isNarrator) {
        addBubble({ content: b.content, isNarrator: true });
      } else if (b.speaker && isMCSpeaker(b.speaker, mcName)) {
        continue;
      } else {
        const char = chars.find(c => c.display_name === b.speaker);
        addBubble({
          content: b.content,
          speaker: b.speaker,
          bubbleColor: char?.bubble_color,
        });
      }
      await new Promise(r => setTimeout(r, settings.bubbleDelay));
    }

    if (parsed.timeSkip) {
      addBubble({ content: parsed.timeSkip, isNarrator: true });
    }

    if (parsed.locationChange) dispatch({ type: 'SET_LOCATION', loc: parsed.locationChange });
    for (const su of parsed.skillUnlocks) dispatch({ type: 'ADD_SKILL_UNLOCK', skill: su });

    // Store choice roleplay text mapping
    if (parsed.choiceOptions.length > 0) {
      for (const opt of parsed.choiceOptions) {
        if (opt.roleplayText) {
          choiceMapRef.current[opt.label] = { label: opt.label, roleplayText: opt.roleplayText };
        }
      }
      saveChoiceMap();
    }

    if (parsed.interactionMode) {
      dispatch({ type: 'SET_INTERACTION', mode: parsed.interactionMode as any, choices: parsed.choices });
      return parsed.interactionMode as any;
    }

    if (parsed.choices.length > 0) {
      dispatch({ type: 'SET_INTERACTION', mode: 'decision', choices: parsed.choices });
      return 'decision';
    }

    dispatch({ type: 'SET_INTERACTION', mode: 'roleplay' });
    return 'roleplay';
  };

  const handleAction = useCallback(async (action: string) => {
    if (state.isGenerating || !state.novelId || !novel) return;
    dispatch({ type: 'SET_GENERATING', val: true });
    dispatch({ type: 'SET_INTERACTION', mode: 'passive' });

    // Check if this action came from a choice button with roleplay text
    const mappedChoice = choiceMapRef.current[action];
    const displayAction = mappedChoice?.roleplayText || action;

    if (state.interactionMode !== 'cinematic') {
      addBubble({ content: displayAction, isUser: true, speaker: novel.mc_name });
    }

    // Story drift detection: if this is a custom text (not a mapped choice), check if off-topic
    let isCustomAction = !mappedChoice && !action.startsWith('[');
    if (isCustomAction && action.length < 5) {
      // Very short/nonsense input counts as off-topic
      offTopicRef.current += 1;
    } else {
      offTopicRef.current = Math.max(0, offTopicRef.current - 1);
    }

    let fullText = '';

    await generateNextScene(
      novelId,
      state.timelineId,
      state.mcUid,
      novel.mc_name,
      state.genre,
      action,
      {
        onToken: (t) => { fullText += t; dispatch({ type: 'UPDATE_STREAMING', text: fullText }); },
        onTagsParsed: () => {},
        onLevelUp: (result) => {
          dispatch({ type: 'SET_LEVEL_UP', result });
          reloadProgression(novelId, state.mcUid);
        },
        onChapterEnd: async () => {
          dispatch({ type: 'SET_CHAPTER', n: state.currentChapter + 1 });
          dispatch({ type: 'SET_ACTION_COUNT', n: 0 });
          await resetActionCount(novelId);
        },
        onPilotPause: (reason) => dispatch({ type: 'PILOT_PAUSE', reason }),
        onNewCharacter: () => {},
        onSkillUnlock: (skill) => dispatch({ type: 'ADD_SKILL_UNLOCK', skill }),
        onError: (e) => dispatch({ type: 'SET_ERROR', err: e }),
      },
      settings.maxTokens,
      settings.temperature,
      offTopicRef.current
    );

    dispatch({ type: 'FINISH_STREAMING' });
    const mode = await processParsedOutput(fullText, state.genre, novel.mc_name);

    // Persist scene to IndexedDB (source of truth)
    await saveSceneToDB(fullText, bubblesRef.current, mode);

    // Increment action count
    const newCount = await incrementActionCount(novelId);
    dispatch({ type: 'INCREMENT_ACTION' });
    if (newCount >= 20) {
      try {
        const completedChapter = state.currentChapter;
        const { newChapterId } = await closeChapterAndBeginNext(novelId, state.timelineId);
        const nextChapter = completedChapter + 1;
        dispatch({ type: 'SET_CHAPTER', n: nextChapter });
        dispatch({ type: 'SET_ACTION_COUNT', n: 0 });
        await resetActionCount(novelId);
        addBubble({ content: `✦ Chapter ${completedChapter} complete. Chapter ${nextChapter} begins…`, isNarrator: true });
        // Persist the transition bubble as a scene on the new chapter
        await saveSceneToDB('', bubblesRef.current, 'roleplay');
      } catch {}
    }

    dispatch({ type: 'SET_GENERATING', val: false });

    // Persist bubbles to both IndexedDB scenes and localStorage fallback
    setTimeout(() => saveBubblesToStorage(bubblesRef.current), 300);

    if (mode === 'none' || mode === 'roleplay') {
      if (state.pilotMode && !state.pilotPaused) {
        pilotTimerRef.current = setTimeout(() => runPilotDecision(), 1500);
      }
    } else if (mode === 'decision' && state.pilotMode && !state.pilotPaused) {
      pilotTimerRef.current = setTimeout(() => runPilotDecision(), 1500);
    }
  }, [state, settings, novelId, novel]);

  const runPilotDecision = useCallback(async () => {
    if (!state.pilotMode || state.choices.length === 0) return;
    const ws = await loadWorldState(novelId);
    const idx = await makePilotDecision(state.choices, {
      genre: state.genre,
      currentArc: state.currentArc,
      emotionalState: (ws as any).emotional_state ?? 'neutral',
      recentScenes: state.bubbles.slice(-3).map(b => b.content).join('\n'),
      mcTraits: '',
    });
    const chosen = state.choices[idx];
    if (chosen) handleAction(chosen);
  }, [state, handleAction, novelId]);

  useEffect(() => {
    if (state.pilotMode && !state.isGenerating && !state.pilotPaused && state.interactionMode === 'decision') {
      pilotTimerRef.current = setTimeout(runPilotDecision, 2000);
    }
    return () => { if (pilotTimerRef.current) clearTimeout(pilotTimerRef.current); };
  }, [state.pilotMode, state.isGenerating, state.pilotPaused, state.interactionMode]);

  const handleChoiceSelect = (choice: string) => {
    const mapped = choiceMapRef.current[choice];
    // When a choice has roleplay text, handleAction will display it from the choice map.
    // Do NOT addBubble here — that causes double messages.
    handleAction(choice);
  };

  const handleCinematicTap = () => { if (!state.isGenerating) handleAction('[continue]'); };

  const chapterLabel = novel ? `Ch.${state.currentChapter} — ${state.currentArc || novel.title}` : 'Loading…';

  // Nav tabs: 5 items with responsive labels
  const navItems = [
    { key: 'characters', icon: <Users size={18} />, label: 'Characters' },
    { key: 'status', icon: <BarChart2 size={18} />, label: 'Status' },
    { key: 'inventory', icon: <Package size={18} />, label: 'Inventory' },
    { key: 'world', icon: <Globe size={18} />, label: 'World' },
    { key: 'eden', icon: <MessageSquare size={18} />, label: 'Ask Eden' },
  ] as const;

  return (
    <div className="h-dvh flex flex-col bg-[#080812] overflow-hidden">
      {/* TOP BAR */}
      <div className="flex items-center justify-between px-3 py-3 border-b border-gray-800/60 shrink-0">
        <button onClick={() => navigate('/novels')} className="text-gray-400 hover:text-white p-1">
          <ArrowLeft size={20} />
        </button>
        <div className="flex-1 text-center">
          <p className="text-white font-semibold text-sm truncate px-2">{chapterLabel}</p>
          {state.currentLocation && <p className="text-gray-500 text-xs">{state.currentLocation}</p>}
        </div>
        <button
          onClick={() => dispatch({ type: 'SET_PILOT', val: !state.pilotMode })}
          className={`p-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-all ${state.pilotMode ? 'bg-blue-700/40 text-blue-300' : 'text-gray-500 hover:text-gray-300'}`}
        >
          {state.pilotMode ? <Pause size={14} /> : <Play size={14} />}
          <span className="text-xs">{state.pilotMode ? 'PILOT' : 'Pilot'}</span>
        </button>
      </div>

      {/* PILOT PAUSE BANNER */}
      <AnimatePresence>
        {state.pilotPaused && (
          <motion.div
            initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            className="bg-yellow-900/30 border-b border-yellow-800/50 px-4 py-2 flex items-center justify-between"
          >
            <p className="text-yellow-300 text-xs">{PILOT_PAUSE_REASONS[state.pilotPauseReason] ?? 'Pilot paused'}</p>
            <button onClick={() => dispatch({ type: 'PILOT_RESUME' })} className="text-xs text-yellow-400 font-semibold underline">Resume</button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* STREAMING BAR */}
      <AnimatePresence>
        {state.isGenerating && state.streamingText && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="px-4 py-2 bg-gray-900/80 border-b border-gray-800 text-xs text-gray-400 italic line-clamp-2"
          >
            {state.streamingText.slice(-120)}
          </motion.div>
        )}
      </AnimatePresence>

      {/* SKILL UNLOCK TOAST */}
      <AnimatePresence>
        {state.pendingSkillUnlocks.length > 0 && (
          <motion.div
            initial={{ y: -40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -40, opacity: 0 }}
            className="mx-4 mt-2 bg-purple-900/80 border border-purple-600/50 rounded-xl px-4 py-2 flex items-center justify-between"
          >
            <p className="text-purple-200 text-xs font-semibold">✦ Skill Unlocked: {state.pendingSkillUnlocks[0]}</p>
            <button onClick={() => dispatch({ type: 'CLEAR_SKILL_UNLOCKS' })} className="text-purple-400 text-xs">✕</button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ERROR BANNER */}
      <AnimatePresence>
        {state.error && (
          <motion.div
            initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }}
            className="bg-red-900/30 border-b border-red-800/50 px-4 py-2 flex items-center justify-between"
          >
            <p className="text-red-300 text-xs">{state.error}</p>
            <button onClick={() => dispatch({ type: 'SET_ERROR', err: null })} className="text-red-400 text-xs">✕</button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* NOVA TTS — STOP / RESUME */}
      <AnimatePresence>
        {provider === 'nova' && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="flex justify-center items-center py-1.5 border-b border-white/10 bg-rose-950/20 shrink-0"
          >
            <button
              onClick={() => {
                if (ttsPaused) {
                  novaSonicService.resume();
                  setTtsPaused(false);
                } else {
                  novaSonicService.stop();
                  setTtsPaused(true);
                }
              }}
              className="flex items-center gap-2 px-4 py-1 rounded-full text-xs font-medium
                         bg-white/10 hover:bg-white/20 transition-colors border border-white/20 text-rose-200"
            >
              {ttsPaused ? <>▶ Resume Reading</> : <>⏸ Stop Reading</>}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* BUBBLE SCROLL AREA */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-2 py-3 space-y-1 no-scrollbar"
        onClick={state.interactionMode === 'cinematic' ? handleCinematicTap : undefined}
      >
        {state.bubbles.map(b => {
          if (b.isNarrator) return <NarratorBubble key={b.id} content={b.content} isStreaming={b.isStreaming} textSize={settings.textSize} />;
          if (b.isUser) return (
            <MessageBubble key={b.id} content={b.content} isUser speaker={novel?.mc_name} textSize={settings.textSize} />
          );
          return <MessageBubble key={b.id} speaker={b.speaker} content={b.content} bubbleColor={b.bubbleColor} textSize={settings.textSize} />;
        })}
        {state.isGenerating && !state.streamingText && <TypingIndicator />}
      </div>

      {/* INTERACTION AREA */}
      <div className="shrink-0 border-t border-gray-800/60">
        {state.interactionMode === 'cinematic' && !state.isGenerating && (
          <div className="px-4 py-3 text-center text-gray-600 text-xs italic">Tap anywhere to continue</div>
        )}

        {!state.isGenerating && state.interactionMode !== 'cinematic' && (
          <motion.div
            initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
            className="px-3 py-3 space-y-2"
          >
            {state.interactionMode === 'decision' && state.choices.length > 0 && (
              <div className="space-y-2 max-h-44 overflow-y-auto">
                {state.choices.map((c, i) => {
                  const mapped = choiceMapRef.current[c];
                  return (
                    <ChoiceButton
                      key={i}
                      text={c}
                      roleplayText={mapped?.roleplayText}
                      index={i}
                      onClick={() => handleChoiceSelect(c)}
                      disabled={false}
                    />
                  );
                })}
              </div>
            )}
            <CustomActionInput
              onSubmit={handleAction}
              disabled={false}
              placeholder={state.interactionMode === 'decision' && state.choices.length > 0 ? 'Or write your own action…' : 'What do you do?'}
            />
          </motion.div>
        )}

        {state.isGenerating && (
          <div className="px-4 py-3 flex items-center gap-2 text-gray-500 text-xs">
            <div className="w-3 h-3 border border-blue-500 border-t-transparent rounded-full animate-spin" />
            Generating…
          </div>
        )}
      </div>

      {/* BOTTOM NAV TABS — 5 items, responsive */}
      <div className="flex border-t border-gray-800/60 bg-[#0a0a14] shrink-0">
        {navItems.map(tab => (
          <button
            key={tab.key}
            onClick={() => setPanel(panel === tab.key ? null : tab.key as Panel)}
            className={`flex-1 flex flex-col items-center gap-0.5 py-2 text-[10px] xs:text-xs transition-colors ${panel === tab.key ? 'text-blue-400' : 'text-gray-600 hover:text-gray-400'}`}
          >
            {tab.icon}
            <span className="hidden sm:inline">{tab.label}</span>
          </button>
        ))}
      </div>

      {/* PANELS */}
      <CharacterPanel open={panel === 'characters'} onClose={() => setPanel(null)} novelId={novelId} />
      <StatusPanel
        open={panel === 'status'}
        onClose={() => setPanel(null)}
        genre={state.genre}
        novelId={novelId}
        mcUid={state.mcUid}
        onOpenSkillTree={() => { setPanel(null); setShowSkillTree(true); }}
      />
      <WorldPanel open={panel === 'world'} onClose={() => setPanel(null)} novelId={novelId} />
      <AskEdenPanel open={panel === 'eden'} onClose={() => setPanel(null)} novelId={novelId} timelineId={state.timelineId} />
      <InventoryPanel open={panel === 'inventory'} onClose={() => setPanel(null)} novelId={novelId} mcUid={state.mcUid} />

      {/* SKILL TREE OVERLAY */}
      <SkillTreeOverlay open={showSkillTree} onClose={() => setShowSkillTree(false)} skills={progressionSkills} genre={state.genre} />

      {/* LEVEL UP OVERLAY */}
      <AnimatePresence>
        {state.pendingLevelUp && (
          <LevelUpOverlay
            result={state.pendingLevelUp}
            novelId={novelId}
            mcUid={state.mcUid}
            genre={state.genre}
            onDone={() => dispatch({ type: 'SET_LEVEL_UP', result: null })}
          />
        )}
      </AnimatePresence>

      <LoadingOverlay visible={!initialized} message={loadingMsg} />
    </div>
  );
}
