# Sprint 3.6: Build Optimization & Pre-built Modules

## Objective
Reduce the full-stack build time and minimize Docker image sizes by optimizing the build context and isolating native module compilation.

## 1. Context Optimization (`.dockerignore`)
The Docker build context was reduced from ~25MB per service to <1MB by implementing a global `.dockerignore` file. This prevents unnecessary files like `node_modules`, `.git`, and documentation from being sent to the Docker daemon.

**Key exclusions:**
- `node_modules`
- `dist`
- `.git`
- `Docs`
- `plans`

## 2. Native Compilation Isolation
Previously, native modules like `@discordjs/opus` were being compiled during the `runtime` stage of the Docker build. This required build tools (`python3`, `make`, `g++`) to be present in the final production image and added significant latency to the deployment.

**Optimizations:**
- **Build Stage Compilation:** All dependencies are now installed and compiled in the `build` stage.
- **Production Pruning:** devDependencies are pruned in the `build` stage using `pnpm install --prod`.
- **Clean Runtime:** The `runtime` stage now only contains the production `node_modules` and the built JS assets. final images are significantly smaller and no longer contain C++ toolchains.

## 3. Parallelism Investigation
Docker Compose by default builds all services in parallel if they do not have `depends_on` relationships that block the build. In the Caroline stack:
- **Parallel Builds:** `backend`, `audio-worker`, `distiller`, and `web` are built concurrently.
- **CPU Saturation:** Build times are now primarily gated by the local machine's ability to parallelize multiple `pnpm install` and compilation tasks.

## Performance Metrics (Post-Optimization)
- **Context Transfer:** < 2 seconds (was ~25 seconds).
- **Shared Package Build:** ~1.5 seconds.
- **Total Deployment (Clean):** ~150 seconds (includes cold `pnpm install` across 4 containers).
- **Total Deployment (Cached):** < 30 seconds.

## Acceptance Criteria Verified
- [x] A root `.dockerignore` file exists.
- [x] Dockerfiles for all Node services use multi-stage builds to isolate compilation.
- [x] Final images are slim and contain zero build tools.
