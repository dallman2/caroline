---
name: playbook-runner
description: Use ONLY when the user asks to run a WebMCP playbook or e2e test
  against a deployed Caroline instance — reads intent-based HTML playbooks from
  Docs/playbooks/, discovers WebMCP tools via standard MCP protocol through the
  MCP-B local relay (embed.js + relay container over WebSocket, stdio MCP client),
  maps intents to tool calls, executes, polls for async results, and validates
  outcomes.
---

# Playbook Runner

## Architecture

The playbook runner connects to Caroline through the standard WebMCP three-layer
architecture:

| Layer | Component | Role |
|-------|-----------|------|
| A — Frontend | `document.modelContext` polyfill (MCP-B `@mcp-b/webmcp-polyfill` + `apps/web/src/lib/webmcp.ts` wrapper) | Registers 25 external + 4 internal tools as structured JSON schemas. Tools call `fetch()` to the backend using the human user's session. |
| B — Bridge | MCP-B local relay (`@mcp-b/webmcp-local-relay`) | Blind pipe: embed.js in the page bridges `document.modelContext` tools to the relay via WebSocket (port 9333). Relay speaks stdio MCP to clients. |
| C — Harness | This skill (OpenCode agent) | Connects to the relay via stdio MCP (`npx @mcp-b/webmcp-local-relay` or `docker compose exec`), sends `tools/list` to discover, sends `tools/call` to execute. |

The harness never directly manipulates the DOM, injects scripts, manages browser
lifecycle, or bypasses user authentication. It speaks MCP protocol exclusively.

For details, see `Docs/architecture/webmcp-architecture.html` and the
authoritative guide at `Docs/artifacts/webmcp_guide.md`.

## Prerequisites

The Caroline stack must be deployed and the relay container running. Verify:

```bash
curl -s http://localhost:4050/health          # backend
curl -sI http://localhost:5050/ | head -1     # web
docker compose -p caroline-app ps mcp-bridge  # relay (port 9333)
```

The browser must have Caroline loaded with the embed.js script active. The embed
auto-connects to the relay via WebSocket at `ws://localhost:9333` when the page
loads. No tokens, no paste, no widget — tools are auto-discovered.

### Fallback: Vitest Playbook Runner

If the relay is unavailable, the Vitest playbook runner exercises tools directly
through the `document.modelContext` polyfill in CI. Connect via:

```bash
pnpm --filter @caroline/web test --run -- test/playbooks/
```

This validates Layer A correctness without Layer B. All 7 playbook suites
(auth-session, lobby-lifecycle, canvas-ops, media-controls, transcription,
settings-debug, golden-path) exercise the full 25-tool external surface.

## Core Protocol

When the user says "run the golden path playbook" or "run the lobby lifecycle
playbook," follow this protocol:

### 1. Read the playbook

Read the playbook HTML from `Docs/playbooks/<name>.playbook.html`.

Extract:
- `data-playbook-name` — playbook identifier
- `data-var` — variables (e.g., `BASE_URL`)
- `data-tool-schema` — embedded JSON Schema for each relevant tool (from
  `@caroline/shared` `TOOL_DEFINITIONS`; prefer live discovery via `tools/list`
  but use these for context)
- `data-step-id` — each step's identifier
- `data-intent` — natural-language description of WHAT to accomplish
- `data-expect` — exact JSON expected result
- `data-expect-contains` — partial JSON subset that must be present
- `data-poll` — polling config (`intervalMs`, `timeoutMs`)
- `data-participant` — A, B, or cross (multi-participant only)

**Variable substitution**: Replace `BASE_URL` with the user-supplied value
(default `http://localhost:5050`).

### 2. Connect to the relay

Start the relay and connect via stdio MCP. Use the MCP client CLI:

```bash
# Docker mode (relay container already running):
node apps/web/e2e/mcp-client.mjs initialize --docker

# Local mode (spawns relay as child process):
node apps/web/e2e/mcp-client.mjs initialize --port 9333
```

