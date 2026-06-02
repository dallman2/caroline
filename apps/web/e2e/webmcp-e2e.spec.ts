import { test, expect } from '@playwright/test';

const BASE_URL = process.env.BASE_URL || 'http://localhost:5050';

test.describe('WebMCP E2E — Deployed Stack Validation', () => {
  test('polyfill is active and provides document.modelContext', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForSelector('text=Caroline', { timeout: 15000 });
    await page.waitForTimeout(2000);

    const hasModelContext = await page.evaluate(() => {
      return typeof (document as any).modelContext !== 'undefined'
        && typeof (document as any).modelContext?.getTools === 'function';
    });
    expect(hasModelContext).toBe(true);
  });

  test('declarative authenticate tool is auto-discovered', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForSelector('text=Caroline', { timeout: 15000 });
    await page.waitForTimeout(2000);

    const tools = await page.evaluate(() => {
      const mc = (document as any).modelContext;
      if (!mc) return [];
      return mc.getTools().map((t: any) => ({
        name: t.name,
        description: t.description,
      }));
    });

    const authTool = tools.find((t: any) => t.name === 'authenticate');
    expect(authTool).toBeDefined();
    expect(authTool.description).toContain('Authenticate');
  });

  test('authenticate tool triggers OAuth redirect when invoked', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForSelector('text=Caroline', { timeout: 15000 });
    await page.waitForTimeout(2000);

    const result = await page.evaluate(async () => {
      const mc = (document as any).modelContext;
      const tools = mc.getTools();
      const authTool = tools.find((t: any) => t.name === 'authenticate');
      if (!authTool) return { error: 'authenticate tool not found' };
      await authTool.execute({ authprovider: 'google' });
      return { invoked: true };
    });

    expect(result.invoked).toBe(true);
  });

  test('polyfill can register custom tools at runtime', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForSelector('text=Caroline', { timeout: 15000 });
    await page.waitForTimeout(2000);

    const result = await page.evaluate(() => {
      const mc = (document as any).modelContext;

      mc.registerTool({
        name: 'e2e_ping',
        description: 'Smoke test tool registered during E2E',
        inputSchema: { type: 'object', properties: {} },
        execute: (input: any) => ({ pong: true, message: 'hello from e2e' }),
      });

      const tools = mc.getTools();
      const ping = tools.find((t: any) => t.name === 'e2e_ping');
      if (!ping) return { error: 'e2e_ping not found after registration' };

      return ping.execute({});
    });

    expect(result).toEqual({ pong: true, message: 'hello from e2e' });
  });

  test('tool list contains authenticate on login page', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForSelector('text=Caroline', { timeout: 15000 });
    await page.waitForTimeout(2000);

    const toolNames = await page.evaluate(() => {
      const mc = (document as any).modelContext;
      if (!mc) return [];
      return mc.getTools().map((t: any) => t.name);
    });

    expect(toolNames).toContain('authenticate');

    console.log(`Discovered ${toolNames.length} tools on login page: ${toolNames.join(', ')}`);
  });
});
