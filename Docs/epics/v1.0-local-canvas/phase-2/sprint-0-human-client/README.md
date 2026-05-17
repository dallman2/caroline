# Sprint 2: Human Client (UI & Comm Transport)

## Objective
Establish the frontend foundational layer, prioritizing a secure authentication gateway and real-time communication channels.

## Detailed Work Items

### 0. Authentication Gateway (Foundation)
- [x] **Auth Service Frontend:** Implement JWT storage (HttpOnly cookie or localStorage) and interceptors.
- [x] **Login View:** Simple OAuth2 entry point (Google/GitHub).
- [x] **Route Protection:** Guard the `/lobby/:id` route; redirect to login if unauthenticated.
- [x] **User Context:** Provide a `useAuth` hook for identity throughout the app.

### 1. Canvas Infrastructure (tldraw)
- [x] **React Canvas Shell:** Scaffold the Vite-based React application in `apps/web`.
- [x] **tldraw Integration:** Initialize the tldraw component as the primary interaction surface.
- [x] **Persistence Adapter:** Hook into tldraw's store to prepare for Automerge syncing.

### 2. State & Sync (Automerge)
- [x] **Automerge Sync Loop:** Implement the frontend sync engine to communicate with the Backend SyncService.
- [x] **Conflict Resolution Verification:** Ensure local whiteboard edits survive the round-trip through the server.
- [x] **2.1 Frontend Smoke Tests:** Establish basic render tests for `App`, `LoginView`, and `LobbyView` to ensure the testing substrate is functional.

### 3. Media & Metadata (Ambient Ingress)
- [x] **WebRTC Streams:** Basic A/V capture and transport configuration.
- [x] **Ambient Payload Ingress:** Metadata collection (who is looking where, basic telemetry) to Redis.
- [x] **Smoke Test (Ingress):** Verify basic telemetry collection and Redis persistence.

### 4. Observability & Auditability (Cross-cutting)
- [x] **Retroactive Logging:** Audit all existing backend and worker services; replace any remaining `console.log` with structured `@caroline/shared` logging.
- [x] **Context Injection:** Ensure all lobby-specific routes and services include the `lobbyId` in every log payload to enable session replayability.

## Infrastructure & Debugging
During the implementation of Task 0, several infrastructure blockers were resolved (Database synchronization, Port conflicts, and Loki indexing). 

Detailed documentation of these fixes can be found in [debug-log.md](./debug-log.md).

## Verification Patterns
- **Auth Flow:** Verify that manual browser navigation to `/lobby/123` forces a redirect.
- **Sync Integrity:** Open two browsers; verify a shape drawn in one appears in the other via Automerge.
