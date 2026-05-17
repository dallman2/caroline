# Sprint 1.1: Docker & Compose Deployment

## Objective
Containerize the `@caroline/ascent` app with a multi-stage Docker build (pnpm monorepo → nginx:alpine) and integrate it into the local `docker-compose.yml` application stack so it deploys alongside backend, web, distiller, and audio-worker.

## Rationale & Context
Sprint 1.0 established the app scaffold with typecheck, build, and test. The next step is local Docker deployment parity with the existing apps. The ascent app is a static SPA (no backend dependency, no node runtime in production), so its containerization follows the `apps/web` pattern: build inside the monorepo context via pnpm, then serve the Vite-distilled static bundle through nginx.

**Critical monorepo constraint**: All Dockerfiles in this repo copy every workspace's `package.json` before running `pnpm install --frozen-lockfile`. Adding a new workspace means every Dockerfile must be updated to include `apps/ascent/package.json` in its COPY layer. Failing to do this will break the build of backend, web, distiller, and audio-worker containers.

## Scope

### In-Scope
- `apps/ascent/Dockerfile` — multi-stage (pnpm build → nginx:alpine runtime)
- `apps/ascent/nginx.conf` — SPA `try_files` fallback, no backend proxy (landing page is standalone)
- `docker-compose.yml` — new `ascent` service block
- `.env.example` — `ASCENT_HOST_PORT` variable
- Update all existing Dockerfiles to include `apps/ascent/package.json` in their COPY layers
- Verify full-stack `docker compose build` succeeds and `docker compose up` serves the ascent app

### Out-of-Scope
- Firebase Hosting deployment — deferred to sprint 2.x (manifesto specifies Firebase, but local Docker is the first deployment target)
- observability labels / Loki integration — can be added later alongside other apps
- Production CDN / cache headers in nginx.conf — deferred to production hardening sprint
- GitHub Actions / CI pipeline — no CI/CD in this project

## Tech Stack
- **Build stage**: `node:20-slim`, pnpm (via corepack), monorepo context
- **Runtime stage**: `nginx:alpine`
- **Orchestration**: Docker Compose (`caroline-app` project)
- **Networking**: `caroline-app` bridge network

## Execution Plan (Tasks)

### 1. Ascent Dockerfile & nginx.conf
- [x] Create `apps/ascent/Dockerfile` following the `apps/web/` multi-stage pattern:
  - Stage 1 (build): node:20-slim, copy all workspace package.json files (including ascent), pnpm install, COPY . ., `pnpm run --filter @caroline/ascent... build`
  - Stage 2 (runtime): nginx:alpine, copy `dist/` to `/usr/share/nginx/html`, copy `nginx.conf` to `/etc/nginx/conf.d/default.conf`, expose 80
- [x] Create `apps/ascent/nginx.conf`:
  - Listen on port 80
  - Root `/usr/share/nginx/html`
  - `try_files $uri $uri/ /index.html` (SPA client-side routing fallback)
  - No proxy locations (standalone landing page)

### 2. Docker Compose Integration
- [x] Add `ascent` service to `docker-compose.yml`:
  - `build.context: .`, `build.dockerfile: apps/ascent/Dockerfile`
  - `ports: "${ASCENT_HOST_PORT:-5080}:80"`
  - `labels: service_name: "caroline-ascent"`
  - `networks: caroline-app`
  - No `depends_on` (no backend dependency)
- [x] Add `ASCENT_HOST_PORT=5080` to `.env.example`

### 3. Update All Existing Dockerfiles
- [x] Add `COPY apps/ascent/package.json ./apps/ascent/` to each Dockerfile:
  - [x] `apps/backend/Dockerfile`
  - [x] `apps/web/Dockerfile`
  - [x] `apps/distiller/Dockerfile`
  - [x] `apps/audio-worker/Dockerfile`
- [x] Verify: each Dockerfile's COPY block lists all 7 workspaces (5 apps + 2 packages)

### 4. Verification
- [x] `docker compose -f docker-compose.yml build ascent` — builds successfully (`Image caroline-app-ascent Built`)
- [x] `docker compose -f docker-compose.yml up ascent` — serves at `http://localhost:5080`
- [x] Three depth sections visible in the browser
- [x] Deep-link test: navigating directly to a sub-path (e.g., `/nonexistent`) returns index.html (SPA fallback works)
- [x] `docker compose build` — full-stack build succeeds (verifies all Dockerfiles were updated correctly)
- [x] `docker compose ps` — all 7 services (postgres, redis, backend, distiller, audio-worker, web, ascent) report healthy

## Risk Notes
- **Docker COPY explosion**: Every new workspace added to the monorepo must update every Dockerfile. This is a known maintenance burden; a future optimization could use a `pnpm deploy` based strategy or a shared build context script.
- **Port collision**: ASCENT_HOST_PORT defaults to 5080. If the host already has something on 5080, the env var must be overridden.
- **nginx.conf simplicity**: No gzip, caching headers, or security headers yet. These should be added in a production-hardening sprint.
