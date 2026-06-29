#!/usr/bin/env bash
# end-poem-playbook.sh — Two-client End Poem distiller stress test.
# Sources test-helpers.sh and orchestrates interleaved capture_audio
# playback through two Chrome tabs to stress-test the distiller pipeline.
#
# Prerequisites:
#   Application stack running via Docker:
#     docker compose up -d --build
#   WAVs generated:
#     node apps/web/test-assets/end-poem/generate.mjs
#   Test assets volume-mounted in Docker (see docker-compose.yml web.volumes).
#   Chrome with autoplay enabled (launched by coordinator).
#
# Usage:
#   bash apps/web/e2e/end-poem-playbook.sh          # ~25-turn short mode (default, ~5 min)
#   bash apps/web/e2e/end-poem-playbook.sh --long   # 76-turn full run (~12 min)
#
# Output:
#   JSON result bundle to stdout (also written to /tmp/end-poem-result.json)
#   Real-time progress events to $END_POEM_PROGRESS_FILE (default: /tmp/end-poem-progress.jsonl)
#   Human-readable log to stderr (redirect to /tmp/end-poem-stderr.log for background runs)

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"

# Source shared helpers
source "${SCRIPT_DIR}/test-helpers.sh" >&2

# Temp file tracking for cleanup
TEMP_FILES=()

cleanup() {
  restore_audio_device 2>/dev/null || true
  for f in "${TEMP_FILES[@]:-}"; do
    rm -f "$f" 2>/dev/null || true
  done
  # Clean up lobby to prevent Redis stream accumulation
  if [ -n "${LOBBY_ID:-}" ]; then
    curl -s -X DELETE "${BACKEND_URL}/api/v1/lobby/${LOBBY_ID}" \
      -H "Authorization: Bearer ${AUTH_TOKEN:-}" > /dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

track_temp() {
  TEMP_FILES+=("$1")
}

# ─── Configuration ─────────────────────────────────────────────
PORT_A=9222
PORT_B=9223
DRY_RUN=false
DEBUG_MODE=false
LONG_MODE=false
PIPELINE_ONLY=false
RUBRIC_ONLY=false
MODE="default"
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=true ;;
    --debug) DEBUG_MODE=true ;;
    --long) LONG_MODE=true; MODE="long" ;;
    --pipeline-only) PIPELINE_ONLY=true; MODE="pipeline-only" ;;
    --rubric-only) RUBRIC_ONLY=true; MODE="rubric-only" ;;
  esac
done

RUN_ID="${END_POEM_RUN_ID:-$(date +%Y%m%d-%H%M%S)}"
ERR_DIR="${END_POEM_ERR_DIR:-/tmp/end-poem-${RUN_ID}/stderr}"
mkdir -p "$ERR_DIR"

# Default: short mode (~25 turns, ~5 min)
MANIFEST_FILE="manifest.json"
GAP_SECONDS=0.5
MAX_SNAPSHOTS=20
POST_PLAYBACK_WAIT=60

if [ "$LONG_MODE" = true ]; then
  MANIFEST_FILE="manifest-long.json"
  GAP_SECONDS=1.5
  MAX_SNAPSHOTS=20
  POST_PLAYBACK_WAIT=90
fi

MANIFEST_PATH="${REPO_ROOT}/apps/web/public/test-assets/end-poem/${MANIFEST_FILE}"
RESULT_PATH=$(mktemp /tmp/end-poem-result-XXXXX.json)
track_temp "$RESULT_PATH"
PROGRESS_FILE="${END_POEM_PROGRESS_FILE:-/tmp/end-poem-progress.jsonl}"

# Use silent WAV for fake audio capture to avoid golden-path.wav
# leaking into the distiller pipeline during inter-turn gaps.
export FAKE_AUDIO_WAV="${REPO_ROOT}/apps/web/public/test-assets/silence.wav"

# ─── Helpers ────────────────────────────────────────────────────
log() {
  echo "[$(date +%H:%M:%S)] $*" >&2
}

progress_write() {
  python3 -c "
import json, sys, os
try:
    events = sys.argv[1:]
    obj = {}
    for e in events:
        k, v = e.split('=', 1)
        # Try numeric conversion
        try:
            if '.' in v: obj[k] = float(v)
            else: obj[k] = int(v)
        except ValueError:
            obj[k] = v
    from datetime import datetime, timezone
    obj['timestamp'] = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    with open(os.environ.get('END_POEM_PROGRESS_FILE', '/tmp/end-poem-progress.jsonl'), 'a') as f:
        f.write(json.dumps(obj, separators=(',', ':')) + '\n')
except Exception as ex:
    import sys; print(f'progress_write error: {ex}', file=sys.stderr)
" "$@"
}

