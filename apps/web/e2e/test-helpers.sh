#!/usr/bin/env bash
# test-helpers.sh — Reusable shell functions for Caroline e2e playbook execution.
# Source this file, then use the functions.
#
# Usage:
#   source apps/web/e2e/test-helpers.sh
#   launch_chrome 9222 playbook
#   ensure_users
#   auth_both 9222
#   LOBBY_ID=$(create_lobby "Test" 9222)
#   join_lobby "$LOBBY_ID" 9222
#   poll_transcript 0 90 5

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
CDP_BRIDGE="${SCRIPT_DIR}/cdp-bridge.mjs"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"
BACKEND_URL="${BACKEND_URL:-http://localhost:4050}"
WEB_URL="${WEB_URL:-http://localhost:5050}"

node_cdp() {
  node --experimental-websocket "$CDP_BRIDGE" "$@"
}

# ─── Chrome management ─────────────────────────────────────────

# ── BlackHole virtual audio loopback ────────────────────────────

BLACKHOLE_INPUT_DEVICE="BlackHole 2ch"
BLACKHOLE_OUTPUT_DEVICE="BlackHole 2ch"
ORIGINAL_INPUT_DEVICE=""
ORIGINAL_OUTPUT_DEVICE=""
BLACKHOLE_AVAILABLE=false

detect_blackhole() {
  if system_profiler SPAudioDataType 2>/dev/null | grep -q "BlackHole 2ch"; then
    BLACKHOLE_AVAILABLE=true
    return 0
  fi
  echo "WARNING: BlackHole 2ch not found. Install: brew install blackhole-2ch" >&2
  echo "Audio pipeline e2e tests will use fake device (silence) instead." >&2
  BLACKHOLE_AVAILABLE=false
  return 1
}

setup_blackhole_audio() {
  detect_blackhole || return 1

  # Save current devices
  ORIGINAL_INPUT_DEVICE=$(SwitchAudioSource -t input -c 2>/dev/null || echo "")
  ORIGINAL_OUTPUT_DEVICE=$(SwitchAudioSource -t output -c 2>/dev/null || echo "")

  # Set BlackHole as system default input AND output
  # Audio played to BlackHole output loops back to BlackHole input
  SwitchAudioSource -t input -s "$BLACKHOLE_INPUT_DEVICE" 2>/dev/null
  SwitchAudioSource -t output -s "$BLACKHOLE_OUTPUT_DEVICE" 2>/dev/null

  echo "BlackHole audio: input=$(SwitchAudioSource -t input -c) output=$(SwitchAudioSource -t output -c)" >&2
}

restore_audio_device() {
  if [ -n "$ORIGINAL_INPUT_DEVICE" ]; then
    SwitchAudioSource -t input -s "$ORIGINAL_INPUT_DEVICE" 2>/dev/null
  fi
  if [ -n "$ORIGINAL_OUTPUT_DEVICE" ]; then
    SwitchAudioSource -t output -s "$ORIGINAL_OUTPUT_DEVICE" 2>/dev/null
  fi
  echo "Audio restored: input=$(SwitchAudioSource -t input -c) output=$(SwitchAudioSource -t output -c)" >&2
}

route_audio_to_blackhole() {
  local wav_path="${1}"
  if [ ! -f "$wav_path" ]; then
    echo "ERROR: Audio file not found: $wav_path" >&2
    return 1
  fi

  if [ "$BLACKHOLE_AVAILABLE" = true ]; then
    # With BlackHole as default output, ffplay routes audio through the loopback
    echo "Playing $wav_path through BlackHole loopback..."
    ffplay -nodisp -autoexit -loglevel quiet "$wav_path" 2>/dev/null
    echo "Audio playback complete"
  else
    # Fallback: use afplay for speaker-only (no loopback)
    echo "BlackHole unavailable — playing through speakers only (no mic capture)"
    afplay "$wav_path" 2>/dev/null
  fi
}

