#!/usr/bin/env bash
# ensure-lan-ip.sh — Detect whether we are on the canonical LAN and export
# the correct LAN_IP for mediasoup / WebRTC. Source this before docker compose
# commands that need multi-device LAN connectivity.
#
# Usage:
#   source scripts/ensure-lan-ip.sh
#   docker compose up -d
#
# If the detected primary IP matches LAN_IP in .env, nothing changes.
# If they differ, LAN_IP is overridden to 127.0.0.1 (localhost) and a warning
# is printed. LAN multi-device features (remote browser connections, etc.) will
# not work, but the local dev loop remains fully functional.

set -euo pipefail

# Allow the caller to silence warnings (e.g. in CI)
QUIET="${ENSURE_LAN_IP_QUIET:-}"

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")/.." && pwd)"
ENV_FILE="${REPO_ROOT}/.env"

# ─── Read canonical LAN_IP from .env ────────────────────────────
CANONICAL_IP=""
if [ -f "$ENV_FILE" ]; then
  CANONICAL_IP="$(grep -E '^LAN_IP=' "$ENV_FILE" | head -1 | cut -d= -f2- | tr -d '[:space:]')"
fi

if [ -z "$CANONICAL_IP" ]; then
  # No canonical IP configured — export localhost and move on
  export LAN_IP=127.0.0.1
  return 0 2>/dev/null || exit 0
fi

# ─── Detect current primary IP ──────────────────────────────────
detect_ip() {
  # macOS: en0 (Wi-Fi) or en1 (Ethernet)
  if command -v ifconfig &>/dev/null; then
    for iface in en0 en1 en2; do
      local ip
      ip="$(ifconfig "$iface" 2>/dev/null | grep -E '^\s+inet ' | awk '{print $2}' | head -1)"
      if [ -n "$ip" ] && [ "$ip" != "127.0.0.1" ]; then
        echo "$ip"
        return 0
      fi
    done
  fi

  # Linux fallback
  if command -v hostname &>/dev/null; then
    local ip
    ip="$(hostname -I 2>/dev/null | awk '{print $1}')"
    if [ -n "$ip" ] && [ "$ip" != "127.0.0.1" ]; then
      echo "$ip"
      return 0
    fi
  fi

  return 1
}

CURRENT_IP="$(detect_ip)" || true

# ─── If no IP detected at all, assume canonical (we're probably fine) ────
if [ -z "$CURRENT_IP" ]; then
  export LAN_IP="$CANONICAL_IP"
  return 0 2>/dev/null || exit 0
fi

# ─── Compare ─────────────────────────────────────────────────────
if [ "$CURRENT_IP" = "$CANONICAL_IP" ]; then
  export LAN_IP="$CANONICAL_IP"
  return 0 2>/dev/null || exit 0
fi

# ─── Mismatch — degrade to localhost ─────────────────────────────
if [ -z "$QUIET" ]; then
  echo "" >&2
  echo " ┌─────────────────────────────────────────────────────────────┐" >&2
  echo " │ ⚠  Non-canonical network detected.                        │" >&2
  echo " │                                                           │" >&2
  echo " │    Current IP :  $CURRENT_IP" >&2
  printf " │    Canonical  :  %-43s │\n" "$CANONICAL_IP" >&2
  echo " │                                                           │" >&2
  echo " │    LAN multi-device features are disabled.                │" >&2
  echo " │    mediasoup announced IP → 127.0.0.1 (localhost only).  │" >&2
  echo " └─────────────────────────────────────────────────────────────┘" >&2
  echo "" >&2
fi

export LAN_IP=127.0.0.1
