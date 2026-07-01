---
name: end-poem-stress-test
description: Dispatch the "end-poem-stress-test" subagent via the task tool
  (model: deepseek-v4-flash). DO NOT load this skill directly — always use
  subagent_type "end-poem-stress-test". Use when the user asks to run the End
  Poem distiller stress test — launches Chrome with two authenticated browser
  tabs, plays a curated subset of the Minecraft End Poem (25 interleaved turns,
  ~3.5 min) as WAV audio through the full WebRTC -> AssemblyAI -> distiller
  pipeline, and scores the resulting whiteboard against a 12-point quality rubric
  for quantitative prompt tuning feedback. Pass --long for the full 76-turn run.
---

# End Poem Distiller Stress Test

## Objective

Run a qualitative stress test of the distiller pipeline using a curated 25-turn
subset of the Minecraft End Poem — a two-voice philosophical dialogue (~3.5
minutes of audio) that challenges the distiller with rich concepts,
cross-references, and an emotional arc. Two browser tabs (User A = Voice 1,
User B = Voice 2) play interleaved WAV audio through the full WebRTC ->
AssemblyAI -> distiller pipeline. The resulting whiteboard is scored on a
12-point quality rubric with thresholds auto-scaled to turn count, giving
quantitative distiller prompt tuning feedback.

Pass --long to the playbook for the full 76-turn run (~12 min, original rubric).

This is NOT an integration test — it's the **tuning loop**: run → score →
adjust prompt → re-run → compare scores.

## Architecture

| Layer | Component | Role |
|-------|-----------|------|
| A — Chrome | Two Chrome instances (ports 9222 + 9223) | Hosts User A (Voice 1, port 9222) and User B (Voice 2, port 9223), each capturing from a distinct BlackHole device via `deviceId: { exact }` constraint (Voice 1: BlackHole 2ch, Voice 2: BlackHole 16ch). Composite WAVs played to BlackHoles via ffmpeg audiotoolbox muxer. |
| B — CDP Bridge | `apps/web/e2e/cdp-bridge.mjs` | Executes WebMCP tools on specific Chrome instances via `--port` |
| C — Coordinator | `apps/web/e2e/end-poem-playbook.sh` | Sources `test-helpers.sh`, launches two Chrome instances each bound to its own BlackHole device (2ch + 16ch) via per-Chrome `caroline:selectedDeviceId` localStorage label preference; starts parallel composite-WAV playback via ffmpeg audiotoolbox to the two BlackHole output devices; waits for transcription from both continuous streams, captures snapshots, collects final state |
| D — Verifier | `apps/web/e2e/end-poem-verification.mjs` | Runs 12-point rubric against the result bundle, outputs PASS/FAIL report |
| E — Harness | Subagent (`task` tool, subagent_type `end-poem-stress-test`, model: v4-flash) | Verifies prerequisites, invokes the coordinator, presents the rubric score, suggests tuning actions |

The harness owns **verification and presentation**. It does NOT modify distiller
code — that's the user's job after seeing the rubric.

## Prerequisites

All commands run from the repo root. Verify each before proceeding:

```bash
# 1. Docker application stack (all 8 services Up)
docker compose -p caroline-app ps

# 2. Test users seeded
node apps/web/e2e/cdp-bridge.mjs ensure-users

# 3. WAV assets generated (one-time — 76 files, ~15MB)
node apps/web/test-assets/end-poem/generate.mjs

# 4. Test assets reachable via nginx
curl -sI http://localhost:5050/test-assets/end-poem/turn-001-voice-1.wav | head -1
# Expected: HTTP/1.1 200 OK

# 5. BlackHole 2ch + 16ch installed
bash apps/web/e2e/setup-blackhole-instances.sh
# Expected: BLACKHOLES_AVAILABLE=1 with both device names

# 6. ffmpeg installed (audiotoolbox muxer for device-targeted playback)
brew install ffmpeg && ffmpeg -version | head -1
# Expected: ffmpeg version 7.x or newer

# 7. Backend healthy
curl -s http://localhost:4050/health
# Expected: {"status":"healthy",...}
```

