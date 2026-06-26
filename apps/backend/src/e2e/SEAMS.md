# Service Seam Inventory & Contract Test Matrix

> Maintained by Sprint 1, Phase 3, v1.5-architecture-consolidation.
> When adding or touching a service boundary, update this matrix and add/update the
> corresponding contract test.

## Seam Matrix

### Seam 1: Audio Worker → Redis

| Property | Value |
|----------|-------|
| **Producer** | `apps/audio-worker/src/TranscriptionManager.ts:252-263` |
| **Consumer** | Redis Stream (`lobby:<id>:stream`) + Pub/Sub channel (`transcription:utterance`) |
| **Contract** | XADD with fields defined by `UTTERANCE_STREAM_FIELDS` (`@caroline/shared`): `userId`, `speaker`, `type`, `content`, `timestamp`. Max length 10000. Field drift structurally prevented — producer and test share the constant. |
| **Side effects** | Pub/Sub publish for real-time SSE delivery |
| **Covering test** | `seam-audio-redis.test.ts` (this sprint, parameterized by `UTTERANCE_STREAM_FIELDS`), `pipeline.integration.test.ts:84-111` |
| **Status** | ✅ Covered |

### Seam 2: Redis → Distiller

| Property | Value |
|----------|-------|
| **Producer** | Redis Stream (`lobby:<id>:stream`) |
| **Consumer** | `apps/distiller/src/pipeline.ts:17-46` (`fetchLobbyBuffer` via XREADGROUP) |
| **Contract** | XREADGROUP with consumer group `distiller`, COUNT + BLOCK, `>` ID for undelivered entries |
| **Side effects** | XACK on success, XAUTOCLAIM reclaim on failure, DLQ after MAX_DELIVERY_COUNT |
| **Covering test** | `seam-redis-distiller.test.ts` (this sprint), `apps/distiller/src/e2e/consumer-group.test.ts` |
| **Status** | ✅ Covered |

### Seam 3: Distiller → Backend (HTTP POST)

| Property | Value |
|----------|-------|
| **Producer** | `apps/distiller/src/index.ts:97-128` |
| **Consumer** | `apps/backend/src/routes/distiller.routes.ts:16-82` |
| **Contract** | POST `/api/v1/internal/distiller/lobby/:id/distill` with `x-distiller-psk` header; body: `{ toolCalls: DistillerToolCall[] }`. Response: `{ status, count }`. |
| **Side effects** | `syncService.applyDistillation()` → Automerge doc mutation → SSE broadcast |
| **Covering test** | `mutation-authority.test.ts:148-175` |
| **Status** | ✅ Covered |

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