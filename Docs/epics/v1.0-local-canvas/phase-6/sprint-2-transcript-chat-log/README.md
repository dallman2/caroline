# Sprint 6.2: Transcript & Chat Log

## Objective

Make the transcript sidebar a persistent, complete log of everything that happens in the lobby — human speech, Caroline's distiller actions, and the ability to undo any AI-initiated change directly from the log.

## Rationale & Context

The `TranscriptSidebar` (`apps/web/src/components/lobby/TranscriptSidebar.tsx`) currently renders live SSE transcripts but has no persistence across page refreshes and no awareness of Caroline's distiller actions. Users can see what was said, but not what Caroline *did* in response. The "Visual Chat Log" was planned from the beginning (`epic-overview.md:29`) as the primary interface for human oversight of AI actions — every patch executed by Caroline must feature an inline "Undo" button.

The patch-atomic undo (`epic-overview.md:102-103`) is a critical safety mechanism: undoing a specific tool call rolls back the *entire* multi-call patch it belongs to, injecting a system message requesting human clarification before retrying. This prevents orphaned shapes and dangling references that would result from partial rollback.

The backend already has:
- SSE transcript streaming (`routes/transcript.routes.ts`)
- History buffer retrieval (`GET /api/v1/lobby/:id/buffer`)
- Distiller execution flow (`routes/distiller.routes.ts`, `applyDistillation()` in `sync.service.ts`)

What's missing is: distiller action → SSE event → frontend log entry rendering, persistence, undo endpoint, and the undo UI.

## Scope

### In-Scope

- **Caroline action entries in transcript**: Backend emits `distiller:action` SSE events after each successful distillation; frontend renders brief action summaries in the transcript log with visual distinction from human speech
- **Transcript persistence**: Save transcript entries to localStorage on each new entry; restore on mount; merge with server buffer fetch on join to fill gaps
- **Patch-atomic undo**: Backend tracks `patchId → shapeIds` mapping; endpoint `POST /api/v1/lobby/:id/undo/:patchId` rolls back entire Automerge patch and injects a system message; frontend undo button on each Caroline entry
- **System messages**: New entry type in transcript for system events (undo requests, mute/unmute, user join/leave). Rendered with muted styling.

### Out-of-Scope

- Full session replay (seekable timeline)
- Transcript search / filter
- Transcript export (PDF, text)
- Undo for user-drawn shapes (only distiller-created shapes)
- Undo chain / redo

## Tech Stack

- **Frontend**: React 19, existing `TranscriptSidebar`, `useTranscription`, `localStorage` (via existing `StorageService` pattern)
- **Backend**: Express routes, `Automerge.change()` for rollback, `SseService` for broadcast, `SyncService` for doc access
- **State**: `packages/shared` types for transcript entry schema, localStorage for client persistence
- **No new dependencies**

## Execution Plan (Tasks)

### 1. Caroline Action SSE Events

- [ ] **Task 2.1 — Add distiller:action SSE event to backend**
  - File: `apps/backend/src/services/sync.service.ts`, in `applyDistillation()` method
  - After successful `Automerge.change()`, emit SSE event via `SseService.broadcast(lobbyId, 'distiller:action', payload)`
  - Payload: `{ patchId: string, timestamp: number, summary: string, shapes: Array<{ id: string, type: string, label: string }> }`
  - `patchId`: UUID generated at start of distillation batch
  - `summary`: human-readable description of what Caroline did (e.g. "Created note: Action Items", "Linked Meeting Notes to Q3 Goals", "Deleted node: Outdated Item")
  - `shapes`: list of shape IDs + types affected, for undo metadata and frontend reference

- [ ] **Task 2.2 — Track patchId → shapeIds mapping in Automerge metadata**
  - File: `apps/backend/src/services/sync.service.ts`
  - In the Automerge doc, maintain a `patchHistory` array in `doc.meta`: `[{ patchId, timestamp, summary, shapeIds: string[] }]`
  - This provides the mapping needed for undo (which shapes to roll back) and survives server restart
  - Trim to last 100 patches to bound doc size

- [ ] **Task 2.3 — Ingest distiller:action events in frontend**
  - File: `apps/web/src/hooks/useTranscription.ts`
  - Extend SSE event listener to handle `distiller:action` events
  - Convert to `TranscriptEntry` with new `source: 'caroline'` type
  - Merge into transcript array chronologically (interleaved with speech entries by timestamp)

### 2. Transcript Entry Schema Update

- [ ] **Task 2.4 — Update TranscriptEntry type**
  - File: `packages/shared/src/types/transcript.ts` (or create if not centralized)
  - Current entry shape: `{ id, text, speaker, timestamp, isFinal, mode }`
  - Extended entry shape:
    ```typescript
    type TranscriptEntry = {
      id: string;
      timestamp: number;
      source: 'self' | 'peer' | 'caroline' | 'system';
      // Human speech
      text?: string;
      speaker?: string;
      isFinal?: boolean;
      // Caroline action
      action?: {
        patchId: string;
        summary: string;
        shapes: Array<{ id: string; type: string; label: string }>;
      };
      // System message
      systemMessage?: string;
    };
    ```

### 3. Transcript Persistence