If step 3 fails, run the generation script first. If step 4 fails, the Docker
web container may need a restart to pick up the volume mount in
`docker-compose.yml`:

```bash
docker compose -p caroline-app up -d web
```

If step 2 shows users don't exist, the seed endpoint will create them.

## Execution Protocol

### 1. Verify prerequisites

Run each check above. Stop and fix any failures before proceeding. The test
cannot recover from a non-healthy backend or missing assets.

### 2. Run the stress test (background + poll)

The stress test takes 5–12 minutes. Do NOT run it as a single blocking bash
command — use the background + poll pattern so both you and the user get
real-time progress updates.

**Step A — Start in background:**

```bash
bash apps/web/e2e/end-poem-playbook.sh [--long] \
  > /tmp/end-poem-result.json \
  2>/tmp/end-poem-stderr.log \
  &
echo "PID=$!"
```

Capture the PID from the echo output.

**Step B — Poll progress with rich summary every 30 seconds:**

The summary reads ALL progress events and computes error rate, shape trend, and abort flags. Exit code 2 means abort is recommended. Copy this verbatim:

```bash
python3 << 'PYEOF'
import json

events = []
try:
    with open('/tmp/end-poem-progress.jsonl') as f:
        for line in f:
            line = line.strip()
            if line: events.append(json.loads(line))
except FileNotFoundError:
    print("PROGRESS_FILE_MISSING")
    exit(0)

if not events:
    print("EMPTY")
    exit(0)

start = next((e for e in events if e['event']=='start'), {})
turns = [e for e in events if e['event']=='turn']
errors = [e for e in events if e['event']=='error']
snapshots = [e for e in events if e['event']=='snapshot']
phases = [e for e in events if e['event']=='phase']
complete = next((e for e in events if e['event']=='complete'), None)

if complete:
    print(f"COMPLETE | shapes_tab0={complete.get('shapes_tab0',0)} shapes_tab1={complete.get('shapes_tab1',0)} actions={complete.get('actions',0)} transcript_entries={complete.get('transcript_entries',0)} turn_errors={complete.get('turn_errors',0)}")
    exit(0)

if not turns:
    last_phase = phases[-1]['phase'] if phases else 'starting'
    print(f"SETUP | phase={last_phase}")
    exit(0)

last = turns[-1]
err_rate = len(errors) / len(turns) * 100 if turns else 0

latest_shapes = snapshots[-1].get('shapes', 0) if snapshots else 0
first_shape_time = None
for s in snapshots:
    if s.get('shapes', 0) > 0:
        first_shape_time = s['elapsed']
        break

shape_trend = 'no_data'
if snapshots:
    shape_vals = [s.get('shapes', 0) for s in snapshots]
    if len(shape_vals) >= 3:
        last3 = shape_vals[-3:]
        if last3[-1] > last3[0]:
            shape_trend = 'growing'
        elif last3[-1] == last3[0] and last3[0] > 0:
            shape_trend = 'stalled'
        elif last3[-1] == last3[0] == 0:
            shape_trend = 'zero'
        else:
            shape_trend = 'static'

turn_successes = len(turns) - len(errors)
turn_success_rate = turn_successes / len(turns) * 100 if turns else 0

abort_flags = []

if last['turn'] <= 2 and len(errors) >= last['turn']:
    abort_flags.append('EARLY_INFRA_FAILURE')
elif last['turn'] >= 5 and err_rate >= 30:
    abort_flags.append(f'HIGH_ERRORS({err_rate:.0f}%)')

if last['elapsed'] >= 120 and latest_shapes == 0 and last['turn'] >= 5:
    abort_flags.append('NO_SHAPES_AFTER_120s')

if shape_trend == 'stalled' and last['elapsed'] >= 180:
    abort_flags.append(f'STALLED_AT_{latest_shapes}_SHAPES')

elapsed = last.get('elapsed', 0)
shape_info = f"shapes={latest_shapes}"
if first_shape_time is not None:
    shape_info += f" first_at_{first_shape_time}s"
shape_info += f" trend={shape_trend}"

status = f"LIVE | turn {last['turn']}/{last['total']} ({elapsed}s) | success={turn_success_rate:.0f}% err={err_rate:.0f}% | {shape_info}"
if abort_flags:
    status += f" | ABORT: {' '.join(abort_flags)}"

print(status)
if abort_flags:
    exit(2)
PYEOF
```

