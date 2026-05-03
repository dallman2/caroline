# Sprint 3: Local Sensor Extraction (The Edge)

## Objective
Implement local AI extraction on the user's hardware to preserve bandwidth and privacy. This sprint focuses on the "Edge" part of the Edge-Cloud symbiosis, ensuring that heavy ML processing (transcription, vision) happens locally before sending lightweight metadata to the backend.

## Detailed Work Items

### 0. Auto-Lobby Foundation (UX Bridge)
Streamline the first-time user experience by bypassing the empty state.
- [x] **First-Run Detection:** Implement logic in the `LoginView` or `useAuth` hook to check for existing lobbies upon successful authentication.
- [x] **Auto-Provisioning:** If zero lobbies exist, automatically trigger a `createLobby` request and redirect the user to the new `/lobby/:id`.
- [x] **Smoke Test:** Log in with a fresh user account and verify immediate redirection to a functional whiteboard.

### 1. Continuous Dictation Engine (WASM + WebGPU)
Establish the primary transcription pipeline using Transformers.js v3.
- [x] **Whisper Integration:** Load `openai/whisper-small` in a Web Worker using WebGPU (`fp16` precision).
- [x] **Audio Pipeline:** Implement a 16kHz `AudioContext` with an `AudioWorklet` for real-time sample buffering.
- [x] **Vite/WASM Optimization:** Ensure WASM files and worker scripts are correctly bundled and served.
- [x] **Smoke Test:** Verify the worker initializes and the `AudioWorklet` emits data packets.

### 2. Tier 2 Fallback (Web Speech API)
Ensure graceful degradation for hardware without WebGPU support.
- [x] **Capability Detection:** Implement a robust check for `navigator.gpu`.
- [x] **Speech API Bridge:** Implement a standard `webkitSpeechRecognition` wrapper that emits the same `TranscriptionEvent` schema as the Whisper engine.
- [x] **Auto-Switching:** Automatically fallback if the Whisper model fails to load or WebGPU is unavailable.
- [x] **Smoke Test:** Force fallback mode and verify interim/final transcripts are emitted to the UI.

### 3. Diarization Heuristics
Handle different acoustic environments.
- [x] **Shared-Mic Mode:** Add a UI toggle to switch between `Transcript-per-mic` (tagged with `userId`) and `Shared-Mic` (tagged as `room:unknown`).
- [x] **Smoke Test:** Verify metadata tags change correctly when toggling modes.

## Sprint Extensions (Alternative Pipelines)
- [Sprint 3.3: Whisper Integration (Retrograde)](./Sprints_3.3_3.4.md)
- [Sprint 3.4: Alternative Transcription Pipelines](./Sprints_3.3_3.4.md#sprint-34-alternative-transcription-pipelines)

## Infrastructure & Verification
- **Build & Deployment:** The full stack (Web, Backend, Distiller, Postgres, Redis, and Observability) is successfully containerized and deployed via Docker Compose.
- **Web App:** Accessible at `http://localhost:5050` (default) with Nginx proxying `/api` and `/auth` to the backend.
- **WebGPU Performance:** Verified `transformers.js` initialization with WebGPU backend in the browser.
- **Metadata Flow:** `TranscriptionService` successfully sends final transcripts as telemetry to the backend ingress.
- **Privacy Audit:** Confirmed no raw audio/video data is transmitted; only processed metadata reaches the backend.