# Strip shape props to essential fields for result bundling.
# Keeps id, type (detected from props/ID), text, and props.name.
# Removes richText (ProseMirror trees), coordinate arrays, and style objects.
strip_shapes() {
  python3 -c "
import sys, json

def detect_type(s):
    'Detect actual shape type from props or ID naming convention.'
    sid = s.get('id', '')
    props = s.get('props', {}) if isinstance(s.get('props'), dict) else {}
    # Arrow detection: props have arrowhead or start/end handles, or ID contains 'arrow'
    if 'arrowheadEnd' in props or 'arrowheadStart' in props:
        return 'arrow'
    if isinstance(props.get('start'), dict) and isinstance(props.get('end'), dict):
        return 'arrow'
    # Frame detection: props have a name and the shape is a container
    if isinstance(props.get('name'), str) and len(props.get('name', '')) > 0:
        return 'frame'
    # ID-based fallbacks
    if 'arrow' in sid.lower():
        return 'arrow'
    if 'frame' in sid.lower():
        return 'frame'
    if 'conn' in sid.lower():
        return 'arrow'
    # Default: concept/text
    return 'text'

data = json.load(sys.stdin)
raw = data.get('shapes', data) if isinstance(data, dict) else data
if not isinstance(raw, list):
    raw = raw.get('shapes', []) if isinstance(raw, dict) else []
stripped = []
for s in raw:
    entry = {'id': s.get('id', ''), 'type': detect_type(s)}
    props = s.get('props', {})
    if isinstance(props, dict):
        kept = {}
        if isinstance(props.get('text'), str):
            kept['text'] = props['text']
        if isinstance(props.get('name'), str):
            kept['name'] = props['name']
        if kept:
            entry['props'] = kept
    if isinstance(s.get('text'), str):
        entry['text'] = s['text']
    stripped.append(entry)
json.dump({'shapes': stripped}, sys.stdout)
"
}

# Clear progress file at start
rm -f "$PROGRESS_FILE"

execute_audio_capture() {
  local params="$1"
  local tab="$2"
  local port="$3"

  if [ "$DEBUG_MODE" = true ]; then
    execute capture_audio "$params" "$tab" "$port" || echo '{"error":"execution failed"}'
  else
    local errfile
    errfile=$(mktemp)
    local result
    result=$(execute capture_audio "$params" "$tab" "$port" 2>>"${ERR_DIR}/execute_audio_capture.log" || echo "{\"error\":\"$(tr '\n' ' ' < "$errfile" | sed 's/"/\\"/g' | cut -c1-200)\"}")
    rm -f "$errfile"
    echo "$result"
  fi
}

# ─── Rubric-Only Mode: skip all Chrome/CDP/audio, run Vitest distiller playbook ───
if [ "$RUBRIC_ONLY" = true ]; then
  log "=== Rubric-Only Mode: running Vitest distiller playbook ==="
  progress_write event=start mode="rubric-only"
  RESULT=$(cd "$REPO_ROOT" && pnpm --filter @caroline/web test --run apps/web/src/test/playbooks/end-poem-distiller.playbook.ts 2>>"${ERR_DIR}/rubric-only.log") || {
    log "Rubric-only test failed"
    progress_write event=error message="rubric-only failed"
    exit 1
  }
  log "Rubric-only test passed"
  progress_write event=complete mode="rubric-only"
  exit 0
fi

# ─── Setup ──────────────────────────────────────────────────────
log "=== End Poem Distiller Stress Test ==="
if [ "$PIPELINE_ONLY" = true ]; then
  log "Mode: --pipeline-only (2-turn audio canary)"
elif [ "$LONG_MODE" = true ]; then
  log "Mode: --long (76-turn full run)"
else
  log "Mode: default (25-turn short run)"
fi

if [ ! -f "$MANIFEST_PATH" ]; then
  log "ERROR: manifest.json not found at $MANIFEST_PATH"
  log "Run: node apps/web/test-assets/end-poem/generate.mjs"
  exit 1
fi

TURN_COUNT=$(python3 -c "import json; print(len(json.load(open('$MANIFEST_PATH'))['turns']))")
TOTAL_DURATION=$(python3 -c "import json; print(sum(t['durationMs'] for t in json.load(open('$MANIFEST_PATH'))['turns']) // 1000)")
ESTIMATED_MINUTES=$(python3 -c "total=$TOTAL_DURATION + $POST_PLAYBACK_WAIT + $TURN_COUNT * ($GAP_SECONDS + 1); print(round(total / 60, 1))")
SNAPSHOT_EVERY_N_TURNS=$(( (TURN_COUNT + MAX_SNAPSHOTS - 1) / MAX_SNAPSHOTS ))
log "Manifest: $TURN_COUNT turns, ~${TOTAL_DURATION}s total (snapshot every $SNAPSHOT_EVERY_N_TURNS turn(s), max $MAX_SNAPSHOTS)"
progress_write event=start mode="$MODE" turn_count="$TURN_COUNT" gap_seconds="$GAP_SECONDS" max_snapshots="$MAX_SNAPSHOTS" snapshot_every_n_turns="$SNAPSHOT_EVERY_N_TURNS" post_wait="$POST_PLAYBACK_WAIT" estimated_minutes="$ESTIMATED_MINUTES"