**Interpret the output:**

| Prefix | Meaning | Action |
|--------|---------|--------|
| `PROGRESS_FILE_MISSING` | Script hasn't started yet | Wait 10s and retry |
| `EMPTY` | File exists, no events yet | Wait 10s and retry |
| `SETUP \| phase=X` | Still in setup phase | Continue polling |
| `LIVE \| ...` | Playback in progress | Check exit code for ABORT flags |
| `COMPLETE \| ...` | Script finished normally | Proceed to verification |

**Abort flags (exit code 2 → kill the test immediately):**

| Flag | Threshold | Root cause |
|------|-----------|------------|
| `EARLY_INFRA_FAILURE` | First 2 turns both failed | Chrome/WebRTC/backend — NOT distiller |
| `HIGH_ERRORS(N%)` | ≥30% error rate after 5+ turns | WebRTC producer, CDP bridge, or audio pipeline |
| `NO_SHAPES_AFTER_120s` | 2+ minutes with zero shapes | Distiller not producing (check API, prompt blockage) |
| `STALLED_AT_N_SHAPES` | Shape count unchanged for 3+ snapshots after 3 min | Distiller reached premature "done" threshold |

**Step C — Abort or continue:**

If the summary exits with code 2:
```bash
kill $PLAYBOOK_PID && sleep 2 && kill -0 $PLAYBOOK_PID 2>/dev/null && kill -9 $PLAYBOOK_PID
```

Report which flag triggered, the metrics that led to it, and the suggested fix:
- `EARLY_INFRA_FAILURE`: Restart Docker services. Check `curl http://localhost:4050/health`. Do NOT edit distiller prompts.
- `HIGH_ERRORS(N%)`: Check if errors cluster on one tab (WebRTC issue) or both (infra/backend). Check stderr log.
- `NO_SHAPES_AFTER_120s`: Check distiller logs for API errors. The prompt may be blocking all output.
- `STALLED_AT_N_SHAPES`: Distiller stopped extracting too early. Adjust `max_shapes` or prompt thresholds.

After abort, still run verification on the partial result so the user sees what was produced:
```bash
node apps/web/e2e/end-poem-verification.mjs --file /tmp/end-poem-result.json 2>/dev/null || echo "(verification skipped — partial result)"
```

If no abort flags: wait 30 seconds, then repeat Step B.

If the summary prints `COMPLETE`: proceed to Step D.

If `kill -0 $PLAYBOOK_PID` returns non-zero and no `complete` event exists: the script crashed. Report stderr tail: `tail -30 /tmp/end-poem-stderr.log`.

**Step D — Run verification:**

```bash
node apps/web/e2e/end-poem-verification.mjs --file /tmp/end-poem-result.json
```

### Progress File Format

The coordinator writes structured JSONL events to `$END_POEM_PROGRESS_FILE`
(default: `/tmp/end-poem-progress.jsonl`) at these checkpoints:

