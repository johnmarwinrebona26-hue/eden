export function generateId(): string {
  return crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2);
}

export function clamp(val: number, min: number, max: number) {
  return Math.min(Math.max(val, min), max);
}

export function sleep(ms: number) {
  return new Promise(r => setTimeout(r, ms));
}

export function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function truncate(str: string, n: number): string {
  return str.length > n ? str.slice(0, n) + '…' : str;
}

export function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function getInitials(name: string): string {
  return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
}

export function parseJsonSafe<T>(str: string, fallback: T): T {
  try { return JSON.parse(str) as T; } catch { return fallback; }
}

export function stringifyJson(val: unknown): string {
  try { return JSON.stringify(val); } catch { return '{}'; }
}

export function getRarityColor(rarity: string): string {
  switch (rarity) {
    case 'legendary': return '#f59e0b';
    case 'epic': return '#8b5cf6';
    case 'rare': return '#3b82f6';
    default: return '#6b7280';
  }
}

export function getRarityGlow(rarity: string): string {
  switch (rarity) {
    case 'legendary': return '0 0 16px #f59e0b88';
    case 'epic': return '0 0 12px #8b5cf688';
    case 'rare': return '0 0 8px #3b82f688';
    default: return 'none';
  }
}
