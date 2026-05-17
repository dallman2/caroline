# Sprint 6.4: Shell & Navigation Polish

## Objective

Clean up the application chrome so the header, settings, and participant sidebar feel intentional and complete — not placeholder — and provide clear, unobtrusive access to all controls without clutter.

## Rationale & Context

The `Header` component (`apps/web/src/components/Header.tsx`) currently packs 8 elements into a flat 56px bar: logo, nav link, board ID badge, user indicator, theme toggle, GitHub link, settings gear, and logout button. There is no visual hierarchy, no grouping, and the board ID badge is prominent but not actionable. The header needs a thoughtful information architecture redesign.

`ParticipantsSidebar` (`apps/web/src/components/lobby/ParticipantsSidebar.tsx`) renders a single hardcoded mock participant (`PARTICIPANT_B`). With Sprint 1 adding video tiles and webRTC connection state, this sidebar needs to reflect real lobby membership.

`SettingsDialog` (`apps/web/src/components/settings/SettingsDialog.tsx`) only handles audio input device selection. Video device selection is needed for Sprint 1. Audio output device selection is a standard expectation.

This sprint is intentionally lighter — its items are UI refactoring, not new backend infrastructure.

## Scope

### In-Scope

- **Header information architecture**: Redesign layout with grouped controls, breadcrumb-style board ID, user menu dropdown for settings/theme/logout, optional global mute trigger integration
- **CSS Module migration**: Convert `Header.css` (plain CSS) to `Header.module.css` per convention
- **SettingsDialog expansion**: Add video input device selector, audio output device selector
- **Participant sidebar**: Replace hardcoded mock with real participant list from lobby state, live connection status dots, mute indicators

### Out-of-Scope

- Keyboard shortcuts reference UI
- Accessibility audit / WCAG compliance pass
- Onboarding wizard / product tour
- Mobile / responsive layout (desktop-first for v1)
- Notification center / toast system

## Tech Stack

- **Frontend**: React 19, existing `Header`, `ParticipantsSidebar`, `SettingsDialog`, `AudioDeviceContext`
- **State**: WebRTC connection state (from `MediaService` / mediasoup transport), lobby participant list (from Automerge doc or backend endpoint)
- **No new dependencies**

## Execution Plan (Tasks)

### 1. Header Redesign

- [ ] **Task 4.1 — Information architecture ideation**
  - Current layout: `[LOGO] [Dashboard] | [BOARD_ID] | ...spacer... | [UserDot] [ThemeToggle] [GitHub] [Settings] [Logout]`
  - Proposed layout options (present 2-3 for team discussion):
    - **Option A — Grouped with menu**: `[LOGO] [Dashboard] | [LobbyName v] | ...spacer... | [GlobalMute] [UserMenu v]`
      - UserMenu dropdown: Settings, Theme, GitHub link, Logout
      - LobbyName is breadcrumb: "Dashboard > Lobby Name" (clickable to Dashboard)
    - **Option B — Minimal left, actions right**: `[LOGO] | [LobbyName] | ...spacer... | [MuteIcon] [SettingsIcon] [UserAvatar v]`
      - All secondary actions behind icons with tooltips
    - **Option C — Keep current structure, add grouping**: `[LOGO] [Dashboard] | [BOARD_ID] | ...spacer... | [GlobalMute] [ThemeToggle] | [Settings] [UserMenu v]`
  - Choose option based on:
    - Minimizes clicks for common actions (mute, settings)
    - Clear visual distinction between navigation (left) and controls (right)
    - Board ID not dominating the bar

- [ ] **Task 4.2 — Implement chosen Header design**
  - File: `apps/web/src/components/Header.tsx` + `Header.module.css` (new, replaces `Header.css`)
  - Variants: `DashboardView` (no board ID, no global mute) vs `LobbyView` (board breadcrumb, global mute if implemented)
  - UserMenu: dropdown with Settings, Theme submenu (4 modes), GitHub link icon, separator, Logout (danger style)
  - Smooth dropdown animation (0.15s, per DESIGN.md motion tokens)
  - Responsive: at narrow widths, collapse nav text to icons only

- [ ] **Task 4.3 — CSS Module migration**
  - Convert `Header.css` to `Header.module.css`
  - Use CSS variables from `DESIGN.md` (no hardcoded hex codes)
  - Follow existing patterns from other CSS modules (`Button.module.css`, `Dialog.module.css`)

- [ ] **Task 4.4 — Global mute trigger placement**
  - If global mute is implemented in Sprint 1, add trigger to Header (icon button between board ID and user menu)
  - States: default (mic icon, "Mute Room" tooltip) | active (mic-off icon, red accent, "Unmute Room" tooltip) | consenting (yellow pulse, "Consent Required" tooltip)
  - If global mute not yet implemented, leave a placeholder slot with `{globalMuteAvailable && <GlobalMuteTrigger />}` guard

### 2. Settings Dialog Expansion

