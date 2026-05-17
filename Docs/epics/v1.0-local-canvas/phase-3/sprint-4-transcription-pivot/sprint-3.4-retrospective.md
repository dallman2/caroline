# Sprint 3.4 Retrospective: Real-Time Transcription Pivot

## Status: Core Pipeline Implemented

This sprint successfully pivoted the transcription strategy from on-device Whisper (WebGPU) to a robust, cloud-powered pipeline using AssemblyAI and WebRTC. We achieved a state where audio is streamed to the backend, processed, transcribed, and broadcast back to the frontend without the use of WebSockets.

## Completed Work

### 1. WebRTC Infrastructure (Backend)
- **SFU Implementation**: Integrated `mediasoup` to manage multi-user audio streams.
- **HTTP Signaling**: Implemented a state-less signaling protocol via `/api/v1/webrtc` routes (POST/GET), avoiding the need for a persistent signaling WebSocket.
- **Service Layer**: Created `WebRtcService` to manage workers, routers, and transports.

### 2. Audio Processing Pipeline (Backend)
- **TranscriptionManager**: Orchestrates the bridge between WebRTC producers and the transcription provider.
- **Chunking & Silence Detection**: Implemented `AudioChunker` for 4-second segmenting with RMS-based silence gating (threshold-driven).
- **Encoding**: Integrated `fluent-ffmpeg` to transcode raw PCM/Opus streams into **FLAC** for bandwidth-efficient cloud ingestion.

### 3. Transcription & Broadcasting (Backend)
- **AssemblyAI Integration**: Implemented `AssemblyAIProvider` using the Batch API.
- **SSE Broadcasting**: Created `SseService` to provide real-time utterance delivery to frontend clients via `/api/v1/transcript/lobby/:id/stream`.

### 4. Frontend Refactor (Web)
- **MediaStream Migration**: Refactored `TranscriptionService` to use `mediasoup-client`.
- **Signaling Logic**: Implemented the client-side handshake for HTTP-based WebRTC negotiation.
- **SSE Listener**: Replaced local worker processing with a remote SSE event listener, maintaining compatibility with the existing `useTranscription` hook.

## Remaining Work (Closing the Loop)

To close this sprint "in good faith" and ensure production readiness, the following tasks remain:

### 1. End-to-End Integration Testing
- **Smoke Test**: Verify the full loop: `Mic -> WebRTC -> Backend -> AssemblyAI -> SSE -> UI Chat Log`.
- **Latency Measurement**: Confirm that the "Batch API" delay stays within the acceptable 3-5 second window.

### 2. UI/UX Refinement
- **Speaking Indicators**: The current UI relies on local volume detection. We need to sync the "X is speaking" state with the backend's silence detection for a consistent "room view."
- **Error Handling**: Surface "Transcription Degraded" states to the UI if the AssemblyAI API fails or rate limits are hit.

### 3. Resilience & Optimization
- **Cleanup Logic**: Ensure Mediasoup transports and `ffmpeg` processes are rigorously cleaned up on user disconnect/lobby close.
- **Configuration**: Expose silence thresholds and chunk durations as environment variables for easier tuning.

### 4. Documentation
- **API Spec**: Update `Docs/mcpSpec.md` or similar to reflect the new WebRTC signaling and SSE endpoints.
- **Setup Guide**: Ensure the `ASSEMBLYAI_API_KEY` requirement is clear in the project `README.md`.

## Conclusion
The fundamental architecture is now aligned with the "Edge-Cloud Symbiosis" mandate. By offloading transcription to the cloud while maintaining a WebRTC "Source of Truth" for audio, we have created a scalable, low-latency foundation for the Distiller to follow.
