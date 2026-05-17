import React, { useState } from 'react';
import { useLocation } from 'wouter';
import { ArrowLeft, CheckCircle, XCircle, ChevronDown, ChevronUp, Zap } from 'lucide-react';
import { useModel } from '../context/ModelContext';
import { useAppSettings } from '../context/AppContext';

export default function SettingsScreen() {
  const [, navigate] = useLocation();
  const { hfToken, selectedModel, testConnection, isConnected, provider, clearProvider } = useModel();
  const { settings, dispatch } = useAppSettings();
  const [testResult, setTestResult] = useState<{ success: boolean; error?: string; ms?: number } | null>(null);
  const [testing, setTesting] = useState(false);
  const [showAndroid, setShowAndroid] = useState(false);

  const handleTest = async () => {
    setTesting(true);
    const start = Date.now();
    const res = await testConnection();
    const ms = Date.now() - start;
    setTestResult({ ...res, ms });
    setTesting(false);
  };

  const handleSwitchProvider = () => {
    clearProvider();
    navigate('/provider-select');
  };

  const maskedToken = hfToken ? `hf_${'*'.repeat(Math.max(0, hfToken.length - 7))}${hfToken.slice(-4)}` : 'Not set';
  const isGrok = provider === 'grok';

  return (
    <div className="min-h-dvh flex flex-col bg-[#080812]">
      <div className="flex items-center gap-3 px-4 py-4 border-b border-gray-800">
        <button onClick={() => navigate(-1 as any)} className="text-gray-400 hover:text-white">
          <ArrowLeft size={20} />
        </button>
        <h1 className="text-white font-bold text-lg">Settings</h1>
      </div>

      <div className="flex-1 overflow-y-auto">

        {/* AI PROVIDER */}
        <Section title="AI Provider">
          <div className="px-4 pb-4">
            <div className={`flex items-center gap-3 rounded-xl px-4 py-3 mb-3 ${isGrok ? 'bg-blue-900/20 border border-blue-700/40' : 'bg-orange-900/20 border border-orange-700/40'}`}>
              <span className="text-2xl">{isGrok ? '⚡' : '🤗'}</span>
              <div className="flex-1 min-w-0">
                <p className="text-white font-semibold text-sm">{isGrok ? 'Grok by xAI' : 'HuggingFace'}</p>
                <p className={`text-xs ${isGrok ? 'text-blue-400' : 'text-orange-400'}`}>
                  {isGrok ? `Model: grok-3-fast · 131K context` : `Model: ${selectedModel ? selectedModel.split('/').pop() : 'Not set'}`}
                </p>
              </div>
              <div className={`w-2 h-2 rounded-full ${isConnected ? 'bg-green-400' : 'bg-red-400'}`} />
            </div>

            <div className="flex gap-2 flex-wrap">
              <button
                onClick={handleSwitchProvider}
                className="flex items-center gap-1.5 text-xs bg-gray-800 text-gray-300 px-3 py-1.5 rounded-lg hover:bg-gray-700 transition-colors"
              >
                <Zap size={12} />
                Switch AI Provider
              </button>
              {!isGrok && (
                <>
                  <button onClick={() => navigate('/token-setup')} className="text-xs bg-gray-800 text-gray-300 px-3 py-1.5 rounded-lg">Edit HF Token</button>
                  <button onClick={() => navigate('/model-selection')} className="text-xs bg-gray-800 text-gray-300 px-3 py-1.5 rounded-lg">Change Model</button>
                </>
              )}
              <button onClick={handleTest} disabled={testing} className="text-xs bg-blue-800 text-blue-200 px-3 py-1.5 rounded-lg disabled:opacity-50">
                {testing ? 'Testing…' : 'Test Connection'}
              </button>
            </div>

            {!isGrok && <Row label="HF Token" value={maskedToken} />}

            {testResult && (
              <div className={`mt-3 text-xs rounded-lg px-3 py-2 flex items-center gap-2 ${testResult.success ? 'bg-green-900/30 text-green-400' : 'bg-red-900/30 text-red-400'}`}>
                {testResult.success ? <CheckCircle size={12} /> : <XCircle size={12} />}
                {testResult.success ? `Connected${testResult.ms ? ` in ${testResult.ms}ms` : ''}` : testResult.error}
              </div>
            )}
          </div>
        </Section>

        <Section title="Story Settings">
          <div className="px-4 pb-4 space-y-4">
            <div>
              <p className="text-gray-400 text-xs mb-2">Bubble Delay</p>
              <div className="flex gap-2">
                {[{ label: 'Slow', val: 600 }, { label: 'Normal', val: 300 }, { label: 'Fast', val: 100 }].map(o => (
                  <button key={o.val} onClick={() => dispatch({ type: 'SET_BUBBLE_DELAY', delay: o.val })}
                    className={`flex-1 py-2 rounded-lg text-sm font-medium ${settings.bubbleDelay === o.val ? 'bg-blue-700 text-white' : 'bg-gray-800 text-gray-400'}`}>
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="text-gray-400 text-xs mb-2">Auto-chapter every: <span className="text-white">{settings.autoChapterEvery} scenes</span></p>
              <input type="range" min={5} max={20} step={5} value={settings.autoChapterEvery}
                onChange={e => dispatch({ type: 'SET_AUTO_CHAPTER', every: Number(e.target.value) })}
                className="w-full accent-blue-600" />
            </div>
            {!isGrok && (
              <div>
                <p className="text-gray-400 text-xs mb-2">Max tokens per scene: <span className="text-white">{settings.maxTokens}</span></p>
                <input type="range" min={300} max={1000} step={50} value={settings.maxTokens}
                  onChange={e => dispatch({ type: 'SET_MAX_TOKENS', tokens: Number(e.target.value) })}
                  className="w-full accent-blue-600" />
              </div>
            )}
            {isGrok && (
              <div className="bg-blue-900/20 border border-blue-800/40 rounded-xl px-4 py-3">
                <p className="text-blue-300 text-xs font-semibold mb-1">⚡ Grok Full Context Mode</p>
                <p className="text-gray-400 text-xs">Grok receives ALL chapters, characters, memories, and world state in every prompt — up to 131K tokens. Maximum story coherence, minimum hallucination.</p>
              </div>
            )}
            <div>
              <p className="text-gray-400 text-xs mb-2">Temperature: <span className="text-white">{settings.temperature.toFixed(1)}</span></p>
              <input type="range" min={0.5} max={1.0} step={0.1} value={settings.temperature}
                onChange={e => dispatch({ type: 'SET_TEMPERATURE', temp: Number(e.target.value) })}
                className="w-full accent-blue-600" />
            </div>
          </div>
        </Section>

        <Section title="Appearance">
          <div className="px-4 pb-4 space-y-3">
            <div>
              <p className="text-gray-400 text-xs mb-2">Theme</p>
              <div className="flex gap-2">
                {(['dark', 'amoled', 'light'] as const).map(t => (
                  <button key={t} onClick={() => dispatch({ type: 'SET_THEME', theme: t })}
                    className={`flex-1 py-2 rounded-lg text-sm capitalize font-medium ${settings.theme === t ? 'bg-blue-700 text-white' : 'bg-gray-800 text-gray-400'}`}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="text-gray-400 text-xs mb-2">Text Size</p>
              <div className="flex gap-2">
                {(['small', 'medium', 'large'] as const).map(t => (
                  <button key={t} onClick={() => dispatch({ type: 'SET_TEXT_SIZE', size: t })}
                    className={`flex-1 py-2 rounded-lg text-sm capitalize font-medium ${settings.textSize === t ? 'bg-blue-700 text-white' : 'bg-gray-800 text-gray-400'}`}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Section>

        <Section title="About">
          <Row label="Version" value="Eden Novel v1.0.0" />
          <Row label="Provider" value={isGrok ? 'Grok by xAI (grok-3-fast)' : `HuggingFace — ${selectedModel?.split('/').pop() ?? 'no model'}`} />
        </Section>

        <Section title="Export for Android">
          <button onClick={() => setShowAndroid(!showAndroid)} className="w-full flex items-center justify-between px-4 py-3 text-sm text-gray-400">
            <span>Capacitor APK instructions</span>
            {showAndroid ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          {showAndroid && (
            <div className="px-4 pb-4 text-xs text-gray-400 space-y-1">
              <p>1. Download this project from Replit</p>
              <p>2. Run: npm install @capacitor/core @capacitor/cli @capacitor/android</p>
              <p>3. Run: npm run build</p>
              <p>4. Run: npx cap add android</p>
              <p>5. Run: npx cap copy android</p>
              <p>6. Run: npx cap open android</p>
              <p>7. In Android Studio: Build → Generate Signed APK</p>
            </div>
          )}
        </Section>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-b border-gray-800">
      <p className="px-4 pt-4 pb-2 text-xs font-semibold uppercase tracking-wider text-gray-500">{title}</p>
      {children}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between px-4 py-3">
      <span className="text-gray-400 text-sm">{label}</span>
      <span className="text-white text-sm font-medium truncate max-w-[60%] text-right">{value}</span>
    </div>
  );
}
