# Service Seam Inventory & Contract Test Matrix

> Maintained by Sprint 1, Phase 3, v1.5-architecture-consolidation.
> When adding or touching a service boundary, update this matrix and add/update the
> corresponding contract test.

## Seam Matrix

### Seam 1: Audio Worker → Redis

| Property | Value |
|----------|-------|
| **Producer** | `apps/audio-worker/src/TranscriptionManager.ts` — `publishUtterance()` (called from `turn` event handler with `end_of_turn=true`) |
| **Consumer** | Redis Stream (`lobby:<id>:stream`) + Pub/Sub channel (`transcription:utterance`) |
| **Contract** | Audio Worker opens a per-producer AssemblyAI `StreamingTranscriber` (v3, `wss://streaming.assemblyai.com/v3/ws`) WebSocket; PCM frames sent via `sendAudio` as decoded; `turn` events with `end_of_turn=true` published to Redis `transcription:utterance` channel and `xadd`'d to `lobby:{id}:stream`. Fields defined by `UTTERANCE_STREAM_FIELDS` (`@caroline/shared`): `userId`, `speaker`, `type`, `content`, `timestamp`. Max length 10000. `turn` events with `end_of_turn=false` (partials) are diagnostic only. Field drift structurally prevented — producer and test share the constant. |
| **Side effects** | Pub/Sub publish for real-time SSE delivery |
| **Covering test** | `TranscriptionManager.test.ts` (`@low-signal: mocks WebSocket boundary`), `pipeline.integration.test.ts:84-111` (real-seam end-to-end via End-Poem playbook), `seam-audio-worker-harness.test.ts` (real-seam — two-instance BlackHole harness (BlackHole 2ch + 16ch) with ffmpeg parallel playback via audiotoolbox muxer + per-Chrome caroline:selectedDeviceId label→GUID resolver via AudioDeviceContext; AssemblyAI Streaming v3; skip if ASSEMBLYAI_API_KEY unset OR Chrome absent OR both BlackHole devices absent OR ffmpeg unavailable; exercises `end-poem-playbook.sh --pipeline-only`) |
| **Status** | ✅ Covered |

### Seam 2: Redis → In-Process Distiller

| Property | Value |
|----------|-------|
| **Producer** | Redis Stream (`lobby:<id>:stream`) |
| **Consumer** | `apps/backend/src/services/distiller-worker.service.ts` (XREADGROUP via `RedisService.readGroupStream()`) |
| **Contract** | XREADGROUP with consumer group `distiller`, COUNT + BLOCK, `>` ID for undelivered entries |
| **Side effects** | XACK on success, XAUTOCLAIM reclaim on failure, DLQ after MAX_DELIVERY_COUNT |
| **Covering test** | `seam-redis-distiller.test.ts`, `redis-consumer-group.test.ts` |
| **Status** | ✅ Covered |

### Seam 3: Backend → In-Process Distiller (Closed — now in-process)

| Property | Value |
|----------|-------|
| **Producer** | `apps/backend/src/services/distiller-worker.service.ts` |
| **Consumer** | `syncService.getSnapshot()` / `syncService.applyDistillation()` (in-process, no network boundary) |
| **Contract** | Direct method calls — no serialization, no HTTP. The distiller worker reads Redis consumer groups and calls `applyDistillation` directly within the backend process. |
| **Side effects** | Automerge doc mutation → SSE broadcast |
| **Covering test** | `mutation-authority.test.ts:63-113` (direct `applyDistillation` calls) |
| **Status** | ✅ Closed (in-process, no network seam) |

### Seam 4: Backend → SSE

| Property | Value |
|----------|-------|
| **Producer** | `apps/backend/src/services/sync.service.ts:134-154` (broadcast / `sendSyncMessage`) |
| **Consumer** | SSE client connections (Express `Response` write stream) |
| **Contract** | Automerge sync frames: `data: <base64>\n\n`. Named events: `event: <name>\ndata: <JSON>\n\n`. Heartbeat: `: heartbeat\n\n`. |
| **Side effects** | Client sync state updates via `generateSyncMessage` |
| **Covering test** | `seam-sse-e2e.test.ts` (this sprint — real http.Server + real EventSource client + real AutomergeService/SyncService), `sync.integration.test.ts:50-101` (real AutomergeService, mock Response), `sse-merge.test.ts` (mocked services) |
| **Status** | ✅ Covered (real socket; `sse-merge.test.ts` tagged low-signal) |

