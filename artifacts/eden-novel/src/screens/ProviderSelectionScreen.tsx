import React from 'react';
import { motion } from 'framer-motion';
import { useModel } from '../context/ModelContext';
import { useLocation } from 'wouter';
import type { AIProvider } from '../services/modelService';

interface ProviderCard {
  id: AIProvider;
  name: string;
  subtitle: string;
  emoji: string;
  color: string;
  borderHover: string;
  btnBg: string;
  btnBorder: string;
  btnText: string;
  features: string[];
  needsKey: boolean;
  badge?: string;
}

const PROVIDERS: ProviderCard[] = [
  {
    id: 'grok',
    name: 'Grok by xAI',
    subtitle: 'Best for long stories',
    emoji: '⚡',
    color: 'blue',
    borderHover: 'hover:border-blue-500/60',
    btnBg: 'bg-blue-700/30',
    btnBorder: 'border-blue-600/40',
    btnText: 'text-blue-300 group-hover:bg-blue-700/50',
    features: ['131K token context window', 'Lowest hallucination rate', 'No token setup required', 'Unfiltered story content'],
    needsKey: false,
    badge: 'Recommended',
  },
  {
    id: 'gemini',
    name: 'Gemini',
    subtitle: 'Google AI — Fast & capable',
    emoji: '✦',
    color: 'cyan',
    borderHover: 'hover:border-cyan-500/60',
    btnBg: 'bg-cyan-700/30',
    btnBorder: 'border-cyan-600/40',
    btnText: 'text-cyan-300 group-hover:bg-cyan-700/50',
    features: ['gemini-2.0-flash model', 'Very fast responses', 'Free tier available', 'Google API key required'],
    needsKey: true,
  },
  {
    id: 'openai',
    name: 'GPT (OpenAI)',
    subtitle: 'GPT-4o-mini — Smart & affordable',
    emoji: '🧠',
    color: 'green',
    borderHover: 'hover:border-green-500/60',
    btnBg: 'bg-green-800/30',
    btnBorder: 'border-green-600/40',
    btnText: 'text-green-300 group-hover:bg-green-800/50',
    features: ['gpt-4o-mini model', 'Excellent instruction following', 'OpenAI API key required', 'Fallback to gpt-4o'],
    needsKey: true,
  },
  {
    id: 'claude',
    name: 'Claude',
    subtitle: 'Anthropic — Rich narrative writing',
    emoji: '🌙',
    color: 'orange',
    borderHover: 'hover:border-orange-500/60',
    btnBg: 'bg-orange-800/30',
    btnBorder: 'border-orange-600/40',
    btnText: 'text-orange-300 group-hover:bg-orange-800/50',
    features: ['claude-3-5-haiku model', 'Best prose quality', 'Anthropic API key required', 'Great for emotional depth'],
    needsKey: true,
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    subtitle: 'DeepSeek Chat — Fast & cheap',
    emoji: '🔍',
    color: 'purple',
    borderHover: 'hover:border-purple-500/60',
    btnBg: 'bg-purple-800/30',
    btnBorder: 'border-purple-600/40',
    btnText: 'text-purple-300 group-hover:bg-purple-800/50',
    features: ['deepseek-chat model', 'Very cost effective', 'DeepSeek API key required', 'Strong reasoning'],
    needsKey: true,
  },
  {
    id: 'nova',
    name: 'Nova by Amazon API',
    subtitle: 'amazon.nova-2-sonic-v1:0 — AI + Voice',
    emoji: '🔊',
    color: 'rose',
    borderHover: 'hover:border-rose-500/60',
    btnBg: 'bg-rose-800/30',
    btnBorder: 'border-rose-600/40',
    btnText: 'text-rose-300 group-hover:bg-rose-800/50',
    features: ['Speech-to-speech generation', 'Reads NPC & narrator aloud', 'Expressive adaptive speech', 'Stop / Resume voice in chat'],
    needsKey: true,
    badge: 'TTS + AI',
  },
  {
    id: 'huggingface',
    name: 'HuggingFace',
    subtitle: 'Open-source models',
    emoji: '🤗',
    color: 'amber',
    borderHover: 'hover:border-amber-600/60',
    btnBg: 'bg-amber-700/30',
    btnBorder: 'border-amber-600/40',
    btnText: 'text-amber-300 group-hover:bg-amber-700/50',
    features: ['Free tier available', 'Llama, Mistral, Qwen & more', 'HuggingFace token required', 'Choose your own model'],
    needsKey: true,
  },
];

