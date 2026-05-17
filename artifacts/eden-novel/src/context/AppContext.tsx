import React, { createContext, useContext, useReducer } from 'react';

interface AppState {
  theme: 'dark' | 'amoled' | 'light';
  bubbleDelay: number;
  maxTokens: number;
  temperature: number;
  autoChapterEvery: number;
  textSize: 'small' | 'medium' | 'large';
  pilotSensitivity: 'sensitive' | 'normal' | 'relaxed';
}

type AppAction =
  | { type: 'SET_THEME'; theme: AppState['theme'] }
  | { type: 'SET_BUBBLE_DELAY'; delay: number }
  | { type: 'SET_MAX_TOKENS'; tokens: number }
  | { type: 'SET_TEMPERATURE'; temp: number }
  | { type: 'SET_AUTO_CHAPTER'; every: number }
  | { type: 'SET_TEXT_SIZE'; size: AppState['textSize'] }
  | { type: 'SET_PILOT_SENSITIVITY'; s: AppState['pilotSensitivity'] };

function loadSettings(): AppState {
  try {
    const raw = localStorage.getItem('eden_settings');
    if (raw) return { ...defaultState, ...JSON.parse(raw) };
  } catch {}
  return defaultState;
}

const defaultState: AppState = {
  theme: 'dark',
  bubbleDelay: 300,
  maxTokens: 600,
  temperature: 0.7,
  autoChapterEvery: 10,
  textSize: 'medium',
  pilotSensitivity: 'normal',
};

function reducer(state: AppState, action: AppAction): AppState {
  let next: AppState;
  switch (action.type) {
    case 'SET_THEME': next = { ...state, theme: action.theme }; break;
    case 'SET_BUBBLE_DELAY': next = { ...state, bubbleDelay: action.delay }; break;
    case 'SET_MAX_TOKENS': next = { ...state, maxTokens: action.tokens }; break;
    case 'SET_TEMPERATURE': next = { ...state, temperature: action.temp }; break;
    case 'SET_AUTO_CHAPTER': next = { ...state, autoChapterEvery: action.every }; break;
    case 'SET_TEXT_SIZE': next = { ...state, textSize: action.size }; break;
    case 'SET_PILOT_SENSITIVITY': next = { ...state, pilotSensitivity: action.s }; break;
    default: return state;
  }
  localStorage.setItem('eden_settings', JSON.stringify(next));
  return next;
}

interface AppContextValue {
  settings: AppState;
  dispatch: React.Dispatch<AppAction>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [settings, dispatch] = useReducer(reducer, undefined, loadSettings);
  return <AppContext.Provider value={{ settings, dispatch }}>{children}</AppContext.Provider>;
}

export function useAppSettings() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppSettings must be used within AppProvider');
  return ctx;
}