log "Launching Chrome (Tab 0)..."
launch_chrome "$PORT_A" "end-poem-tab0"
log "Launching Chrome (Tab 1)..."
launch_chrome "$PORT_B" "end-poem-tab1"
log "Chrome ready"
progress_write event=setup phase=chrome_launched

# Wait for both tabs to be ready (each Chrome instance has one tab, page-index 0)
log "Waiting for both tabs..."
sleep 5
for retry in 1 2 3 4 5 6 7 8 9 10; do
  P0_CHECK=$(node_cdp get-url --port "$PORT_A" --page-index 0 2>/dev/null || echo '{"error":"failed"}')
  P1_CHECK=$(node_cdp get-url --port "$PORT_B" --page-index 0 2>/dev/null || echo '{"error":"failed"}')
  P0_OK=$(echo "$P0_CHECK" | python3 -c "import sys,json; d=json.load(sys.stdin); sys.exit(0 if 'error' not in d and d.get('url','').startswith('http://localhost:5050') else 1)" 2>/dev/null && echo "yes" || echo "no")
  P1_OK=$(echo "$P1_CHECK" | python3 -c "import sys,json; d=json.load(sys.stdin); sys.exit(0 if 'error' not in d and d.get('url','').startswith('http://localhost:5050') else 1)" 2>/dev/null && echo "yes" || echo "no")
  if [ "$P0_OK" = "yes" ] && [ "$P1_OK" = "yes" ]; then
    log "Both tabs verified on Caroline: P0=$P0_CHECK P1=$P1_CHECK"
    break
  fi
  log "Waiting for tabs (attempt $retry): P0=$P0_OK P1=$P1_OK"
  sleep 3
done

log "Authenticating both users..."
auth_both "$PORT_A" "$PORT_B"
AUTH_TOKEN=$(node_cdp generate-jwt "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa" "user-a@caroline.dev" 2>/dev/null | python3 -c "import sys,json; print(json.load(sys.stdin)['jwt'])" || echo "")
log "Auth complete"
progress_write event=setup phase=auth

log "Creating lobby..."
LOBBY_ID=$(create_lobby "End Poem Stress Test" "$PORT_A")
if [ -z "$LOBBY_ID" ]; then
  log "ERROR: Failed to create lobby"
  progress_write event=error message="Failed to create lobby"
  exit 1
fi
log "Lobby created: $LOBBY_ID"
progress_write event=setup phase=lobby_created lobby_id="$LOBBY_ID"

log "Joining lobby (Tab 1)..."
JOIN_RESULT=$(join_lobby "$LOBBY_ID" "$PORT_B")
if [ $? -ne 0 ]; then
  log "ERROR: join_lobby failed — $JOIN_RESULT"
  progress_write event=error message="join_lobby failed" detail="$JOIN_RESULT"
  exit 1
fi
# Poll for participant count with retries (WebRTC/mediasoup connection may take time)
PCOUNT=0
for retry in 1 2 3 4 5 6 7 8; do
  sleep 10
  JOIN_VERIFY=$(execute get_lobby_state '{}' 0 "$PORT_B" 2>/dev/null || echo '{"error":"failed"}')
  PCOUNT=$(echo "$JOIN_VERIFY" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('participantCount', d.get('participants', 0)))" 2>/dev/null || echo "0")
  if [ "$PCOUNT" -ge 2 ]; then
    log "Tab 1 participant count verified at attempt $retry: $PCOUNT"
    break
  fi
  log "Waiting for Tab 1 participant count (attempt $retry/8, current=$PCOUNT)"
done

if [ "$PCOUNT" -lt 2 ]; then
  log "ERROR: Tab 1 participant count is $PCOUNT (expected >= 2) after 8 retries. Lobby state: $JOIN_VERIFY"
  progress_write event=error message="participantCount < 2" participant_count="$PCOUNT"
  exit 1
fi
log "Tab 1 participant count verified: $PCOUNT"
progress_write event=setup phase=tab1_joined participant_count="$PCOUNT"

# Verify capture_audio tool is available on both tabs
log "Verifying tools..."
T0_TOOLS=$(get_tools 0 "$PORT_A" 2>/dev/null || echo '{"tools":[]}')
T1_TOOLS=$(get_tools 0 "$PORT_B" 2>/dev/null || echo '{"tools":[]}')
if ! echo "$T0_TOOLS" | python3 -c "import sys,json; tools=[t['name'] for t in json.load(sys.stdin)['tools']]; sys.exit(0 if 'capture_audio' in tools else 1)" 2>/dev/null; then
  log "WARNING: capture_audio not found on Tab 0 — tools may still be loading"
  sleep 3
