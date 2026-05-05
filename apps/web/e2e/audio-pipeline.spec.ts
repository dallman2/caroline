import { test, expect } from '@playwright/test';

/**
 * Audio Pipeline Live E2E Test
 * 
 * This test uses Chromium's fake media stream flags to inject a WAV file
 * into the browser's microphone input. It verifies the entire stack:
 * Frontend -> Backend -> Audio Worker -> AssemblyAI -> Redis -> SSE -> Frontend.
 */
test('audio pipeline transcription flow', async ({ page }) => {
  // Log console messages from the browser
  page.on('console', msg => {
    console.log(`BROWSER [${msg.type()}]: ${msg.text()}`);
  });

  // Log page errors
  page.on('pageerror', err => {
    console.log(`BROWSER [ERROR]: ${err.message}`);
  });

  // Log requests for debugging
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

  // 1. Mock Backend API responses
  await page.route('**/auth/me', async route => {
    console.log('MOCKING /auth/me');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'test-user-id',
        email: 'e2e@example.com',
        name: 'E2E Tester'
      })
    });
  });

  // DO NOT mock /api/v1/lobby/ because it might break real signaling
  // But maybe we need to mock the initial GET /api/v1/lobby if it's called
  await page.route('**/api/v1/lobby', async route => {
    if (route.request().method() === 'GET') {
      console.log('MOCKING GET /api/v1/lobby');
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{
          id: '550e8400-e29b-41d4-a716-446655440000',
          name: 'E2E Test Lobby'
        }])
      });
    } else {
      await route.continue();
    }
  });

  // Use a token generated with JWT_SECRET="caroline-local-secret"
  const validToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ0ZXN0LXVzZXItaWQiLCJlbWFpbCI6ImUyZUBleGFtcGxlLmNvbSIsImlhdCI6MTc3NzkyNDQxMywiZXhwIjoxNzc4NTI5MjEzfQ.kmLJybKBYGwQ1D1nK_LJVL9xOmpVByCQmIvvri1_ERc';

  // 2. Setup: Bypass real authentication for the test
  await page.goto('/');
  await page.evaluate((token) => {
    localStorage.setItem('caroline_token', token);
    localStorage.setItem('caroline_theme', 'dark-whiteboard');
  }, validToken);

  // 3. Navigate to a lobby
  const lobbyId = '550e8400-e29b-41d4-a716-446655440000';
  await page.goto(`/lobby/${lobbyId}`);

  // 4. Wait for the Lobby to load (past the loading screen)
  await expect(page.locator('text=INITIALIZING_WHITEBOARD_ASSETS...')).not.toBeVisible({ timeout: 20000 });
  
  // Verify sidebar is visible
  await expect(page.locator('aside >> h3:has-text("RECORDS")')).toBeVisible({ timeout: 15000 });

  // 4. Start Transcription
  const startBtn = page.locator('button:has-text("START_TRANSCRIPTION")');
  await expect(startBtn).toBeEnabled();
  await startBtn.click();

  // 5. Verify it transitions to Recording state
  await expect(page.locator('button:has-text("STOP_TRANSCRIPTION")')).toBeVisible({ timeout: 10000 });

  // 6. Wait for Transcription result
  // The 'test-audio.wav' says "Hello, test, test extraction, hello."
  // We'll wait for any text to appear in the records container
  
  console.log('Waiting for transcription to appear...');
  // Increase timeout as real transcription + AssemblyAI + network can take time
  await expect(page.locator('div[class*="text"]')).toBeVisible({ timeout: 45000 });

  // 7. Verify the text content matches our expectation
  const transcriptText = await page.locator('div[class*="text"]').first().innerText();
  console.log('Received transcript:', transcriptText);
  
  expect(transcriptText.toLowerCase()).toContain('hello');
  expect(transcriptText.toLowerCase()).toContain('test');
});
