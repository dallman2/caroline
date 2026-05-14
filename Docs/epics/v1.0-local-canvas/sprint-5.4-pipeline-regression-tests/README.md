# Sprint 5.4: Pipeline Regression Tests — Audio & Distiller Backbone

## 1. Objective

Build two critical regression tests that give us confidence in the system's backbone:

1. **Audio Pipeline Test**: Verify that audio entering the system (simulating a user's WebRTC connection) survives the entire encode→transport→decode→transcription chain, terminating at the point where it would be handed to the AssemblyAI API. Answers: *"Does the audio even make it to the transcriber model?"*

2. **Distiller/Tool Pipeline Test**: Verify that a known transcript produces a tool call that flows through validation, Automerge application, and document state change. Answers: *"Does the transcription we get back from the STT model actually affect the action we intend it to?"*

Eliminate manual pipeline debugging by codifying the backbone's expected behavior.

## 2. Rationale & Context

The two pipelines (audio→transcription and transcript→distiller→tool→doc) are the critical paths of the system. When they break — and they have repeatedly — the entire product is dead. The breakage modes have included:

- RTCP packets misinterpreted as Opus audio (Sprint 3.9, Bug 1)
- Node stream auto-destroy killing the decode pipeline (Sprint 3.9, Bug 2)
- WAV encoding doubling audio data (Sprint 3.9, Bug 3)
- Missing required tldraw props causing validation errors on sync (Sprint 5.3)
- Distiller tool calls with malformed JSON silently dropped
- Audio producer paused at consumer-creation time causing silent RTP drops

Each of these was discovered manually, often after the pipeline was silently failing for an indeterminate period. These regression tests give us a fast feedback loop: break a pipeline, the test fails immediately.

### Architecture Overview

```
Audio Pipeline:
  Frontend (WebRTC/Opus) → mediasoup Router → PlainTransport → UDP → Audio Worker
  Audio Worker: RTP parse → Opus decode → PCM buffer → downsample 48kHz→16kHz → WAV → AssemblyAI.transcribeChunk()

Distiller Pipeline:
  Audio Worker → Redis Stream → Distiller (fetchBuffer → mergeTranscripts →
  constructContext → LLM → parseToolCalls → POST /api/v1/internal/distiller/:id/distill)
  → Backend (validateToolCall → applyDistillation → Automerge.change → SSE broadcast)
```

**Key constraint**: `mediasoup` is native C++ and cannot be bundled in a Vitest/Node test environment. The "full stack" audio test is therefore achieved via **two bookend tests** that cover the parts we control, with the mediasoup relay between them being the framework's responsibility.

## 3. Scope

- **In-Scope:**
  - Test 1a: Backend `TranscriptionService` audio routing (producer → PlainTransport → consumer creation)
  - Test 1b: Audio worker RTP reception through `transcribeChunk()` call (UDP socket → Opus decode → WAV → provider call)
  - Test 2a: Backend distiller endpoint (POST validation → `applyDistillation` → Automerge doc change → SSE broadcast)
  - Test 2b: Distiller worker sub-functions (`fetchLobbyBuffer`, `mergeTranscripts`, LLM output dispatch to backend)
  - Creating `apps/audio-worker/vitest.config.ts` (does not exist yet)
  - Exporting `fetchLobbyBuffer` and `mergeTranscripts` from `apps/distiller/src/index.ts` for testability

- **Out-of-Scope:**
  - Testing mediasoup's actual WebRTC transport, DTLS handshake, or RTP packet routing (native C++ module)
  - Testing the actual AssemblyAI API (mock provider at boundary)
  - Testing the actual LLM/Baseten API (mock LLM client)
  - End-to-end Playwright browser tests (these are unit/integration tests, not E2E)
  - Testing the frontend's `TranscriptionService`, `AutomergeSyncService`, or `useLobbyStore` (those have their own test suites)
  - Modifying production code behavior — only export additions for testability

## 4. Tech Stack

- **Test framework**: Vitest 4.x (already used project-wide)
- **Mocking**: `vi.mock()`, `vi.fn()`, `vi.useFakeTimers()`, `vi.setSystemTime()`
- **HTTP testing**: `supertest` (already used in backend tests)
- **Redis mocking**: `ioredis-mock` (already used in `redis.service.test.ts` and exported from `@caroline/testing`)
- **Opus codec**: `@discordjs/opus` `OpusEncoder` class — provides both `encode(PCM → Opus)` and `decode(Opus → PCM)` (already a dependency of `@caroline/audio-worker`)
- **UDP**: Node.js built-in `dgram` module
- **WAV**: `wavefile` package (already a dependency of `@caroline/audio-worker`)
- **Automerge**: `@automerge/automerge` WASM (already available in backend test environment; `automerge.service.test.ts` uses real Automerge successfully)

### Test infrastructure gaps to fill

| Gap | Action |
|-----|--------|
| No `vitest.config.ts` for audio-worker | Create with `globals: true`, `environment: 'node'`, shared aliases |
| `fetchLobbyBuffer` / `mergeTranscripts` are private | Add `export` keyword to function declarations in `apps/distiller/src/index.ts` |
| No `TranscriptionService` unit tests exist | Create test with mocked mediasoup types and mocked `api.client` |

## 5. Execution Plan (Tasks)

### Task 5.4.1 — Create `apps/audio-worker/vitest.config.ts`

**File**: `apps/audio-worker/vitest.config.ts`  (NEW)

Use the same structure as `apps/backend/vitest.config.ts`:

```typescript
import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
  },
  resolve: {
    alias: {
      '@caroline/shared': path.resolve(__dirname, '../../packages/shared/src'),
      '@caroline/testing': path.resolve(__dirname, '../../packages/testing/src'),
    },
  },
});
```

**Verification**: After creating this file, `pnpm --filter @caroline/audio-worker test --run` should at least find and run the existing `rtp-parser.test.ts`.

---

### Task 5.4.2 — Test 1b: Audio Worker RTP → Transcription Pipeline

**File**: `apps/audio-worker/src/TranscriptionManager.test.ts`  (NEW)

This test verifies that when RTP packets containing Opus-encoded audio arrive at the audio worker's UDP socket, the audio worker correctly decodes, downsamples, creates a WAV buffer, and calls `transcriptionProvider.transcribeChunk()`.

#### What to mock

**`ioredis`**: The `TranscriptionManager` constructor creates `new Redis()`. Mock the entire module:

```typescript
vi.mock('ioredis', () => {
  const MockRedis = vi.fn().mockImplementation(() => ({
    publish: vi.fn().mockResolvedValue(undefined),
    xadd: vi.fn().mockResolvedValue('stream-id'),
    on: vi.fn(),
    quit: vi.fn().mockResolvedValue(undefined),
  }));
  return { default: MockRedis };
});
```

**`./metrics`**: The `TranscriptionManager` imports `activeTranscriptions`, `rtpPacketsReceived`, `rtpParseErrors`, `decodingDuration`, `utteranceLatency` from `./metrics`. Mock these as simple objects:

```typescript
vi.mock('./metrics', () => ({
  activeTranscriptions: { inc: vi.fn(), dec: vi.fn() },
  rtpPacketsReceived: { inc: vi.fn() },
  rtpParseErrors: { inc: vi.fn() },
  decodingDuration: { startTimer: vi.fn(() => vi.fn()) },
  utteranceLatency: { observe: vi.fn() },
}));
```

**`AssemblyAIProvider`**: Create manually, not with `vi.mock()`. The constructor takes an API key string. The mock needs only `transcribeChunk`:

```typescript
const mockTranscribeChunk = vi.fn().mockResolvedValue([]);
const mockProvider = {
  transcribeChunk: mockTranscribeChunk,
} as unknown as AssemblyAIProvider;
```

**`prom-client`**: The `@caroline/shared` logger may trigger `prom-client` imports. If errors occur, add:

```typescript
vi.mock('prom-client', () => ({
  Counter: vi.fn(() => ({ inc: vi.fn() })),
  Gauge: vi.fn(() => ({ inc: vi.fn(), dec: vi.fn(), set: vi.fn() })),
  Histogram: vi.fn(() => ({ observe: vi.fn(), startTimer: vi.fn(() => vi.fn()) })),
  register: { setDefaultLabels: vi.fn(), contentType: 'text/plain', metrics: vi.fn().mockResolvedValue('') },
}));
```

#### Synthetic audio generation

Generate 48kHz stereo 16-bit PCM in pure JS (no file dependencies):

```typescript
import { OpusEncoder } from '@discordjs/opus';

function generateSinePCM(
  frequency: number,
  sampleRate: number,
  channels: number,
  durationMs: number
): Buffer {
  const totalSamples = Math.floor((sampleRate * durationMs) / 1000) * channels;
  const buf = Buffer.alloc(totalSamples * 2); // 16-bit = 2 bytes per sample
  for (let i = 0; i < totalSamples; i++) {
    const t = Math.floor(i / channels) / sampleRate;
    const amplitude = 16000;
    const sample = Math.round(Math.sin(2 * Math.PI * frequency * t) * amplitude);
    buf.writeInt16LE(sample, i * 2);
  }
  return buf;
}
```

Each 20ms frame at 48kHz stereo = `48000 * 0.02 * 2 = 1920` samples = `1920 * 2 = 3840` bytes of PCM.

Encode each frame:
```typescript
const encoder = new OpusEncoder(48000, 2);
const frameSize = 48000 * 0.02 * 2 * 2; // 3840 bytes
const frames: Buffer[] = [];
for (let i = 0; i < pcmBuffer.length; i += frameSize) {
  const frame = pcmBuffer.subarray(i, i + frameSize);
  frames.push(encoder.encode(frame));
}
```

#### RTP packet construction

Copy the `buildRtpPacket` helper from `apps/audio-worker/src/rtp-parser.test.ts:14-80` (or import if extracted). Each frame gets wrapped:

```typescript
const rtpPacket = buildRtpPacket({ payloadType: 111, payload: opusFrame });
```

The payload type must be consistent across all packets because the `TranscriptionManager` locks to the first non-RTCP packet's PT.

#### Test flow

```typescript
describe('TranscriptionManager - RTP to Transcription Pipeline', () => {
  it('receives RTP packets, decodes Opus, creates WAV, and calls transcribeChunk', async () => {
    // 1. Lock system time
    vi.setSystemTime(new Date('2025-01-01T00:00:00Z'));

    // 2. Create mocks and TranscriptionManager
    const manager = new TranscriptionManager(mockProvider);

    // 3. Start transcription → get UDP port
    const info = await manager.startTranscription(
      'test-lobby',
      'test-producer',
      'test-user',
      { codecs: [{ mimeType: 'audio/opus', payloadType: 100 }] }
    );
    expect(info.port).toBeGreaterThan(0);

    // 4. Generate audio and encode
    const pcm = generateSinePCM(440, 48000, 2, 1000); // 1s of audio
    const encoder = new OpusEncoder(48000, 2);
    const frameSize = 3840;
    const opusFrames: Buffer[] = [];
    for (let i = 0; i < pcm.length; i += frameSize) {
      opusFrames.push(encoder.encode(pcm.subarray(i, i + frameSize)));
    }

    // 5. Build RTP packets
    const rtpPackets = opusFrames.map(frame =>
      buildRtpPacket({ payloadType: 111, payload: frame })
    );

    // 6. Send packets via UDP
    const clientSocket = dgram.createSocket('udp4');
    for (const pkt of rtpPackets) {
      clientSocket.send(pkt, info.port, '127.0.0.1');
      // Small wait for async processing
      await new Promise(r => setTimeout(r, 5));
    }

    // 7. Advance time past 4s chunk window + send one more packet
    vi.advanceTimersByTime(4000);
    clientSocket.send(rtpPackets[0]!, info.port, '127.0.0.1');
    await new Promise(r => setTimeout(r, 50));

    // 8. Assert transcribeChunk was called
    expect(mockTranscribeChunk).toHaveBeenCalledTimes(1);
    const wavBuffer: Buffer = mockTranscribeChunk.mock.calls[0][0];
    expect(wavBuffer.length).toBeGreaterThan(44); // larger than WAV header
    expect(wavBuffer.slice(0, 4).toString()).toBe('RIFF');

    // 9. Cleanup
    await manager.stopTranscription('test-producer');
    clientSocket.close();
  });
});
```

**Edge cases to test**:
- Silent PCM (all zeros) → `transcribeChunk` NOT called (maxAmp check in emitChunk)
- RTP packets with mismatched PT → skipped, no decode errors
- UDP socket binding on port 0 returns a real port

**Verification**: `pnpm --filter @caroline/audio-worker test --run` passes.

---

### Task 5.4.3 — Test 1a: Backend Audio Routing (`TranscriptionService`)

**File**: `apps/backend/src/transcription-pipeline.test.ts`  (NEW)

This test verifies that when a new audio producer arrives in mediasoup, the `TranscriptionService` correctly:
1. Calls the audio worker's `/transcribe/start` endpoint
2. Creates a `PlainTransport` on the mediasoup router
3. Connects the `PlainTransport` to the audio worker's returned UDP port
4. Creates a consumer from the producer piped to the `PlainTransport`
5. Resumes the producer if paused (required for pipeline to work)
6. Registers consumer event handlers

#### Mock strategy

**`ioredis`**: Mock entire module (same pattern as Task 5.4.2, but `TranscriptionService` creates TWO Redis instances — one for publish/xadd, one for subscription). The subscription Redis must emit a `'message'` callback for test assertions.

**`./api.client`**: Mock `createInternalClient` to return a spy:

```typescript
const mockWorkerCall = vi.fn().mockResolvedValue({ ip: '127.0.0.1', port: 9999 });
vi.mock('./services/api.client', () => ({
  createInternalClient: vi.fn(() => mockWorkerCall),
}));
```

**`mediasoup`**: Not mocked at module level — instead, create mock POJOs for the types used by `TranscriptionService.handleAudioProducer`:

```typescript
const mockTransport = {
  id: 'transport-1',
  connect: vi.fn().mockResolvedValue(undefined),
  consume: vi.fn().mockResolvedValue({
    id: 'consumer-1',
    kind: 'audio',
    type: 'simple',
    paused: false,
    resume: vi.fn().mockResolvedValue(undefined),
    on: vi.fn(),
  }),
  close: vi.fn(),
};

const mockRouter = {
  rtpCapabilities: {
    codecs: [{ kind: 'audio', mimeType: 'audio/opus', clockRate: 48000, channels: 2, payloadType: 100 }],
    headerExtensions: [],
  },
  createPlainTransport: vi.fn().mockResolvedValue(mockTransport),
};

const mockProducer = {
  id: 'producer-1',
  kind: 'audio',
  paused: true,
  appData: { userId: 'user-1' },
  rtpParameters: { codecs: [{ mimeType: 'audio/opus', payloadType: 100 }] },
  resume: vi.fn().mockResolvedValue(undefined),
  on: vi.fn(),
};
```

**`WebRtcService`**: Create a mock that extends `EventEmitter`:

```typescript
class MockWebRtcService extends EventEmitter {
  getOrCreateRouter = vi.fn().mockResolvedValue(mockRouter);
  init = vi.fn().mockResolvedValue(undefined);
}
```

**`SseService`**: Plain mock:

```typescript
const mockSseService = {
  addClient: vi.fn(),
  broadcast: vi.fn(),
  broadcastUtterance: vi.fn(),
  replayHistory: vi.fn(),
};
```

#### Test flow

```typescript
describe('TranscriptionService - Audio Producer Handling', () => {
  it('pipes a new audio producer to the audio worker via PlainTransport', async () => {
    const mockWebRtc = new MockWebRtcService();
    const service = new TranscriptionService(
      mockWebRtc as unknown as WebRtcService,
      mockSseService as unknown as SseService
    );

    // Simulate a newproducer event
    mockWebRtc.emit('newproducer', {
      producer: mockProducer,
      lobbyId: 'test-lobby',
    });

    // Wait for async handler to complete
    await vi.waitFor(() => {
      expect(mockWorkerCall).toHaveBeenCalledWith('/transcribe/start', expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({
          lobbyId: 'test-lobby',
          producerId: 'producer-1',
          participantId: 'user-1',
        }),
      }));
    });

    // Assert PlainTransport created
    expect(mockRouter.createPlainTransport).toHaveBeenCalled();
    
    // Assert transport connected to worker
    expect(mockTransport.connect).toHaveBeenCalledWith({
      ip: '127.0.0.1',
      port: 9999,
    });

    // Assert consumer created
    expect(mockTransport.consume).toHaveBeenCalledWith({
      producerId: 'producer-1',
      rtpCapabilities: expect.any(Object),
    });

    // Assert producer resumed (was paused)
    expect(mockProducer.resume).toHaveBeenCalled();
  });
});
```

**Verification**: `pnpm --filter @caroline/backend test --run transcription-pipeline` (or full suite) passes.

---

### Task 5.4.4 — Test 2a: Backend Distiller Endpoint

**File**: `apps/backend/src/distiller-pipeline.test.ts`  (NEW)

This test verifies the `POST /api/v1/internal/distiller/lobby/:id/distill` endpoint and the `applyDistillation` → Automerge change pipeline.

#### Mock strategy

Use the existing `createApp()` DI pattern (same as `api.test.ts`). The key services:

```typescript
const mockAuthService = {
  verifyToken: vi.fn().mockReturnValue({ sub: 'user-123' }),
  checkPermission: vi.fn().mockResolvedValue(true),
};

const mockRedisService = {
  getBufferWindow: vi.fn().mockResolvedValue([]),
  appendToStream: vi.fn().mockResolvedValue('msg-1'),
};

// REAL AutomergeService + SyncService (uses Automerge WASM)
const realAutomergeService = new AutomergeService();

const mockWebRtcService = {
  init: vi.fn().mockResolvedValue(undefined),
  on: vi.fn(),
};

const mockSseService = {
  addClient: vi.fn(),
  broadcast: vi.fn(),
  broadcastUtterance: vi.fn(),
  replayHistory: vi.fn(),
};
```

**Critical**: The `AutomergeService` constructor creates a PostgreSQL pool via `pg`, which will fail in test. Mock `pg` or use `vi.mock('pg')`:

```typescript
vi.mock('pg', () => {
  const mockPool = {
    query: vi.fn().mockResolvedValue({ rows: [], rowCount: 0 }),
    connect: vi.fn().mockResolvedValue({ query: vi.fn(), release: vi.fn() }),
    end: vi.fn().mockResolvedValue(undefined),
  };
  return { default: { Pool: vi.fn(() => mockPool) } };
});
```

Also mock `ioredis` (the `TranscriptionService` inside `createApp()` creates Redis connections):

```typescript
vi.mock('ioredis', () => {
  const mockRedis = {
    publish: vi.fn().mockResolvedValue(undefined),
    xadd: vi.fn().mockResolvedValue('id'),
    subscribe: vi.fn().mockResolvedValue(undefined),
    on: vi.fn(),
    quit: vi.fn().mockResolvedValue(undefined),
  };
  return { default: vi.fn(() => ({ ...mockRedis })) };
});
```

#### Test cases

1. **Happy path — create_shape tool call**:
   ```typescript
   it('applies a create_shape tool call and modifies the Automerge doc', async () => {
     const app = createApp(
       mockAuthService,
       mockRedisService,
       realAutomergeService,
       undefined, // SyncService uses default (real)
       mockWebRtcService as any,
       mockSseService as any,
     );

     const res = await request(app)
       .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
       .set('x-distiller-psk', 'caroline-internal-secret')
       .send({
         toolCalls: [{
           name: 'create_shape',
           args: {
             intent: 'regression test',
             shape: {
               _type: 'text',
               shapeId: 'test-shape-1',
               x: 100,
               y: 200,
               text: 'Hello from regression test',
               color: 'blue',
             },
           },
         }],
       });

     expect(res.status).toBe(200);
     expect(res.body.status).toBe('applied');
     expect(res.body.count).toBe(1);

     // Verify doc state via snapshot endpoint
     const snapshotRes = await request(app)
       .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
       .set('x-distiller-psk', 'caroline-internal-secret');

     expect(snapshotRes.status).toBe(200);
     const doc = snapshotRes.body;
     const shape = doc.whiteboard.records['shape:test-shape-1'];
     expect(shape).toBeDefined();
     expect(shape.type).toBe('text');
     expect(shape.x).toBe(100);
     expect(shape.y).toBe(200);
     expect(shape.props.text).toBe('Hello from regression test');
     expect(shape.props.color).toBe('blue');
   });
   ```

2. **401 — Wrong PSK**:
   ```typescript
   it('returns 401 for incorrect PSK', async () => {
     const res = await request(app)
       .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
       .set('x-distiller-psk', 'wrong-secret')
       .send({ toolCalls: [] });
     expect(res.status).toBe(401);
   });
   ```

3. **400 — No tool calls**:
   ```typescript
   it('returns 400 for missing toolCalls', async () => {
     const res = await request(app)
       .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
       .set('x-distiller-psk', 'caroline-internal-secret')
       .send({});
     expect(res.status).toBe(400);
   });
   ```

4. **400 — All tool calls invalid**:
   ```typescript
   it('returns 400 when all tool calls fail validation', async () => {
     const res = await request(app)
       .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
       .set('x-distiller-psk', 'caroline-internal-secret')
       .send({
         toolCalls: [{
           name: 'create_shape',
           args: { invalid: true }, // missing required fields
         }],
       });
     expect(res.status).toBe(400);
     expect(res.body.error).toBe('No valid tool calls provided');
   });
   ```

5. **Update shape** — verify doc mutation:
   Create a shape first, then update it, verify `props.text` changed.

6. **Delete shape** — verify record removed:
   Create then delete, verify `doc.whiteboard.records['shape:...']` is undefined.

**Verification**: `pnpm --filter @caroline/backend test --run distiller-pipeline` passes.

---

### Task 5.4.5 — Export Distiller Internals for Testing

**File**: `apps/distiller/src/index.ts`  (EDIT)

Currently `fetchLobbyBuffer` (line 60) and `mergeTranscripts` (line 86) are module-private. Add `export` to make them testable:

- Line 60: change `async function fetchLobbyBuffer(...)` to `export async function fetchLobbyBuffer(...)`
- Line 86: change `function mergeTranscripts(...)` to `export function mergeTranscripts(...)`

This matches the existing pattern of `parseToolCalls` (line 25) which is already exported.

**Verification**: `tsc --noEmit` passes for `@caroline/distiller`. No behavior change — these functions are already used internally, we're just making them importable by tests.

---

### Task 5.4.6 — Test 2b: Distiller Worker Sub-Functions

**File**: `apps/distiller/src/pipeline.test.ts`  (NEW)

This test verifies the distiller's stream consumption, transcript merging, context construction, and backend dispatch.

#### Mock strategy

**`ioredis`**: Use `ioredis-mock` (already available via `@caroline/testing`). Seed it with known stream entries before each test.

**`./llm`**: Mock the LLM client to return a controlled tool call response:

```typescript
vi.mock('./llm', () => ({
  createLLMClient: vi.fn(() => ({
    chat: {
      completions: {
        create: vi.fn().mockResolvedValue({
          choices: [{
            message: {
              tool_calls: [{
                id: 'call-1',
                type: 'function',
                function: {
                  name: 'create_shape',
                  arguments: JSON.stringify({
                    intent: 'test',
                    shape: { _type: 'text', shapeId: 'test', x: 100, y: 200, text: 'hi' },
                  }),
                },
              }],
            },
          }],
        }),
      },
    },
  })),
}));
```

**`fetch` (global)**: The distiller uses native `fetch` to call the backend. Mock it:

```typescript
const mockFetch = vi.fn();
global.fetch = mockFetch;
```

Mock responses for snapshot and distill endpoints.

#### Test cases

1. **`mergeTranscripts` — merges consecutive same-user entries**:
   ```typescript
   it('merges consecutive transcripts from same user', () => {
     const entries = [
       { id: '1', userId: 'user-a', type: 'transcript', content: 'Hello', timestamp: '1' },
       { id: '2', userId: 'user-a', type: 'transcript', content: 'world', timestamp: '2' },
       { id: '3', userId: 'user-b', type: 'transcript', content: 'Hi there', timestamp: '3' },
     ] as any[];
     const merged = mergeTranscripts(entries);
     expect(merged).toHaveLength(2);
     expect(merged[0]!.content).toBe('Hello world');
     expect(merged[0]!.userId).toBe('user-a');
     expect(merged[1]!.content).toBe('Hi there');
     expect(merged[1]!.userId).toBe('user-b');
   });
   ```

2. **`mergeTranscripts` — skips non-transcript entries**:
   ```typescript
   it('skips non-transcript type entries', () => {
     const entries = [
       { id: '1', userId: 'user-a', type: 'cursor', content: '...' },
       { id: '2', userId: 'user-a', type: 'transcript', content: 'Hello', timestamp: '2' },
     ] as any[];
     const merged = mergeTranscripts(entries);
     expect(merged).toHaveLength(1);
   });
   ```

3. **`mergeTranscripts` — handles empty array**:
   ```typescript
   it('returns empty array for no transcripts', () => {
     expect(mergeTranscripts([{ id: '1', type: 'cursor' }] as any)).toHaveLength(0);
   });
   ```

4. **`fetchLobbyBuffer` — reads from Redis stream**:
   ```typescript
   it('fetches entries from a Redis stream', async () => {
     const mockRedis = createRedisMock();
     await mockRedis.xadd('lobby:test:stream', '*', 'userId', 'user-a', 'type', 'transcript', 'content', 'hello');
     // ... inject mockRedis into fetchLobbyBuffer or test via integration
   });
   ```

   **Note**: `fetchLobbyBuffer` currently uses a module-level `redis` variable. For testability, we should either:
   - **Option A** (preferred): Pass `redis` as a parameter: `fetchLobbyBuffer(redis, lobbyId, lastId)`. This is a minor refactor that keeps the function pure.
   - **Option B**: Mock the module-level `redis` variable via `vi.mock`.

   The `mergeTranscripts` test requires `@caroline/shared` alias to be set in distiller's `vitest.config.ts` — this already exists.

5. **Context construction** — existing tests in `context.test.ts` already cover `constructDistillerContext`. No new tests needed beyond verifying the integration flow.

6. **End-to-end dispatch flow** — optional additional test that wires `fetchLobbyBuffer` + `mergeTranscripts` + mocked LLM + mocked `fetch` dispatch:

   ```typescript
   it('dispatches LLM tool calls to backend', async () => {
     // Mock backend responses
     mockFetch
       .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ whiteboard: { records: {} } }) })
       .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ status: 'applied' }) });

     // Populate Redis stream
     await mockRedis.xadd('lobby:test:stream', '*', 'userId', 'u1', 'type', 'transcript', 'content', 'Draw a blue circle');

     // Fetch and merge
     const buffer = await fetchLobbyBuffer(mockRedis, 'test', null);
     const transcripts = mergeTranscripts(buffer);
     
     // Verify
     expect(transcripts).toHaveLength(1);
     expect(transcripts[0]!.content).toBe('Draw a blue circle');
   });
   ```

**Verification**: `pnpm --filter @caroline/distiller test --run` passes.

---

### Task 5.4.7 — Final Verification

Run all test suites:

```bash
pnpm --filter @caroline/audio-worker test --run
pnpm --filter @caroline/backend test --run
pnpm --filter @caroline/distiller test --run
```

Also run the full suite:
```bash
pnpm test:ci
```

And typecheck:
```bash
pnpm typecheck
```

**Expected**: All existing tests continue to pass. The new 4 test files add 15-20 test cases across the two pipelines.

## 6. Verification & Acceptance Criteria

- [ ] `pnpm --filter @caroline/audio-worker test --run` passes (includes new `TranscriptionManager.test.ts`)
- [ ] `pnpm --filter @caroline/backend test --run` passes (includes new `transcription-pipeline.test.ts` and `distiller-pipeline.test.ts`)
- [ ] `pnpm --filter @caroline/distiller test --run` passes (includes new `pipeline.test.ts`)
- [ ] `pnpm typecheck` passes for all packages
- [ ] Test 1b: Verified that synthetic audio → Opus encode → RTP packets → UDP → decode → WAV → `transcribeChunk()` call succeeds end-to-end within the audio worker
- [ ] Test 1a: Verified that a new audio producer triggers PlainTransport creation, worker notification, and consumer piping in the backend
- [ ] Test 2a: Verified that a valid tool call POSTed to the distiller endpoint produces correct Automerge document changes (create, update, delete) and returns 401/400 for invalid requests
- [ ] Test 2b: Verified `mergeTranscripts` correctly merges consecutive same-speaker entries and skips non-transcript types
- [ ] No production code behavior changed — only export additions for testability
- [ ] All package builds succeed (`pnpm build`)

## 7. Risk Mitigation

| Risk | Mitigation |
|------|-----------|
| mediasoup native module not loadable in test | Test 1a mocks all mediasoup types as POJOs — never imports the real module |
| Automerge WASM not found in test | `automerge.service.test.ts` already proves WASM works in backend tests; follow same pattern |
| Audio worker test depends on `@discordjs/opus` native bindings | `@discordjs/opus` is already a dependency; its native binaries must be installable in test env (same as dev env) |
| PostgreSQL connection in `AutomergeService` constructor | Mock `pg` Pool at module level so no real DB connection is attempted |
| `TranscriptionService` constructor creates Redis connections | Mock `ioredis` globally so Redis connections are no-ops |
| Distiller `fetchLobbyBuffer` hardcodes module-level `redis` | Refactor to accept `redis` as parameter (Option A in Task 5.4.6) |
| `fetch` global not available in Node 18 | Vitest's `node` environment uses Node 18+ which has native `fetch`; no polyfill needed |