| Event | Fields | When |
|-------|--------|------|
| `start` | `mode`, `turn_count`, `gap_seconds`, `snapshot_interval`, `post_wait`, `estimated_minutes` | Script begins |
| `setup` | `phase` (chrome_launched, auth, lobby_created, diagnostics_complete), `lobby_id` | Each setup phase |
| `turn` | `turn`, `total`, `voice`, `tab`, `errors`, `elapsed` | After each turn |
| `snapshot` | `elapsed`, `shapes` | At periodic canvas snapshots |
| `phase` | `phase` (playback_complete, waiting, collecting), `errors`, `wait_s` | Phase transitions |
| `complete` | `shapes_tab0`, `shapes_tab1`, `actions`, `transcript_entries`, `snapshots`, `turn_errors`, `playback_duration_s` | Script finished |
| `error` | `turn`, `total`, `voice`, `tab`, `message` | Turn failure or hard error |

Each line is a self-contained JSON object with a `timestamp` field (ISO 8601 UTC).

The coordinator will:
1. Quit any existing Chrome, launch fresh with two tabs on `localhost:5050`
2. Authenticate User A (Tab 0) and User B (Tab 1) via JWT
3. Create lobby "End Poem Stress Test" on Tab 0, join on Tab 1
4. Play 25 turns interleaved (Voice 1 on Tab 0, Voice 2 on Tab 1, 0.5s gap)
5. Capture canvas snapshots every 20s during playback
6. Wait 25s after last turn for distiller cycles
7. Collect final state: shapes (both tabs), distiller actions, transcript
8. Output JSON result bundle to stdout

In --long mode: 76 turns, 1.5s gap, 30s snapshots, 90s post-playback wait.

The verifier reads the bundle from stdin and runs 12 checks.

**Timing**: ~5 min default (~3.5 min playback + 25s post-playback wait + setup).
Use --long for the 76-turn full run (~12 min). The agent will poll progress every
30 seconds and report real-time updates (turn count, errors, shape count).

**Note**: The coordinator also writes human-readable log output to stderr
(redirected to `/tmp/end-poem-stderr.log`). Check this file if the test fails
unexpectedly and the progress file doesn't reveal the cause.

### 3. Present the rubric

Parse the JSON output and present a human-readable table:

```
Distiller Quality Verification — End Poem
Score: X/12

| # | Check              | Result | Detail                                       |
|---|--------------------|--------|----------------------------------------------|
| 1 | Concept coverage   | PASS   | Found 12/15 key phrases                      |
| 2 | Relationship density | FAIL | Only 1 arrow/line (need ≥ 3)                |
| 3 | Structural grouping | PASS   | 2 frames: "Cosmic Origins", "The Player"     |
| 4 | Noise filtering    | PASS   | No scrambled text in shapes                  |
| 5 | Conciseness        | PASS   | 18 shapes for 76 turns (ratio: 0.24)         |
| 6 | No duplicates      | PASS   | No duplicate shapes                          |
| 7 | Update actions     | PASS   | 3 update_shape actions                       |
| 8 | Completion         | PASS   | 18 shapes (need ≥ 10)                        |
| 9 | CRDT convergence   | PASS   | Tab 0 and Tab 1 identical (18 shapes each)   |
|10 | Intent quality     | PASS   | All actions have descriptions                |
|11 | Monotonic growth   | PASS   | Shape count never decreased                  |
|12 | Latency            | PASS   | First shape at ~45s (need ≤ 120s)            |
```

### 4. Interpret and suggest

Based on the score, provide tuning guidance:

