# Sprint 6.1: Transport Controls & Video

## Objective

Give users real control over what media is captured and transmitted — adding video alongside audio, replacing the destructive stop/start cycle with a lightweight mute toggle, and introducing the room-wide "Off-the-Record" safety mechanism.

## Rationale & Context

The current transcription flow (`useTranscription.ts`) auto-starts on lobby mount and the only way to stop is full teardown: close WebRTC transport, close SSE, destroy AudioContext. Resuming requires a multi-second reconnect cycle through mediasoup transport creation + SSE reconnection. A mute/pause model is instant — `MediaStreamTrack.enabled = false` is sub-millisecond.

Video was promised in the epic spec (`epic-overview.md:21`) as peer-to-peer communication independent of transcription. The backend WebRTC signaling (`routes/webrtc.routes.ts`) already supports VP8 video produce/consume — only the client-side capture and rendering are missing.

Global Mute ("Off-the-Record") was specified in `epic-overview.md:30` as a room-wide safety mechanism requiring *all* active users to consent before transcription resumes. The 30-second disconnect expiration prevents permanently deadlocked rooms when a consenting user leaves.

## Scope

### In-Scope

- **Video capture & rendering**: `getUserMedia` with video constraints (640x480 per spec), WebRTC video producer via existing mediasoup send transport, sidebar `VideoPanel` component showing self-view + peer tiles
- **Per-user mute toggle**: Replace START_TRANSCRIPTION / STOP_TRANSCRIPTION button with mute/unmute; modify `useTranscription` to pause/resume `MediaStreamTrack` without destroying transport or SSE connection; volume meter responds to mute state
- **Global mute backend**: State machine tracking mute initiator, consent status per user, 30s disconnect expiration; SSE broadcast of `lobby:mute-requested` and `lobby:unmuted` events
- **Global mute UI**: In-chrome `GlobalMuteBanner` component — shows mute state, consent button for non-initiating users, consent progress indicator (N/M consented), mute initiator identifier
- **Video device selection**: Add video input device to `SettingsDialog` (pairs with existing audio device selector in `AudioDeviceContext`)

### Out-of-Scope

- Screen sharing
- Video layouts (grid view, speaker view, active-speaker detection)
- Recording / session capture
- Video quality controls / bandwidth adaptation
- E2E encryption of media streams

## Tech Stack

- **Frontend**: React 19, existing `TranscriptionService` (rename to `MediaService`), mediasoup-client `Device` + `Transport` classes, `navigator.mediaDevices.getUserMedia`, `MediaStreamTrack.enabled`
- **Backend**: Existing `WebRtcService` (`apps/backend/src/services/webrtc.service.ts`), `SseService` (`apps/backend/src/services/sse.service.ts`), Express routes
- **State**: In-memory mute state machine on backend (no database persistence needed — mute does not survive lobby restart), SSE for real-time broadcast
- **No new dependencies**

## Execution Plan (Tasks)

### 1. Video Transport

- [ ] **Task 1.1 — Add video capture to MediaService**
  - File: `apps/web/src/services/transcription/TranscriptionService.ts` (rename to `MediaService.ts`)
  - Add `getUserMedia` with `video: { width: 640, height: 480, frameRate: 15 }` constraint alongside audio
  - Store video track and audio track separately
  - Update class name and exports; update all imports across web app

- [ ] **Task 1.2 — Produce video via mediasoup**
  - In `MediaService`: after audio producer is created, create a second producer for the video track via the same send transport
  - Call `transport.produce({ track: videoTrack, codecOptions: { videoGoogleStartBitrate: 300 } })`
  - Handle video producer lifecycle (pause/resume/close) in sync with audio

- [ ] **Task 1.3 — Unify VideoPanel into ParticipantsSidebar**
  - File: `apps/web/src/components/lobby/ParticipantsSidebar.tsx` + `ParticipantsSidebar.module.css`
  - Merge VideoPanel functionality into the existing ParticipantsSidebar (16.25rem width). Delete `VideoPanel.tsx` and `VideoPanel.module.css`.
  - Per-participant conditional rendering: participants with video enabled show a video tile (self: `<video>` with `srcObject`; peers: placeholder stubs for future remote consume). Participants without video show a text row with `StatusDot`, name, and metadata.
  - Self always first in the list. Global mute overlay (`OFF THE RECORD`) covers video tile when active.
  - LobbyView layout becomes 3-panel: `ParticipantsSidebar | CanvasArea | TranscriptSidebar`.
  - **Out-of-scope**: Remote peer video consumption (consuming incoming mediasoup video producers). Peer tiles remain stubs. This is deferred to Sprint 4 (Task 4.12) where real participant presence data is wired in.

- [ ] **Task 1.4 — Video device selection in SettingsDialog**
  - File: `apps/web/src/components/settings/SettingsDialog.tsx`
  - Add video input device enumeration via `navigator.mediaDevices.enumerateDevices()` (filter `videoinput` kind)
  - Select dropdown matching existing audio device pattern
  - Persist selected video device ID to localStorage (`caroline:selectedVideoDeviceId`)
  - Apply selected device on next `getUserMedia` call

### 2. Per-User Mute

- [ ] **Task 1.5 — Refactor start/stop to mute/unmute in useTranscription**
  - File: `apps/web/src/hooks/useTranscription.ts`
  - Replace `startRecording()` / `stopRecording()` with `toggleMute()` / `setMuted(boolean)`
  - Mute: set `audioTrack.enabled = false`, keep WebRTC transport and SSE connection alive, set `isRecording = false` (UI distinction: "muted" vs "recording")
  - Unmute: set `audioTrack.enabled = true`, set `isRecording = true`
  - Remove transport teardown from old `stopRecording`; transport lifecycle becomes: create on mount, destroy on unmount only

