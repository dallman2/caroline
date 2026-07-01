#!/usr/bin/env bash
# end-poem-playbook.sh — Two-client End Poem distiller stress test.
# Launches TWO Chrome instances (one per speaker), each bound to its own BlackHole
# device (2ch + 16ch) via caroline:selectedDeviceId localStorage preference (set by
# set_audio_device_preference in test-helpers.sh). Audio delivered to each BlackHole
# by play-composite-wavs.mjs (naudiodon dual-stream). Composite WAVs built by
# build-composite-wavs.mjs.
#
# Prerequisites:
#   BlackHole 2ch + 16ch installed via cask:
#     brew install --cask blackhole-2ch blackhole-16ch
#   PortAudio + naudiodon installed:
#     brew install portaudio && pnpm install
#   Application stack running via Docker:
#     docker compose up -d --build
#   WAVs generated:
#     node apps/web/test-assets/end-poem/generate.mjs
#   Chrome with autoplay enabled.
#
# Usage:
#   bash apps/web/e2e/end-poem-playbook.sh          # ~25-turn short mode (default, ~5 min)
#   bash apps/web/e2e/end-poem-playbook.sh --long   # 76-turn full run (~12 min)
#
# Output:
#   --pipeline-only: JSON result bundle to stdout
#   Full mode: JSON result bundle to /tmp/end-poem-result.json (also stdout)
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
  # Kill the composite-WAV playback (ffmpeg subprocesses)
  if [ -n "${PLAY_PID_FILE:-}" ] && [ -f "$PLAY_PID_FILE" ]; then
    local pp
    pp=$(cat "$PLAY_PID_FILE" 2>/dev/null || true)
    if [ -n "$pp" ]; then
      kill "$pp" 2>/dev/null || true
      pkill -P "$pp" 2>/dev/null || true
    fi
  fi
  for f in "${TEMP_FILES[@]:-}"; do
    rm -f "$f" 2>/dev/null || true
  done
  # NOTE: Chrome instances and lobby are intentionally NOT cleaned up —
  # keep both for post-run forensics.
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
ASSETS_DIR="${REPO_ROOT}/apps/web/public/test-assets/end-poem"
RESULT_PATH=$(mktemp /tmp/end-poem-result-XXXXX.json)
track_temp "$RESULT_PATH"
PROGRESS_FILE="${END_POEM_PROGRESS_FILE:-/tmp/end-poem-progress.jsonl}"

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
strip_shapes() {
  python3 -c "
import sys, json

def detect_type(s):
    sid = s.get('id', '')
    props = s.get('props', {}) if isinstance(s.get('props'), dict) else {}
    if 'arrowheadEnd' in props or 'arrowheadStart' in props:
        return 'arrow'
    if isinstance(props.get('start'), dict) and isinstance(props.get('end'), dict):
        return 'arrow'
    if isinstance(props.get('name'), str) and len(props.get('name', '')) > 0:
        return 'frame'
    if 'arrow' in sid.lower():
        return 'arrow'
    if 'frame' in sid.lower():
        return 'frame'
    if 'conn' in sid.lower():
        return 'arrow'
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

# ─── Build per-voice composite WAVs ─────────────────────────────
log "Building per-voice composite WAVs..."
node "${SCRIPT_DIR}/build-composite-wavs.mjs" \
  --manifest "${MANIFEST_PATH}" \
  --out-dir "${ASSETS_DIR}" \
  --gap-ms $(awk "BEGIN { printf \"%d\", $GAP_SECONDS * 1000 }") \
  >&2
VOICE_1_WAV="${ASSETS_DIR}/voice-1-composite.wav"
VOICE_2_WAV="${ASSETS_DIR}/voice-2-composite.wav"
[ -f "$VOICE_1_WAV" ] || { echo "ERROR: voice-1-composite.wav not built" >&2; exit 1; }
[ -f "$VOICE_2_WAV" ] || { echo "ERROR: voice-2-composite.wav not built" >&2; exit 1; }
log "Voice 1 composite: $(python3 -c "import os; print(f'{os.path.getsize(\"$VOICE_1_WAV\")} bytes')")"
log "Voice 2 composite: $(python3 -c "import os; print(f'{os.path.getsize(\"$VOICE_2_WAV\")} bytes')")"

# ─── Verify BlackHole devices ──────────────────────────────────
log "Verifying BlackHole instances..."
eval "$(bash "${SCRIPT_DIR}/setup-blackhole-instances.sh")" || {
  progress_write event=error message="BLACKHOLE_DEVICES_MISSING"
  exit 1
}
if [ "${BLACKHOLES_AVAILABLE:-0}" != "1" ]; then
  log "ERROR: both BlackHole 2ch and BlackHole 16ch required — install via 'brew install --cask blackhole-2ch blackhole-16ch'"
  progress_write event=error message="BLACKHOLE_DEVICES_MISSING"
  exit 1
fi
log "BlackHole devices: ${BLACKHOLE_2CH_NAME} + ${BLACKHOLE_16CH_NAME}"

# ─── Launch both Chrome instances ───────────────────────────────
log "Launching Chrome A (Voice 1, port $PORT_A, device: $BLACKHOLE_2CH_NAME)..."
launch_chrome "$PORT_A" "playbook-voice-1" "$BLACKHOLE_2CH_NAME"
set_audio_device_preference "$PORT_A" "$BLACKHOLE_2CH_NAME"
log "Launching Chrome B (Voice 2, port $PORT_B, device: $BLACKHOLE_16CH_NAME)..."
launch_chrome "$PORT_B" "playbook-voice-2" "$BLACKHOLE_16CH_NAME"
set_audio_device_preference "$PORT_B" "$BLACKHOLE_16CH_NAME"
log "Both Chrome instances launched"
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
    log "Both tabs verified on Caroline"
    break
  fi
  log "Waiting for tabs (attempt $retry): P0=$P0_OK P1=$P1_OK"
  sleep 3
done

# ─── Auth both instances ────────────────────────────────────────
log "Authenticating both users..."
auth_both "$PORT_A" "$PORT_B"
AUTH_TOKEN=$(node_cdp generate-jwt "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa" "user-a@caroline.dev" 2>/dev/null | python3 -c "import sys,json; print(json.load(sys.stdin)['jwt'])" || echo "")
log "Auth complete"
progress_write event=setup phase=auth

# ─── Create and join lobby ──────────────────────────────────────
log "Creating lobby from Chrome A..."
LOBBY_ID=$(create_lobby "End Poem Stress Test" "$PORT_A")
if [ -z "$LOBBY_ID" ]; then
  log "ERROR: Failed to create lobby"
  progress_write event=error message="Failed to create lobby"
  exit 1
fi
log "Lobby created: $LOBBY_ID"
progress_write event=setup phase=lobby_created lobby_id="$LOBBY_ID"

log "Joining lobby (Chrome B)..."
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
    log "Chrome B participant count verified at attempt $retry: $PCOUNT"
    break
  fi
  log "Waiting for Chrome B participant count (attempt $retry/8, current=$PCOUNT)"
done

if [ "$PCOUNT" -lt 2 ]; then
  log "ERROR: Chrome B participant count is $PCOUNT (expected >= 2) after 8 retries"
  progress_write event=error message="participantCount < 2" participant_count="$PCOUNT"
  exit 1
fi
log "Chrome B participant count verified: $PCOUNT"
progress_write event=setup phase=chrome_b_joined participant_count="$PCOUNT"

# ─── Start parallel composite-WAV playback to both BlackHoles ───
log "Starting parallel composite-WAV playback to two BlackHoles..."
PLAY_PID_FILE=$(mktemp /tmp/end-poem-play-pid-XXXXX)
track_temp "$PLAY_PID_FILE"
nohup node "${SCRIPT_DIR}/play-composite-wavs.mjs" \
  --voice-1 "$VOICE_1_WAV" --device-1 "$BLACKHOLE_2CH_NAME" \
  --voice-2 "$VOICE_2_WAV" --device-2 "$BLACKHOLE_16CH_NAME" \
  >"$ERR_DIR/playback.log" 2>&1 &
echo $! > "$PLAY_PID_FILE"
progress_write event=setup phase=playback_started pid="$(cat "$PLAY_PID_FILE")"

# ─── Verify both audio producers are live ───────────────────────
log "=== Waiting for both audio producers ==="
PRODUCERS_READY=false
for i in $(seq 1 30); do
  PRODUCERS_JSON=$(curl -s "http://localhost:4050/api/v1/webrtc/${LOBBY_ID}/producers" \
    -H "Authorization: Bearer ${AUTH_TOKEN}" 2>/dev/null || echo '[]')
  AUDIO_COUNT=$(echo "$PRODUCERS_JSON" | python3 -c "
import sys,json
producers=json.load(sys.stdin)
audio=[p for p in producers if p.get('kind')=='audio']
print(len(audio))
" 2>/dev/null || echo "0")
  if [ "$AUDIO_COUNT" -ge 2 ]; then
    log "Both audio producers live (attempt $i, count=$AUDIO_COUNT)"
    PRODUCERS_READY=true
    break
  fi
  log "Waiting for audio producers (attempt $i/30, current=$AUDIO_COUNT)..."
  sleep 2
done
if [ "$PRODUCERS_READY" != true ]; then
  log "ERROR: both producers did not come live within 60s — aborting"
  progress_write event=error message="PRODUCERS_NOT_READY" audio_count="$AUDIO_COUNT"
  exit 1
fi

# ─── Pre-Playback Diagnostics: quick single-turn gate ──────────
log "=== Pre-playback diagnostics: verifying transcription pipeline ==="
set +e

# Audio streams continuously from Chrome launch via BlackHole devices, so
# transcripts should already be arriving. Poll for entries on both ports.
GATE_PASSED=true
GATE_DEADLINE=$(( $(date +%s) + 45 ))
GATE_FOUND=false
while [ "$(date +%s)" -lt "$GATE_DEADLINE" ]; do
  GATE_TRANSCRIPT=$(execute get_transcript '{"limit":50}' 0 "$PORT_A" 2>/dev/null || echo '{"entries":[]}')
  GATE_COUNT=$(echo "$GATE_TRANSCRIPT" | python3 -c "import sys,json; print(len(json.load(sys.stdin).get('entries',[])))" 2>/dev/null || echo "0")
  if [ "$GATE_COUNT" -ge 1 ]; then
    log "Pre-playback gate: $GATE_COUNT transcript entries found on Chrome A"
    GATE_FOUND=true
    break
  fi
  log "Pre-playback gate: waiting for transcript (current=$GATE_COUNT)..."
  sleep 2
done
if [ "$GATE_FOUND" != true ]; then
  log "Pre-playback gate: NO transcript entries after 45s"
  GATE_PASSED=false
fi

if [ "$GATE_PASSED" = true ]; then
  log "=== AUDIO PIPELINE VERIFIED ==="

  # Verify TWO distinct speaker participantIds appear in transcript
  GATE_ATTRIB_TRANSCRIPT=$(execute get_transcript '{"limit":50}' 0 "$PORT_A" 2>/dev/null || echo '{"entries":[]}')
  GATE_SPEAKERS=$(echo "$GATE_ATTRIB_TRANSCRIPT" | python3 -c "
import sys, json
data = json.load(sys.stdin)
entries = data.get('entries', data.get('content', []))
if isinstance(entries, list) and len(entries) > 0:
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

if [ "$GATE_PASSED" != true ]; then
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
  log "=== Pipeline-only mode: gate passed, assembling minimal JSON result bundle ==="
  sleep 5
  FINAL_TRANSCRIPT=$(execute get_transcript '{"limit":50}' 0 "$PORT_A" 2>/dev/null || echo '{"entries":[]}')
  PIPELINE_RESULT=$(python3 -c "
import json, sys
transcript = json.loads(sys.argv[1])
entries = transcript.get('entries', transcript.get('content', []))
if not isinstance(entries, list):
    entries = []
speakers = sorted({e.get('participantId') or e.get('speaker') or '' for e in entries if isinstance(e, dict)})
print(json.dumps({
    'playbook': 'end-poem-distiller',
    'mode': 'pipeline-only',
    'transcript': transcript,
    'transcript_entries': entries,
    'speaker_count': len(speakers),
    'speakers': ','.join(speakers),
}))
" "$FINAL_TRANSCRIPT")
  progress_write event=complete mode="pipeline-only" speaker_count="$(echo "$PIPELINE_RESULT" | python3 -c 'import sys,json; print(json.load(sys.stdin)["speaker_count"])')"
  echo "$PIPELINE_RESULT"
  exit 0
fi

# ─── Wait-for-Transcription Loop (continuous streaming) ─────────
log "=== Both Chrome instances capturing from their assigned BlackHole devices ==="
log "Voice 1 composite: $(python3 -c "import os; print(f'{os.path.getsize(\"$VOICE_1_WAV\")} bytes')")"
log "Voice 2 composite: $(python3 -c "import os; print(f'{os.path.getsize(\"$VOICE_2_WAV\")} bytes')")"

# Total expected playback duration = manifest's last turn end time + gap padding
EXPECTED_TOTAL_MS=$(python3 -c "import json; turns=json.load(open('$MANIFEST_PATH'))['turns']; print(int(sum(t['durationMs'] for t in turns) + (len(turns)-1)*$GAP_SECONDS*1000))")
EXPECTED_TOTAL_S=$((EXPECTED_TOTAL_MS / 1000))
log "Expected playback duration: ${EXPECTED_TOTAL_S}s (+${POST_PLAYBACK_WAIT}s post-wait)"

# Poll the backend transcript count for new entries until quiet for POST_PLAYBACK_WAIT seconds
LAST_ENTRY_COUNT=0
QUIET_SINCE=0
PLAYBACK_START=$(date +%s)
SNAPSHOTS=()
NEXT_SNAPSHOT_TIME=0
SNAPSHOT_INTERVAL=$(( (EXPECTED_TOTAL_S + POST_PLAYBACK_WAIT) / MAX_SNAPSHOTS ))
[ "$SNAPSHOT_INTERVAL" -lt 10 ] && SNAPSHOT_INTERVAL=10

while true; do
  ELAPSED=$(( $(date +%s) - PLAYBACK_START ))
  if [ "$ELAPSED" -gt "$((EXPECTED_TOTAL_S + POST_PLAYBACK_WAIT + 60))" ]; then
    log "Hard timeout at ${ELAPSED}s — ending wait"
    break
  fi

  ENTRY_COUNT=$(curl -s "${BACKEND_URL}/api/v1/lobby/${LOBBY_ID}/transcript-count" \
    -H "Authorization: Bearer ${AUTH_TOKEN}" 2>/dev/null \
    | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('count',0))" 2>/dev/null || echo "$LAST_ENTRY_COUNT")

  if [ "$ENTRY_COUNT" -gt "$LAST_ENTRY_COUNT" ]; then
    LAST_ENTRY_COUNT=$ENTRY_COUNT
    QUIET_SINCE=$ELAPSED
    progress_write event=transcript entries="$ENTRY_COUNT" elapsed="$ELAPSED"
  elif [ "$((ELAPSED - QUIET_SINCE))" -gt "$POST_PLAYBACK_WAIT" ]; then
    log "Quiet for ${POST_PLAYBACK_WAIT}s — ending wait at ${ELAPSED}s (entries=$ENTRY_COUNT)"
    break
  fi

  # Time-based snapshots
  NOW=$(date +%s)
  if [ "$NOW" -ge "$NEXT_SNAPSHOT_TIME" ]; then
    SHAPES=$(execute get_canvas_shapes '{}' 0 "$PORT_A" 2>/dev/null || echo '{"shapes":[]}')
    SHAPE_COUNT_SNAP=$(echo "$SHAPES" | python3 -c "import sys,json; print(len(json.load(sys.stdin).get('shapes',[])))" 2>/dev/null || echo "0")
    progress_write event=snapshot elapsed="$ELAPSED" shapes="$SHAPE_COUNT_SNAP"
    STRIPPED=$(echo "$SHAPES" | strip_shapes)
    SNAPSHOT_JSON="$(echo "$STRIPPED" | python3 -c "import sys,json; print(json.dumps({'t':$ELAPSED,'shapes':json.load(sys.stdin)['shapes']}))")"
    SNAPSHOTS+=("$SNAPSHOT_JSON")
    NEXT_SNAPSHOT_TIME=$((NOW + SNAPSHOT_INTERVAL))
  fi

  sleep 5
done

PLAYBACK_END=$(date +%s)
PLAYBACK_DURATION=$((PLAYBACK_END - PLAYBACK_START))
log "=== Playback monitoring complete (${PLAYBACK_DURATION}s) ==="
progress_write event=phase phase=playback_complete elapsed="$PLAYBACK_DURATION"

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
    log "Chrome B shapes: $S1_RETRY_COUNT (attempt $retry)"
    break
  fi
  if [ "$retry" -lt 3 ]; then
    log "Chrome B has 0 shapes — retrying in 10s (attempt $retry/3)"
    sleep 10
    SHAPES_1=$(execute get_canvas_shapes '{}' 0 "$PORT_B" 2>/dev/null || echo '{"shapes":[]}')
  fi
done
ACTIONS=$(execute get_caroline_actions '{"limit":200}' 0 "$PORT_A" 2>/dev/null || echo '{"actions":[]}')
TRANSCRIPT=$(execute get_transcript '{"limit":200}' 0 "$PORT_A" 2>/dev/null || echo '{"entries":[]}')
DEBUG=$(execute get_debug_state '{}' 0 "$PORT_A" 2>/dev/null || echo '{}')
AUTOMERGE=$(execute get_automerge_state '{}' 0 "$PORT_A" 2>/dev/null || echo '{}')

# ─── Speaker Attribution Verification ───────────────────────────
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
  exit 1
fi
log "Speaker attribution verified: speakers=[$ATTRIB_SPEAKERS]"
ATTRIB_SPEAKER_COUNT=$(echo "$ATTRIB_SPEAKERS" | tr ',' '\n' | grep -c . || echo "0")

# Per-speaker transcript count for variance measurement
SPEAKER_A_COUNT=$(echo "$TRANSCRIPT" | python3 -c "
import sys,json
entries=json.load(sys.stdin).get('entries',[])
count=len([e for e in entries if e.get('participantId','')=='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' or e.get('speaker','')=='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'])
print(count)
" 2>/dev/null || echo "0")
SPEAKER_B_COUNT=$(echo "$TRANSCRIPT" | python3 -c "
import sys,json
entries=json.load(sys.stdin).get('entries',[])
count=len([e for e in entries if e.get('participantId','')=='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' or e.get('speaker','')=='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'])
print(count)
" 2>/dev/null || echo "0")
log "Per-speaker transcript counts: User A=$SPEAKER_A_COUNT, User B=$SPEAKER_B_COUNT"
if [ "$SPEAKER_A_COUNT" -eq 0 ] || [ "$SPEAKER_B_COUNT" -eq 0 ]; then
  log "WARNING: One speaker has zero transcript entries — possible attribution failure"
fi

# ─── Assemble Result Bundle ─────────────────────────────────────
log "Assembling result bundle..."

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

rm -f /tmp/end-poem-snapshots.jsonl
track_temp /tmp/end-poem-snapshots.jsonl
for entry in "${SNAPSHOTS[@]:-}"; do
  echo "$entry" >> /tmp/end-poem-snapshots.jsonl
done

cp "$MANIFEST_PATH" /tmp/end-poem-MANIFEST.json
track_temp /tmp/end-poem-MANIFEST.json
python3 -c "
import json
json.dump({
    'turn_count': $TURN_COUNT,
    'playback_duration_s': $PLAYBACK_DURATION,
    'post_playback_wait_s': $POST_PLAYBACK_WAIT,
    'turn_errors': 0,
}, open('/tmp/end-poem-config.json', 'w'))
"
track_temp /tmp/end-poem-config.json

# Size guard
TOTAL_TEMP_SIZE=$(du -c /tmp/end-poem-shapes-0.json /tmp/end-poem-shapes-1.json /tmp/end-poem-actions.json /tmp/end-poem-transcript.json /tmp/end-poem-debug.json /tmp/end-poem-automerge.json /tmp/end-poem-MANIFEST.json /tmp/end-poem-config.json /tmp/end-poem-snapshots.jsonl 2>/dev/null | tail -1 | awk '{print $1}')
TOTAL_TEMP_SIZE_KB=${TOTAL_TEMP_SIZE:-0}
TOTAL_TEMP_SIZE_MB=$((TOTAL_TEMP_SIZE_KB / 1024))
if [ "$TOTAL_TEMP_SIZE_MB" -gt 100 ]; then
  log "WARNING: Temp files total ${TOTAL_TEMP_SIZE_MB}MB (>100MB threshold). Reducing snapshots."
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
log "  Turns: $TURN_COUNT"
log "  Playback duration: ${PLAYBACK_DURATION}s"
log "  Snapshots captured: $SNAPSHOT_COUNT"
log "  Final shapes (Chrome A): $SHAPE_COUNT_0"
log "  Final shapes (Chrome B): $SHAPE_COUNT_1"
log "  Distiller actions: $ACTION_COUNT"
log "  Transcript entries: $ENTRY_COUNT"
log "  Distinct speakers: $ATTRIB_SPEAKER_COUNT ($ATTRIB_SPEAKERS)"
log "  Per-speaker counts: User A=$SPEAKER_A_COUNT, User B=$SPEAKER_B_COUNT"

progress_write event=complete shapes_tab0="$SHAPE_COUNT_0" shapes_tab1="$SHAPE_COUNT_1" actions="$ACTION_COUNT" transcript_entries="$ENTRY_COUNT" snapshots="$SNAPSHOT_COUNT" playback_duration_s="$PLAYBACK_DURATION" speaker_count="$ATTRIB_SPEAKER_COUNT" speakers="$ATTRIB_SPEAKERS" speaker_a_count="$SPEAKER_A_COUNT" speaker_b_count="$SPEAKER_B_COUNT"

log "Done. Result: $RESULT_PATH"

# Output the result to stdout
cat "$RESULT_PATH"

exit 0