# Kill Chrome process listening on a specific debug port
kill_chrome_port() {
  local port="$1"
  local pid
  pid=$(lsof -ti "tcp:${port}" -sTCP:LISTEN 2>/dev/null)
  if [ -n "$pid" ]; then
    kill "$pid" 2>/dev/null || true
    sleep 1
  fi
}

launch_chrome() {
  local port="${1:-9222}"
  local name="${2:-playbook}"
  local chrome_app="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

  # Quit existing Chrome with this specific debug port
  kill_chrome_port "$port" 2>/dev/null || true
  sleep 1

  # Set up BlackHole audio loopback for real audio pipeline testing
  setup_blackhole_audio 2>/dev/null || true

  mkdir -p /tmp/chrome-cdp-"${name}"-"$$"

  if [ "$BLACKHOLE_AVAILABLE" = true ]; then
    # Real audio path: BlackHole loopback device as system mic.
    nohup "$chrome_app" \
      --remote-debugging-port="${port}" \
      --no-first-run \
      --no-default-browser-check \
      --disable-features=SigninPromo \
      --disable-background-networking \
      --disable-session-crashed-bubble \
      --disable-restore-session-state \
      --autoplay-policy=no-user-gesture-required \
      --use-fake-ui-for-media-stream \
      --no-sandbox \
      --user-data-dir=/tmp/chrome-cdp-"${name}"-"$$" \
      "${WEB_URL}" \
      > /dev/null 2>/tmp/chrome-stderr-"${name}".log &
  else
    local fake_audio="${FAKE_AUDIO_WAV:-${REPO_ROOT}/apps/web/public/test-assets/golden-path.wav}"
    nohup "$chrome_app" \
      --remote-debugging-port="${port}" \
      --no-first-run \
      --no-default-browser-check \
      --disable-features=SigninPromo \
      --disable-background-networking \
      --autoplay-policy=no-user-gesture-required \
      --use-fake-ui-for-media-stream \
      --use-fake-device-for-media-stream \
      --use-file-for-fake-audio-capture="${fake_audio}" \
      --disable-session-crashed-bubble \
      --disable-restore-session-state \
      --no-sandbox \
      --user-data-dir=/tmp/chrome-cdp-"${name}"-"$$" \
      "${WEB_URL}" \
      > /dev/null 2>/tmp/chrome-stderr-"${name}".log &
  fi
  CHROME_PID=$!
  disown $CHROME_PID 2>/dev/null || true
  echo $CHROME_PID > /tmp/chrome-cdp-"${name}"-"$$".pid

  # Wait for Chrome to be reachable
  for i in $(seq 1 30); do
    if curl -s "http://localhost:${port}/json" > /dev/null 2>&1; then
      echo "Chrome ready on port ${port}" >&2
      return 0
    fi
    sleep 1
  done
  echo "ERROR: Chrome failed to start on port ${port}" >&2
  return 1
}

chrome_stderr_errors() {
  local name="${1:-playbook}"
  if grep -i "error\|simple_sources" /tmp/chrome-stderr-"${name}".log 2>/dev/null; then
    return 1
  fi
  return 0
}

# ─── Page management ───────────────────────────────────────────

ensure_pages() {
  local count="${1:-2}"
  local port="${2:-9222}"
  # Count current pages via CDP
  local pages
  pages=$(curl -s "http://localhost:${port}/json" | python3 -c "import sys,json; print(len([t for t in json.load(sys.stdin) if t.get('type')=='page']))" 2>/dev/null || echo "0")
  local attempts=0
  while [ "$pages" -lt "$count" ] && [ "$attempts" -lt 10 ]; do
    attempts=$((attempts + 1))
    # Try to create a new tab via CDP /json/new endpoint (PUT for Chrome 149+)
    curl -s -X PUT "http://localhost:${port}/json/new?url=${WEB_URL}" > /dev/null 2>&1 || true
    sleep 2
    pages=$(curl -s "http://localhost:${port}/json" | python3 -c "import sys,json; print(len([t for t in json.load(sys.stdin) if t.get('type')=='page']))" 2>/dev/null || echo "0")
  done
  if [ "$pages" -lt "$count" ]; then
    echo "WARNING: Only ${pages}/${count} pages available after ${attempts} attempts" >&2
  fi
}

