# Sprint 1.2: Firebase Edge Deploy

## Objective
Implement the Firebase Hosting deploy pattern from the GCP Deployment Protocol for `@caroline/ascent`, and build a repeatable shell script (`deploy.sh`) that builds the Vite SPA and pushes it to Google's global CDN with a single command.

## Rationale & Context
Sprint 1.1 established local Docker/nginx deployment for the ascent app. This sprint adds the cloud deployment layer: Firebase Hosting on GCP's CDN edge network. Per the [Caroline Ascent Manifesto](../../../Caroline%20Ascent%20Manifesto.md), the landing experience lives on Firebase so it can serve globally with instant cold starts, independent of the application backend stack.

The deploy script encodes the exact sequence from the [GCP Deployment Protocol](../../../GCP%20Deployment%20Protocol.md) — build with Vite, push to Firebase Hosting, SPA rewrite rule for client-side routing — so the process is repeatable by any developer or agent.

Only the ascent app is deployed. Backend, web, distiller, and audio-worker remain Docker-only.

## Scope

### In-Scope
- `apps/ascent/firebase.json` — hosting config matching the GCP Deployment Protocol blueprint (SPA rewrite, `dist/` public dir, ignore patterns)
- `apps/ascent/.firebaserc.example` — project alias template
- `apps/ascent/scripts/deploy.sh` — single-command build+deploy script with prerequisite checks (CLI installed, logged in, valid `.firebaserc`)
- `apps/ascent/package.json` — `deploy` script (`tsc -b && vite build && firebase deploy --only hosting`)
- `.gitignore` update — exclude `.firebaserc`
- Sprint documentation (this file)

### Out-of-Scope
- Firebase project creation — documented as a one-time setup prerequisite, not automated
- CI/CD / GitHub Actions — no CI/CD in this project
- Firebase Functions, Firestore, Auth — not used by the ascent landing page
- Custom domain / SSL cert — deferred to production hardening sprint
- CDN cache headers (Cache-Control, etc.) — deferred to production hardening sprint

## Tech Stack
- **CLI**: Firebase CLI (`firebase-tools`), installed globally
- **Build**: Vite 8 → `dist/` static bundle
- **Hosting**: Firebase Hosting (GCP CDN edge network)
- **Scripting**: Bash (`scripts/deploy.sh`)

## Execution Plan (Tasks)

### 1. Firebase Configuration
- [x] Create `apps/ascent/firebase.json` per GCP Deployment Protocol blueprint:
  - `public: "dist"`
  - `ignore: [firebase.json, **/.*, **/node_modules/**]`
  - `rewrites: [{ source: "**", destination: "/index.html" }]`
- [x] Create `apps/ascent/.firebaserc.example` with placeholder project ID
- [x] Add `.firebaserc` to `apps/ascent/.gitignore`

### 2. Deploy Script (Agentic Skill)
- [x] Create `apps/ascent/scripts/deploy.sh`:
  - Check `firebase` CLI is installed (exit with install instructions if not)
  - Check `firebase login` is active (launch login if not)
  - Check `.firebaserc` exists and contains a valid project ID (exit with instructions if not)
  - Run `pnpm --filter @caroline/ascent build` (typecheck + vite build)
  - Run `firebase deploy --only hosting --project <id>`
  - Print live URL (`https://<project-id>.web.app`)
- [x] Make script executable (`chmod +x`)

### 3. Package.json Script
- [x] Add `"deploy"` script to `apps/ascent/package.json`

### 4. One-Time Setup (Prerequisites)
- [x] Document Firebase project creation steps in this README
- [x] Document `firebase init` wizard responses (match GCP Deployment Protocol Phase 2)
- [x] Document `.firebaserc` population

### 5. Verification
- [x] `pnpm --filter @caroline/ascent build` succeeds, produces `dist/`
- [x] `firebase.json` matches the GCP Deployment Protocol blueprint exactly
- [x] `deploy.sh` prerequisite checks fire correctly when Firebase CLI is absent / not logged in / `.firebaserc` missing
- [x] After one-time setup, `./scripts/deploy.sh` builds and deploys successfully
- [x] Live URL serves all three depth sections and responds to deep-link navigations (SPA rewrite)
- [x] `pnpm lint` passes (no new violations)

## One-Time Setup (First Deploy Only)

### 1. Create a Firebase Project
1. Go to [https://console.firebase.google.com](https://console.firebase.google.com)
2. Click **Add project** (or use an existing GCP project)
3. Follow the wizard (Google Analytics optional for the landing page)
4. Note the **Project ID**

### 2. Configure `.firebaserc`
```bash
cd apps/ascent
cp .firebaserc.example .firebaserc
# Edit .firebaserc, replace YOUR_FIREBASE_PROJECT_ID with your actual project ID
```

### 3. (Optional) Run firebase init to let the CLI set up
```bash
cd apps/ascent
firebase init hosting
```
Answer the wizard prompts:
- **Project Setup:** Select your project
- **Public directory:** `dist`
- **Configure as a single-page app:** `Yes`
- **Set up automatic builds and deploys with GitHub:** `No`

The `firebase.json` and `.firebaserc` files in this repo are pre-configured to match these answers, so `firebase init` is optional — you only need `.firebaserc` with the correct project ID.

### 4. First Deploy
```bash
cd apps/ascent
./scripts/deploy.sh
```

## Repeatable Deploy (Post-Setup)

Once `.firebaserc` is configured, every subsequent deploy is a single command:

```bash
./apps/ascent/scripts/deploy.sh
```

Or from the ascent directory:

```bash
pnpm deploy
```

## Verification & Acceptance Criteria
- [x] `firebase.json` hosting config matches the GCP Deployment Protocol blueprint
- [x] `deploy.sh` detects missing prerequisites and exits with actionable messages
- [x] After one-time setup, `./scripts/deploy.sh` deploys successfully and returns a live URL
- [x] Deployed SPA handles direct sub-path navigation (SPA rewrite rule active)
- [x] Only ascent assets are deployed (no backend, web, distiller, or audio-worker files)

## Risk Notes
- **Firebase project must exist**: The deploy script guides the user through creation if `.firebaserc` is missing, but project creation itself is manual (requires GCP console access).
- **Global CLI dependency**: `firebase-tools` must be installed globally (`npm install -g firebase-tools`). This is outside pnpm's scope and must be managed per developer machine.
- **Login session expiry**: Firebase login tokens expire. The script detects this and re-invokes `firebase login`.
- **Build must succeed first**: If `pnpm build` fails, the deploy is blocked. This is intentional — no broken code reaches the CDN.