fi
if ! echo "$T1_TOOLS" | python3 -c "import sys,json; tools=[t['name'] for t in json.load(sys.stdin)['tools']]; sys.exit(0 if 'capture_audio' in tools else 1)" 2>/dev/null; then
  log "WARNING: capture_audio not found on Tab 1 — tools may still be loading"
  sleep 3
fi

# Diagnostic: verify both producers are active before playback
log "=== Pre-playback diagnostics ==="

# Check backend producer list
AUTH_TOKEN=$(node_cdp generate-jwt "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa" "user-a@caroline.dev" 2>/dev/null | python3 -c "import sys,json; print(json.load(sys.stdin)['jwt'])") || true
log "Backend producers in lobby:"
PRODUCERS_JSON=$(curl -s http://localhost:4050/api/v1/webrtc/"$LOBBY_ID"/producers \
  -H "Authorization: Bearer $AUTH_TOKEN" 2>/dev/null) || true
echo "$PRODUCERS_JSON" | python3 -c "
import sys,json
producers=json.load(sys.stdin)
counts={'audio':0,'video':0}
user_ids=set()
for p in producers:
    counts[p.get('kind','?')] = counts.get(p.get('kind','?'),0) + 1
    user_ids.add(p.get('userId','?'))
print(f'  total={len(producers)}  audio={counts.get(\"audio\",0)}  video={counts.get(\"video\",0)}  users={len(user_ids)}')
for p in producers:
    print(f'    {p.get(\"kind\",\"?\"):6s} userId={p.get(\"userId\",\"?\")}')
" 2>/dev/null || log "  (failed to query producers API)"

# ─── Task 2.1: Hard Pre-Playback Transcript Gate ──────────────────
log "=== AUDIO PIPELINE VERIFICATION GATE ==="
set +e

log "Gate — Tab 0: playing diagnostic WAV..."
GATE0=$(execute_audio_capture '{"url":"/test-assets/end-poem/turn-001-voice-1.wav"}' 0 "$PORT_A" || true)
echo "$GATE0" | python3 -c "
import sys,json; d=json.load(sys.stdin)
print(f'  success={d.get(\"success\")}  duration={d.get(\"duration\")}  msg={d.get(\"message\",\"\")}')
" 2>/dev/null || log "  (Tab 0 gate test failed)"

sleep 3

log "Gate — Tab 1: playing diagnostic WAV..."
GATE1=$(execute_audio_capture '{"url":"/test-assets/end-poem/turn-002-voice-2.wav"}' 0 "$PORT_B" || true)
echo "$GATE1" | python3 -c "
import sys,json; d=json.load(sys.stdin)
print(f'  success={d.get(\"success\")}  duration={d.get(\"duration\")}  msg={d.get(\"message\",\"\")}')
" 2>/dev/null || log "  (Tab 1 gate test failed)"

sleep 3

# Poll for transcript entries on both tabs
GATE_PASSED=true
for GATE_TAB in 0 1; do
  if [ "$GATE_TAB" -eq 0 ]; then
    GATE_PORT="$PORT_A"
  else
    GATE_PORT="$PORT_B"
  fi
  GATE_DEADLINE=$(( $(date +%s) + 45 ))
  GATE_FOUND=false
  while [ "$(date +%s)" -lt "$GATE_DEADLINE" ]; do
    GATE_TRANSCRIPT=$(execute get_transcript '{"limit":50}' 0 "$GATE_PORT" 2>>"${ERR_DIR}/gate_transcript.log" || echo '{"entries":[]}')
    GATE_COUNT=$(echo "$GATE_TRANSCRIPT" | python3 -c "import sys,json; print(len(json.load(sys.stdin).get('entries',[])))" 2>/dev/null || echo "0")
    if [ "$GATE_COUNT" -ge 1 ]; then
      log "Gate — Tab $GATE_TAB: $GATE_COUNT transcript entries found"
      GATE_FOUND=true
      break
    fi
    log "Gate — Tab $GATE_TAB: waiting for transcript (current=$GATE_COUNT)..."
    sleep 2
  done
  if [ "$GATE_FOUND" != true ]; then
    log "Gate — Tab $GATE_TAB: NO transcript entries after 45s"
    GATE_PASSED=false
  fi
done