# ─── Auth ───────────────────────────────────────────────────────

ensure_users() {
  node_cdp ensure-users "$BACKEND_URL"
}

generate_token() {
  local sub="${1}"
  local email="${2}"
  local result
  result=$(node_cdp generate-jwt "$sub" "$email")
  echo "$result" | python3 -c "import sys,json; print(json.load(sys.stdin)['jwt'])"
}

auth_tab() {
  local idx="${1:-0}"
  local token="${2}"
  local port="${3:-9222}"

  node_cdp navigate "${WEB_URL}" --port "$port" --page-index "$idx"
  sleep 2
  node_cdp set-auth "$token" --port "$port" --page-index "$idx"
  sleep 1
  node_cdp navigate "${WEB_URL}" --port "$port" --page-index "$idx"
  sleep 3

  # Wait for WebMCP polyfill
  node_cdp wait-ready --port "$port" --page-index "$idx" --timeout 30000
}

auth_both() {
  local port_a="${1:-9222}"
  local port_b="${2:-9223}"

  ensure_users > /dev/null 2>&1 || true

  local TOKEN_A
  TOKEN_A=$(generate_token "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa" "user-a@caroline.dev")
  auth_tab 0 "$TOKEN_A" "$port_a" 2>/dev/null || echo "{\"warning\":\"auth_tab 0 retrying...\"}" >&2

  sleep 5

  local TOKEN_B
  TOKEN_B=$(generate_token "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb" "user-b@caroline.dev")
  auth_tab 0 "$TOKEN_B" "$port_b" 2>/dev/null || echo "{\"warning\":\"auth_tab 1 retrying...\"}" >&2
}

# ─── Lobby ──────────────────────────────────────────────────────

create_lobby() {
  local name="${1:-Test Lobby}"
  local port="${2:-9222}"
  local result
  result=$(node_cdp execute create_lobby "{\"name\":\"$name\"}" --port "$port" --page-index 0 2>/dev/null)
  echo "$result" | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])"
}

join_lobby() {
  local lobby_id="${1}"
  local port="${2:-9222}"
  local page_index="${3:-0}"
  local result
  result=$(node_cdp execute join_lobby "{\"lobbyId\":\"$lobby_id\"}" --port "$port" --page-index "$page_index" 2>/tmp/end-poem-join_lobby-stderr.log)
  local exit_code=$?

  if [ $exit_code -ne 0 ]; then
    echo "ERROR: join_lobby CDP call failed (exit $exit_code). Stderr:" >&2
    cat /tmp/end-poem-join_lobby-stderr.log >&2
    return 1
  fi

  if echo "$result" | python3 -c "import sys,json; d=json.load(sys.stdin); sys.exit(0 if d.get('error') else 1)" 2>/dev/null; then
    local err_msg
    err_msg=$(echo "$result" | python3 -c "import sys,json; print(json.load(sys.stdin).get('error',''))" 2>/dev/null)
    echo "ERROR: join_lobby failed: $err_msg" >&2
    return 1
  fi

  echo "$result"
}

# ─── Tool execution ─────────────────────────────────────────────

execute() {
  local tool="${1}"
  local EMPTY_JSON='{}'
  local params="${2:-$EMPTY_JSON}"
  local idx="${3:-0}"
  local port="${4:-9222}"
  local timeout="${5:-60000}"
  node_cdp execute "$tool" "$params" --port "$port" --page-index "$idx" --timeout "$timeout"
}

get_tools() {
  local idx="${1:-0}"
  local port="${2:-9222}"
  node_cdp get-tools --port "$port" --page-index "$idx"
}

