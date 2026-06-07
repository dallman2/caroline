import { chromium } from '@playwright/test';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE_URL = 'http://localhost:5050';
const JWT_TOKEN = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIyNWVkZGZkMS01N2QwLTQyMzItYjNjMS0yMDE0ZWRhYTM3M2MiLCJlbWFpbCI6ImUyZUBleGFtcGxlLmNvbSIsImlhdCI6MTc4MDYwNDUxNywiZXhwIjoxNzgwNjkwOTE3fQ._r8qeu_xFutXTaQ42dcW1aM5TOYa6rO_IvnuDnvybWw';
const WAV_PATH = path.resolve(__dirname, '..', 'apps/web/public/test-assets/golden-path.wav');

const STEPS = [
  { tool: 'create_lobby', params: { name: 'Golden Path Test' }, label: 'STEP 1: Create lobby' },
  { tool: 'play_test_audio', params: { url: '/test-assets/golden-path.wav' }, expect: { success: true }, label: 'STEP 2: Play test audio' },
  { tool: 'get_transcript', poll: { intervalMs: 3000, timeoutMs: 60000 }, expectContains: { entries: [{ text: 'hello world' }] }, label: 'STEP 3: Wait for transcription' },
  { tool: 'get_canvas_shapes', poll: { intervalMs: 5000, timeoutMs: 180000 }, expectContains: null, label: 'STEP 4: Wait for canvas shape' },
];

function deepContains(actual, expected) {
  if (actual == null || typeof actual !== 'object') return false;
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual)) return false;
    // For arrays, check if ANY actual item contains ALL expected items (loose match)
    for (let ei = 0; ei < expected.length; ei++) {
      let found = false;
      for (let ai = 0; ai < actual.length; ai++) {
        if (typeof expected[ei] === 'object' && expected[ei] !== null) {
          if (deepContains(actual[ai], expected[ei])) { found = true; break; }
        } else if (typeof expected[ei] === 'string' && typeof actual[ai] === 'string') {
          if (actual[ai].toLowerCase().includes(expected[ei].toLowerCase())) { found = true; break; }
        } else if (JSON.stringify(actual[ai]) === JSON.stringify(expected[ei])) {
          found = true; break;
        }
      }
      if (!found) return false;
    }
    return true;
  }
  const obj = actual;
  for (const [key, value] of Object.entries(expected)) {
    if (!(key in obj)) return false;
    if (Array.isArray(value) && Array.isArray(obj[key])) {
      if (!deepContains(obj[key], value)) return false;
    } else if (typeof value === 'object' && value !== null) {
      if (!deepContains(obj[key], value)) return false;
    } else if (typeof value === 'string' && typeof obj[key] === 'string') {
      if (!obj[key].toLowerCase().includes(value.toLowerCase())) return false;
    } else {
      if (JSON.stringify(obj[key]) !== JSON.stringify(value)) return false;
    }
  }
  return true;
}

async function callTool(page, toolName, params) {
  return await page.evaluate(({ name, p }) => {
    const mc = document.modelContext;
    if (!mc) throw new Error('document.modelContext not available');
    const tools = mc.getTools();
    const tool = tools.find(t => t.name === name);
    if (!tool) throw new Error(`Tool "${name}" not found`);
    return tool.execute(p || {});
  }, { name: toolName, p: params });
}

async function pollTool(page, toolName, params, timeoutMs, intervalMs, expectContains) {
  const start = Date.now();
  let lastResult = null;
  while (Date.now() - start < timeoutMs) {
    try {
      lastResult = await callTool(page, toolName, params);
      if (expectContains === null) {
        // Canvas: check if any shape has text matching "hello world" in props.text or props.richText
        if (lastResult && lastResult.shapes && Array.isArray(lastResult.shapes)) {
          for (const s of lastResult.shapes) {
            if (s.props) {
              if (s.props.text && s.props.text.toLowerCase().includes('hello world')) return lastResult;
              if (s.props.richText) {
                const json = JSON.stringify(s.props.richText).toLowerCase();
                if (json.includes('hello world')) return lastResult;
              }
            }
          }
        }
        console.log(`  Polling ${toolName}: ${lastResult?.shapes?.length || 0} shapes, none with "hello world"...`);
      } else if (deepContains(lastResult, expectContains)) {
        return lastResult;
      } else {
        console.log(`  Polling ${toolName}: result doesn't match yet...`);
      }
    } catch (e) {
      console.log(`  Polling ${toolName}: error ${e.message}, retrying...`);
    }
    await new Promise(r => setTimeout(r, intervalMs));
  }
  throw new Error(`Poll timeout for ${toolName} after ${timeoutMs}ms. Last result: ${JSON.stringify(lastResult).slice(0, 200)}`);
}

