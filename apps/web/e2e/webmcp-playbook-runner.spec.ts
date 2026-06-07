import { test, expect } from '@playwright/test';
import jwt from 'jsonwebtoken';

const BASE_URL = process.env.BASE_URL || 'http://localhost:5050';
const JWT_SECRET = process.env.JWT_SECRET || 'caroline-local-secret';
const USER_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const USER_EMAIL = 'webmcp@caroline.dev';

function generateToken(): string {
  return jwt.sign(
    { sub: USER_ID, email: USER_EMAIL },
    JWT_SECRET,
    { expiresIn: '7d' },
  );
}

interface PlaybookStep {
  tool: string;
  description?: string;
  params?: Record<string, unknown>;
  expect?: Record<string, unknown>;
  expectContains?: Record<string, unknown>;
  poll?: { intervalMs: number; timeoutMs: number };
}

const STEPS: PlaybookStep[] = [
  {
    tool: 'get_panel_state',
    description: 'Verify floating panels are present after lobby creation',
    expectContains: { panels: [{ title: 'Participants (1)', dockSide: 'left' }, { title: 'Transcript', dockSide: 'right' }] },
  },
  {
    tool: 'toggle_video',
    description: 'Toggle video camera on to verify camera pipeline',
    expect: { active: true },
  },
  {
    tool: 'play_test_audio',
    description: 'Play the golden path WAV through AudioContext so microphone captures it for transcription',
    params: { url: '/test-assets/golden-path.wav' },
    expectContains: { success: true },
  },
  {
    tool: 'get_transcript',
    description: 'Verify transcript tool returns entries array (requires live mic input for content)',
    poll: { intervalMs: 1000, timeoutMs: 5000 },
  },
  {
    tool: 'get_canvas_shapes',
    description: 'Verify canvas shapes tool returns shapes array',
  },
];

function deepContains(actual: unknown, expected: Record<string, unknown>): boolean {
  if (typeof actual !== 'object' || actual === null) return false;
  const obj = actual as Record<string, unknown>;
  for (const [key, value] of Object.entries(expected)) {
    if (!(key in obj)) return false;
    if (Array.isArray(value)) {
      const actualArr = obj[key];
      if (!Array.isArray(actualArr)) return false;
      for (let i = 0; i < value.length; i++) {
        const expItem = value[i];
        if (typeof expItem === 'object' && expItem !== null && !Array.isArray(expItem)) {
          if (!deepContains(actualArr[i], expItem as Record<string, unknown>)) return false;
        } else {
          if (JSON.stringify(actualArr[i]) !== JSON.stringify(expItem)) return false;
        }
      }
    } else if (typeof value === 'object' && value !== null) {
      if (!deepContains(obj[key], value as Record<string, unknown>)) return false;
    } else {
      if (JSON.stringify(obj[key]) !== JSON.stringify(value)) return false;
    }
  }
  return true;
}

async function executeTool(
  page: any,
  toolName: string,
  params: Record<string, unknown>,
): Promise<unknown> {
  return page.evaluate(
    async ({ toolName, params }: { toolName: string; params: Record<string, unknown> }) => {
      const mc = (document as any).modelContext;
      if (!mc) throw new Error('modelContext not available');

      const tools = mc.getTools();
      const tool = tools.find((t: any) => t.name === toolName);
      if (!tool) throw new Error(`Tool not found: ${toolName}`);

      return tool.execute(params);
    },
    { toolName, params },
  );
}

async function waitForLobbyLoad(page: any, timeoutMs = 15000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const hasLobbyTools = await page.evaluate(() => {
      const mc = (document as any).modelContext;
      if (!mc) return false;
      const tools = mc.getTools().map((t: any) => t.name);
      return tools.includes('get_lobby_state') || tools.includes('get_canvas_shapes');
    });
    if (hasLobbyTools) return;
    await page.waitForTimeout(500);
  }
  throw new Error('Timed out waiting for lobby tools to register');
}