The client spawns `npx @mcp-b/webmcp-local-relay` (local) or pipes via
`docker compose exec -T` (Docker). It sends standard JSON-RPC 2.0 over
stdin/stdout.

The relay exposes four management tools plus any tools from connected browser
sources:
- `webmcp_list_sources` — list connected browser sources
- `webmcp_list_tools` — list all tools across connected sources
- `webmcp_call_tool` — call a tool by name from a connected source
- `webmcp_open_page` — open/refresh a URL in the default browser

### 3. Discover tools

Send a `tools/list` request to the relay:

```bash
node apps/web/e2e/mcp-client.mjs tools/list --docker
```

The relay returns its management tools. To get Caroline's tools, use
`webmcp_list_tools` which returns tools from connected browser sources.
The tool set changes based on the current page context:
- Dashboard: `create_lobby`, `join_lobby`, `terminate_session`, `delete_lobby`
- Lobby: `get_canvas_shapes`, `toggle_video`, `get_transcript`, `capture_audio`, etc.
- Login page: `authenticate`

Only 25 external tools are visible — 4 internal debug tools
(`get_debug_state`, `get_automerge_state`, `get_distiller_queue`,
`get_lobby_metrics`) are hidden by the `externalOnly` filter.

**Re-discover tools after navigation.** If a step causes a page change (e.g.,
creating a lobby navigates from dashboard to `/lobby/:id`), re-send
`webmcp_list_tools`. The browser tab's `document.modelContext` registers and
unregisters tools dynamically via React hooks (`useWebMCPTools`,
`useDashboardWebMCPTools`).

### 4. Map intent to tool

For each step, read the `data-intent` text. This describes WHAT to do, not HOW.

Example intents:
- "Turn on the video camera"
- "Create a new whiteboard lobby named Golden Path Test"
- "Verify the floating panels are present: Participants panel on the left,
  Transcript panel on the right"

Your job: match the intent to the best tool by reasoning over:
1. Tool names — exact or semantic match
2. Tool descriptions — what each tool does
3. Input schemas — what parameters each tool accepts
4. Embedded schemas in the playbook HTML (`<pre data-tool-schema="...">`)

**Extract parameters from the intent text.** For example, intent "Create a new
whiteboard lobby named Golden Path Test" → tool `create_lobby` with arguments
`{ name: "Golden Path Test" }`. Intent "Turn on the video camera" → tool
`toggle_video` (which toggles — check current state first if possible).

**If ambiguous, list candidates with rationale.** Choose the best match. If
unsure, prefer tools with names that contain keywords from the intent.

**Common mappings** (for reference; always prefer live tool discovery):

| Intent keywords | Likely tool |
|-----------------|-------------|
| authenticate, log in, OAuth | `authenticate` |
| create lobby, new whiteboard | `create_lobby` |
| join lobby | `join_lobby` |
| delete lobby | `delete_lobby` |
| lobby state, participant count | `get_lobby_state` |
| panel, dock, sidebar | `get_panel_state` |
| mute, unmute, microphone | `toggle_mute` |
| global mute, lobby-wide mute | `global_mute` |
| consent, resume | `consent_mute` |
| request unmute | `request_unmute` |
| canvas shape, whiteboard content | `get_canvas_shapes` |
| shape detail, specific shape | `get_shape_detail` |
| promote region, data node | `promote_region` |
| delete shape | `delete_shape` |
| snip, snippet, snipping | `toggle_snip_mode` |
| transcript, transcription text | `get_transcript` |
| distiller action, caroline action | `get_caroline_actions` |
| transcription mode, diarization | `set_transcription_mode` |
| language, speech recognition | `set_transcription_language` |
| color mode, theme, dark, light | `set_color_mode` |
| device, microphone, camera select | `configure_devices` |
| log out, terminate, end session | `terminate_session` |
| video, camera on, camera off | `toggle_video` |
| play audio, test audio, WAV | `play_test_audio` |
| capture audio, inject audio, pipeline | `capture_audio` |
| video state, camera status | `get_video_state` |
| debug, internal state | `get_debug_state` |
| automerge, doc dump | `get_automerge_state` |
| distiller queue, job queue | `get_distiller_queue` |
| metrics, performance | `get_lobby_metrics` |