(async () => {
  console.log('=== GOLDEN PATH PLAYBOOK ===');
  console.log(`WAV: ${WAV_PATH} (${fs.existsSync(WAV_PATH) ? 'EXISTS' : 'MISSING!'})`);
  console.log('');

  const browser = await chromium.launch({
    headless: false,
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-audio-capture=${WAV_PATH}`,
    ],
  });

  const context = await browser.newContext();
  const page = await context.newPage();

  page.on('console', msg => console.log(`  [browser ${msg.type()}] ${msg.text()}`));
  page.on('pageerror', err => console.log(`  [browser ERROR] ${err.message}`));

  try {
    // Bypass auth
    console.log('--- AUTH BYPASS ---');
    // Navigate to app first to set origin
    await page.goto(BASE_URL);
    await page.evaluate((token) => {
      localStorage.setItem('caroline_token', token);
    }, JWT_TOKEN);
    // Go to / so the app bootstraps with the token
    await page.goto(BASE_URL + '/');
    await page.waitForTimeout(3000);

    // Verify polyfill is active
    const hasMC = await page.evaluate(() => {
      return typeof document.modelContext !== 'undefined'
        && typeof document.modelContext?.getTools === 'function';
    });
    console.log(`WebMCP polyfill active: ${hasMC}`);

    const url = page.url();
    console.log(`Current URL: ${url}`);

    // If still on login, auth didn't work
    if (url.includes('/login')) {
      console.log('ERROR: Still on login page — auth bypass failed');
      await browser.close();
      process.exit(1);
    }

    // List available tools
    const toolNames = await page.evaluate(() => {
      const mc = document.modelContext;
      return mc ? mc.getTools().map(t => t.name) : [];
    });
    console.log(`Dashboard tools: ${toolNames.join(', ')}`);

    // STEP 1: Create lobby
    console.log('\n--- STEP 1: Create Lobby ---');
    let lobbyResult;
    try {
      lobbyResult = await callTool(page, 'create_lobby', { name: 'Golden Path Test' });
      console.log(`Result: ${JSON.stringify(lobbyResult)}`);
    } catch (e) {
      console.log(`create_lobby failed: ${e.message}`);
    }

    // Wait for lobby load (auto-starts transcription)
    console.log('Waiting for lobby to load...');
    await page.waitForTimeout(5000);

    // STEP 2: Play test audio
    console.log('\n--- STEP 2: Play Test Audio ---');
    const audioResult = await callTool(page, 'play_test_audio', { url: '/test-assets/golden-path.wav' });
    console.log(`Result: ${JSON.stringify(audioResult)}`);

    // STEP 3: Wait for transcription
    console.log('\n--- STEP 3: Poll get_transcript ---');
    let transcriptResult;
    try {
      transcriptResult = await pollTool(page, 'get_transcript', { limit: 20 }, 60000, 3000, { entries: [] });
      console.log(`Transcription entries: ${transcriptResult?.entries?.length || 0}`);
      console.log(`Entry texts: ${transcriptResult?.entries?.map(e => e.text).join(' | ')}`);
    } catch (e) {
      console.log(`Transcription poll failed: ${e.message}`);
    }

    // STEP 4: Wait for canvas shape
    console.log('\n--- STEP 4: Poll get_canvas_shapes ---');
    let canvasResult;
    try {
      canvasResult = await pollTool(page, 'get_canvas_shapes', {}, 180000, 5000, null);
      console.log(`Canvas shapes: ${canvasResult?.shapes?.length || 0}`);
      if (canvasResult?.shapes) {
        canvasResult.shapes.forEach(s => {
          console.log(`  Shape: id=${s.id} type=${s.type} text="${s.props?.text || ''}"`);
        });
      }
      console.log('\n✓ GOLDEN PATH PASSED');
    } catch (e) {
      console.log(`\n✗ Canvas poll failed: ${e.message}`);
      console.log('GOLDEN PATH FAILED');
    }

  } catch (e) {
    console.error(`FATAL: ${e.message}`);
  } finally {
    await browser.close();
    console.log('\n--- DONE ---');
  }
})();
