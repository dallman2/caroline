# Sprint 3.8: Live Audio E2E with Playwright

## Objective
Transition the audio pipeline E2E tests to Playwright to enable verification against live, deployed environments by injecting audio files into the browser's microphone stream.

## Rationale & Context
While Vitest (Sprint 3.7) provides fast feedback on business logic, it mocks the WebRTC (Mediasoup) and SSE layers. Playwright allows us to test the *actual* network transport and backend integration by driving a real browser. Using Chromium's fake media stream flags, we can inject our `test-audio.wav` and verify that the full stack (Frontend -> Backend -> Audio Worker -> AssemblyAI -> Redis -> SSE -> Frontend) is functional.

## Scope
- **In-Scope**:
  - Setting up Playwright in `apps/web`.
  - Configuring a Playwright project specifically for audio injection.
  - Implementing a "Smoke Test" that logs in, joins a lobby, and waits for a transcription from the injected file.
  - Supporting both local (localhost:4050) and remote (deployed) target URLs via environment variables.
- **Out-of-Scope**:
  - Comprehensive UI regression testing (focus is on the audio pipeline).
  - Multi-user diarization testing (focus is on single-stream reliability).

## Tech Stack
- Playwright
- Chromium (with media injection flags)
- `test-audio.wav` (prepared in Sprint 3.7)

## Execution Plan (Tasks)
- [ ] **Infrastructure Setup**
  - [ ] Install Playwright dependencies in `apps/web`.
  - [ ] Create `playwright.config.ts` with audio injection flags.
- [ ] **Test Implementation**
  - [ ] Create `audio-pipeline.spec.ts`.
  - [ ] Implement login and lobby-join helpers for Playwright.
  - [ ] Implement transcription assertion (polling for UI updates).
- [ ] **CI/Environment Integration**
  - [ ] Add `test:e2e` script to `package.json`.
  - [ ] Configure `BASE_URL` support for testing against deployed instances.

## Verification & Acceptance Criteria
- Running `npx playwright test` with a live environment (local or remote) results in a passing test.
- The test successfully receives a transcription event and displays it in the UI.
- The test demonstrates the full lifecycle: WebRTC production -> SSE consumption.

## Playwright Flags for Injection
```typescript
use: {
  launchOptions: {
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--use-file-for-fake-audio-capture=src/services/transcription/test-assets/test-audio.wav',
    ]
  }
}
```