- [ ] **Task 2.5 — localStorage persistence**
  - File: `apps/web/src/hooks/useTranscription.ts`
  - On each new transcript entry, serialize full transcript array to localStorage key: `caroline_transcript_<lobbyId>`
  - On mount: restore from localStorage first (instant), then fetch server buffer to fill any gaps
  - Merge strategy: deduplicate by entry `id`, sort by `timestamp`
  - Cap localStorage at 500 entries per lobby (trim oldest) to bound storage usage

- [ ] **Task 2.6 — Buffer fetch on join**
  - File: `apps/web/src/hooks/useTranscription.ts`
  - On mount, after localStorage restore, fetch `GET /api/v1/lobby/:id/buffer?type=transcript&windowMs=3600000` (last hour)
  - Convert buffer entries + any distiller actions from patchHistory to `TranscriptEntry` array
  - Merge with localStorage entries, deduplicate, sort

### 4. Caroline Action Entry Rendering

- [ ] **Task 2.7 — CarolineActionEntry sub-component**
  - File: `apps/web/src/components/lobby/CarolineActionEntry.tsx` + `CarolineActionEntry.module.css`
  - Renders a transcript entry with `source: 'caroline'`
  - Visual distinction from speech entries:
    - Left-aligned with CAROLINE source tag (use Electric Purple accent per DESIGN.md)
    - Brief action summary as main text (e.g. "Created note: Action Items")
    - Shape details in collapsible sub-text (list of affected shapes with types)
    - Inline "Undo" button (Repulsion Orange, secondary action styling)
    - Timestamp in muted caption style
  - Entry height: compact (~2-3 lines default, expands with shape details)

- [ ] **Task 2.8 — SystemMessageEntry sub-component**
  - File: `apps/web/src/components/lobby/SystemMessageEntry.tsx` + `SystemMessageEntry.module.css`
  - Renders entries with `source: 'system'`
  - Centered, muted color (Subterranean Grime at low opacity), smaller font
  - Examples: "Undo requested — awaiting human clarification", "Transcription paused (Off the Record)", "Alice joined the session"

### 5. Patch-Atomic Undo

- [ ] **Task 2.9 — Backend undo endpoint**
  - File: `apps/backend/src/routes/lobby.routes.ts` (or new `routes/undo.routes.ts`)
  - `POST /api/v1/lobby/:id/undo/:patchId` — authenticated
  - Look up patch in `doc.meta.patchHistory` by `patchId`
  - Use `Automerge.change(doc, (doc) => { ... })` to:
    1. Remove shapes listed in the patch's `shapeIds`
    2. Remove the patch entry from `patchHistory`
    3. Append a system message to the transcript buffer: `{ source: 'system', text: 'Undo requested — Caroline action reverted', timestamp: now }`
  - Broadcast updated state via SSE
  - Broadcast `distiller:action-undo` SSE event so all clients update their transcript log
  - Return `{ success: true, undoneShapeIds: [...] }`

- [ ] **Task 2.10 — Automerge rollback implementation detail**
  - Since Automerge is append-only, "undo" is implemented as a new change that deletes the shapes
  - The shapes are removed from `doc.whiteboard.records` (set to `undefined` or deleted)
  - The `patchHistory` entry is marked `undone: true` rather than removed (preserves audit trail)
  - System message is appended to the transcript buffer in Redis

- [ ] **Task 2.11 — Frontend undo button wiring**
  - In `CarolineActionEntry`: Undo button calls `POST /api/v1/lobby/:id/undo/:patchId`
  - Optimistic UI: immediately mark entry as "Undoing..." with spinner
  - On success (confirmed by SSE `distiller:action-undo` event): replace entry with system message "Caroline action undone", remove undone flag
  - On failure: show error state, revert optimistic update
  - Prevent double-click (disable button during request)

- [ ] **Task 2.12 — Handle undo SSE event in frontend**
  - In `useTranscription` SSE listener: on `distiller:action-undo { patchId }` event, find matching Caroline entry in transcript array, replace with system message entry
  - This ensures all connected clients see the same transcript state

### 6. Integration & Polish

- [ ] **Task 2.13 — TranscriptSidebar scroll behavior**
  - Auto-scroll to bottom on new entry (current behavior preserved)
  - When user has manually scrolled up (reading history), don't auto-scroll (stick to reading position)
  - "Jump to latest" button appears when scrolled up and new entries arrive

- [ ] **Task 2.14 — Empty states**
  - Lobby with no history: "No transcript yet — start speaking or draw on the canvas"
  - Lobby with history but no Caroline actions: speech entries show normally, no Caroline entries

## Verification & Acceptance Criteria

- [ ] Caroline action entries appear in transcript sidebar interleaved chronologically with speech entries
- [ ] Caroline entries are visually distinct (color, CAROLINE tag, action summary)
- [ ] Transcript survives page refresh (localStorage persistence, entries restored on mount)
- [ ] Clicking Undo on a Caroline entry removes the relevant shapes from canvas and adds a "Caroline action undone" system message to the transcript
- [ ] Undo only affects shapes created by that specific patch (not user-drawn shapes)
- [ ] Multiple connected clients see the same transcript log (SSE broadcast of actions and undos)
- [ ] Transcript sidebar shows system messages for mute/unmute, user join/leave
- [ ] `pnpm --filter @caroline/backend test --run` passes (undo endpoint, distiller:action SSE events)
- [ ] `pnpm --filter @caroline/web test --run` passes (CarolineActionEntry, SystemMessageEntry smoke tests, localStorage persistence)
- [ ] `pnpm --filter @caroline/shared test --run` passes (TranscriptEntry type validation)
