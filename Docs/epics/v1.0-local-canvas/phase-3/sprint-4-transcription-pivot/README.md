# Sprint 3.4: Real-Time Meeting Transcription Pipeline

## Objective

Implement a low-latency, cost-efficient transcription pipeline for the meeting → whiteboard tool. Per-participant audio is captured and pre-processed on the client, streamed to the backend as part of the existing meeting transport, segmented into utterance-aligned chunks, transcribed via AssemblyAI's batch API over plain HTTP, and surfaced to (a) a shared utterance queue consumed by the LLM relevance filter, and (b) the frontend chat log via SSE.

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│ CLIENT (per participant)                                            │
│                                                                     │
│  Mic → getUserMedia(NS+EC+AGC) → Silero-VAD → speech-gated stream  │
│                                                  │                  │
└──────────────────────────────────────────────────┼──────────────────┘
                                                   │
                                                   ▼
┌─────────────────────────────────────────────────────────────────────┐
│ BACKEND                                                             │
│                                                                     │
│  Meeting transport (existing) ─▶ per-participant audio buffers     │
│                                          │                          │
│                                          ▼                          │
│  Chunk assembler (3-5s, VAD-aligned, end-padded)                    │
│                                          │                          │
│                                          ▼                          │
│  Concurrency-bounded HTTP pool ──▶ AssemblyAI batch API             │
│                                          │                          │
│                                          ▼                          │
│  Result demultiplexer (correlation-ID → participant_id)             │
│                                          │                          │
│              ┌───────────────────────────┴──────────────────┐       │
│              ▼                                              ▼       │
│  Shared utterance queue                            SSE broadcaster  │
│              │                                              │       │
│              ▼                                              ▼       │
│  LLM relevance filter (cadence-triggered)         Frontend chat log │
│              │                                                      │
│              ▼                                                      │
│  Whiteboard diff producer                                           │
└─────────────────────────────────────────────────────────────────────┘
```

## Design Principles

- **Client-side audio hygiene is non-negotiable.** Other participants and the transcription provider both benefit from clean, speech-gated audio.
- **Statelessness over sessions.** Every transcription request is independent. No persistent connections, no session lifecycle, no rotation logic.
- **Provider-agnostic interface.** All transcription work happens behind a `TranscriptionProvider` interface so AssemblyAI can be swapped for Deepgram, Google, or on-device Moonshine without touching consumers.
- **Per-participant attribution by routing, not by acoustic diarization.** Speaker identity comes from "which participant's stream produced this audio."
- **Fail open, log loudly.** A failed chunk is a missed sentence, not a broken meeting. Retry with bounded effort, surface degraded state to the UI, keep the meeting going.

## Work Items

### 1. Client-Side Audio Pipeline

The goal of this layer is to deliver clean, speech-only audio to the meeting transport. It runs in the browser, per participant.

- Configure `getUserMedia` with `echoCancellation: true`, `noiseSuppression: true`, `autoGainControl: true`. These are the browser's built-in audio constraints and should always be on.
- Integrate Silero-VAD as a Web Worker using onnxruntime-web with the WASM backend. The model is ~2MB; load lazily on meeting join. Run in a Worker to avoid blocking the main thread.
- Implement a speech-gating module that consumes raw audio frames from the mic and emits frames downstream only when VAD confidence exceeds a tunable threshold. Recommended starting values: speech-start threshold 0.5, speech-end threshold 0.35, hangover 200ms (continue emitting briefly after speech ends to avoid clipping trailing phonemes).
- Insert the speech-gated stream into the existing WebRTC meeting transport. Other participants now receive only speech-bearing audio.
- Surface a "speaking" UI indicator driven by the local VAD signal — gives users immediate feedback that their voice is being captured.
- Decision: whether to also run RNNoise WASM beyond the browser's built-in noise suppression. **Default: skip.** Only add if measurement on real meeting audio shows the built-in is insufficient.
- Decision: whether to send a separate "transcription-grade" audio stream alongside the meeting audio (e.g., higher bitrate, less aggressive AGC). **Default: use the same stream.** Only diverge if transcription quality measurably suffers from the meeting-tuned audio processing.

### 2. Backend Audio Reception

Receives per-participant audio from the existing meeting transport and prepares it for chunking.

- Identify the existing per-participant audio stream interface in the meeting transport service. Subscribe one consumer per participant per meeting.
- Normalize incoming audio to 16kHz mono PCM (AssemblyAI accepts other formats but normalization simplifies downstream logic and chunk encoding).
- Maintain a per-participant rolling audio buffer with bounded memory (e.g., max 30s retained at any time — chunks are emitted before this limit is reached under normal operation).
- Define the `ParticipantAudioStream` abstraction: `{participant_id, meeting_id, audio_frames}` with backpressure semantics if the chunker falls behind.

### 3. Chunk Assembler

Converts the continuous per-participant audio buffer into discrete utterance-aligned chunks ready for transcription.

- Since the client already does VAD, the backend receives only speech-bearing audio. The chunker's job is to identify natural break points (brief pauses within speech) and to enforce maximum chunk duration.
- Algorithm: accumulate frames into a chunk; close the chunk when one of the following triggers fires:
  - **Pause detected.** The client's VAD-gated stream goes silent for ~400ms. This indicates an utterance boundary.
  - **Maximum duration reached.** Force-close at 5 seconds even if the speaker is mid-monologue. Prevents runaway chunks.
  - **Minimum duration guard.** Don't close chunks shorter than ~800ms unless they're at a hard pause; brief noise bursts shouldn't generate API calls.
- Pad each emitted chunk with ~100ms of trailing silence to give the transcription model a clean end boundary.
- Encode the chunk to FLAC (lossless, ~50% smaller than PCM, AssemblyAI-supported). MP3 is an acceptable alternative if FLAC encoding overhead is a concern.
- Emit `Chunk` objects: `{chunk_id, participant_id, meeting_id, start_time_ms, end_time_ms, audio_bytes, format}`.

### 4. Transcription Provider Interface

The abstraction layer that isolates AssemblyAI-specific code. Implementing this first makes provider swaps and future A/B testing trivial.

- Define the interface:
  ```
  interface TranscriptionProvider {
    transcribeChunk(chunk: Chunk): Promise<Utterance[]>
  }
  ```
- Define the `Utterance` data model: `{utterance_id, participant_id, meeting_id, text, start_time_ms, end_time_ms, confidence, words?: WordTiming[], chunk_id}`.
- Implement `AssemblyAIProvider` as the first concrete implementation.
- Stub `DeepgramProvider` and `GoogleProvider` interfaces (no implementation yet) to validate the abstraction holds for likely future providers.

### 5. AssemblyAI Integration

The concrete transcription provider.

- Sign up for AssemblyAI, generate API key, register with secrets management (Vault/SSM/equivalent).
- Use AssemblyAI's HTTP batch endpoint (`/v2/transcript`) with `audio_url` set to a pre-signed upload, or use their direct upload endpoint for smaller chunks. Direct upload is simpler for 3-5s chunks; pre-signed S3 is more scalable at high volume.
- Configure request: `speaker_labels: false`, `punctuate: true`, `format_text: true`, `language_code: "en"` (or detected per-meeting). No need for chapters/entities at this layer — relevance filtering happens in the LLM step.
- Embed correlation ID encoding `chunk_id` in the request metadata for result attribution.
- Concurrency control: bounded pool of in-flight HTTP requests per meeting (recommended start: 8 concurrent). Beyond this, queue chunks. AssemblyAI rate limits are generous but not infinite.
- Per-chunk timeout: 5 seconds. If the call hasn't returned by then, log and retry once; on second failure, drop the chunk and emit a `transcription_failed` event for observability.

### 6. Result Handling and Demultiplexing

Maps AssemblyAI's response back to the originating participant and converts to the canonical `Utterance` model.

- Parse AssemblyAI's response: extract text, word-level timings, confidence.
- Translate AssemblyAI's chunk-relative timings into absolute meeting timestamps using the chunk's known `start_time_ms`.
- Attach `participant_id` from the correlation ID.
- Some chunks may produce zero utterances (background noise that slipped past VAD). Drop these silently; don't enqueue empty utterances.
- Some chunks may produce multiple utterances (long speech with internal pauses AssemblyAI segments differently than our chunker). Emit each as a separate `Utterance` with correct timings.
- Push utterances to the shared meeting queue, ordered by `end_time_ms`.

### 7. Shared Utterance Queue

The interface between transcription and the LLM relevance filter. Cross-cutting infrastructure shared with future providers.

- Per-meeting ordered queue keyed by `end_time_ms`.
- Consumer interface: "give me all utterances since timestamp X" and "subscribe to new utterances."
- Persistence model: in-memory for active meetings, periodic snapshots to durable storage for crash recovery and post-meeting analysis. Decision: how long to retain transcripts after meeting ends (compliance question, not technical).
- Backpressure: if the LLM consumer lags significantly behind production rate, log and continue — transcription should not block on LLM processing.

### 8. Frontend Transport (SSE)

Delivers utterances to the browser chat log without browser-side WebSockets.

- Implement `/api/meetings/{meeting_id}/transcript-stream` as a Server-Sent Events endpoint.
- Authentication: meeting membership token in the SSE request, validated on connection.
- Event types:
  - `participant_speaking`: signals VAD-detected speech start/end (driven by client-side VAD relayed through backend, used for "X is speaking..." indicators).
  - `utterance`: a finalized utterance with text, participant, and timing.
  - `meeting_state`: periodic full-state updates for clients that connect mid-meeting.
- Reconnection: clients reconnect with last-received-event-id on drop; backend replays missed events from the queue.
- Frontend chat-log component renders speaking-indicators in real time, replaces them with finalized utterance bubbles when transcription returns (~1-2s after speech end).

### 9. LLM Relevance Filter Integration

Cross-cutting; spec'd here for completeness but largely independent of transcription provider choice.

- LLM trigger cadence: configurable, default every 15s OR every N new utterances, whichever fires first.
- Input to LLM: current whiteboard state + recent utterance window (last 60s) + (optional) running summary of earlier meeting content.
- Output from LLM: structured whiteboard diff (add/modify/skip operations).
- Idempotency: LLM is shown current whiteboard state and instructed not to duplicate existing content.
- Pre-filter (cost optimization): cheap heuristic (keyword presence, utterance length, embedding similarity to "actionable" exemplars) to skip obvious filler before LLM call. Implementation deferred to a separate work item if first-version costs are acceptable.

### 10. Observability

- **Per-meeting dashboard:**
  - Active participants with VAD speaking-state indicators
  - Chunks submitted, chunks succeeded, chunks failed
  - Chunk latency distribution: p50/p95/p99 of end-of-speech-to-utterance-in-queue
  - Queue depth (utterances awaiting LLM consumption)
  - LLM lag (time since last LLM trigger)
- **Cost tracking:** total audio seconds submitted per meeting, mapped to AssemblyAI billing rate, surfaced as cost-per-meeting metric.
- **Error tracking:** transcription failures with sufficient context (chunk metadata, audio retention reference if enabled) to debug post-hoc.
- **Quality sampling:** retain a small percentage of chunks + transcripts for offline review and WER measurement against ground truth.

### 11. Quality Validation Harness

Builds confidence that the pipeline works before shipping.

- Assemble recorded meeting fixtures covering: clean turn-taking, heavy backchannel, accented English speakers, technical vocabulary (product/engineering jargon), noisy environments (cafe, home office, bad mic). Target: 2+ hours of labeled audio across categories.
- Automated WER measurement against ground-truth transcripts.
- Hallucination/insertion rate measurement specifically — count phantom utterances in silence regions and inserted words not in ground truth.
- Latency measurement: instrument end-to-end from end-of-speech (client VAD signal) to utterance available in queue. Target: p95 < 2s.
- Provider A/B harness: run the same fixtures through stub Deepgram and Google providers as they're implemented later, to validate the provider abstraction and inform any future migration.

### 12. Resilience and Edge Cases

- **AssemblyAI unavailable:** queue chunks locally up to a bounded depth, retry with exponential backoff, surface "transcription degraded" state to UI. If outage exceeds threshold, emit clear UX signal that transcripts are paused.
- **Participant joins mid-meeting:** allocate audio buffer and chunker on join, no impact to other participants' streams.
- **Participant leaves mid-utterance:** flush partial chunk if it meets minimum duration, otherwise drop.
- **Long monologue (>5s without pause):** chunker force-closes at max duration. Subsequent chunk picks up immediately. AssemblyAI handles each chunk independently; word-level boundary errors at chunk edges are rare with FLAC-encoded clean speech but should be measured.
- **Network issues on client:** existing meeting transport handles this; transcription benefits from whatever audio actually arrives.
- **Audio format edge cases:** explicitly validate sample rate, channel count, and bit depth on receipt; reject malformed audio with logged error rather than passing garbage to AssemblyAI.

## Out of Scope for This Sprint

- True Tier-1 word-by-word streaming partials. Speaking-indicator UX from client-side VAD is the substitute. If product validation shows users want word-level partials, revisit with Deepgram or Google streaming as a follow-up.
- Diarization beyond per-stream attribution. Sufficient for the assumed deployment (per-participant mics).
- On-device transcription. The provider abstraction leaves the door open; no implementation work this sprint.
- Multilingual support beyond English. Add language detection and per-meeting language config in a follow-up if needed.
- Advanced LLM cost optimization (prefilter, summarization, sliding-window strategies). First version uses simple cadence-triggered LLM calls.

## Success Criteria

1. **Latency:** p95 end-of-speech to utterance-in-queue under 2 seconds across the validation fixture set.
2. **Quality:** WER on clean meeting audio under 8%; hallucination/insertion rate under 1%.
3. **Cost:** measured cost per 60-minute 5-participant meeting under $0.20 in transcription (LLM cost tracked separately).
4. **Reliability:** end-to-end pipeline survives a 90-minute continuous meeting fixture with zero crashes, bounded memory growth, and no transcript loss outside of explicitly logged chunk failures.
5. **Provider abstraction validated:** stub implementation of at least one alternative provider compiles against the same interface and passes a smoke test on one fixture.

## Estimated Effort

1.5–2 weeks for one engineer to reach production-quality state. Longest poles: client-side VAD integration (real-world tuning takes iteration), and the quality validation harness (fixture collection and labeling is tedious but essential).

## Open Questions

- **Audio retention policy.** How long do we keep raw audio for debugging, and what are the compliance implications? Needs decision before production.
- **Transcript retention policy.** Same question for finalized transcripts. Affects queue persistence design.
- **Whiteboard state model.** Defined in a separate work item; this sprint assumes its interface is stable enough to consume.
- **Multilingual roadmap.** Affects whether AssemblyAI's English-only models are sufficient or whether to pre-emptively use their multilingual offering.