### 5. Execute the tool

Send a `tools/call` request to the relay:

```bash
node apps/web/e2e/mcp-client.mjs tools/call create_lobby '{"name":"Golden Path Test"}' --docker
```

The relay bridges the call to the browser embed via WebSocket. The embed triggers
the frontend's `execute` callback with the typed JSON payload. The frontend runs
a standard `fetch()` call to the backend API using the human user's session.
The result is returned via the relay's MCP response.

**Error handling:**
- If the tool is not found, re-discover tools via `webmcp_list_tools` — the page
  context may have changed
- If no browser source is connected, check that the browser has Caroline loaded
  with embed.js active
- If `document.modelContext` is not available, wait 2s and retry — the polyfill
  may still be loading after navigation
- If the relay connection drops, re-initialize via `initialize`
- If a tool call times out, retry with increased timeout

**After navigation (lobby creation, join, etc.):**
Wait for the new page context's tools to register (usually 2-5s after
navigation), then re-discover tools via `webmcp_list_tools`.

### 6. Validate the result

Check `data-expect`, `data-expect-contains`, and `data-poll` on the step
element:

**`data-expect`** — Exact match. Compare the response JSON with the expected
value (deep equal).

**`data-expect-contains`** — Partial match. Every key/value in the expected
object must exist in the result (recursive). For arrays, each expected element
must match at least one element in the result array.

**`data-poll`** — Polling loop. When present (e.g., `{"intervalMs": 2000,
"timeoutMs": 60000}`), send `tools/call` in a loop until the response
satisfies the expected condition or timeout is reached.

Polling is used for async operations: transcription (5-15s for AssemblyAI
round-trip) and canvas shapes (distiller polls Redis every 15s, LLM call adds
additional time).

### 7. Report results

For each step, output:

```
Step N: [intent text]
  Tool: <tool_name>
  Arguments: <JSON>
  Result: <raw JSON result>
  Validation: PASS | FAIL
  <failure reason if applicable>
```

After all steps, output a summary table:

```
| Step | Tool | Status |
|------|------|--------|
| 1    | authenticate | PASS |
| 2    | create_lobby | PASS |
...
Total: X/Y passed
```

## Authentication

Agents inherit the human user's session natively through the browser tab.
The user authenticates via the standard OAuth flow before starting the
playbook. The agent does NOT generate JWTs, inject tokens into localStorage,
or bypass authentication.

If the user needs to authenticate programmatically for testing, the
`authenticate` tool (declarative, on the login form) can be called through
the relay, which triggers the OAuth flow in the active tab.

## Multi-Participant Protocol

The multi-participant playbook has steps tagged with `data-participant="A"`,
`data-participant="B"`, or `data-participant="cross"`.

### Two Browser Tabs

User A and User B must each have an active browser tab with Caroline loaded
and authenticated. The relay manages source identification per tab via the
embed's `tabId`.

### Sequential Execution

1. **User A steps**: Create lobby, enable video, capture audio
2. **Capture lobby ID** from step A2's result
3. **User B steps**: Join lobby using captured ID, enable video, capture audio
4. **Cross-validation**: Poll transcript + canvas, verify 2 participants,
   verify remote video tracks

### Coordination

- User A plays audio first, User B plays audio second (sequential, not parallel)
- Wait for User A's audio to process before User B plays audio
- Cross-validation polls from either user's context

## Test Users

For development/testing, the backend exposes a dev-only user seeding endpoint:

| User | sub | email |
|------|-----|-------|
| A | `aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa` | `user-a@caroline.dev` |
| B | `bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb` | `user-b@caroline.dev` |

