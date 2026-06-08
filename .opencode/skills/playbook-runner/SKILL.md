---
name: playbook-runner
description: Use when the user asks to run a WebMCP playbook against a
  deployed Caroline instance — reads intent-based HTML playbooks from
  Docs/playbooks/, discovers WebMCP tools on the live page via the CDP
  bridge, maps intents to tool calls, executes, and validates results.
---

# Playbook Runner

## Available tools and their usage

This skill teaches OpenCode the complete protocol for executing an intent-based HTML
playbook against a live Caroline deployment. No hardcoded tool names or params — the
agent discovers tools dynamically via WebMCP and maps intent descriptions to tool
calls using LLM reasoning.

The browser bridge is `apps/web/e2e/cdp-bridge.mjs` — a **zero-dependency** Node.js
script that communicates with Chrome via raw DevTools Protocol over WebSocket. No
Playwright, no Puppeteer, no browser automation framework. Just CDP.

## Prerequisites

The user must start Chrome with remote debugging enabled:

```bash
# macOS — for local testing with fake audio
/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome \
  --remote-debugging-port=9222 \
  --user-data-dir=/tmp/chrome-playbook \
  --use-fake-ui-for-media-stream \
  --use-fake-device-for-media-stream \
  --use-file-for-fake-audio-capture=/absolute/path/to/test-audio.wav &

# The --use-file-for-fake-audio-capture flag injects the WAV file
# directly into Chrome's fake microphone input, bypassing the need
# for real audio hardware. Use this when testing the transcription
# pipeline without a physical microphone.

# Multi-participant: two instances on different ports
/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome \
  --remote-debugging-port=9222 \
  --user-data-dir=/tmp/chrome-playbook-a \
  --use-fake-ui-for-media-stream \
  --use-fake-device-for-media-stream &
/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome \
  --remote-debugging-port=9223 \
  --user-data-dir=/tmp/chrome-playbook-b \
  --use-fake-ui-for-media-stream \
  --use-fake-device-for-media-stream &
```

Verify with: `curl http://localhost:9222/json`

## Core Protocol

When the user says "run the golden path playbook" or "run the lobby lifecycle
playbook," follow this protocol:

### 1. Read the playbook

Read the playbook HTML from `Docs/playbooks/<name>.playbook.html`.

Extract:
- `data-playbook-name` — playbook identifier
- `data-var` — variables (e.g., `BASE_URL`)
- `data-tool-schema` — embedded JSON Schema for each relevant tool (authoritative
  reference; prefer live discovery via `getTools()` but use these for context)
- `data-step-id` — each step's identifier
- `data-intent` — natural-language description of WHAT to accomplish
- `data-expect` — exact JSON expected result
- `data-expect-contains` — partial JSON subset that must be present
- `data-poll` — polling config (`intervalMs`, `timeoutMs`)
- `data-participant` — A, B, or cross (multi-participant only)

**Variable substitution**: Replace `BASE_URL` with the user-supplied value (default
`http://localhost:5050`).

### 2. Connect to the browser

The bridge script at `apps/web/e2e/cdp-bridge.mjs` communicates with Chrome's
DevTools Protocol. All commands follow this pattern:

```bash
node apps/web/e2e/cdp-bridge.mjs <action> [args...] [--port 9222]
```

First, navigate to the app and wait for the WebMCP polyfill:

```bash
node apps/web/e2e/cdp-bridge.mjs navigate http://localhost:5050
node apps/web/e2e/cdp-bridge.mjs wait-ready
```

Check the current URL to verify page state:

```bash
node apps/web/e2e/cdp-bridge.mjs get-url
```

### 3. Authenticate (JWT bypass)

OAuth redirects cannot be followed programmatically. Use JWT token injection.

Generate a JWT:
- Secret: `caroline-local-secret` (or `JWT_SECRET` env var)
- Payload: `{ sub: '<UUID>', email: '<EMAIL>' }`
- Expiry: 7 days

Inject the token and navigate:

```bash
# Generate token (use node -e or write a small inline script)
TOKEN=$(node -e "
  const jwt = require('jsonwebtoken');
  console.log(jwt.sign(
    { sub: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', email: 'playbook@caroline.dev' },
    'caroline-local-secret',
    { expiresIn: '7d' }
  ));
")

# Set token and navigate to app
node apps/web/e2e/cdp-bridge.mjs navigate http://localhost:5050
node apps/web/e2e/cdp-bridge.mjs set-auth "$TOKEN"
node apps/web/e2e/cdp-bridge.mjs navigate http://localhost:5050

# Wait 2s for auth to propagate
sleep 2

# Verify not on login page
node apps/web/e2e/cdp-bridge.mjs get-url
```

If the URL still contains `/login`, the token may be invalid or the backend auth
endpoint is unreachable. Retry or report the failure.

### 4. Discover tools

```bash
node apps/web/e2e/cdp-bridge.mjs get-tools
```

Output: `[{ name, description, inputSchema }, ...]`. These are the tools the agent
can call. The tool list changes based on the current page context:
- Login page: `authenticate`
- Dashboard: `create_lobby`, `join_lobby`, `terminate_session`, `delete_lobby`
- Lobby: `get_canvas_shapes`, `toggle_video`, `get_transcript`, `play_test_audio`, etc.

**Re-discover tools after navigation.** If a step causes a page change (e.g.,
creating a lobby navigates from dashboard to `/lobby/:id`), re-run `get-tools`.

### 5. Map intent to tool

For each step, read the `data-intent` text. This describes WHAT to do, not HOW.

Example intents:
- "Turn on the video camera"
- "Create a new whiteboard lobby named Golden Path Test"
- "Verify the floating panels are present: Participants panel on the left, Transcript
  panel on the right"

Your job: match the intent to the best tool by reasoning over:
1. Tool names — exact or semantic match
2. Tool descriptions — what each tool does
3. Input schemas — what parameters each tool accepts
4. Embedded schemas in the playbook HTML (`<pre data-tool-schema="...">`)

**Extract parameters from the intent text.** For example, intent "Create a new
whiteboard lobby named Golden Path Test" → tool `create_lobby` with param
`{ name: "Golden Path Test" }`. Intent "Turn on the video camera" → tool
`toggle_video` (which toggles — check current state first if possible).

**If ambiguous, list candidates with rationale.** Choose the best match. If unsure,
prefer tools with names that contain keywords from the intent.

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
| video state, camera status | `get_video_state` |
| debug, internal state | `get_debug_state` |
| automerge, doc dump | `get_automerge_state` |
| distiller queue, job queue | `get_distiller_queue` |
| metrics, performance | `get_lobby_metrics` |

### 6. Execute the tool

```bash
node apps/web/e2e/cdp-bridge.mjs execute <toolName> '<jsonParams>'
```

Example:
```bash
node apps/web/e2e/cdp-bridge.mjs execute create_lobby '{"name":"Golden Path Test"}'
node apps/web/e2e/cdp-bridge.mjs execute toggle_video '{}'
node apps/web/e2e/cdp-bridge.mjs execute get_transcript '{"limit":50}'
```

The bridge returns the tool's result as JSON on stdout. Parse the output with `JSON.parse()`.

**Error handling:**
- If the bridge exits with code 1, check stderr for the error message (JSON with
  `error` key)
- If the tool is not found ("Tool not found: X"), re-discover tools — the page
  context may have changed
- If `modelContext` is not available, wait 2s and retry — the polyfill may still be
  loading after navigation
- If the bridge times out (30s), the page may be unresponsive

**After navigation (lobby creation, join, etc.):**
```bash
# Wait for lobby tools to register
node apps/web/e2e/cdp-bridge.mjs wait-ready --timeout 15000

# Re-discover tools in the new context
node apps/web/e2e/cdp-bridge.mjs get-tools
```

### 7. Validate the result

Check `data-expect`, `data-expect-contains`, and `data-poll` on the step element:

**`data-expect`** — Exact match. Compare the bridge output JSON with the expected
value (deep equal via Python `json.loads()` comparison or write a small Node script).

**`data-expect-contains`** — Partial match. Every key/value in the expected object
must exist in the result (recursive). For arrays, each expected element must match
at least one element in the result array.

**Special URL keys:**
- `url_not_contains` — run `get-url` and verify the URL does not contain the string
- `url_contains` — run `get-url` and verify the URL contains the string