- [ ] **Task 1.6 — Update TranscriptSidebar mute button**
  - File: `apps/web/src/components/lobby/TranscriptSidebar.tsx`
  - Replace START_TRANSCRIPTION / STOP_TRANSCRIPTION `Button` with mute/unmute toggle
  - Button states: "MUTE" (mic icon, recording) ↔ "UNMUTE" (mic-off icon, muted)
  - Remove `loadingStatus` progress indicator (no reconnect delay)
  - Volume meter shows zero / flat line when muted

- [ ] **Task 1.7 — Global mute overrides per-user mute**
  - When global mute is active, all local tracks are force-muted regardless of per-user toggle
  - Per-user mute button shows disabled/locked state during global mute
  - On global unmute, restore each user's per-user mute preference

### 3. Global Mute (Off-the-Record)

- [ ] **Task 1.8 — Backend mute state machine**
  - File: `apps/backend/src/services/mute.service.ts` (new)
  - State machine per lobby: `idle` | `muted` | `awaiting_consent`
  - `initiateMute(lobbyId, userId)`: transition to `muted`, record initiator, broadcast `lobby:mute-requested` via SSE
  - `requestUnmute(lobbyId, userId)`: transition to `awaiting_consent`, track consent per user, broadcast consent progress
  - `registerConsent(lobbyId, userId)`: mark user as consented; when ALL active users have consented → transition to `idle`, broadcast `lobby:unmuted`
  - Disconnect handler: when user disconnects, remove from consent tracking; if all remaining users have consented, unmute
  - 30s expiration: on transition to `awaiting_consent`, set a timer; if timer fires and not all users have consented, expire stale consent entries for disconnected users, re-evaluate

- [ ] **Task 1.9 — Backend mute routes**
  - File: `apps/backend/src/routes/mute.routes.ts` (new)
  - `POST /api/v1/lobby/:id/mute` — body: `{}`, authenticated. Initiates global mute. Returns `{ status: 'muted', initiator: userId }`
  - `POST /api/v1/lobby/:id/unmute` — body: `{ action: 'request' | 'consent' }`. `request` starts consent flow; `consent` registers user consent. Returns `{ status, consented: [...], remaining: [...] }`
  - `GET /api/v1/lobby/:id/mute/status` — returns current mute state: `{ muted, awaitingConsent, initiatorId, consentedUserIds, pendingUserIds }`

- [ ] **Task 1.10 — SSE broadcast integration**
  - In `MuteService`: after each state transition, call `SseService.broadcast(lobbyId, event, payload)`
  - Events: `lobby:mute-requested { initiatorId }`, `lobby:unmute-requested { requesterId }`, `lobby:consent-update { consented, pending }`, `lobby:unmuted {}`
  - `SseService`: add generic `broadcast(type, payload)` method if not already present

- [ ] **Task 1.11 — Frontend GlobalMuteBanner component**
  - File: `apps/web/src/components/lobby/GlobalMuteBanner.tsx` + `GlobalMuteBanner.module.css`
  - In-chrome banner at top of `LobbyView` (below Header, spanning full width)
  - States:
    - `muted`: shows red/orange banner — "Off the Record — Transcription paused by [initiator name]" with "Request Unmute" button
    - `awaiting_consent`: shows yellow banner — "Resume requested — N/M consented" with "Consent" button for users who haven't consented yet
    - `idle`: hidden
  - Listens to SSE events via existing SSE connection (extend `useTranscription` or create `useMute` hook)

- [ ] **Task 1.12 — useMute hook**
  - File: `apps/web/src/hooks/useMute.ts` (new)
  - Connects to SSE mute events, manages `muteState` (idle, muted, awaitingConsent), consented list, pending list
  - Exposes: `muteState`, `initiateMute()`, `requestUnmute()`, `consent()`
  - Calls mute endpoints via `apiClient`

### 4. Integration

- [ ] **Task 1.13 — Wire GlobalMuteBanner + mute state into LobbyView**
  - File: `apps/web/src/views/LobbyView.tsx`
  - Render `GlobalMuteBanner` between Header and the three-panel layout
  - Pass mute state down to `TranscriptSidebar` (to show disabled state on per-user mute button) and `ParticipantsSidebar` (to show "OFF THE RECORD" overlay on video tiles)
  - Handle mute state from `useMute` hook

- [ ] **Task 1.14 — Wire mute state into MediaService**
  - `MediaService` listens to global mute state: when globally muted, force-disable all media tracks
  - Restore per-user mute preferences on global unmute

## Verification & Acceptance Criteria

- [ ] Self-view video tile renders inside ParticipantsSidebar when camera permission is granted
- [ ] Video device selector in Settings persists selection and applies on next lobby join
- [ ] Mute button pauses audio track; volume meter drops to zero within 100ms; unmute resumes without reconnection delay
- [ ] Global mute: initiating user triggers banner on all connected clients showing initiator name
- [ ] Global mute consent: all users consent → banner disappears, transcription resumes; partial consent shows progress
- [ ] Stale consent expires after 30s of user disconnect, unblocking the room
- [ ] Per-user mute button is disabled/frozen during global mute; restores on unmute
- [ ] Audio transport is NOT destroyed during mute — only track-level pause
- [ ] `pnpm --filter @caroline/backend test --run` passes (mute routes)
- [ ] `pnpm --filter @caroline/web test --run` passes (ParticipantsSidebar includes video tile, GlobalMuteBanner smoke tests)