if [ "$GATE_PASSED" = true ]; then
  log "=== AUDIO PIPELINE VERIFIED ==="
  
  # Sprint 7: verify TWO distinct speaker participantIds appear in transcript.
  # Both tabs share the same lobby SSE stream, so check Tab 0's transcript only.
  GATE_ATTRIB_TRANSCRIPT=$(execute get_transcript '{"limit":50}' 0 "$PORT_A" 2>/dev/null || echo '{"entries":[]}')
  GATE_SPEAKERS=$(echo "$GATE_ATTRIB_TRANSCRIPT" | python3 -c "
import sys, json
data = json.load(sys.stdin)
entries = data.get('entries', data.get('content', []))
if isinstance(entries, list) and len(entries) > 0:
    # prefer participantId, fall back to speaker
    ids = {e.get('participantId') or e.get('speaker') or '' for e in entries if isinstance(e, dict)}
    print(','.join(sorted(ids)))
" 2>/dev/null || echo "")
  GATE_SPEAKER_MATCH=$(echo "$GATE_SPEAKERS" | python3 -c "
import sys
speakers = sys.stdin.read().strip()
has_a = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' in speakers
has_b = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' in speakers
print('true' if has_a and has_b else 'false')
" 2>/dev/null || echo "false")
  
  if [ "$GATE_SPEAKER_MATCH" = "true" ]; then
    log "Gate — Speaker attribution: both speaker UUIDs present ($GATE_SPEAKERS)"
    progress_write event=info message="AUDIO_PIPELINE_VERIFIED" phase=diagnostics
  else
    log "Gate — SPEAKER ATTRIBUTION BROKEN: only found speakers=[$GATE_SPEAKERS]"
    GATE_PASSED=false
  fi
fi

if [ "$GATE_PASSED" = true ]; then
  true  # gate passed including speaker check
else
  log "=== AUDIO PIPELINE BROKEN — aborting ==="
  progress_write event=error message="AUDIO_PIPELINE_BROKEN" phase=diagnostics
  log "=== Stderr dump ==="
  for f in "$ERR_DIR"/*.log; do
    [ -f "$f" ] && log "--- $(basename "$f") ---" && tail -20 "$f" >&2 || true
  done
  exit 1
fi

set -e

log "=== End diagnostics ==="
progress_write event=setup phase=diagnostics_complete

# Pipeline-only mode: exit after verifying audio pipeline
if [ "$PIPELINE_ONLY" = true ]; then
  log "=== Pipeline-only mode: gate passed, collecting final state ==="
  sleep 5
  SHAPES_0=$(execute get_canvas_shapes '{}' 0 "$PORT_A" 2>>"${ERR_DIR}/shapes.log" || echo '{"shapes":[]}')
  SHAPES_1=$(execute get_canvas_shapes '{}' 0 "$PORT_B" 2>>"${ERR_DIR}/shapes.log" || echo '{"shapes":[]}')
  log "Pipeline-only complete: Tab 0 shapes=$(echo "$SHAPES_0" | python3 -c "import sys,json; print(len(json.load(sys.stdin).get('shapes',[])))"), Tab 1 shapes=$(echo "$SHAPES_1" | python3 -c "import sys,json; print(len(json.load(sys.stdin).get('shapes',[])))")"
  progress_write event=complete mode="pipeline-only"
  exit 0
fi

# ─── Interleaved Playback ───────────────────────────────────────
log "=== Starting interleaved playback ==="

# Pre-compute all turn data once to avoid repeated Python subprocess calls
python3 -c "
import json
turns = json.load(open('$MANIFEST_PATH'))['turns']
with open('/tmp/end-poem-turns.json', 'w') as f:
    json.dump([{'voice': t['voice'], 'file': t['file'], 'durationMs': t['durationMs']} for t in turns], f)
"
track_temp /tmp/end-poem-turns.json

START_TIME=$(date +%s)
SNAPSHOTS=()
TURN_ERRORS=0
NO_NEW_TRANSCRIPT_STREAK=0
LAST_TRANSCRIPT_COUNT=$(curl -s "${BACKEND_URL}/api/v1/lobby/${LOBBY_ID}/transcript-count" 2>/dev/null | python3 -c "import sys,json; print(json.load(sys.stdin).get('count',0))" 2>/dev/null || echo "0")
log "  Initial backend transcript count: $LAST_TRANSCRIPT_COUNT"

for i in $(seq 0 $((TURN_COUNT - 1))); do
  # Read pre-computed turn data from temp file (single Python call instead of 3-4)
  TURN_DATA=$(python3 -c "
import json
t = json.load(open('/tmp/end-poem-turns.json'))[$i]
print(f\"{t['voice']}|{t['file']}|{t['durationMs']}\")
")
  VOICE="${TURN_DATA%%|*}"
  REST="${TURN_DATA#*|}"
  FILE="${REST%%|*}"
  DURATION_MS="${REST#*|}"
  TAB=$((VOICE - 1))
  # Map tab index to correct port (each Chrome process has page-index 0)
  if [ "$TAB" -eq 0 ]; then
    TAB_PORT="$PORT_A"
    TAB_IDX=0
  else
    TAB_PORT="$PORT_B"
    TAB_IDX=0
  fi

  log "Turn $((i+1))/$TURN_COUNT: Voice $VOICE (Tab $TAB) — ${DURATION_MS}ms — ${FILE}"

  RESULT=$(execute_audio_capture '{"url":"/test-assets/end-poem/'"$FILE"'"}' "$TAB_IDX" "$TAB_PORT")

  if echo "$RESULT" | python3 -c "import sys,json; d=json.load(sys.stdin); sys.exit(0 if d.get('success') else 1)" 2>/dev/null; then
    true
  else
    log "  WARNING: capture_audio may have failed — $RESULT"
    TURN_ERRORS=$((TURN_ERRORS + 1))
    progress_write event=error turn="$((i+1))" total="$TURN_COUNT" message="capture_audio_failure" voice="$VOICE" tab="$TAB"
  fi

  # Progress after each turn
  NOW=$(date +%s)
  ELAPSED=$((NOW - START_TIME))
  progress_write event=turn turn="$((i+1))" total="$TURN_COUNT" voice="$VOICE" tab="$TAB" errors="$TURN_ERRORS" elapsed="$ELAPSED"

  # Wait for playback + inter-turn gap
  WAIT_TIME=$(python3 -c "import math; print(max(0.5, math.ceil($DURATION_MS / 1000) + $GAP_SECONDS))")
  sleep "$WAIT_TIME"

  # Mid-run transcript stall check — uses durable backend Redis XLEN counter
  CURRENT_TRANSCRIPT_COUNT=$(curl -s "${BACKEND_URL}/api/v1/lobby/${LOBBY_ID}/transcript-count" 2>/dev/null | python3 -c "import sys,json; print(json.load(sys.stdin).get('count',0))" 2>/dev/null || echo "$LAST_TRANSCRIPT_COUNT")
  if [ "$CURRENT_TRANSCRIPT_COUNT" -gt "$LAST_TRANSCRIPT_COUNT" ]; then
    NO_NEW_TRANSCRIPT_STREAK=0
    LAST_TRANSCRIPT_COUNT="$CURRENT_TRANSCRIPT_COUNT"
  else
    NO_NEW_TRANSCRIPT_STREAK=$((NO_NEW_TRANSCRIPT_STREAK + 1))
    log "  transcript stall streak: ${NO_NEW_TRANSCRIPT_STREAK}/3"
  fi
  if [ "$NO_NEW_TRANSCRIPT_STREAK" -ge 3 ]; then
    log "  MIDRUN_TRANSCRIPT_STALL — aborting after 3 consecutive no-transcript turns"
    progress_write event=error message="MIDRUN_TRANSCRIPT_STALL" turn="$((i+1))" streak="$NO_NEW_TRANSCRIPT_STREAK"
    log "=== Stderr dump ==="
    for f in "$ERR_DIR"/*.log; do
      [ -f "$f" ] && log "--- $(basename "$f") ---" && tail -20 "$f" >&2 || true
    done
    exit 1
  fi

  # Turn-based snapshot (at most MAX_SNAPSHOTS total)
  NOW=$(date +%s)
  ELAPSED=$((NOW - START_TIME))
  TURN_NUM=$((i + 1))
  if (( TURN_NUM % SNAPSHOT_EVERY_N_TURNS == 0 )) || (( TURN_NUM == TURN_COUNT )); then
    log "  Snapshot at ${ELAPSED}s (turn $TURN_NUM)..."
    SHAPES=$(execute get_canvas_shapes '{}' 0 "$PORT_A" 2>/dev/null || echo '{"shapes":[]}')
    SHAPE_COUNT_SNAP=$(echo "$SHAPES" | python3 -c "import sys,json; print(len(json.load(sys.stdin).get('shapes',[])))" 2>/dev/null || echo "0")
    progress_write event=snapshot elapsed="$ELAPSED" turn="$TURN_NUM" shapes="$SHAPE_COUNT_SNAP"
    STRIPPED=$(echo "$SHAPES" | strip_shapes)
    SNAPSHOT_JSON="$(echo "$STRIPPED" | python3 -c "import sys,json; print(json.dumps({'t':$ELAPSED,'shapes':json.load(sys.stdin)['shapes']}))")"
    SNAPSHOTS+=("$SNAPSHOT_JSON")
  fi
done

PLAYBACK_END=$(date +%s)
PLAYBACK_DURATION=$((PLAYBACK_END - START_TIME))
log "=== Playback complete (${PLAYBACK_DURATION}s, $TURN_ERRORS errors) ==="
progress_write event=phase phase=playback_complete errors="$TURN_ERRORS" elapsed="$PLAYBACK_DURATION"

# ─── Post-Playback Wait ─────────────────────────────────────────
log "Waiting ${POST_PLAYBACK_WAIT}s for distiller cycles..."
progress_write event=phase phase=waiting wait_s="$POST_PLAYBACK_WAIT"
sleep "$POST_PLAYBACK_WAIT"

# ─── Final State Collection ─────────────────────────────────────
log "Collecting final state..."
progress_write event=phase phase=collecting

SHAPES_0=$(execute get_canvas_shapes '{}' 0 "$PORT_A" 2>/dev/null || echo '{"shapes":[]}')
SHAPES_1=$(execute get_canvas_shapes '{}' 0 "$PORT_B" 2>/dev/null || echo '{"shapes":[]}')

# Retry Tab 1 canvas: CRDT sync may lag behind backend state
for retry in 1 2 3; do
  S1_RETRY_COUNT=$(echo "$SHAPES_1" | python3 -c "import sys,json; print(len(json.load(sys.stdin).get('shapes',[])))" 2>/dev/null || echo "0")
  if [ "$S1_RETRY_COUNT" -gt 0 ]; then
    log "Tab 1 shapes: $S1_RETRY_COUNT (attempt $retry)"
    break
  fi
  if [ "$retry" -lt 3 ]; then
    log "Tab 1 has 0 shapes — retrying in 10s (attempt $retry/3)"
    sleep 10
    SHAPES_1=$(execute get_canvas_shapes '{}' 0 "$PORT_B" 2>/dev/null || echo '{"shapes":[]}')
  fi
done
ACTIONS=$(execute get_caroline_actions '{"limit":200}' 0 "$PORT_A" 2>/dev/null || echo '{"actions":[]}')
TRANSCRIPT=$(execute get_transcript '{"limit":200}' 0 "$PORT_A" 2>/dev/null || echo '{"entries":[]}')
DEBUG=$(execute get_debug_state '{}' 0 "$PORT_A" 2>/dev/null || echo '{}')
AUTOMERGE=$(execute get_automerge_state '{}' 0 "$PORT_A" 2>/dev/null || echo '{}')

# Sprint 7: final speaker attribution verification.
# Must have two distinct speaker participantIds matching the two test users.
ATTRIB_SPEAKERS=$(echo "$TRANSCRIPT" | python3 -c "
import sys, json
data = json.load(sys.stdin)
entries = data.get('entries', data.get('content', []))
if isinstance(entries, list) and len(entries) > 0:
    ids = {e.get('participantId') or e.get('speaker') or '' for e in entries if isinstance(e, dict)}
    print(','.join(sorted(ids)))
" 2>/dev/null || echo "")
ATTRIB_OK=$(echo "$ATTRIB_SPEAKERS" | python3 -c "
import sys
s = sys.stdin.read().strip()
has_a = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' in s
has_b = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' in s
print('true' if has_a and has_b else 'false')
" 2>/dev/null || echo "false")
if [ "$ATTRIB_OK" != "true" ]; then
  log "=== SPEAKER ATTRIBUTION BROKEN — aborting ==="
  log "  Expected speakers: aaaaaaaa-aaaa-... AND bbbbbbbb-bbbb-..."
  log "  Actual speakers found: $ATTRIB_SPEAKERS"
  progress_write event=error message="SPEAKER_ATTRIBUTION_BROKEN" speakers_found="$ATTRIB_SPEAKERS"
  restore_audio_device 2>/dev/null || true
  exit 1
fi
log "Speaker attribution verified: speakers=[$ATTRIB_SPEAKERS]"
ATTRIB_SPEAKER_COUNT=$(echo "$ATTRIB_SPEAKERS" | tr ',' '\n' | grep -c . || echo "0")

# ─── Assemble Result Bundle ─────────────────────────────────────
log "Assembling result bundle..."

# Write each collected piece to temp files (strip shapes to essential fields)
echo "$SHAPES_0" | strip_shapes > /tmp/end-poem-shapes-0.json
track_temp /tmp/end-poem-shapes-0.json
echo "$SHAPES_1" | strip_shapes > /tmp/end-poem-shapes-1.json
track_temp /tmp/end-poem-shapes-1.json
echo "$ACTIONS" > /tmp/end-poem-actions.json
track_temp /tmp/end-poem-actions.json
echo "$TRANSCRIPT" > /tmp/end-poem-transcript.json
track_temp /tmp/end-poem-transcript.json
echo "$DEBUG" > /tmp/end-poem-debug.json
track_temp /tmp/end-poem-debug.json
echo "$AUTOMERGE" > /tmp/end-poem-automerge.json
track_temp /tmp/end-poem-automerge.json

# Write snapshot lines to a temp file (one JSON object per line)
rm -f /tmp/end-poem-snapshots.jsonl
track_temp /tmp/end-poem-snapshots.jsonl
for entry in "${SNAPSHOTS[@]:-}"; do
  echo "$entry" >> /tmp/end-poem-snapshots.jsonl
done

# Write config values
cp "$MANIFEST_PATH" /tmp/end-poem-MANIFEST.json
track_temp /tmp/end-poem-MANIFEST.json
python3 -c "
import json
json.dump({
    'turn_count': $TURN_COUNT,
    'playback_duration_s': $PLAYBACK_DURATION,
    'post_playback_wait_s': $POST_PLAYBACK_WAIT,
    'turn_errors': $TURN_ERRORS,
}, open('/tmp/end-poem-config.json', 'w'))
"
track_temp /tmp/end-poem-config.json

# Size guard: warn if temp files exceed 100MB
TOTAL_TEMP_SIZE=$(du -c /tmp/end-poem-shapes-0.json /tmp/end-poem-shapes-1.json /tmp/end-poem-actions.json /tmp/end-poem-transcript.json /tmp/end-poem-debug.json /tmp/end-poem-automerge.json /tmp/end-poem-MANIFEST.json /tmp/end-poem-config.json /tmp/end-poem-snapshots.jsonl 2>/dev/null | tail -1 | awk '{print $1}')
TOTAL_TEMP_SIZE_KB=${TOTAL_TEMP_SIZE:-0}
TOTAL_TEMP_SIZE_MB=$((TOTAL_TEMP_SIZE_KB / 1024))
if [ "$TOTAL_TEMP_SIZE_MB" -gt 100 ]; then
  log "WARNING: Temp files total ${TOTAL_TEMP_SIZE_MB}MB (>100MB threshold). Stripping snapshots to reduce result size."
  # Replace snapshots with a summary only (count + timestamps, no shape data)
  python3 -c "
import json
snapshots = []
try:
    with open('/tmp/end-poem-snapshots.jsonl') as f:
        for line in f:
            line = line.strip()
            if line: snapshots.append(json.loads(line))
except FileNotFoundError:
    pass
summary = [{'t': s.get('t', 0), 'shape_count': len(s.get('shapes', []))} for s in snapshots]
with open('/tmp/end-poem-snapshots.jsonl', 'w') as f:
    for s in summary:
        f.write(json.dumps(s, separators=(',', ':')) + '\n')
"
  log "  Snapshots reduced to count-only summaries."
fi

# Assemble
python3 << 'PYEOF' > "$RESULT_PATH"
import json, sys

with open('/tmp/end-poem-config.json') as f: config = json.load(f)
with open('/tmp/end-poem-shapes-0.json') as f: shapes_0 = json.load(f)
with open('/tmp/end-poem-shapes-1.json') as f: shapes_1 = json.load(f)
with open('/tmp/end-poem-actions.json') as f: actions = json.load(f)
with open('/tmp/end-poem-transcript.json') as f: transcript = json.load(f)
with open('/tmp/end-poem-debug.json') as f: debug = json.load(f)
with open('/tmp/end-poem-automerge.json') as f: automerge = json.load(f)
with open('/tmp/end-poem-MANIFEST.json') as f: manifest = json.load(f)

snapshots = []
try:
    with open('/tmp/end-poem-snapshots.jsonl') as f:
        for line in f:
            line = line.strip()
            if line:
                snapshots.append(json.loads(line))
except FileNotFoundError:
    pass

result = {
    'playbook': 'end-poem-distiller',
    'config': config,
    'manifest': manifest,
    'snapshots': snapshots,
    'final_shapes_0': shapes_0,
    'final_shapes_1': shapes_1,
    'actions': actions,
    'transcript': transcript,
    'debug': debug,
    'automerge': automerge,
}

json.dump(result, sys.stdout, indent=2)
PYEOF

log "Result bundle written: $RESULT_PATH"

# ─── Summary ────────────────────────────────────────────────────
SHAPE_COUNT_0=$(python3 -c "import json; print(len(json.load(open('$RESULT_PATH'))['final_shapes_0'].get('shapes',[])))")
SHAPE_COUNT_1=$(python3 -c "import json; print(len(json.load(open('$RESULT_PATH'))['final_shapes_1'].get('shapes',[])))")
ACTION_COUNT=$(python3 -c "import json; print(len(json.load(open('$RESULT_PATH'))['actions'].get('actions',[])))")
ENTRY_COUNT=$(python3 -c "import json; print(len(json.load(open('$RESULT_PATH'))['transcript'].get('entries',[])))")
SNAPSHOT_COUNT=$(python3 -c "import json; print(len(json.load(open('$RESULT_PATH'))['snapshots']))")

log ""
log "=== Summary ==="
log "  Turns played: $TURN_COUNT (errors: $TURN_ERRORS)"
log "  Playback duration: ${PLAYBACK_DURATION}s"
log "  Snapshots captured: $SNAPSHOT_COUNT"
log "  Final shapes (Tab 0): $SHAPE_COUNT_0"
log "  Final shapes (Tab 1): $SHAPE_COUNT_1"
log "  Distiller actions: $ACTION_COUNT"
log "  Transcript entries: $ENTRY_COUNT"
log "  Distinct speakers: $ATTRIB_SPEAKER_COUNT ($ATTRIB_SPEAKERS)"

progress_write event=complete shapes_tab0="$SHAPE_COUNT_0" shapes_tab1="$SHAPE_COUNT_1" actions="$ACTION_COUNT" transcript_entries="$ENTRY_COUNT" snapshots="$SNAPSHOT_COUNT" turn_errors="$TURN_ERRORS" playback_duration_s="$PLAYBACK_DURATION" speaker_count="$ATTRIB_SPEAKER_COUNT" speakers="$ATTRIB_SPEAKERS"

# Restore audio
restore_audio_device 2>/dev/null || true

log "Done. Result: $RESULT_PATH"

# Output the result to stdout
cat "$RESULT_PATH"

exit 0
