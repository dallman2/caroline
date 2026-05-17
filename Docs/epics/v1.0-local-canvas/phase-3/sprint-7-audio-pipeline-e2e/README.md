# Sprint 3.7: Audio Pipeline E2E Integration Test

## Objective
Implement a structured end-to-end (E2E) test that validates the core audio pipeline by injecting a pre-recorded audio file and verifying successful transcription.

## Rationale & Context
The audio pipeline involves multiple components: frontend capture, WebRTC/Socket transport, and the `audio-worker` for transcription. Manually testing this with a microphone is slow and non-deterministic. A automated test using a fixed audio file will allow for rapid iteration and regression testing of the entire pipeline.

## Scope
- **In-Scope**:
  - Creating a test utility to stream audio data from a file into the `TranscriptionService`.
  - Simulating the frontend audio processing layer.
  - Verifying the end-to-end flow from file input to transcription event receipt.
  - Integration with Vitest in the `apps/web` or a dedicated testing package.
- **Out-of-Scope**:
  - Testing real microphone hardware.
  - Testing full UI rendering (focus is on the service/pipeline layer).
  - Production-grade audio transcoding (using a compatible format for the test).

## Tech Stack
- Vitest
- `@caroline/shared` for logging and types.
- Node.js `fs` and `stream` for file handling (in the test environment).

## Execution Plan (Tasks)
- [x] **Research & Setup**
  - [x] Identify optimal audio format for injection (PCM S16LE 16kHz).
  - [x] Prepare a small sample audio file (`test-audio.wav`).
- [x] **Test Utility Implementation**
  - [x] Create `AudioFileSource` simulation logic in `audio-pipeline.e2e.test.ts`.
  - [x] Implement `audio-pipeline.e2e.test.ts`.
- [x] **Integration**
  - [x] Connect simulated flow to `TranscriptionService`.
  - [x] Mock/Configure signaling and SSE for the test environment.
- [x] **Verification**
  - [x] Run test and assert that transcription matches expected.

## Verification & Acceptance Criteria
- [x] A Vitest command can run the E2E test.
- [x] The test successfully simulates reading an audio file and receiving a transcription event.
- [x] Success is defined as receiving a `transcription` event with non-empty text.

## Future: Running against Deployed Environments
The current Vitest-based test is a **simulated E2E** (running in JSDOM with mocked network transports). To run against a live **deployed** environment:
1. **Playwright Integration**: Use Playwright with the following flags to inject the `test-audio.wav` directly into the browser's mic stream:
   ```bash
   --use-fake-ui-for-media-stream
   --use-fake-device-for-media-stream
   --use-file-for-fake-audio-capture=test-audio.wav
   ```
2. **Environment Variable Overrides**: Point the API client to the production/staging domain instead of relative paths.