### Seam 5: SSE → Web Store

| Property | Value |
|----------|-------|
| **Producer** | Backend SSE stream (`/api/v1/sync/lobby/:id/connect`) |
| **Consumer** | `apps/web/src/services/sync.service.ts:98-151` (browser `EventSource`) |
| **Contract** | `EventSource` `onmessage` → base64 Automerge binary → `Automerge.receiveSyncMessage()`. Named events → JSON payload → subscriber callbacks. |
| **Side effects** | `AutomergeSyncService.notify()` → `useLobbyStore` subscribers |
| **Covering test** | `seam-sse-web.test.ts` (this sprint) |
| **Status** | ✅ Covered |

### Seam 6: Web Store → tldraw

| Property | Value |
|----------|-------|
| **Producer** | `AutomergeSyncService.notify()` (doc change events) |
| **Consumer** | `apps/web/src/hooks/tldraw/useLobbyStore.ts:48-156` |
| **Contract** | `validateBridgeState()` → `repairShape()` → `toTLRecord()` → `store.mergeRemoteChanges()`. Reverse: `store.listen()` → `fromTLRecord()` → Automerge. |
| **Side effects** | tldraw canvas re-render |
| **Covering test** | `packages/shared/src/canvas/tldraw-boundary.test.ts` (Seam 6 block — `applyToolCall` → `validateBridgeState` → `toTLRecord` → real tldraw validator) |
| **Status** | ✅ Covered |

### Seam 7: WebMCP → Backend Tool Call

| Property | Value |
|----------|-------|
| **Producer** | `apps/web/src/lib/webmcp.ts` → `apps/web/src/hooks/webmcp/useWebMCPTools.ts` |
| **Consumer** | `apps/backend/src/routes/tool-call.routes.ts` (POST `/api/v1/tool-call/lobby/:id/tool-call`) and `apps/backend/src/routes/canvas.routes.ts` (POST `/api/v1/canvas/lobby/:id/promote`) |
| **Contract** | `delete_shape`: POST tool-call → `syncService.applyDistillation([call], 'webmcp')`. `promote_region`: POST promote → `syncService.applyDistillation([...], 'webmcp')`. |
| **Side effects** | Automerge doc mutation with `source: 'webmcp'` tag |
| **Covering test** | `mutation-authority.test.ts:90-113` (applyDistillation with 'webmcp' source), `mutation-authority.test.ts:179-187` (auth enforcement) |
| **Status** | ✅ Covered |

### Seam 8: SyncService → PresenceService (in-process)

| Property | Value |
|----------|-------|
| **Producer** | `apps/backend/src/services/sync.service.ts` — `registerClient` / `removeClient` call `presenceService.registerClient` / `removeClient` |
| **Consumer** | `apps/backend/src/services/presence.service.ts` — stores participant entries, broadcasts `peer-joined` (with `excludeUserId`) and `presence-snapshot` on SSE connect |
| **Contract** | SSE-lifetime hooks: join/leave broadcasting via SSE lifecycle (not WebRTC transport lifecycle). `peer-joined` excludes originator. `presence-snapshot` fired to registering client before transcript history. `snapshotForLobby()` returns participant list. |
| **Side effects** | SSE broadcast of `peer-joined`, `peer-left`, `presence-snapshot` named events; transport tracking for producer ownership |
| **Covering test** | `apps/backend/src/services/presence.service.test.ts` (registerClient/removeClient hooks, snapshotForLobby); `apps/web/src/hooks/useTranscription-transcript.test.ts` (web-side self-guard); `apps/web/src/services/MediaService` (presence-snapshot handler) |
| **Status** | ✅ Covered |
| **Sprint 6 note** | Verified — no changes needed. The Sprint 6 participant-view consolidation was web-side only (`MediaService` → `useTranscription` → `LobbyView`). `PresenceService` and SSE events (`peer-joined`, `peer-left`, `presence-snapshot`, `peer-producer`) remain unchanged. The backend presence wiring is unaffected. |

### Seam 9: Web → MediaService Video Consume