get_url() {
  local idx="${1:-0}"
  local port="${2:-9222}"
  node_cdp get-url --port "$port" --page-index "$idx"
}

capture_audio() {
  local url="${1:-/test-assets/golden-path.wav}"
  local idx="${2:-0}"
  local port="${3:-9222}"

  local tools
  tools=$(node_cdp get-tools --port "$port" --page-index "$idx" 2>/dev/null)
  if echo "$tools" | python3 -c "import sys,json; sys.exit(0 if 'capture_audio' in json.dumps(json.load(sys.stdin)['tools']) else 1)" 2>/dev/null; then
    node_cdp execute capture_audio "{\"url\":\"$url\"}" --port "$port" --page-index "$idx" 2>/dev/null
  else
    node_cdp execute play_test_audio "{\"url\":\"$url\"}" --port "$port" --page-index "$idx" 2>/dev/null
  fi

  # Also route audio through BlackHole loopback for real mic capture
  if [ "$BLACKHOLE_AVAILABLE" = true ]; then
    local wav_file="${REPO_ROOT:-.}/apps/web/public${url}"
    if [ -f "$wav_file" ]; then
      echo "Routing audio through BlackHole loopback..."
      ffplay -nodisp -autoexit -loglevel quiet "$wav_file" 2>/dev/null &
      echo "Audio playback started (pid $!)"
    fi
  fi
}

play_test_audio() {
  local url="${1:-/test-assets/golden-path.wav}"
  local idx="${2:-0}"
  local port="${3:-9222}"
  node_cdp execute play_test_audio "{\"url\":\"$url\"}" --port "$port" --page-index "$idx"

  # Also route audio through BlackHole loopback for real mic capture
  if [ "$BLACKHOLE_AVAILABLE" = true ]; then
    local wav_file="${REPO_ROOT:-.}/apps/web/public${url}"
    if [ -f "$wav_file" ]; then
      echo "Routing audio through BlackHole loopback..."
      ffplay -nodisp -autoexit -loglevel quiet "$wav_file" 2>/dev/null &
      echo "Audio playback started (pid $!)"
    fi
  fi
}

# ─── Polling ────────────────────────────────────────────────────

poll() {
  local tool="${1}"
  local EMPTY_JSON='{}'
  local params="${2:-$EMPTY_JSON}"
  local idx="${3:-0}"
  local timeout_s="${4:-60}"
  local interval_s="${5:-3}"
  local predicate="${6}"
  local port="${7:-9222}"

  local deadline
  deadline=$(($(date +%s) + timeout_s))

  while [ "$(date +%s)" -lt "$deadline" ]; do
    local result
    result=$(node_cdp execute "$tool" "$params" --port "$port" --page-index "$idx" 2>/dev/null || echo '{"error":"execution failed"}')

    if [ -n "$predicate" ]; then
      # Predicate is a python expression that operates on 'data' (parsed JSON)
      if echo "$result" | python3 -c "
import sys, json
try:
    data = json.load(sys.stdin)
except:
    sys.exit(1)
if $predicate:
    sys.exit(0)
else:
    sys.exit(1)
" 2>/dev/null; then
        echo "$result"
        return 0
      fi
    else
      echo "$result"
    fi
    sleep "$interval_s"
  done
  echo '{"error":"poll timeout"}'  >&2
  return 1
}

poll_transcript() {
  local idx="${1:-0}"
  local timeout_s="${2:-90}"
  local interval_s="${3:-5}"
  local port="${4:-9222}"
  poll get_transcript '{"limit":50}' "$idx" "$timeout_s" "$interval_s" "len(data.get('entries',[]) or data.get('content',[])) > 0" "$port"
}

poll_canvas() {
  local idx="${1:-0}"
  local timeout_s="${2:-180}"
  local interval_s="${3:-15}"
  local port="${4:-9222}"
  poll get_canvas_shapes '{}' "$idx" "$timeout_s" "$interval_s" "len(data.get('shapes',[]) or data.get('content',[])) > 0" "$port"
}