**`data-poll`** — Polling loop. When present (e.g., `{"intervalMs": 2000,
"timeoutMs": 60000}`):

```bash
# Bash polling pattern
START=$(date +%s)
TIMEOUT_MS=60000
INTERVAL_MS=2000
while true; do
  RESULT=$(node apps/web/e2e/cdp-bridge.mjs execute get_transcript '{"limit":50}')
  echo "$RESULT"
  # Check if result contains expected content (using jq or inline script)
  if echo "$RESULT" | node -e "
    const data = JSON.parse(require('fs').readFileSync('/dev/stdin','utf8'));
    const entries = data.entries || [];
    if (entries.length > 0) process.exit(0);
    process.exit(1);
  "; then
    echo "Poll condition met"
    break
  fi
  NOW=$(date +%s)
  ELAPSED=$(( (NOW - START) * 1000 ))
  if [ $ELAPSED -ge $TIMEOUT_MS ]; then
    echo "Poll timed out"
    break
  fi
  sleep $(( INTERVAL_MS / 1000 ))
done
```

Polling is used for async operations: transcription (takes 5-15s for AssemblyAI
round-trip) and canvas shapes (distiller polls Redis every 15s, LLM call takes
additional time). The golden path playbook uses polling for both transcript and
canvas steps.

### 8. Report results

For each step, output:

