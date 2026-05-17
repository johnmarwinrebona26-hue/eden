import React, { useState } from 'react';
import { useLocation } from 'wouter';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, ArrowRight, ChevronDown, Plus, Minus, Trash2 } from 'lucide-react';
import { GENRES } from '../core/constants';
import { startNewNovel } from '../services/novelService';
import { useStory } from '../context/StoryContext';
import { presetManager } from '../services/presetManager';
import { GENRE_STARTING_SKILLS, MC_TRAITS, INITIAL_SKILL_POINTS, MAX_SKILL_VALUE } from '../core/genreStartingSkills';
import { GENRE_STARTING_LOCATIONS } from '../core/genreStartingLocations';
import type { MCTraits, StartingSkillAllocation } from '../core/genreStartingSkills';

type Step = 'genre' | 'setup' | 'traits' | 'skills';

const TRAIT_LABELS: Record<keyof MCTraits, string> = {
  personality: 'Personality',
  attitude: 'Attitude & Speech',
  riskTolerance: 'Risk Tolerance',
  altruism: 'Willingness to Help Others',
};

function TraitDropdown({ label, options, value, onChange }: {
  label: string; options: string[]; value: string; onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <label className="text-gray-400 text-xs font-semibold uppercase tracking-wider mb-1.5 block">{label}</label>
      <button
        onClick={() => setOpen(!open)}
        className="w-full bg-[#0d0d1f] border border-gray-700 rounded-xl px-4 py-3 text-left flex items-center justify-between focus:outline-none focus:border-indigo-500 transition-colors"
      >
        <span className={value ? 'text-white text-sm' : 'text-gray-600 text-sm'}>
          {value || 'Select…'}
        </span>
        <ChevronDown size={16} className={`text-gray-500 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="absolute z-50 top-full left-0 right-0 mt-1 bg-[#12121f] border border-gray-700 rounded-xl overflow-hidden shadow-xl max-h-52 overflow-y-auto"
          >
            {options.map(opt => (
              <button
                key={opt}
                onClick={() => { onChange(opt); setOpen(false); }}
                className={`w-full text-left px-4 py-2.5 text-sm transition-colors hover:bg-indigo-900/30 ${value === opt ? 'text-indigo-300 bg-indigo-900/20' : 'text-gray-300'}`}
              >
                {opt}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function GenrePickerScreen() {
  const [, navigate] = useLocation();
  const { dispatch } = useStory();
  const [step, setStep] = useState<Step>('genre');
  const [selectedGenre, setSelectedGenre] = useState('');
  const [title, setTitle] = useState('');
  const [mcName, setMcName] = useState('');
  const [worldName, setWorldName] = useState('');
  const [storySeed, setStorySeed] = useState('');
  const [startingLocation, setStartingLocation] = useState('');
  const [locationDropdownOpen, setLocationDropdownOpen] = useState(false);
  const [customLocationMode, setCustomLocationMode] = useState(false);
  const [loading, setLoading] = useState(false);

  const [traits, setTraits] = useState<MCTraits>({
    personality: '',
    attitude: '',
    riskTolerance: '',
    altruism: '',
  });

  const genre = GENRES.find(g => g.id === selectedGenre);
  const genreSkillDefs = GENRE_STARTING_SKILLS[selectedGenre] ?? [];

  const [skillAllocations, setSkillAllocations] = useState<StartingSkillAllocation[]>([]);
  const [customSkillName, setCustomSkillName] = useState('');

  const totalAllocated = skillAllocations.reduce((s, sk) => s + sk.value, 0);
  const pointsLeft = INITIAL_SKILL_POINTS - totalAllocated;

  const initSkills = (genreId: string) => {
    const defs = GENRE_STARTING_SKILLS[genreId] ?? [];
    setSkillAllocations(defs.map(d => ({ name: d.name, value: 0 })));
  };

  const adjustSkill = (name: string, delta: number) => {
    setSkillAllocations(prev => prev.map(sk => {
      if (sk.name !== name) return sk;
      const next = sk.value + delta;
      if (next < 0) return sk;
      if (next > MAX_SKILL_VALUE) return sk;
      if (delta > 0 && pointsLeft <= 0) return sk;
      return { ...sk, value: next };
    }));
  };

  const addCustomSkill = () => {
    const name = customSkillName.trim();
    if (!name || skillAllocations.some(s => s.name.toLowerCase() === name.toLowerCase())) return;
    setSkillAllocations(prev => [...prev, { name, value: 0, isCustom: true }]);
    setCustomSkillName('');
  };

  const removeCustomSkill = (name: string) => {
    setSkillAllocations(prev => prev.filter(s => s.name !== name));
  };

  const handleCreate = async () => {
    if (!selectedGenre || !title || !mcName) return;
    setLoading(true);
    try {
      await presetManager.loadAll();
      const { novelId, mcUid, timelineId } = await startNewNovel({
        title,
        genre: selectedGenre,
        mcName,
        worldName: worldName || `The World of ${title}`,
        storySeed: storySeed || `A ${genre?.name} story about ${mcName}`,
        startingLocation: startingLocation || undefined,
        mcTraits: traits,
        startingSkills: skillAllocations.filter(s => s.value > 0),
      });
      dispatch({ type: 'SET_NOVEL', novelId, mcUid, genre: selectedGenre, timelineId: timelineId ?? 'main' });
      navigate(`/story/${novelId}`);
    } catch (e) {
      alert('Failed to create novel: ' + (e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  // GENRE SELECTION SCREEN
  if (step === 'genre') {
    return (
      <div className="min-h-dvh flex flex-col bg-[#060610]">
        <div className="flex items-center gap-3 px-4 py-4 border-b border-gray-800/60 safe-top">
          <button onClick={() => navigate('/novels')} className="text-gray-400 hover:text-white p-1">
            <ArrowLeft size={20} />
          </button>
          <h1 className="text-white font-bold text-lg">Choose Your Genre</h1>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-4 no-scrollbar">
          <p className="text-gray-500 text-xs mb-4">Select the world your story will take place in</p>
          <div className="grid grid-cols-2 gap-3">
            {GENRES.map(g => (
              <motion.button
                key={g.id}
                whileTap={{ scale: 0.96 }}
                onClick={() => {
                  setSelectedGenre(g.id);
                  initSkills(g.id);
                  setStep('setup');
                }}
                className="rounded-2xl border border-gray-800/60 p-4 text-left hover:border-gray-600 transition-all"
                style={{ background: `linear-gradient(135deg, ${g.color}dd, #0d0d1a)` }}
              >
                <div className="text-3xl mb-2">{g.icon}</div>
                <p className="text-white font-bold text-sm">{g.name}</p>
                <p className="text-gray-400 text-xs mt-0.5 line-clamp-2">{g.description}</p>
              </motion.button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // BASIC SETUP SCREEN
  if (step === 'setup') {
    return (
      <div className="min-h-dvh flex flex-col bg-[#060610]">
        <div className="flex items-center gap-3 px-4 py-4 border-b border-gray-800/60 safe-top">
          <button onClick={() => setStep('genre')} className="text-gray-400 hover:text-white p-1">
            <ArrowLeft size={20} />
          </button>
          <div className="flex items-center gap-2">
            <span className="text-2xl">{genre?.icon}</span>
            <div>
              <h1 className="text-white font-bold text-base leading-tight">{genre?.name}</h1>
              <p className="text-gray-500 text-xs">Step 1 of 3</p>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-6 space-y-5 no-scrollbar">
          <div>
            <label className="text-gray-400 text-xs font-semibold uppercase tracking-wider mb-1.5 block">Novel Title *</label>
            <input
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="e.g. Rise of the Last Survivor"
              className="w-full bg-[#0d0d1f] border border-gray-700 rounded-xl px-4 py-3 text-white placeholder-gray-600 text-sm focus:outline-none focus:border-indigo-500 transition-colors"
            />
          </div>

          <div>
            <label className="text-gray-400 text-xs font-semibold uppercase tracking-wider mb-1.5 block">Your Character's Name *</label>
            <input
              value={mcName}
              onChange={e => setMcName(e.target.value)}
              placeholder="e.g. Kai, Elena, Marcus…"
              className="w-full bg-[#0d0d1f] border border-gray-700 rounded-xl px-4 py-3 text-white placeholder-gray-600 text-sm focus:outline-none focus:border-indigo-500 transition-colors"
            />
          </div>

          <div>
            <label className="text-gray-400 text-xs font-semibold uppercase tracking-wider mb-1.5 block">World Name <span className="text-gray-600 normal-case font-normal">(optional)</span></label>
            <input
              value={worldName}
              onChange={e => setWorldName(e.target.value)}
              placeholder="Auto-generated if empty"
              className="w-full bg-[#0d0d1f] border border-gray-700 rounded-xl px-4 py-3 text-white placeholder-gray-600 text-sm focus:outline-none focus:border-indigo-500 transition-colors"
            />
          </div>

          {/* Starting Location */}
          <div>
            <label className="text-gray-400 text-xs font-semibold uppercase tracking-wider mb-1.5 block">
              Starting Location <span className="text-gray-600 normal-case font-normal">(optional)</span>
            </label>
            <p className="text-gray-600 text-xs mb-2">Where does your story open? The AI will anchor the first scene here.</p>
            {!customLocationMode ? (
              <div className="relative">
                <button
                  onClick={() => setLocationDropdownOpen(!locationDropdownOpen)}
                  className="w-full bg-[#0d0d1f] border border-gray-700 rounded-xl px-4 py-3 text-left flex items-center justify-between focus:outline-none focus:border-indigo-500 transition-colors"
                >
                  <span className={startingLocation ? 'text-white text-sm' : 'text-gray-600 text-sm'}>
                    {startingLocation || 'Select a starting location…'}
                  </span>
                  <ChevronDown size={16} className={`text-gray-500 transition-transform ${locationDropdownOpen ? 'rotate-180' : ''}`} />
                </button>
                <AnimatePresence>
                  {locationDropdownOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      className="absolute z-50 top-full left-0 right-0 mt-1 bg-[#12121f] border border-gray-700 rounded-xl overflow-hidden shadow-xl max-h-64 overflow-y-auto"
                    >
                      <button
                        onClick={() => { setStartingLocation(''); setLocationDropdownOpen(false); }}
                        className="w-full text-left px-4 py-2.5 text-sm text-gray-600 hover:bg-gray-800/50 transition-colors border-b border-gray-800"
                      >
                        — No preference (AI decides)
                      </button>
                      {(GENRE_STARTING_LOCATIONS[selectedGenre] ?? []).map(loc => (
                        <button
                          key={loc}
                          onClick={() => { setStartingLocation(loc); setLocationDropdownOpen(false); setCustomLocationMode(false); }}
                          className={`w-full text-left px-4 py-2.5 text-sm transition-colors hover:bg-indigo-900/30 ${startingLocation === loc ? 'text-indigo-300 bg-indigo-900/20' : 'text-gray-300'}`}
                        >
                          {loc}
                        </button>
                      ))}
                      <button
                        onClick={() => { setLocationDropdownOpen(false); setCustomLocationMode(true); setStartingLocation(''); }}
                        className="w-full text-left px-4 py-2.5 text-sm text-indigo-400 hover:bg-indigo-900/20 transition-colors border-t border-gray-800 font-medium"
                      >
                        ✏️ Or type your own…
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            ) : (
              <div className="flex gap-2">
                <input
                  autoFocus
                  value={startingLocation}
                  onChange={e => setStartingLocation(e.target.value)}
                  placeholder="e.g. A crumbling cathedral at the edge of the city…"
                  className="flex-1 bg-[#0d0d1f] border border-gray-700 rounded-xl px-4 py-3 text-white placeholder-gray-600 text-sm focus:outline-none focus:border-indigo-500 transition-colors"
                />
                <button
                  onClick={() => { setCustomLocationMode(false); setStartingLocation(''); }}
                  className="px-3 py-2 bg-gray-800 hover:bg-gray-700 text-gray-400 text-xs rounded-xl transition-colors"
                >
                  ↩
                </button>
              </div>
            )}
          </div>

          {/* Story Seed */}
          <div>
            <label className="text-gray-400 text-xs font-semibold uppercase tracking-wider mb-1.5 block">
              Story Seed / Hook <span className="text-gray-600 normal-case font-normal">(optional)</span>
            </label>
            <p className="text-gray-600 text-xs mb-2">Describe your opening scenario, a backstory twist, or a specific plot hook. The AI will use this as a starting point.</p>
            <textarea
              value={storySeed}
              onChange={e => setStorySeed(e.target.value)}
              placeholder="e.g. You wake up in a military facility with no memory. The last thing you remember is your sister's face before the outbreak…"
              rows={4}
              className="w-full bg-[#0d0d1f] border border-gray-700 rounded-xl px-4 py-3 text-white placeholder-gray-600 text-sm focus:outline-none focus:border-indigo-500 transition-colors resize-none"
            />
          </div>
        </div>

        <div className="px-4 py-4 border-t border-gray-800/60 safe-bottom">
          <button
            onClick={() => setStep('traits')}
            disabled={!title || !mcName}
            className="w-full bg-indigo-700 hover:bg-indigo-600 disabled:opacity-30 text-white font-bold rounded-xl py-4 flex items-center justify-center gap-2 transition-colors"
          >
            Next: Character Traits <ArrowRight size={18} />
          </button>
        </div>
      </div>
    );
  }

  // MC TRAITS SCREEN
  if (step === 'traits') {
    return (
      <div className="min-h-dvh flex flex-col bg-[#060610]">
        <div className="flex items-center gap-3 px-4 py-4 border-b border-gray-800/60 safe-top">
          <button onClick={() => setStep('setup')} className="text-gray-400 hover:text-white p-1">
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="text-white font-bold text-base leading-tight">Character Traits</h1>
            <p className="text-gray-500 text-xs">Step 2 of 3 — optional but recommended</p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-6 space-y-5 no-scrollbar">
          <div className="bg-indigo-900/20 border border-indigo-800/40 rounded-xl px-4 py-3">
            <p className="text-indigo-300 text-xs">These traits shape how the AI portrays your MC's voice, reactions, and decision-making throughout the story. You can always override with your own choices.</p>
          </div>

          {(Object.keys(TRAIT_LABELS) as (keyof MCTraits)[]).map(key => (
            <div key={key}>
              <TraitDropdown
                label={TRAIT_LABELS[key]}
                options={MC_TRAITS[key]}
                value={traits[key]}
                onChange={v => setTraits(prev => ({ ...prev, [key]: v }))}
              />
              {/* Also allow free-form custom input */}
              {traits[key] === '' && (
                <input
                  className="w-full mt-2 bg-[#0d0d1f] border border-gray-800 rounded-xl px-4 py-2.5 text-white placeholder-gray-700 text-xs focus:outline-none focus:border-indigo-600 transition-colors"
                  placeholder={`Or type a custom ${TRAIT_LABELS[key].toLowerCase()}…`}
                  onBlur={e => { if (e.target.value.trim()) setTraits(prev => ({ ...prev, [key]: e.target.value.trim() })); }}
                />
              )}
            </div>
          ))}
        </div>

        <div className="px-4 py-4 border-t border-gray-800/60 safe-bottom space-y-3">
          <button
            onClick={() => setStep('skills')}
            className="w-full bg-indigo-700 hover:bg-indigo-600 text-white font-bold rounded-xl py-4 flex items-center justify-center gap-2 transition-colors"
          >
            Next: Allocate Starting Skills <ArrowRight size={18} />
          </button>
          <button
            onClick={() => setStep('skills')}
            className="w-full text-gray-500 text-sm text-center py-1 hover:text-gray-400"
          >
            Skip traits
          </button>
        </div>
      </div>
    );
  }

  // SKILLS ALLOCATION SCREEN
  return (
    <div className="min-h-dvh flex flex-col bg-[#060610]">
      <div className="flex items-center gap-3 px-4 py-4 border-b border-gray-800/60 safe-top">
        <button onClick={() => setStep('traits')} className="text-gray-400 hover:text-white p-1">
          <ArrowLeft size={20} />
        </button>
        <div className="flex-1">
          <h1 className="text-white font-bold text-base leading-tight">Starting Skills</h1>
          <p className="text-gray-500 text-xs">Step 3 of 3 — optional</p>
        </div>
        <div className={`px-3 py-1.5 rounded-full text-sm font-bold border ${pointsLeft > 0 ? 'bg-yellow-900/30 border-yellow-700/50 text-yellow-300' : 'bg-green-900/30 border-green-700/50 text-green-300'}`}>
          {pointsLeft} pts left
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 no-scrollbar">
        <div className="bg-gray-900/60 border border-gray-800 rounded-xl px-4 py-3">
          <p className="text-gray-400 text-xs">You have <span className="text-yellow-400 font-bold">{INITIAL_SKILL_POINTS} points</span> to distribute. Each point boosts that skill's starting power. Max <span className="text-orange-400 font-bold">{MAX_SKILL_VALUE}</span> per skill. These shape your MC's early strengths.</p>
        </div>

        {skillAllocations.map((sk) => {
          const def = genreSkillDefs.find(d => d.name === sk.name);
          return (
            <div key={sk.name} className="bg-[#0d0d1f] border border-gray-800 rounded-xl p-4">
              <div className="flex items-start justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  {def && <span className="text-xl">{def.icon}</span>}
                  <div>
                    <div className="flex items-center gap-1.5">
                      <p className="text-white font-semibold text-sm">{sk.name}</p>
                      {sk.isCustom && (
                        <span className="text-xs bg-purple-900/40 text-purple-400 px-1.5 rounded-full">custom</span>
                      )}
                    </div>
                    {def && <p className="text-gray-500 text-xs mt-0.5">{def.description}</p>}
                  </div>
                </div>
                {sk.isCustom && (
                  <button onClick={() => removeCustomSkill(sk.name)} className="text-gray-700 hover:text-red-500 transition-colors">
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
              <div className="flex items-center gap-3 mt-3">
                <button
                  onClick={() => adjustSkill(sk.name, -1)}
                  disabled={sk.value <= 0}
                  className="w-8 h-8 bg-gray-800 hover:bg-gray-700 disabled:opacity-30 rounded-lg flex items-center justify-center transition-colors"
                >
                  <Minus size={14} className="text-white" />
                </button>
                <div className="flex-1 bg-gray-900 rounded-full h-2 overflow-hidden">
                  <motion.div
                    className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-purple-500"
                    animate={{ width: `${(sk.value / MAX_SKILL_VALUE) * 100}%` }}
                    transition={{ type: 'spring', stiffness: 300, damping: 30 }}
                  />
                </div>
                <button
                  onClick={() => adjustSkill(sk.name, 1)}
                  disabled={pointsLeft <= 0 || sk.value >= MAX_SKILL_VALUE}
                  className="w-8 h-8 bg-indigo-800 hover:bg-indigo-700 disabled:opacity-30 rounded-lg flex items-center justify-center transition-colors"
                >
                  <Plus size={14} className="text-white" />
                </button>
                <span className="text-white font-bold text-sm w-6 text-center">{sk.value}</span>
              </div>
            </div>
          );
        })}

        {/* Add Custom Skill */}
        <div className="bg-[#0d0d1f] border border-dashed border-gray-700 rounded-xl p-4">
          <p className="text-gray-500 text-xs mb-3">Add a custom skill not on the list</p>
          <div className="flex gap-2">
            <input
              value={customSkillName}
              onChange={e => setCustomSkillName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && addCustomSkill()}
              placeholder="e.g. Sniping, Lock-picking, Healing…"
              className="flex-1 bg-gray-900 border border-gray-700 rounded-xl px-3 py-2.5 text-white placeholder-gray-600 text-sm focus:outline-none focus:border-indigo-500 transition-colors"
            />
            <button
              onClick={addCustomSkill}
              disabled={!customSkillName.trim()}
              className="w-10 h-10 bg-indigo-800 hover:bg-indigo-700 disabled:opacity-30 rounded-xl flex items-center justify-center transition-colors"
            >
              <Plus size={18} className="text-white" />
            </button>
          </div>
        </div>
      </div>

      <div className="px-4 py-4 border-t border-gray-800/60 safe-bottom space-y-3">
        <button
          onClick={handleCreate}
          disabled={!title || !mcName || loading}
          className="w-full bg-gradient-to-r from-indigo-700 to-purple-700 hover:from-indigo-600 hover:to-purple-600 disabled:opacity-30 text-white font-bold rounded-xl py-4 flex items-center justify-center gap-2 transition-all shadow-lg shadow-indigo-900/40"
        >
          {loading ? (
            <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
          ) : (
            <>✦ Begin Story <ArrowRight size={18} /></>
          )}
        </button>
        <button
          onClick={handleCreate}
          disabled={!title || !mcName || loading}
          className="w-full text-gray-600 text-xs text-center py-1 hover:text-gray-400"
        >
          Skip skills and begin
        </button>
      </div>
    </div>
  );
}