panel_state() {
  local idx="${1:-0}"
  local port="${2:-9222}"
  node_cdp execute get_panel_state '{}' --port "$port" --page-index "$idx"
}

toggle_mute() {
  local idx="${1:-0}"
  local port="${2:-9222}"
  node_cdp execute toggle_mute '{}' --port "$port" --page-index "$idx"
}

toggle_video() {
  local idx="${1:-0}"
  local port="${2:-9222}"
  node_cdp execute toggle_video '{}' --port "$port" --page-index "$idx"
}

# ─── Full two-player playbook ───────────────────────────────────

run_two_player_playbook() {
  local port_a="${1:-9222}"
  local port_b="${2:-9223}"
  local name="${3:-full-e2e}"

  echo "=== Launching Chrome (Tab 0) ==="
  launch_chrome "$port_a" "${name}-tab0" || return 1

  echo "=== Launching Chrome (Tab 1) ==="
  launch_chrome "$port_b" "${name}-tab1" || return 1

  echo "=== Authenticating both users ==="
  auth_both "$port_a" "$port_b" || return 1

  echo "=== Creating lobby ==="
  local LOBBY_ID
  LOBBY_ID=$(create_lobby "E2E Test $(date +%H%M%S)" "$port_a")
  if [ -z "$LOBBY_ID" ]; then
    echo "ERROR: Failed to create lobby" >&2
    return 1
  fi
  echo "Lobby created: $LOBBY_ID"

  echo "=== Joining lobby (tab 1) ==="
  join_lobby "$LOBBY_ID" "$port_b"
  sleep 3

  echo "=== Panel states ==="
  echo "Tab 0:"
  panel_state 0 "$port_a" || true
  echo "Tab 1:"
  panel_state 0 "$port_b" || true

  echo "=== Capturing audio (tab 0) ==="
  capture_audio "/test-assets/golden-path.wav" 0 "$port_a"
  sleep 3

  echo "=== Capturing audio (tab 1) ==="
  capture_audio "/test-assets/golden-path.wav" 0 "$port_b"

  echo "=== Polling transcript (tab 0) ==="
  poll_transcript 0 90 5 "$port_a" && echo "Transcript OK" || echo "Transcript TIMEOUT"

  echo "=== Polling canvas (tab 0) ==="
  poll_canvas 0 180 15 "$port_a" && echo "Canvas OK" || echo "Canvas TIMEOUT"

  echo "=== Restoring audio ==="
  restore_audio_device 2>/dev/null || true

  echo "=== Playbook complete ==="
}

# ─── Single-player golden path ──────────────────────────────────

run_golden_path() {
  local port="${1:-9222}"
  local name="${2:-golden}"

  echo "=== Launching Chrome ==="
  launch_chrome "$port" "$name" || return 1

  echo "=== Setting up user ==="
  ensure_users > /dev/null 2>&1 || true
  local TOKEN
  TOKEN=$(generate_token "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa" "user-a@caroline.dev")
  auth_tab 0 "$TOKEN" "$port"

  echo "=== Creating lobby ==="
  local LOBBY_ID
  LOBBY_ID=$(create_lobby "Golden Path Test" "$port")
  if [ -z "$LOBBY_ID" ]; then
    echo "ERROR: Failed to create lobby" >&2
    return 1
  fi
  echo "Lobby created: $LOBBY_ID"

  echo "=== Capturing audio ==="
  capture_audio "/test-assets/golden-path.wav" 0 "$port"

  echo "=== Polling transcript ==="
  poll_transcript 0 60 5 "$port"

  echo "=== Polling canvas ==="
  poll_canvas 0 120 15 "$port"

  echo "=== Restoring audio ==="
  restore_audio_device 2>/dev/null || true

  echo "=== Golden path complete ==="
}

echo "test-helpers.sh loaded" >&2
