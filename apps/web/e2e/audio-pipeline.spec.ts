import { test, expect } from '@playwright/test';
import jwt from 'jsonwebtoken';

/**
 * Audio Pipeline Live E2E Test
 *
 * This test uses Chromium's fake media stream flags to inject a WAV file
 * into the browser's microphone input. It verifies the entire stack:
 * Frontend -> Backend -> Audio Worker -> AssemblyAI -> Redis -> SSE -> Frontend.
 *
 * Transcription starts automatically when the MediaService connects —
 * no manual start button needed (post Phase 9 UI overhaul).
 */
test('audio pipeline transcription flow', async ({ page }) => {
  const JWT_SECRET = process.env.JWT_SECRET || 'caroline-local-secret';
  const USER_ID = 'test-user-id';

  // Generate a fresh JWT at runtime — never hardcode tokens
  const validToken = jwt.sign(
    { sub: USER_ID, email: 'e2e@example.com' },
    JWT_SECRET,
    { expiresIn: '7d' },
  );

  // Log browser console and errors
  page.on('console', msg => {
    console.log(`BROWSER [${msg.type()}]: ${msg.text()}`);
  });
  page.on('pageerror', err => {
    console.log(`BROWSER [ERROR]: ${err.message}`);
  });

  // Log API requests for debugging
  page.on('request', request => {
    if (request.url().includes('/api/') || request.url().includes('/auth/')) {
      console.log(`>> REQ: ${request.method()} ${request.url()}`);
    }
  });
  page.on('response', response => {
    if (response.url().includes('/api/') || response.url().includes('/auth/')) {
      console.log(`<< RES: ${response.status()} ${response.url()}`);
    }
  });

  // Mock auth and lobby list so the frontend bootstraps without hitting real endpoints
  await page.route('**/auth/me', async route => {
    console.log('MOCKING /auth/me');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ id: USER_ID, email: 'e2e@example.com', name: 'E2E Tester' }),
    });
  });
  await page.route('**/api/v1/lobby', async route => {
    if (route.request().method() === 'GET') {
      console.log('MOCKING GET /api/v1/lobby');
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ id: '550e8400-e29b-41d4-a716-446655440000', name: 'E2E Test Lobby' }]),
      });
    } else {
      await route.continue();
    }
  });

  // Authenticate via JWT token injection
  await page.goto('/');
  await page.evaluate((token) => {
    localStorage.setItem('caroline_token', token);
    localStorage.setItem('caroline_theme', 'dark-whiteboard');
  }, validToken);

  // Navigate to a lobby
  const lobbyId = '550e8400-e29b-41d4-a716-446655440000';
  await page.goto(`/lobby/${lobbyId}`);

  // Wait for the lobby to load past the loading screen
  await expect(page.locator('text=LOADING WHITEBOARD...')).not.toBeVisible({ timeout: 20000 });

  // Wait for the transcript panel title to appear (post-overhaul: FloatingPanel)
  await expect(page.getByText('Transcript')).toBeVisible({ timeout: 15000 });

  // Transcription auto-starts when MediaService connects. Wait for
  // the recording state to be active (no more "Starting..." indicators).
  console.log('Waiting for transcription to auto-start...');
  await expect(page.locator('button[title="Mute"]')).toBeEnabled({ timeout: 20000 });

  // Wait for transcription text to appear.
  // The test-audio.wav says "Hello, test, test extraction, hello."
  // It is injected via Chrome's --use-file-for-fake-audio-capture flag.
  console.log('Waiting for transcription text to appear...');
  await expect(page.locator('div.text-\\[13px\\]').first()).toBeVisible({ timeout: 45000 });

  // Verify the transcribed text contains expected phrases
  const transcriptText = await page.locator('div.text-\\[13px\\]').first().innerText();
  console.log('Received transcript:', transcriptText);

  expect(transcriptText.toLowerCase()).toContain('hello');
  expect(transcriptText.toLowerCase()).toContain('test');
});