Seeded via `POST /api/v1/dev/ensure-user` (non-production only).

## WebMCP Tools

### Dashboard tools (4)
`join_lobby`, `create_lobby`, `terminate_session`, `delete_lobby`

### Lobby tools (21)
`get_lobby_state`, `get_panel_state`, `toggle_mute`, `global_mute`,
`request_unmute`, `consent_mute`, `set_transcription_mode`,
`set_transcription_language`, `set_color_mode`, `toggle_snip_mode`,
`toggle_video`, `get_canvas_shapes`, `get_shape_detail`, `promote_region`,
`delete_shape`, `get_transcript`, `get_caroline_actions`, `play_test_audio`,
`capture_audio`, `get_video_state`, `configure_devices`

### Internal debug tools (4 — hidden from external agents)
`get_debug_state`, `get_automerge_state`, `get_distiller_queue`, `get_lobby_metrics`

### Key tool: capture_audio
Routes a WAV file through the WebRTC microphone pipeline:
1. Fetches WAV file, creates Blob URL
2. Creates `<audio>` element, attaches to DOM, awaits `canplaythrough`
3. Calls `HTMLMediaElement.captureStream()` to get a MediaStream
4. Calls `MediaService.replaceAudioTrack(track)` to swap the WebRTC audio
   producer's source
5. Plays audio, then auto-restores original mic on `ended`

Input: `{ url: "/test-assets/golden-path.wav" }`
Output: `{ success: true, duration: <seconds>, message: "Audio capture started..." }`

## Timing Expectations

| Operation | Expected duration |
|-----------|-------------------|
| MCP session initialization | <1s |
| `tools/list` round-trip (relay stdio + embed WS) | <500ms |
| `tools/call` (synchronous tool) | 100ms-2s |
| `tools/call` (capture_audio) | Returns immediately, audio plays in background |
| Audio playback (golden-path.wav) | ~6s (6.1s file) |
| AssemblyAI transcription | 5-15s after chunk flush |
| Distiller (LLM shapes) | 15-45s after transcription |
| Canvas shape visibility | 30-120s total from audio capture |

## Tips

- **Tool re-discovery**: Always re-discover tools after navigation. The tool
  set changes based on page context. Re-run `webmcp_list_tools` to see the
  active set.
- **Timing**: Wait 2-5s after creating a lobby before re-discovering tools.
  React hooks (`useWebMCPTools`) register asynchronously after mount.
- **Audio timing**: The full audio pipeline (mic → AssemblyAI → Redis →
  distiller → SSE) can take 30-120s. Use generous polling timeouts.
- **Chrome flags for testing**: When manually launching Chrome for audio
  testing, use `--autoplay-policy=no-user-gesture-required` and
  `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream` to
  auto-accept mic/camera permissions. No `--remote-debugging-port` needed.
- **Error recovery**: If a tool call fails with "Tool not found," wait 1s and
  re-discover — the page context may have changed.
- **Debug mode**: For playbooks that use debug tools (settings-debug),
  navigate to the lobby with `?debug=1` in the URL. Debug tools are not
  visible in normal tool lists.
- **Schema reference**: The embedded `<pre data-tool-schema>` blocks in the
  playbook HTML provide authoritative schemas from `@caroline/shared`
  `TOOL_DEFINITIONS`. Use these for context when the intent is ambiguous —
  but always prefer live tool discovery via `tools/list`.
- **Fallback to Vitest**: If you cannot connect to the relay, use
  `pnpm --filter @caroline/web test --run -- test/playbooks/` to run
  playbooks through the Vitest runner which exercises the polyfill directly.
- **Relay commands**:
  - Docker: `node apps/web/e2e/mcp-client.mjs <action> --docker`
  - Local: `node apps/web/e2e/mcp-client.mjs <action> --port 9333`
  - The relay's `webmcp_open_page` tool can open `localhost:5050` in your browser
