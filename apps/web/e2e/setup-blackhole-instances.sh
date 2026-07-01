#!/usr/bin/env bash
set -euo pipefail

BLACKHOLES_AVAILABLE=1
BLACKHOLE_2CH_NAME=""
BLACKHOLE_16CH_NAME=""

AUDIO_PROFILE=$(system_profiler SPAudioDataType 2>/dev/null || echo "")
if [ -z "$AUDIO_PROFILE" ]; then exit 1; fi

BLACKHOLE_2CH_NAME=$(echo "$AUDIO_PROFILE" | grep -oE 'BlackHole[^:]*2ch[^:]*' | head -1 | sed 's/^[[:space:]]*//;s/[[:space:]]*$//' || true)
BLACKHOLE_16CH_NAME=$(echo "$AUDIO_PROFILE" | grep -oE 'BlackHole[^:]*16ch[^:]*' | head -1 | sed 's/^[[:space:]]*//;s/[[:space:]]*$//' || true)

if [ -z "$BLACKHOLE_2CH_NAME" ] || [ -z "$BLACKHOLE_16CH_NAME" ]; then
  echo "ERROR: both BlackHole 2ch and BlackHole 16ch required." >&2
  echo "Install: brew install --cask blackhole-2ch blackhole-16ch" >&2
  echo "Available output devices:" >&2
  echo "$AUDIO_PROFILE" | grep -A1 -i 'output' | head -30 >&2
  echo "BLACKHOLES_AVAILABLE=0"
  exit 1
fi

echo "BLACKHOLE_2CH_NAME=\"${BLACKHOLE_2CH_NAME}\""
echo "BLACKHOLE_16CH_NAME=\"${BLACKHOLE_16CH_NAME}\""
echo "BLACKHOLES_AVAILABLE=1"