| Property | Value |
|----------|-------|
| **Producer** | `apps/backend/src/services/presence.service.ts` — SSE `peer-producer` broadcast with `kind: 'video'` |
| **Consumer** | `apps/web/src/services/MediaService.ts` — `consumeRemoteProducer` via mediasoup-client `Transport.consume` |
| **Contract** | Pending-producer queue when `recvTransport` is null, drained after creation. `consumer.resume()` if paused. Failed consume surfaces via `onStatus('error')`. |
| **Side effects** | `onRemoteVideoTrack` callback fires with track+userId; `remoteParticipantMap` updated with `hasVideo: true` |
| **Covering test** | `apps/backend/src/e2e/seam-web-mediasoup-video.test.ts` (werift-fidelity: real WebRtcTransport DTLS/SRTP handshake + real VP8 producer/consumer through WebRtcService.produce/consume — exercises the actual production video transport path, not a PlainTransport substitute) |
| **Status** | ✅ Covered |

### Seam 10: mediasoup RTP relay → audio-worker UDP ingestion

| Property | Value |
|----------|-------|
| **Producer** | `apps/backend/src/services/transcription.service.ts:136-235` (router→PlainTransport→consumer) |
| **Consumer** | `apps/audio-worker/src/TranscriptionManager.ts:79-141` (UDP `on('message')`→parse→Opus decode) |
| **Contract** | PlainTransport consumer forwards producer Opus RTP; `consumer.on('rtp')` fires within 5s; `TranscriptionManager` decodes within 5s of first UDP packet. |
| **Side effects** | XADD to Redis stream, Pub/Sub utterance publish |
| **Covering test** | `apps/backend/src/e2e/seam-rtp-relay.test.ts` (single-producer RTP relay), `apps/backend/src/e2e/seam-two-producer-attribution.test.ts` (two-producer attribution: Redis pubsub → SSE with distinct participantIds — verifies distinct speaker attribution) |
| **Status** | ✅ Covered (Sprint 4, Phase 0, v1.4 — was the one missing seam after Sprint 1; Sprint 7 added multi-speaker attribution companion test) |

---

## Legend
- ✅ Covered: Real-seam contract test exists and exercises this boundary with real Redis/Automerge
- ⚠️ Low-Signal: Mocked-boundary test exists (tagged `@low-signal`); need real-seam upgrade

## Low-Signal Tests (Mock Boundaries):
| File | Seam Mocked | Reason |
|------|-------------|--------|
| `apps/backend/src/services/sync.service.test.ts` | Seam 4 (Automerge) | Full `vi.mock('@automerge/automerge')` |
| `apps/web/src/services/sync.service.test.ts` | Seam 5 (SSE/EventSource) | Mock `EventSource`, mock `@automerge/automerge` |
| `apps/web/src/services/MediaService.test.ts` | Seam 5 (WebRTC) | Mock `MediaStreamTrack`, mock `navigator.mediaDevices` |
| `apps/audio-worker/src/TranscriptionManager.test.ts` | Seam 1 (Redis) | Full `vi.mock('ioredis')` |
| `apps/backend/src/transcription-pipeline.test.ts` | Seam 1 (Redis), Seam 4 | Full `vi.mock('ioredis')`, mock `api.client` |
| `apps/backend/src/e2e/sse-merge.test.ts` | Seam 4 (Automerge/Sync) | Mock `AutomergeService`, mock Response (in-process) |
| `apps/backend/src/e2e/pipeline.integration.test.ts` | Seam 1 (Redis), Seam 4 | Full `vi.mock('ioredis')`, mock `api.client` |
| `apps/backend/src/multi-participant.integration.test.ts` | Seam 4 (Presence), Seam 5 (SSE) | `mockWebRtcService.on = vi.fn()` — inert event emitter; PresenceService wiring never exercises |
| `apps/web/src/hooks/useTranscription.test.ts` | Seam 5 (SSE→Web) | `syncService.onEvent = vi.fn().mockReturnValue(vi.fn())` — utterance handler never invoked; merge logic completely unexercised |
| `apps/backend/src/e2e/mediasoup-supervision.test.ts` | mediasoup worker lifecycle | vi.mock('mediasoup') at L30-55 — worker restart/renegotiate logic isolated; real worker spawn exercised by seam-rtp-relay.test.ts |