const COLOR_ICON_BG: Record<string, string> = {
  blue: 'bg-blue-900/40 border-blue-700/40',
  cyan: 'bg-cyan-900/40 border-cyan-700/40',
  green: 'bg-green-900/40 border-green-700/40',
  orange: 'bg-orange-900/40 border-orange-700/40',
  purple: 'bg-purple-900/40 border-purple-700/40',
  amber: 'bg-amber-900/40 border-amber-700/40',
  rose: 'bg-rose-900/40 border-rose-700/40',
};

const COLOR_FEATURE_DOT: Record<string, string> = {
  blue: 'text-blue-400',
  cyan: 'text-cyan-400',
  green: 'text-green-400',
  orange: 'text-orange-400',
  purple: 'text-purple-400',
  amber: 'text-amber-400',
  rose: 'text-rose-400',
};

export default function ProviderSelectionScreen() {
  const { setProvider } = useModel();
  const [, navigate] = useLocation();

  const handleSelect = (p: AIProvider, needsKey: boolean) => {
    setProvider(p);
    if (!needsKey) {
      navigate('/novels');
    } else if (p === 'huggingface') {
      navigate('/token-setup');
    } else {
      localStorage.setItem('pending_provider_setup', p);
      navigate('/api-key-setup');
    }
  };

  return (
    <div className="min-h-dvh flex flex-col items-center bg-[#080812] px-4 py-8">
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="mb-7 text-center"
      >
        <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-blue-700 to-indigo-900 flex items-center justify-center mx-auto mb-4 shadow-lg shadow-blue-900/40">
          <span className="text-4xl">📖</span>
        </div>
        <h1 className="text-3xl font-bold text-white tracking-tight">Eden Novel</h1>
        <p className="text-gray-400 mt-1 text-sm">AI Narrative Engine</p>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.15 }}
        className="w-full max-w-md"
      >
        <p className="text-center text-gray-300 font-semibold text-lg mb-4">Choose your AI Provider</p>

        <div className="flex flex-col gap-3">
          {PROVIDERS.map((p, i) => (
            <motion.button
              key={p.id}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 + i * 0.06 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => handleSelect(p.id, p.needsKey)}
              className={`w-full bg-gray-900/80 border border-gray-700/60 rounded-2xl p-4 text-left ${p.borderHover} hover:bg-gray-800/80 transition-all group relative`}
            >
              {p.badge && (
                <div className="absolute top-3 right-3 bg-blue-600/80 text-blue-100 text-[10px] font-bold px-2 py-0.5 rounded-full">
                  {p.badge}
                </div>
              )}
              <div className="flex items-center gap-3 mb-2.5">
                <div className={`w-9 h-9 rounded-xl border flex items-center justify-center text-lg ${COLOR_ICON_BG[p.color]}`}>
                  {p.emoji}
                </div>
                <div>
                  <p className="text-white font-bold text-sm">{p.name}</p>
                  <p className={`text-xs font-medium ${COLOR_FEATURE_DOT[p.color]}`}>{p.subtitle}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1 mb-3">
                {p.features.map(f => (
                  <div key={f} className="flex items-center gap-1.5 text-gray-400 text-xs">
                    <span className={COLOR_FEATURE_DOT[p.color]}>✦</span>
                    {f}
                  </div>
                ))}
              </div>
              <div className={`w-full py-2 rounded-xl border text-sm font-semibold text-center transition-colors ${p.btnBg} ${p.btnBorder} ${p.btnText}`}>
                Use {p.name} →
              </div>
            </motion.button>
          ))}
        </div>

        <p className="text-center text-gray-600 text-xs mt-5">You can switch providers anytime in Settings</p>
      </motion.div>
    </div>
  );
}
