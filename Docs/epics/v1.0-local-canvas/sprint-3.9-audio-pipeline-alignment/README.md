# Sprint 3.9: Audio Pipeline Alignment

## Objective
Fix a series of cascading failures in the audio-worker's decode and transcription pipeline that prevented any usable transcript output from reaching the frontend or distiller. Parameterize the audio pipeline so that codec settings are centrally declared and configurable via environment variables.

## Rationale & Context
After Sprint 3.5 introduced the decoupled audio-worker with in-memory Opus decoding, the pipeline was structurally correct but produced zero transcripts in practice. Investigation revealed three independent bugs layered on top of each other, each masking the next:

1. **RTCP packets misidentified as Opus audio.** Mediasoup's PlainTransport multiplexes RTP and RTCP on the same UDP socket. RTCP Sender Reports (type 200) were passing through the payload-type filter because the filter compared against 8-bit RTCP type values (200-204) on a 7-bit RTP PT field (max 127). RTCP type 200 = `0xC8` maps to marker=1, PT=72 in RTP parsing. These non-audio packets were fed to the Opus decoder, corrupting its state.

2. **Node.js stream auto-destroy killed the decoder.** The `prism-media` Opus decoder wraps `@discordjs/opus` in a Node.js Transform stream. In Node 20, Transform streams default to `autoDestroy: true`. The single decode error from the RTCP packet destroyed the entire stream, silently dropping all subsequent packets. The audio-worker continued receiving 600+ RTP packets per session with zero successful decodes.

3. **WAV encoding doubled the audio data.** The `wavefile` library's `fromScratch()` method interpreted a raw `Buffer` as an array of byte-sized sample values. Each byte was encoded as a 16-bit sample, doubling the data size and producing garbled audio at the wrong effective sample rate. AssemblyAI returned empty transcripts because the audio was unrecognizable.

Additionally, the pipeline had magic numbers scattered across the decode, resample, and WAV encoding stages (sample rate, channel count, bit depth, frame size), making it difficult to reason about or reconfigure without tracing through every stage manually.

## Scope
- **In-Scope**:
  - Diagnosing and fixing the three-layer decode/encode bug chain.
  - Replacing prism-media's stream-based decoder with direct `@discordjs/opus` synchronous decoding.
  - Implementing per-packet error isolation so one bad packet cannot kill the pipeline.
  - Fixing the WAV encoding to pass `Int16Array` instead of raw `Buffer`.
  - Extracting all audio pipeline constants into a centralized, env-var-configurable module.
  - Merging consecutive same-speaker transcript chunks on the frontend and in the distiller.
  - Fixing transcript timestamps in the sidebar (was using render time, not event time).
- **Out-of-Scope**:
  - Changing the transcription provider (AssemblyAI).
  - Implementing real-time streaming transcription (still using batch per-chunk).
  - Multi-speaker diarization improvements.

## Bugs Fixed

### Bug 1: RTCP Packets Fed to Opus Decoder
- **Symptom**: `"The compressed data passed is corrupted"` error ~400ms after first packet.
- **Root Cause**: The RTCP filter `if (payloadType >= 200)` could never trigger because the RTP header parser reads PT as a 7-bit field (0-127). RTCP SR (type 200 / `0xC8`) appears as PT=72 after the marker bit is stripped.
- **Fix**: Replaced the impossible RTCP filter with PT-locking: the first packet's PT is recorded as the Opus PT, and all subsequent packets with a different PT are skipped. This correctly filters RTCP (PT 72-76) and any other non-Opus traffic.
- **Files**: `apps/audio-worker/src/TranscriptionManager.ts`

### Bug 2: Stream Auto-Destroy on First Error
- **Symptom**: Single error event, then complete silence — 600+ packets received, zero decoded.
- **Root Cause**: `prism-media`'s `opus.Decoder` is a Node.js Transform stream. In Node 20, `autoDestroy` defaults to `true`. The RTCP-triggered decode error destroyed the stream; all subsequent `decoder.write()` calls silently returned `false`.
- **Fix**: Replaced `prism-media` stream wrapper with direct `@discordjs/opus` `OpusEncoder.decode()` calls. Each packet is decoded synchronously inside a try/catch, so one bad packet cannot affect subsequent decodes. Removed `prism-media` from the bundle (`tsup.config.ts` `noExternal`).
- **Files**: `apps/audio-worker/src/TranscriptionManager.ts`, `apps/audio-worker/tsup.config.ts`

