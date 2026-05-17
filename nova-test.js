#!/usr/bin/env node
// nova-test.js — Validates the Nova server connection and all endpoints
// Run: node nova-test.js
// Optionally set key at runtime: BEDROCK_API_KEY=ABSK... node nova-test.js

const BASE = `http://localhost:${process.env.NOVA_SERVER_PORT || 3001}`;
const API_KEY = process.env.BEDROCK_API_KEY || '';

const PASS = '\x1b[32m✔\x1b[0m';
const FAIL = '\x1b[31m✗\x1b[0m';
const WARN = '\x1b[33m⚠\x1b[0m';
const INFO = '\x1b[36mℹ\x1b[0m';

function pad(label) {
  return label.padEnd(36, '.');
}

async function check(label, fn) {
  try {
    const result = await fn();
    if (result.ok) {
      console.log(`${PASS} ${pad(label)} ${result.message || 'OK'}`);
      return true;
    } else {
      console.log(`${FAIL} ${pad(label)} ${result.message || 'FAILED'}`);
      return false;
    }
  } catch (e) {
    console.log(`${FAIL} ${pad(label)} ${e.message}`);
    return false;
  }
}

async function main() {
  console.log('\n═══════════════════════════════════════════════');
  console.log('  Nova Server Validation — Eden Novel');
  console.log(`═══════════════════════════════════════════════\n`);
  console.log(`${INFO} Target: ${BASE}`);
  console.log(`${INFO} BEDROCK_API_KEY: ${API_KEY ? `${API_KEY.slice(0, 8)}... (${API_KEY.length} chars)` : 'NOT SET'}\n`);

  const results = [];

  // ─── 1. Server reachability ───────────────────────────────────────────────
  console.log('--- Server Connectivity ---');

  results.push(await check('Nova server reachable', async () => {
    const res = await fetch(`${BASE}/nova/health`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return { ok: false, message: `HTTP ${res.status}` };
    const data = await res.json();
    return {
      ok: true,
      message: `status=${data.status}, model=${data.model}, keyConfigured=${data.keyConfigured}`,
    };
  }));

  // ─── 2. API Key configured ────────────────────────────────────────────────
  console.log('\n--- API Key Status ---');

  const keyOk = await check('BEDROCK_API_KEY configured', async () => {
    const res = await fetch(`${BASE}/nova/health`);
    const data = await res.json();
    if (data.keyConfigured) return { ok: true, message: 'Key present in nova-server process' };
    // Try syncing via set-key if we have a local key
    if (API_KEY) {
      const syncRes = await fetch(`${BASE}/nova/set-key`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: API_KEY }),
      });
      if (syncRes.ok) {
        const check2 = await fetch(`${BASE}/nova/health`);
        const d2 = await check2.json();
        if (d2.keyConfigured) return { ok: true, message: 'Key synced via /nova/set-key successfully' };
      }
      return { ok: false, message: 'Key sync via /nova/set-key failed — check key format (must start with ABSK)' };
    }
    return {
      ok: false,
      message: 'Key not configured. Set BEDROCK_API_KEY in Replit Secrets OR enter it in the Nova provider screen in the app.',
    };
  });
  results.push(keyOk);

  // ─── 3. TTS endpoint ─────────────────────────────────────────────────────
  console.log('\n--- Nova TTS Endpoint (/nova/tts) ---');

  if (!keyOk) {
    console.log(`${WARN} ${pad('TTS endpoint test')} Skipped — no API key`);
    results.push(null);
  } else {
    results.push(await check('TTS endpoint responds', async () => {
      const res = await fetch(`${BASE}/nova/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'The story begins now.', speaker: 'Narrator', isNarrator: true }),
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        return { ok: false, message: `HTTP ${res.status}: ${body.slice(0, 200)}` };
      }
      const data = await res.json();
      if (!data.audioChunks) return { ok: false, message: 'No audioChunks in response' };
      const totalBytes = data.audioChunks.reduce((sum, c) => sum + c.length, 0);
      return { ok: true, message: `${data.audioChunks.length} audio chunk(s), ~${Math.round(totalBytes / 1024)} KB base64` };
    }));
  }

  // ─── 4. Generate endpoint ─────────────────────────────────────────────────
  console.log('\n--- Nova Generate Endpoint (/nova/generate) ---');

  if (!keyOk) {
    console.log(`${WARN} ${pad('Generate endpoint test')} Skipped — no API key`);
    results.push(null);
  } else {
    results.push(await check('Generate endpoint streams', async () => {
      const res = await fetch(`${BASE}/nova/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: 'You are a narrator for a dark anime story. Be concise.',
          userPrompt: 'Write a single sentence opening a zombie story.',
        }),
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        return { ok: false, message: `HTTP ${res.status}: ${body.slice(0, 200)}` };
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let tokens = '';
      let done = false;

      while (!done) {
        const { value, done: d } = await reader.read();
        done = d;
        if (value) {
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          for (const line of lines) {
            if (line.startsWith('data: ')) {
              const json = line.slice(6).trim();
              if (json === '[DONE]') { done = true; break; }
              try {
                const parsed = JSON.parse(json);
                if (parsed.error) return { ok: false, message: `Server error: ${parsed.error}` };
                const content = parsed.choices?.[0]?.delta?.content;
                if (content) tokens += content;
              } catch {}
            }
          }
        }
      }

      if (!tokens.trim()) return { ok: false, message: 'No text tokens received from stream' };
      return { ok: true, message: `Received ${tokens.length} chars: "${tokens.slice(0, 60).replace(/\n/g, ' ')}..."` };
    }));
  }

  // ─── 5. Vite proxy check ──────────────────────────────────────────────────
  console.log('\n--- Vite Proxy (Frontend → /nova) ---');

  const VITE_BASE = `http://localhost:${process.env.PORT || 5000}`;
  results.push(await check('Vite /nova/health proxy works', async () => {
    const res = await fetch(`${VITE_BASE}/nova/health`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return { ok: false, message: `HTTP ${res.status} — is the frontend running on port ${process.env.PORT || 5000}?` };
    const data = await res.json();
    return { ok: true, message: `Proxy OK, keyConfigured=${data.keyConfigured}` };
  }));

  // ─── Summary ──────────────────────────────────────────────────────────────
  const counted = results.filter(r => r !== null);
  const passed = counted.filter(Boolean).length;
  const failed = counted.filter(r => r === false).length;

  console.log('\n═══════════════════════════════════════════════');
  console.log(`  Result: ${passed}/${counted.length} checks passed`);
  if (failed > 0) {
    console.log(`\n${FAIL} ${failed} check(s) failed.`);
    console.log('\n  To fix Nova:');
    console.log('  1. Get your Bedrock API key from: https://console.aws.amazon.com/bedrock');
    console.log('     (Keys start with ABSK...)');
    console.log('  2. In the app: Select "Nova by Amazon" → enter your key');
    console.log('  3. For persistence across restarts: Add BEDROCK_API_KEY to Replit Secrets');
    console.log('  4. Re-run: node nova-test.js BEDROCK_API_KEY=ABSK...\n');
  } else {
    console.log(`\n${PASS} All checks passed! Nova is ready.\n`);
  }
  console.log('═══════════════════════════════════════════════\n');
}

main().catch(e => {
  console.error('\x1b[31mFatal error:\x1b[0m', e.message);
  process.exit(1);
});
