# Work Item: Automerge Persistence Service

## Objective
Implement the conflict-free state management layer that serves as the single source of truth for the spatial canvas.

## Scope
- Automerge backend integration.
- Real-time sync interface (WebSocket/SSE).
- History compaction and snapshotting logic.

## Tasks
- [x] **Core Sync Logic:** Implement a WebSocket/SSE handler using the Automerge sync protocol to exchange patches with human clients.
- [x] **Persistence Layer:** Logic to store the binary Automerge document in PostgreSQL after significant updates.
- [x] **Compaction Engine:**
    - [x] Implement a rolling 48-hour history window.
    - [x] Task to squash older operations into a binary snapshot using `Automerge.save()`.
- [x] **Snapshot API:** `GET /api/v1/lobby/:id/snapshot` to allow new clients to bootstrap the canvas state in <3 seconds.
- [x] **Bridge Validation:** Server-side hook to run `Bridge Validator` logic before committing patches to the master document. (Stubbed).

## Verification
- [ ] **Sync Test:** Verify that two simulated clients can update a shared Automerge document without data loss.
- [ ] **Compaction Test:** Verify that operations >48 hours old are successfully squashed into a snapshot and state remains intact.