### Bug 3: WAV Encoding Doubled Audio Data
- **Symptom**: AssemblyAI returned empty transcripts for every chunk despite valid PCM data (non-zero amplitude).
- **Root Cause**: `wavefile.fromScratch(1, 16000, '16', buffer)` treats a `Buffer` as an array of byte-sized values. Each byte became a 16-bit sample, producing 2x the expected data size and garbled audio.
- **Fix**: Convert the PCM buffer to an `Int16Array` view before passing to `fromScratch()`, so each 16-bit sample is correctly preserved.
- **Files**: `apps/audio-worker/src/TranscriptionManager.ts`

## Audio Pipeline Parameterization

Created `apps/audio-worker/src/audio-config.ts` with centralized constants and env var overrides:

| Env Var | Default | Description |
|---------|---------|-------------|
| `OPUS_SAMPLE_RATE` | 48000 | Opus decoder input sample rate (Hz) |
| `OPUS_CHANNELS` | 1 | Opus decoder channel count |
| `OPUS_FRAME_DURATION_MS` | 20 | Opus frame duration (ms) |
| `TRANSCRIPTION_SAMPLE_RATE` | 16000 | Output WAV sample rate for transcription (Hz) |
| `CHUNK_DURATION_MS` | 4000 | PCM buffer duration before sending to transcription provider |

Derived constants (`OPUS_FRAME_SIZE`, `DOWNSAMPLE_FACTOR`, `DOWNSAMPLE_STRIDE`, `BYTES_PER_INPUT_SAMPLE`) are computed from the above, so changing a single value propagates correctly through the decode, resample, and WAV encoding stages.

## Transcript Merging

The 4-second chunking boundary is an implementation detail that was leaking into the user-facing transcript display. Each chunk produced a separate `[SELF]` entry in the sidebar.

- **Frontend (`useTranscription.ts`)**: Consecutive same-speaker transcript events are now merged by appending text to the existing entry. Rolling buffer increased from 10 to 50 entries to accommodate merged content.
- **Frontend (`TranscriptSidebar.tsx`)**: Timestamps now reflect the transcript's event time (from the audio-worker) instead of `new Date()` at render time. Added `timestamp` to `TranscriptEntry` interface.
- **Distiller (`index.ts`)**: Added `mergeTranscripts()` utility that stitches consecutive same-userId entries from the Redis stream before downstream processing.

## Files Changed
- `apps/audio-worker/src/audio-config.ts` — **new**, centralized audio pipeline configuration
- `apps/audio-worker/src/TranscriptionManager.ts` — direct Opus decoding, PT-locking, WAV fix, parameterization
- `apps/audio-worker/tsup.config.ts` — removed `prism-media` from `noExternal`
- `apps/web/src/hooks/useTranscription.ts` — same-speaker transcript merging
- `apps/web/src/components/lobby/TranscriptSidebar.tsx` — timestamp fix, `TranscriptEntry` type update
- `apps/distiller/src/index.ts` — `mergeTranscripts()` for Redis stream consumption

## Verification & Acceptance Criteria
- [x] Opus decode succeeds on first packet (`"First successful decode"` in logs).
- [x] RTCP packets (PT=72) are filtered and logged as skipped.
- [x] Decode errors are isolated per-packet; pipeline continues after bad packets.
- [x] WAV data chunk size matches input PCM buffer size (1:1 ratio, not 2:1).
- [x] AssemblyAI returns non-empty transcripts for spoken audio.
- [x] Frontend displays merged transcript entries per speaker turn, not per 4-second chunk.
- [x] Transcript timestamps reflect actual event time.
- [x] Audio pipeline constants are configurable via environment variables without code changes.

## Lessons Learned
- **RTP vs RTCP demux**: When using mediasoup's PlainTransport with RTCP mux, the consumer must demux by comparing the 7-bit PT field against known values, not by checking for 8-bit RTCP type codes. The marker bit absorbs the high bit of the RTCP type field.
- **Node.js stream auto-destroy**: Node 20's default `autoDestroy: true` on Transform streams means a single error event destroys the stream. For audio pipelines where packet loss is expected, either disable auto-destroy or avoid streams entirely for the decode step.
- **wavefile Buffer semantics**: `wavefile.fromScratch()` interprets a `Buffer` as an array of element-sized values, not as raw bytes. Always pass a typed array (`Int16Array`, `Float32Array`) that matches the declared bit depth.