| Score | Verdict | Action |
|-------|---------|--------|
| 0-5   | Distiller effectively not producing output | Check distiller logs for errors. Verify the LLM API is reachable. The prompt or model configuration may be blocking all output. |
| 6-7   | Distiller functional but weak | Focus on the failing checks. Usually concept coverage (prompt is too conservative) or relationship density (prompt doesn't ask for connections). |
| 8-9   | Good baseline | Identify the 3-4 failing checks and adjust prompts targeting those weaknesses. |
| 10-11 | Strong | Minor refinements. Check which specific concepts were missed and add them to the prompt's example output. |
| 12    | Excellent | The distiller is performing at peak capability for the current model. Consider testing with harder transcripts. |

**For each failing check**, suggest which file to edit:

| Check | Tuning file | What to adjust |
|-------|-------------|----------------|
| 1 — Concept coverage | `packages/shared/src/distiller/` | Make the prompt more extractive: list specific concept categories to look for |
| 2 — Relationship density | `packages/shared/src/distiller/` | Add explicit instruction to create arrows between related shapes |
| 3 — Structural grouping | `packages/shared/src/distiller/` | Instruct the LLM to group shapes into frames by topic |
| 4 — Noise filtering | `packages/shared/src/distiller/` | Add rule: "Never create shapes for garbled or unreadable text" |
| 5 — Conciseness | `packages/shared/src/distiller/` | Add constraint: "Maximum 1 shape per 2 conversation turns" |
| 6 — No duplicates | `packages/shared/src/distiller/` | Instruct: "Before creating a shape, check if a similar shape already exists" |
| 7 — Update actions | `packages/shared/src/distiller/` | Encourage `update_shape` over `create_shape` for refinements |
| 9 — CRDT convergence | Backend/deployment | CRDT sync issue — not a distiller prompt problem |
| 10 — Intent quality | `packages/shared/src/distiller/` | Require specific intent format in tool descriptions |
| 11 — Monotonic growth | `packages/shared/src/distiller/` | Instruct to avoid deleting shapes in the initial extraction pass |
| 12 — Latency | `apps/backend/src/services/distiller-worker.service.ts` | Reduce poll interval, check LLM API response times |

## The 12-Point Rubric

| # | Check | Pass Criterion | What it measures |
|---|-------|---------------|------------------|
| 1 | Concept coverage | ≥ 10 of 15 key phrases in shape text | Distiller extracts core poem concepts |
| 2 | Relationship density | ≥ 3 arrow/line shapes | Distiller connects related ideas |
| 3 | Structural grouping | ≥ 1 frame shape | Concepts organized into clusters |
| 4 | Noise filtering | 0 shapes with `***`, `§§§`, `??` | Scrambled text correctly ignored |
| 5 | Conciseness | ≤ ceil(0.53 × turns) shapes (auto-scaled) | Extraction, not verbatim transcription |
| 6 | No duplicates | 0 shapes with identical text | Distiller checks existing state |
| 7 | Update actions | ≥ 1 `shape_update` action | Distiller refines, not just creates |
| 8 | Completion | ≥ max(5, ceil(0.13 × turns)) shapes (auto-scaled) | Whiteboard not empty |
| 9 | CRDT convergence | Tab 0 == Tab 1 shapes | Automerge syncs under distiller load |
| 10 | Intent quality | All actions have descriptions | Every action explains why |
| 11 | Monotonic growth | Shape count never decreases | Cumulative extraction |
| 12 | Latency | First shape ≤ 120s | Pipeline responsiveness |

## Key Phrases Tracked

The 15 key phrases the concept coverage check searches for in shape text:
`universe`, `dream`, `player`, `atoms`, `star`, `information`, `milk and love`,
`code`, `long dream`, `short dream`, `mountain`, `electrons`, `protons`,
`alive`, `love`

These span all 12 thematic phases of the poem — from cosmic origins through
scientific description to intimate closing.

## Files

| File | Role |
|------|------|
| `apps/web/e2e/end-poem-playbook.sh` | Coordinator: Chrome launch, auth, lobby, interleaved playback, collection. Writes progress JSONL to `$END_POEM_PROGRESS_FILE`. |
| `apps/web/e2e/end-poem-verification.mjs` | Verifier: 12-point rubric, score output |
| `/tmp/end-poem-progress.jsonl` | Real-time progress log (JSONL, one event per line) written by coordinator |
| `/tmp/end-poem-result.json` | Result bundle written by coordinator, consumed by verifier |
| `/tmp/end-poem-stderr.log` | Human-readable coordinator stderr log |
| `apps/web/e2e/test-helpers.sh` | Shared: CDP bridge wrappers, Chrome management |
| `apps/web/e2e/cdp-bridge.mjs` | CDP: Chrome DevTools Protocol automation |
| `apps/web/test-assets/end-poem/transcript.json` | 76 turns split by voice (full) |
| `apps/web/test-assets/end-poem/transcript-short.json` | 25-turn curated subset (default mode) |
| `apps/web/test-assets/end-poem/generate.mjs` | TTS WAV generation (macOS `say` + `ffmpeg`), writes both manifests |
| `apps/web/public/test-assets/end-poem/manifest.json` | Default manifest (25 turns, for short mode) |
| `apps/web/public/test-assets/end-poem/manifest-long.json` | Full manifest (76 turns, for --long mode) |
| `apps/web/public/test-assets/end-poem/turn-*.wav` | 76 generated WAV files |
| `docs/epics/v0.X-productization-cleanup/phase-0/sprint-7.*/sprint.html` | Sprint plans |
| `Docs/playbooks/end-poem-distiller.playbook.html` | Human-readable playbook doc |

## Troubleshooting

**Chrome doesn't launch or tabs don't appear**: The coordinator kills existing
Chrome with `killall "Google Chrome"` then launches fresh. If Chrome is running
with important tabs, save work first. If the CDP port 9222 is in use by another
process, kill it: `lsof -ti:9222 | xargs kill`.

**"capture_audio tool not found" in logs**: This tool was deleted in Phase 6 / Sprint 3.
Audio injection is now handled by two-instance BlackHole (BlackHole 2ch + 16ch) with
per-Chrome `caroline:selectedDeviceId` localStorage label → AudioDeviceContext label→GUID
resolver → `getUserMedia({audio:{deviceId:{exact}}})`. Composite WAVs play to the two
BlackHoles in parallel via `naudiodon`. If you see this message from an older coordinator,
update `end-poem-playbook.sh`.

**No shapes after run**: Check distiller logs:
```bash
docker compose -p caroline-app logs backend | tail -50
```
Look for "LLM chose not to act" or API errors. The distiller prompt may be too
conservative (Sprint 4.8) or the LLM API may be unreachable.

**Agent sees no progress updates**: Verify the progress file is being written:
```bash
ls -la /tmp/end-poem-progress.jsonl && tail -1 /tmp/end-poem-progress.jsonl
```
If missing, check the stderr log for script errors:
```bash
tail -20 /tmp/end-poem-stderr.log
```

**Low concept coverage but shapes exist**: The distiller IS producing output but
not extracting the right concepts. The prompt needs to be more directive about
what to extract. Edit `packages/shared/src/distiller/`.

**WAV generation fails on non-macOS**: The `generate.mjs` script uses macOS
`say` for TTS. On other platforms, pre-generate the WAVs on a Mac and commit
them, or replace the TTS engine with a cloud API (ElevenLabs, Google Cloud TTS).

**Audio doesn't reach AssemblyAI**: The coordinator launches two Chrome instances
each bound to its own BlackHole device via localStorage `caroline:selectedDeviceId`.
Verify both BlackHole devices are visible via `system_profiler SPAudioDataType | grep BlackHole`;
verify `play-composite-wavs.mjs` started cleanly (`cat $ERR_DIR/playback.log`);
verify ffmpeg is installed (`which ffmpeg`);
verify `localStorage['caroline:selectedDeviceId']` is set on each Chrome instance via
`node_cdp eval --port 9222 --page-index 0 "localStorage.getItem('caroline:selectedDeviceId')"`;
check audio-worker logs:
```bash
docker compose -p caroline-app logs audio-worker | tail -20
```

## Fast Path (Vitest, no audio)

For quick validation of the distiller tool interface without real audio or a
5-minute wait, use the Vitest playbook:

```bash
pnpm --filter @caroline/web test --run -- test/playbooks/end-poem-distiller
```

This injects End Poem transcript text directly into mocked transcription state
and verifies distiller action patterns. It tests the Code Path, Not the Audio Path.
Use for pre-flight checks before the full E2E run.
