#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ASCENT_DIR="$(dirname "$SCRIPT_DIR")"
REPO_ROOT="$(cd "$ASCENT_DIR/../.." && pwd)"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

echo -e "${GREEN}=== Caroline Ascent — Firebase Edge Deploy ===${NC}"
echo ""

# --- Prerequisite: firebase CLI ---
if ! command -v firebase &> /dev/null; then
  echo -e "${RED}Firebase CLI not found.${NC}"
  echo "Install it: npm install -g firebase-tools"
  exit 1
fi

# --- Prerequisite: firebase login ---
if ! firebase login:list 2>/dev/null | grep -q '@'; then
  echo -e "${YELLOW}Not logged into Firebase. Launching login...${NC}"
  firebase login
fi

# --- Prerequisite: .firebaserc ---
FIRERC="$ASCENT_DIR/.firebaserc"
if [ ! -f "$FIRERC" ]; then
  echo -e "${RED}No .firebaserc found at $FIRERC${NC}"
  echo "Copy .firebaserc.example and replace YOUR_FIREBASE_PROJECT_ID with your Firebase project ID."
  echo ""
  echo "If you haven't created a Firebase project yet:"
  echo "  1. Go to https://console.firebase.google.com"
  echo "  2. Create a new project (or use an existing GCP project)"
  echo "  3. From the ascent dir, run: firebase init hosting"
  echo "     - Select your project"
  echo "     - Public directory: dist"
  echo "     - Configure as single-page app: Yes"
  echo "     - GitHub deploys: No"
  echo "  4. Or manually: cp apps/ascent/.firebaserc.example apps/ascent/.firebaserc"
  echo "     and edit the project ID."
  exit 1
fi

PROJECT_ID=$(grep -o '"default"[[:space:]]*:[[:space:]]*"[^"]*"' "$FIRERC" 2>/dev/null | grep -o '[^"]*"$' | tr -d '"' || echo "")
if [ -z "$PROJECT_ID" ] || [ "$PROJECT_ID" = "YOUR_FIREBASE_PROJECT_ID" ]; then
  echo -e "${RED}No valid project ID found in .firebaserc${NC}"
  echo "Edit $FIRERC and replace YOUR_FIREBASE_PROJECT_ID with your Firebase project ID."
  exit 1
fi

echo -e "Project: ${GREEN}$PROJECT_ID${NC}"
echo ""

# --- Build ---
echo "Building @caroline/ascent..."
pnpm --filter @caroline/ascent build
echo ""

# --- Deploy ---
echo "Deploying to Firebase Hosting..."
cd "$ASCENT_DIR"
firebase deploy --only hosting --project "$PROJECT_ID"

echo ""
echo -e "${GREEN}Deploy complete.${NC}"
echo "Live URL: https://${PROJECT_ID}.web.app"
