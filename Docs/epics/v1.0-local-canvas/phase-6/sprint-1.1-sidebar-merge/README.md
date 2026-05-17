# Sprint 6.1.1: VideoPanel-to-ParticipantsSidebar Merge

## Objective

Merge the standalone `VideoPanel` component into `ParticipantsSidebar` so that the video sidebar and participants sidebar are a single unified panel. Participants with video enabled render a video tile; participants without video render as a normal text row.

## Rationale

During Sprint 1 (Transport Controls & Video) planning, it was not explicitly clear whether video and participants should occupy separate sidebars or be unified. The sprint doc left the decision open ("replaces or sits alongside Participants sidebar").

The intended design is a single sidebar. Every participant shows up in the same list:
- **Video enabled** → video tile (self: actual `<video>` stream; peers: stubs until remote consume is implemented)
- **No video** → text row with status dot, name, and metadata

This eliminates the 4-panel layout (ParticipantsSidebar + VideoPanel + CanvasArea + TranscriptSidebar) in favor of a cleaner 3-panel layout.

## Changes

### Code (apps/web/src)

| File | Action |
|------|--------|
| `components/lobby/ParticipantsSidebar.tsx` | Rewritten to accept `videoStream` and `globalMuted` props. Renders self as video tile when camera is enabled, or text row when no video. |
| `components/lobby/ParticipantsSidebar.module.css` | Added `.selfVideoTile`, `.tileLabel`, `.videoWrapper`, `.video`, `.mutedOverlay` styles ported from VideoPanel. |
| `components/lobby/VideoPanel.tsx` | **Deleted** |
| `components/lobby/VideoPanel.module.css` | **Deleted** |
| `views/LobbyView.tsx` | Removed VideoPanel import. Passes `videoStream` and `globalMuted` to ParticipantsSidebar. Layout is now 3-panel. |

### Docs

| File | Change |
|------|--------|
| `phase-6/sprint-1-transport-controls/README.md` | Task 1.3: renamed/rewritten to describe unified sidebar. Task 1.13: updated layout description. Verification: updated criteria. |
| `phase-6/sprint-4-shell-navigation/README.md` | Task 4.12: simplified to note merge was resolved in Sprint 1.1; only needs real participant data wired in. |
| `phase-6/sprint-1.1-sidebar-merge/README.md` | This file. |

## Layout

```
BEFORE (4 panels, Sprint 1 plan):
[ParticipantsSidebar] [VideoPanel] [CanvasArea] [TranscriptSidebar]

AFTER (3 panels, Sprint 1.1):
[ParticipantsSidebar] [CanvasArea] [TranscriptSidebar]
```

## Component Architecture

```
ParticipantsSidebar
├── header: "FACILITY_STATUS"
├── content (scrollable):
│   ├── Self (always first, highlighted)
│   │   ├── [video enabled] → tileLabel + videoWrapper + video (srcObject) + mutedOverlay (if globalMuted) + name + metadata
│   │   └── [no video] → StatusDot + name + metadata
│   └── Peer (mock, stub)
│       └── StatusDot + name + metadata
```

## Deferred to Sprint 4

- Remote peer video consumption (receiving mediasoup video producers) — peer tiles remain stubs
- Real participant presence data (currently uses mock `PARTICIPANT_B`)

## Verification

- `pnpm lint` — passes clean
- `pnpm typecheck` — passes clean
- No remaining references to `VideoPanel` anywhere in `apps/web/src/`

## ParticipantsSidebar Props

```typescript
interface ParticipantsSidebarProps {
  user: User | null;
  videoStream: MediaStream | null;
  globalMuted: boolean;
}
```