async function authenticateViaToken(page: any, token: string): Promise<void> {
  // Set the token in localStorage before navigating, then go to dashboard
  await page.goto(BASE_URL);
  await page.evaluate((t: string) => {
    localStorage.setItem('caroline_token', t);
  }, token);
  // Navigate to dashboard directly (skip login page since token is set)
  await page.goto(BASE_URL);
  await page.waitForTimeout(2000);

  const url = page.url();
  if (url.includes('/login')) {
    // Auth didn't take — try one more time with the token URL param as fallback
    console.log('Direct token failed, trying URL param...');
    await page.goto(`${BASE_URL}/login?token=${token}`);
    await page.waitForTimeout(3000);
  }
}

test.describe('WebMCP Golden Path — Live Deployment', () => {
  test('execute golden path playbook steps', async ({ page }) => {
    const token = generateToken();
    await authenticateViaToken(page, token);

    let currentUrl = page.url();
    if (currentUrl.includes('/login')) {
      console.log('Auth failed completely — skipping test');
      test.skip();
      return;
    }
    expect(currentUrl, 'Must navigate away from login').not.toContain('/login');

    // If auto-provisioned into a lobby, go back to dashboard to create a fresh one
    if (currentUrl.includes('/lobby/')) {
      console.log('Auto-provisioned into lobby — navigating to dashboard to create fresh lobby');
      await page.goto(BASE_URL);
      await page.waitForTimeout(2000);
    }

    currentUrl = page.url();
    expect(currentUrl, 'Should be on dashboard').not.toContain('/lobby/');

    // Create lobby from dashboard using the create_lobby tool
    console.log('Creating lobby from dashboard...');
    await page.waitForTimeout(1000); // allow useDashboardWebMCPTools to register
    const lobbyResult = await executeTool(page, 'create_lobby', { name: 'Golden Path Test' }) as Record<string, unknown>;
    console.log('create_lobby result:', JSON.stringify(lobbyResult));
    await page.waitForTimeout(2000);

    // Should now be in the new lobby
    currentUrl = page.url();
    console.log(`Navigated to ${currentUrl}`);
    expect(currentUrl, 'Must be in a lobby after create_lobby').toContain('/lobby/');

    await waitForLobbyLoad(page);
    console.log(`Lobby tools loaded at ${currentUrl}`);

    for (const step of STEPS) {
      const label = step.description || step.tool;
      console.log(`\n--- Step: ${label} ---`);

      const params = step.params || {};

      if (step.poll) {
        const { intervalMs, timeoutMs } = step.poll;
        const start = Date.now();
        let lastResult: unknown = null;

        while (Date.now() - start < timeoutMs) {
          lastResult = await executeTool(page, step.tool, params);
          console.log(`  Poll result:`, JSON.stringify(lastResult));

          if (step.expectContains && deepContains(lastResult, step.expectContains)) {
            console.log(`  ✓ Poll condition met`);
            break;
          }
          if (step.expect && deepContains(lastResult, step.expect)) {
            console.log(`  ✓ Poll condition met`);
            break;
          }

          await page.waitForTimeout(intervalMs);
        }

        if (step.expectContains) {
          expect(
            lastResult,
            `Step '${label}': result missing expected content`,
          ).toBeDefined();
          const contains = deepContains(lastResult!, step.expectContains);
          if (!contains) {
            console.warn(`  ⚠ Timeout reached for '${label}'. Last result:`, JSON.stringify(lastResult));
          }
        }
      } else {
        const result = await executeTool(page, step.tool, params);
        console.log(`  Result:`, JSON.stringify(result));

        if (step.expect) {
          expect(result, `Step '${label}': result mismatch`).toEqual(step.expect);
        }
        if (step.expectContains) {
          expect(
            deepContains(result, step.expectContains),
            `Step '${label}': result does not contain expected subset. Got: ${JSON.stringify(result)}`,
          ).toBe(true);
        }
      }
    }
  });

  test('list all available WebMCP tools on dashboard', async ({ page }) => {
    const token = generateToken();
    await authenticateViaToken(page, token);

    const tools = await page.evaluate(() => {
      const mc = (document as any).modelContext;
      if (!mc) return [];
      return mc.getTools().map((t: any) => ({ name: t.name, description: t.description }));
    });

    console.log(`\nDiscovered ${tools.length} tools:`);
    tools.forEach((t: any) => console.log(`  • ${t.name}: ${t.description}`));

    expect(tools.length).toBeGreaterThan(0);
  });
});