```
Step N: [intent text]
  Tool: <tool_name>
  Params: <JSON>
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

## Authentication Workflow

### JWT Token Generation

```bash
TOKEN=$(node -e "
  const jwt = require('jsonwebtoken');
  console.log(jwt.sign(
    { sub: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', email: 'playbook@caroline.dev' },
    process.env.JWT_SECRET || 'caroline-local-secret',
    { expiresIn: '7d' }
  ));
")
```

### Token Injection

```bash
node apps/web/e2e/cdp-bridge.mjs navigate http://localhost:5050
node apps/web/e2e/cdp-bridge.mjs set-auth "$TOKEN"
node apps/web/e2e/cdp-bridge.mjs navigate http://localhost:5050
sleep 2
```

Verify: `get-url` output does not contain `/login`. If it does, the token may be
invalid or the backend auth endpoint is unreachable.

### Multi-Participant Tokens

For the multi-participant playbook, use distinct tokens:
- User A: `sub: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'`, `email: 'user-a@caroline.dev'`
- User B: `sub: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'`, `email: 'user-b@caroline.dev'`

Each participant uses a separate Chrome instance on a different debugging port.

## Multi-Participant Protocol

The multi-participant playbook has steps tagged with `data-participant="A"`,
`data-participant="B"`, or `data-participant="cross"`.

### Two Chrome Instances

User must start two Chrome instances on different ports:

```bash
# Instance A (port 9222) — User A
/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome \
  --remote-debugging-port=9222 \
  --user-data-dir=/tmp/chrome-playbook-a &

# Instance B (port 9223) — User B
/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome \
  --remote-debugging-port=9223 \
  --user-data-dir=/tmp/chrome-playbook-b &
```

Use `--port 9222` for User A, `--port 9223` for User B.

### Sequential Execution

1. **Auth both users**: Set tokens via `set-auth` on each port
2. **User A steps**: Execute with `--port 9222` (create lobby, enable video, play audio)
3. **Capture lobby ID** from step A2's result
4. **User B steps**: Execute with `--port 9223` (join lobby using captured ID,
   enable video, play audio)
5. **Cross-validation**: Execute with `--port 9222` (poll transcript + canvas from
   User A's context, verify 2 participants)

### Coordination

- User A plays audio first, User B plays audio second (sequential, not parallel)
- Wait for User A's audio to process before User B plays audio (monitor transcript)
- Cross-validation polls from User A's context — User A can see both participants'
  transcript entries and canvas shapes via SSE

## CDP Bridge Reference

The bridge at `apps/web/e2e/cdp-bridge.mjs` supports these actions:

| Action | Args | Description |
|--------|------|-------------|
| `get-tools` | — | List all registered WebMCP tools with schemas |
| `execute` | `<name> <jsonParams>` | Call a tool's execute() function |
| `navigate` | `<url>` | Set window.location.href to the given URL |
| `set-auth` | `<jwt>` | Write the JWT to localStorage as `caroline_token` |
| `wait-ready` | `--timeout <ms>` | Poll until document.modelContext polyfill is active |
| `get-url` | — | Return the current window.location.href |

All actions accept `--port <n>` (default 9222).

## Example: Full Golden Path Execution

User says: "run the golden path playbook against localhost:5050"

1. **Ensure Chrome is running** with `--remote-debugging-port=9222` and Caroline is
   deployed at `http://localhost:5050`.

2. **Read**: Open `Docs/playbooks/golden-path.playbook.html`. Extract 7 steps.

3. **Connect & Auth**:
   ```bash
   TOKEN=$(node -e "const jwt = require('jsonwebtoken'); console.log(jwt.sign({sub:'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',email:'playbook@caroline.dev'},'caroline-local-secret',{expiresIn:'7d'}))")
   node apps/web/e2e/cdp-bridge.mjs navigate http://localhost:5050
   node apps/web/e2e/cdp-bridge.mjs set-auth "$TOKEN"
   node apps/web/e2e/cdp-bridge.mjs navigate http://localhost:5050
   sleep 2
   ```

4. **Verify auth**: `node apps/web/e2e/cdp-bridge.mjs get-url` — should not contain `/login`.

5. **Step 1 — Create lobby**: Discover tools → find `create_lobby`. Execute:
   ```bash
   node apps/web/e2e/cdp-bridge.mjs execute create_lobby '{"name":"Golden Path Test"}'
   ```
   Parse result. Verify `result.name` contains `"Golden Path Test"`. The app
   auto-navigates to the new lobby.

6. **Wait for lobby tools**:
   ```bash
   node apps/web/e2e/cdp-bridge.mjs wait-ready
   node apps/web/e2e/cdp-bridge.mjs get-tools
   ```

7. **Step 2 — Panel state**: From discovered tools, find `get_panel_state`. Execute.
   Verify result contains participants panel (left) and transcript panel (right).

8. **Step 3 — Toggle video**: Execute `toggle_video '{}'`. Verify `result.active === true`.

9. **Step 4 — Play audio**: Execute `play_test_audio '{"url":"/test-assets/golden-path.wav"}'`.
   Verify `result.success === true`.

10. **Step 5 — Transcript poll**: Execute `get_transcript '{"limit":50}'` in a polling
    loop (2s interval, 60s timeout). Parse result, check `entries` array for
    non-empty content. Exit loop when entries appear or timeout.

11. **Step 6 — Canvas poll**: Execute `get_canvas_shapes '{}'` in a polling loop
    (3s interval, 120s timeout). Parse result, check `shapes` array for content.
    This takes longer (distiller polls Redis every 15s + LLM call).

12. **Report**: Output per-step results and summary table.

## Tips

- **Tool re-discovery**: Always re-discover tools after navigation. The tool set
  changes based on page context. `get_tools` on login returns only `authenticate`;
  on dashboard returns `create_lobby` etc.; in lobby returns `get_canvas_shapes` etc.
- **Timing**: Wait 2s after creating a lobby before `wait-ready`. React hooks
  (`useWebMCPTools`) register asynchronously after mount.
- **Audio timing**: The full audio pipeline (mic → AssemblyAI → Redis → distiller →
  SSE) can take 30-120s. Use generous polling timeouts.
- **Fake audio for testing**: When no real microphone is available, start Chrome with
  `--use-file-for-fake-audio-capture=/path/to/test-audio.wav`. This injects the WAV
  file directly into Chrome's fake microphone stream, enabling transcription testing
  without physical audio hardware. Combine with `--use-fake-ui-for-media-stream` and
  `--use-fake-device-for-media-stream` to auto-accept mic/camera permissions.
- **Error recovery**: If a tool call fails with "Tool not found," wait 1s and
  re-discover — the page context may have changed.
- **Debug mode**: For playbooks that use debug tools (settings-debug), pass
  `?debug=1` in the lobby URL when navigating.
- **Schema reference**: The embedded `<pre data-tool-schema>` blocks in the playbook
  HTML provide authoritative schemas from `@caroline/shared` `TOOL_DEFINITIONS`.
  Use these for context when the intent is ambiguous — but always prefer live tool
  discovery via `get-tools`.
