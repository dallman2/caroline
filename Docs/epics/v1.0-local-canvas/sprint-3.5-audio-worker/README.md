# Sprint 3.5: Decoupled Audio Worker & Client VAD

## Objective
To resolve the CPU bottlenecks and latency issues of the current audio pipeline, we are moving silence detection (VAD) to the client and decoupling the audio decoding/transcription logic into a dedicated, scalable Node.js worker service. This ensures the main Express API remains responsive under load while maintaining a unified TypeScript ecosystem.

## Rationale
The previous architecture spawned an `ffmpeg` child process for every 4-second audio chunk, which saturated the host OS and blocked the main Node.js event loop. By moving silence gating to the frontend, we drastically reduce incoming data volume. By moving the decoding pipeline to a dedicated worker, we isolate the remaining CPU-bound work from the core API.

Detailed routing diagrams can be found in [Audio Topology](./audio-topology.md).

## Scope
- **Client-Side:** Implement Voice Activity Detection (VAD) before the WebRTC/WebSocket transport to drop silent frames early.
- **Infrastructure:** Create a new `apps/audio-worker` package in the monorepo.
- **Backend:** Migrate the Mediasoup/WebRTC ingestion and AssemblyAI streaming logic to the new worker. The main backend will only handle signaling and room state.

## Tasks

### 1. Client-Side VAD (Voice Activity Detection)
- [x] **VAD Implementation:** Integrate a robust VAD mechanism into the frontend `useTranscription` hook. (Implemented in `TranscriptionService.ts`).
- [x] **Speech Gating:** Modify the local audio pipeline so that the Mediasoup `Producer` only sends RTP packets when speech is actively detected.

### 2. Audio Worker Infrastructure (`apps/audio-worker`)
- [x] **Package Setup:** Scaffold a new Node.js application `apps/audio-worker` utilizing the standard shared configurations.
- [x] **Dockerization:** Create a `Dockerfile` for the new worker and add it to `docker-compose.yml` and `docker-compose.dev.yml` as `caroline-audio-worker`.

### 3. Pipeline Migration & Refactor
- [x] **Ingress Migration:** Move the `TranscriptionManager` and related Mediasoup routing logic from the main backend into the `audio-worker`.
- [x] **In-Memory Decoding:** Replace the `ffmpeg` child processes with an in-memory native Node.js Opus decoder.
- [x] **Real-Time Streaming:** Refactor the `AssemblyAIProvider` to use the AssemblyAI Real-Time WebSocket API.

### 4. Integration & Routing
- [x] **Signaling Handshake:** Ensure the main backend still handles initial authentication and WebRTC signaling, but routes the actual media transport establishment to the `audio-worker`.
- [x] **Egress (SSE):** Ensure the transcribed text emitted by the `audio-worker` is correctly piped back to the main backend's Redis Stream or directly broadcast to the SSE service for client delivery.

## Verification & Acceptance Criteria
- [x] **Decoupled Architecture:** The main backend (`apps/backend`) no longer spawns `ffmpeg` processes or decodes audio.
- [x] **Client Gating:** Network inspection shows that audio packets are only sent from the browser when the user is actively speaking.
- [x] **Latency Benchmark:** The end-to-end latency (from speech ending to the transcript appearing via SSE) is reduced to < 1.5 seconds, thanks to the Real-Time API integration.
- [x] **Observability (Tempo/Mimir):**
    - [x] **Tracing:** `initTracer` is called, enabling distributed tracing via Tempo.
    - [x] **Metrics:** `/metrics` endpoint is exposed with counters for RTP packets and histograms for decoding latency.
    - [x] **Dashboard:** Dedicated "Audio Worker Overview" dashboard added to the observability stack.
- [x] **Smoke Test:** The full pipeline (`Mic -> Client VAD -> Audio Worker -> AssemblyAI -> Backend -> SSE -> UI`) functions without errors in the local Docker environment.
