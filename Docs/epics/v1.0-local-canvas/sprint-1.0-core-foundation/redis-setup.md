# Work Item: Redis Ambient Buffer

## Objective
Implement the high-performance ephemeral buffer for raw metadata streams (text/physical state).

## Scope
- Redis Streams configuration.
- Ingress API for client metadata.
- Egress API for the Distiller worker.

## Tasks
- [x] **Stream Configuration:** Initialize Redis Streams per `lobby_id`.
- [x] **Ingress API:** `POST /api/v1/lobby/:id/stream` to accept JSON metadata (User ID, Transcript Fragment, Gaze Data).
- [x] **Interleaving Logic:** Backend handler to append metadata to the stream with consistent server-side timestamps.
- [x] **Buffer Egress:** `GET /api/v1/lobby/:id/buffer` to provide the Distiller with a sliding window of recent transcript data.
- [x] **Deduplication Heuristic:** Implement basic logic to drop identical text strings within a short time window (handling co-location echoes). (Stubbed for v1).

## Verification
- [ ] **Throughput Test:** Verify the buffer handles continuous streams from 8 simultaneous human users without latency.
- [ ] **Deduplication Check:** Send two identical transcript fragments within 100ms and verify only one is retained in the buffer.
