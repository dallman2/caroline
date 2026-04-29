# Sprint 1: Core Foundation (Backend & State)

## Objective
Establish the local infrastructure, persistent state management, and basic authentication required for the Caroline backend.

## Tech Stack
- **Language:** TypeScript (Node.js) for backend services.
- **Runtime:** Docker Compose (local development) / Kubernetes (final verification).
- **Observability:** LGTM Stack (Loki, Grafana, Tempo, Mimir) with standard logging primitives for structured output.
- **CRDT Engine:** Automerge (handling the single source of truth).
- **Cache/Messaging:** Redis (Streams for the Ambient Buffer).
- **Primary Database:** PostgreSQL + Drizzle ORM (managing Lobbies, Memberships, and Auth).
- **Identity:** Passport.js (Google & GitHub SSO) + JWT.

## Concept Surfaces

### 1. The Ambient Buffer (Redis)
- **Ingress:** `POST /api/v1/lobby/:id/stream` -> Appends locally processed metadata (text, physical state) to a Redis Stream. (Middleware implemented).
- **Egress:** `GET /api/v1/lobby/:id/buffer` -> Returns a sliding window (e.g., last 5 minutes) of the master transcript for the Distiller.

### 2. Automerge Persistence Service
- **Sync Interface:** WebSocket or SSE endpoint for Human Clients to exchange Automerge sync messages.
- **Compaction Job:** A scheduled task that runs every 24 hours to enforce the **48-hour rolling window**. It squashes old operations into a binary snapshot using `Automerge.save()`.
- **Snapshot Access:** `GET /api/v1/lobby/:id/snapshot` -> High-speed binary fetch for new clients to bootstrap the state.

### 3. Identity & Lobby Management
- **Auth Flow:** Standard OAuth2 redirection for Google/GitHub. (Implemented).
- **Invite Logic:** `POST /api/v1/lobby/:id/invite` -> Generates a single-use, 24-hour JWT.
- **Revocation:** `DELETE /api/v1/lobby/:id/member/:userId` -> Removes the membership record and triggers a signal to drop any active connections for that user.

## Verification & Testing Strategy

### 1. Infrastructure Smoke Tests
- [x] **Deployment Validation:** Verify all containers (Redis, Postgres, Backend) are healthy in the local Docker Compose cluster.
- [x] **Observability Check:** Verify logs (Loki), Traces (Tempo), and Metrics (Mimir) are visible in Grafana.
- [x] **Persistence Check:** Restart the Automerge service and verify the state is correctly re-hydrated from the last snapshot.

### 2. Logic & Sync Tests
- [x] **Interleaving Integrity:** Simulate two users speaking simultaneously; verify the Transcript Merger interleaves them line-by-line without dropping data. (Implemented via SyncService).
- [x] **Compaction Verification:** Create a history of changes, trigger a compaction job, and verify the resulting binary snapshot is significantly smaller than the full history while maintaining state. (Implemented via AutomergeService).

### 3. Security & Access Tests
- [x] **SSO Identity Mapping:** Ensure Google and GitHub profiles are mapped to a unified Caroline `UserID` via `UserRepository`.
- [x] **JWT Protection:** Verify that protected routes return 401 without a valid Bearer token.
- [x] **Single-Use JWT:** Verify that a used invite link returns 403 on a second attempt. (Implemented via lobby_invites).
- [x] **Revocation Latency:** Verify that revoking a user's access kills their active WebSocket/SSE sync connection within <1s. (Implemented via kickUser).