- [ ] **Task 4.5 — Refactor AudioDeviceContext to DeviceContext**
  - File: `apps/web/src/contexts/AudioDeviceContext.tsx` → rename to `DeviceContext.tsx`
  - Expand to enumerate all media device kinds: `audioinput`, `audiooutput`, `videoinput`
  - Expose: `audioInputDevices`, `audioOutputDevices`, `videoInputDevices`, plus existing selected device state
  - Persist selections to localStorage: `caroline:selectedAudioInputId`, `caroline:selectedAudioOutputId`, `caroline:selectedVideoInputId`
  - Listen for `devicechange` event (already handled for audio)

- [ ] **Task 4.6 — Add video input and audio output selectors**
  - File: `apps/web/src/components/settings/SettingsDialog.tsx`
  - Add "Video Input" section with device dropdown (matching existing audio input pattern)
  - Add "Audio Output" section with device dropdown
  - Handle empty states: "No video devices detected", "No audio output devices detected"
  - Video preview: small preview `<video>` element showing selected camera feed (optional, nice-to-have)
  - Loading states: "Scanning devices..." while enumerating

- [ ] **Task 4.7 — Settings layout polish**
  - Group settings into sections: "Audio" (input + output), "Video" (input), "Appearance" (theme toggle moved here from Header? Or kept in Header — decide)
  - Consistent section spacing (2rem per DESIGN.md layout tokens)
  - "Close" and "Save" buttons (or auto-save on select, matching current behavior)

### 3. Participant Sidebar

- [ ] **Task 4.8 — Real participant list from lobby state**
  - File: `apps/web/src/components/lobby/ParticipantsSidebar.tsx`
  - Data source: lobby participant list — needs a source of truth:
    - **Option A**: Backend endpoint `GET /api/v1/lobby/:id/participants` returning `[{ userId, name, avatarUrl, connectionState }]`
    - **Option B**: SSE presence events (`lobby:user-joined`, `lobby:user-left`) tracked in `useLobby` hook
    - **Option C**: WebRTC transport state (producers/consumers) queried from mediasoup
  - Remove hardcoded `PARTICIPANT_B` mock
  - Render participant list with: user name, avatar (initials fallback), status dot, mute indicator

- [ ] **Task 4.9 — Participant status indicators**
  - Status dot colors: `active` (green, WebRTC connected + producing media), `idle` (yellow, WebRTC connected but no recent activity), `offline` (gray, disconnected)
  - Mute indicator: mic-off icon next to user name when muted (per-user or global)
  - Current user: always first in list, subtle highlight (Electric Purple left border per DESIGN.md)
  - Participant count: "FACILITY STATUS — N/M OCCUPANTS" header

- [ ] **Task 4.10 — Participant sidebar styling polish**
  - Match `TranscriptSidebar` styling conventions (section headers, dividers, scroll behavior)
  - Smooth enter/leave animations for participants (0.2s fade + slide per DESIGN.md)
  - Scroll when participant list exceeds viewport height
  - Empty state: "Awaiting participants..." when lobby is empty

### 4. Integration

- [ ] **Task 4.11 — Wire real participant data**
  - Backend: Add participant tracking to `SseService` or lobby state
  - When user connects to lobby SSE, record presence
  - When SSE disconnects (user leaves or times out), broadcast `lobby:user-left`
  - When new user connects, broadcast `lobby:user-joined`
  - Client: `useLobby` hook (or new `useParticipants` hook) consumes presence events, maintains participant list

- [ ] **Task 4.12 — LobbyView layout with unified ParticipantsSidebar**
  - File: `apps/web/src/views/LobbyView.tsx`
  - VideoPanel was merged into ParticipantsSidebar in Sprint 1.1 — they are a single sidebar. This task needs only to wire real participant presence data into the existing unified component.
  - Layout is already: `[ParticipantsSidebar (16.25rem)] | CanvasArea | TranscriptSidebar`

- [ ] **Task 4.13 — DashboardView header variant**
  - File: `apps/web/src/views/DashboardView.tsx`
  - Header in dashboard: no board ID breadcrumb, no global mute
  - Show "Dashboard" as active nav state

- [ ] **Task 4.14 — Theme toggle placement decision**
  - Current: in Header as standalone select dropdown
  - Options: keep in Header, or move to Settings dialog under "Appearance" section
  - Decision: keep in Header for quick access (color mode changes are frequent during development), also show current selection in Settings > Appearance for discovery

## Verification & Acceptance Criteria

- [ ] Header renders with grouped controls; board ID is breadcrumb-style when in lobby
- [ ] Header does not visually break at 1024px viewport width
- [ ] User menu dropdown opens/closes with smooth animation; all links work
- [ ] Settings dialog shows video input, audio output, and audio input selectors
- [ ] Device selections persist across page refresh and lobby changes
- [ ] Participant sidebar shows all connected users with live status dots
- [ ] Participant list updates in real-time when users join or leave
- [ ] Participant sidebar shows mute indicators when user is muted
- [ ] `pnpm --filter @caroline/web test --run` passes (Header, SettingsDialog, ParticipantsSidebar smoke tests)
- [ ] `pnpm --filter @caroline/backend test --run` passes (participant presence endpoint if added)
- [ ] No hardcoded hex codes in any new CSS (use CSS variables from DESIGN.md)
- [ ] All new components are under 150 lines (per AGENTS.md conventions)
