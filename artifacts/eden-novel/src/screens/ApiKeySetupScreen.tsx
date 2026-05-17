import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Eye, EyeOff, ArrowLeft, ExternalLink } from 'lucide-react';
import { useModel } from '../context/ModelContext';
import { useLocation } from 'wouter';
import type { AIProvider } from '../services/modelService';

const PROVIDER_INFO: Record<string, {
  name: string;
  emoji: string;
  color: string;
  keyLabel: string;
  keyPlaceholder: string;
  docsUrl: string;
  docsLabel: string;
  hint: string;
}> = {
  gemini: {
    name: 'Gemini',
    emoji: '✦',
    color: 'cyan',
    keyLabel: 'Google AI API Key',
    keyPlaceholder: 'AIzaSy...',
    docsUrl: 'https://aistudio.google.com/app/apikey',
    docsLabel: 'Get key at aistudio.google.com',
    hint: 'Free tier available. Uses gemini-2.0-flash model.',
  },
  openai: {
    name: 'GPT (OpenAI)',
    emoji: '🧠',
    color: 'green',
    keyLabel: 'OpenAI API Key',
    keyPlaceholder: 'sk-...',
    docsUrl: 'https://platform.openai.com/api-keys',
    docsLabel: 'Get key at platform.openai.com',
    hint: 'Uses gpt-4o-mini model. Requires paid credits.',
  },
  claude: {
    name: 'Claude (Anthropic)',
    emoji: '🌙',
    color: 'orange',
    keyLabel: 'Anthropic API Key',
    keyPlaceholder: 'sk-ant-...',
    docsUrl: 'https://console.anthropic.com/settings/keys',
    docsLabel: 'Get key at console.anthropic.com',
    hint: 'Uses claude-3-5-haiku model. Requires paid credits.',
  },
  deepseek: {
    name: 'DeepSeek',
    emoji: '🔍',
    color: 'purple',
    keyLabel: 'DeepSeek API Key',
    keyPlaceholder: 'sk-...',
    docsUrl: 'https://platform.deepseek.com/api_keys',
    docsLabel: 'Get key at platform.deepseek.com',
    hint: 'Uses deepseek-chat model. Very cost effective.',
  },
  nova: {
    name: 'Nova by Amazon',
    emoji: '🔊',
    color: 'rose',
    keyLabel: 'Amazon Bedrock API Key',
    keyPlaceholder: 'ABSK...',
    docsUrl: 'https://console.aws.amazon.com/bedrock',
    docsLabel: 'Get key at console.aws.amazon.com/bedrock',
    hint: 'Uses Nova 2 Sonic. Reads story bubbles aloud via TTS.',
  },
};

const COLOR_MAP: Record<string, { ring: string; btn: string; accent: string; link: string }> = {
  cyan: { ring: 'focus:ring-cyan-600/50 border-cyan-800/60', btn: 'bg-cyan-700 hover:bg-cyan-600', accent: 'text-cyan-400', link: 'text-cyan-500 hover:text-cyan-400' },
  green: { ring: 'focus:ring-green-600/50 border-green-800/60', btn: 'bg-green-700 hover:bg-green-600', accent: 'text-green-400', link: 'text-green-500 hover:text-green-400' },
  orange: { ring: 'focus:ring-orange-600/50 border-orange-800/60', btn: 'bg-orange-700 hover:bg-orange-600', accent: 'text-orange-400', link: 'text-orange-500 hover:text-orange-400' },
  purple: { ring: 'focus:ring-purple-600/50 border-purple-800/60', btn: 'bg-purple-700 hover:bg-purple-600', accent: 'text-purple-400', link: 'text-purple-500 hover:text-purple-400' },
  rose: { ring: 'focus:ring-rose-600/50 border-rose-800/60', btn: 'bg-rose-700 hover:bg-rose-600', accent: 'text-rose-400', link: 'text-rose-500 hover:text-rose-400' },
};

export default function ApiKeySetupScreen() {
  const { saveApiKey } = useModel();
  const [, navigate] = useLocation();
  const [key, setKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const providerStr = localStorage.getItem('pending_provider_setup') || 'gemini';
  const provider = providerStr as AIProvider;
  const info = PROVIDER_INFO[provider] || PROVIDER_INFO.gemini;
  const colors = COLOR_MAP[info.color] || COLOR_MAP.cyan;

  const handleSave = async () => {
    if (!key.trim()) { setError('Please enter your API key.'); return; }
    setSaving(true);
    setError('');
    try {
      saveApiKey(provider, key.trim());
      if (provider === 'nova') {
        try {
          await fetch('/nova/set-key', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key: key.trim() }),
          });
        } catch {}
      }
      localStorage.removeItem('pending_provider_setup');
      navigate('/novels');
    } catch (e) {
      setError((e as Error).message);
    }
    setSaving(false);
  };

  return (
    <div className="min-h-dvh flex flex-col items-center justify-center bg-[#080812] px-5 py-10">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-sm"
      >
        <button
          onClick={() => { navigate('/provider-select'); }}
          className="flex items-center gap-1.5 text-gray-500 hover:text-gray-300 text-sm mb-6 transition-colors"
        >
          <ArrowLeft size={14} /> Back to providers
        </button>

        <div className="text-center mb-7">
          <div className="text-4xl mb-3">{info.emoji}</div>
          <h2 className="text-xl font-bold text-white">{info.name}</h2>
          <p className={`text-xs mt-1 ${colors.accent}`}>{info.hint}</p>
        </div>

        <div className="bg-gray-900/80 border border-gray-800 rounded-2xl p-5 space-y-4">
          <div>
            <label className="text-gray-400 text-xs font-medium mb-1.5 block">{info.keyLabel}</label>
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={key}
                onChange={e => { setKey(e.target.value); setError(''); }}
                placeholder={info.keyPlaceholder}
                autoComplete="off"
                className={`w-full bg-gray-950 border ${colors.ring} text-white text-sm rounded-xl px-3.5 py-3 pr-10 placeholder-gray-700 focus:outline-none focus:ring-2 transition-all`}
                onKeyDown={e => e.key === 'Enter' && handleSave()}
              />
              <button
                onClick={() => setShowKey(!showKey)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-600 hover:text-gray-400 transition-colors"
              >
                {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          <a
            href={info.docsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`flex items-center gap-1.5 text-xs ${colors.link} transition-colors`}
          >
            <ExternalLink size={12} />
            {info.docsLabel}
          </a>

          {error && (
            <p className="text-red-400 text-xs bg-red-900/20 border border-red-800/40 rounded-lg px-3 py-2">{error}</p>
          )}

          <button
            onClick={handleSave}
            disabled={saving || !key.trim()}
            className={`w-full py-3 rounded-xl text-white font-bold text-sm transition-all disabled:opacity-40 ${colors.btn}`}
          >
            {saving ? 'Saving…' : 'Save & Continue →'}
          </button>
        </div>

        <p className="text-center text-gray-700 text-xs mt-4">Your key is stored locally on your device only.</p>
      </motion.div>
    </div>
  );
}
