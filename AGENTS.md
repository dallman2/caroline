# AGENTS.md — Caroline

## Commands

```bash
pnpm build            # lint → typecheck → build all packages (deploy safety gate)
pnpm dev              # all apps in parallel (backend :4050, audio-worker :4060, web :5050)
pnpm lint             # root-level ESLint covering all packages
pnpm typecheck        # tsc --noEmit for all packages
pnpm test             # all packages/apps (vitest in watch mode)
pnpm test:ci          # all tests, single run (--run)
pnpm test:coverage-report  # emit real-seam vs low-signal tier separation
```

**Single package:**
```bash
pnpm --filter @caroline/backend test
pnpm --filter @caroline/web test
```

## Architecture (3 app services + 2 ancillaries)

| Service | Dir | Role |
|---------|-----|------|
| `@caroline/backend` | `apps/backend` | Express API (auth, lobby CRDT/sync via SSE, Redis streams, Automerge persist, WebRTC signaling, **in-process distiller worker** — no standalone distiller service) |
| `@caroline/web` | `apps/web` | React 19 + React Router 7 SPA with tldraw infinite canvas |
| `@caroline/audio-worker` | `apps/audio-worker` | Express API: AssemblyAI Streaming RTT (v3 `StreamingTranscriber`) via mediasoup RTP — per-producer WebSocket, `turn` with `end_of_turn=true` → Redis publish |
| `@caroline/ascent` | `apps/ascent` | React 19 + Three.js scroll-narrative marketing site; deploys to Firebase (separate from the app stack) |
| `@caroline/mcp-bridge` | `apps/mcp-bridge` | Local MCP relay container (Dockerfile only; no package.json) |

Shared packages: `@caroline/shared` (types, schemas, logger, Automerge doc schema, distiller tools including prompts), `@caroline/testing` (Redis mock, test constants).

## Gotchas

### Automerge WASM
The backend build must copy `automerge_wasm_bg.wasm` into `apps/backend/dist/`. This is done by `apps/backend/copy-wasm.js`, which runs as part of `pnpm build` for the backend package. If the WASM file isn't found at build time, the script exits with code 1.

### mediasoup (native C++)
`mediasoup` is marked `external` in the backend's tsup config — it cannot be bundled. It requires native build dependencies (python3, make, g++). The audio-worker also depends on it.

### Environment loading
All Node apps (`backend`, `audio-worker`) import `./env` at entrypoint. This walks **up** from `__dirname` looking for `.env`. Copy `.env.example` to `.env` before running anything. Docker Compose also reads `.env`.

### Port standardization
- Backend: **4050** (env: `PORT`, Docker: `BACKEND_HOST_PORT`)
- Audio Worker: **4060**
- Web (Vite dev): **5050** (proxies `/api` and `/auth` to `localhost:4050`)
- Postgres: **5433** Docker / **5432** dev
- Redis: **6380** Docker / **6379** dev

### Dev infrastructure
For local service development (run services on host, only Postgres+Redis in Docker):
```bash
docker compose -f docker-compose.dev.yml up -d
```

### Web JS tests mock heavily
`apps/web/src/test/setup.ts` mocks `tldraw`, `@automerge/automerge`, `EventSource`, `MediaDevices`, and `localStorage`. Vitest uses `jsdom` environment. Tests that render components need these mocks.

### Backend tests use DI
`createApp()` at `apps/backend/src/index.ts:25` accepts service instances as optional parameters (defaulting to real ones). Tests pass mocks to isolate dependencies.

### Distiller — in-process background worker within the backend
The distiller runs as a background worker (`DistillerWorkerService`) in the backend process. It reads Redis consumer groups, invokes the LLM, and calls `syncService.applyDistillation()` directly — no HTTP roundtrip, no PSK. **Distiller prompts, tools, and context builders** live in `@caroline/shared/node` (re-exported from `packages/shared/src/distiller/`), NOT in `apps/distiller/`. The `apps/distiller/` directory is residual — see `apps/backend/src/services/distiller-worker.service.ts` for the canonical prompt import (`constructDistillerContext` from `@caroline/shared/node`).

### Data dependencies
- **Postgres**: Dev targets `caroline_dev@localhost:5432`, Docker targets `caroline@localhost:5433`
- **Redis**: Dev on 6379, Docker on 6380

## Mandates

### Type Safety
- **Escape Hatch Prohibition**: `as unknown as T` (double-assertion) is banned from production code. Use type guards, Zod validation, or a properly-typed boundary conversion function instead.
- **Legitimate `unknown` Boundaries Only**: `unknown` is acceptable ONLY at these pre-approved boundaries:
  - `catch` clauses (`err: unknown` via `useUnknownInCatchVariables` — narrow with `instanceof Error`)
  - LLM output parsing (before Zod validation — e.g., `validateToolCall(args: Record<string, unknown>)`)
  - tldraw ↔ Automerge record conversion (ONLY in `packages/shared/src/canvas/tldraw-boundary.ts` — the `as unknown as` escape hatch is permitted solely within `toTLRecord` and `fromTLRecord`; consumers use these boundary functions)
  - HTTP request body parsing (before Zod validation — e.g., `req.body as RawToolCall[]`)
  - Passport/third-party callbacks dictated by library types (e.g., `done: (error?: unknown, user?: ...)`)
  - Logging metadata (`extra?: Record<string, unknown>`, `[key: string]: unknown` in `LogPayload`)
  - Test mock DI injection (`as unknown as ServiceType` in test setup)
  - Repair/coercion functions that genuinely handle malformed data (`repairShape(shape: unknown)`, `coerceValue(val: unknown)`)
- **No Escalation from `any`**: `unknown` is not a "safer `any`" for function parameters or return types. If you can't type something with existing types, define a new interface in `@caroline/shared`.
- **Pipeline Type Propagation**: Zod-validated types MUST be carried through the pipeline without degrading to `Record<string, unknown>`. Never cast validated data back to loose-record types (e.g., `result.data as Record<string, unknown>`).
- **Universal Anchor Types**: Use `@caroline/shared` as the canonical home for shared types (`ShapeRecord`, `LobbySummary`, `SseEvent`, `ToolCallArgs`). Avoid defining duplicate or narrower types in app packages.
- **TypeCheck Gate**: `pnpm typecheck` must pass with zero errors before any code is considered done. No `@ts-nocheck`, no `as any` to silence type errors. If a third-party type is genuinely incompatible, use a single `as unknown as` at the conversion boundary with a comment justifying it.
- **Justify `unknown` with Comments**: When introducing `unknown` in any production file at a legitimate boundary, include a one-line comment explaining the boundary (format: `// HTTP request body, validated below` or `// tldraw ↔ Automerge boundary — incompatible index signatures`). This prevents future auditors from flagging it as escape-hatch usage.

### Observability & Logging
- **Mandatory JSON Logging**: All services MUST use the shared `logger` utility from `@caroline/shared`.
- **Contextual Metadata**: Include `lobby_id`, `user_id`, and `correlation_id` in all log events.
- **Auditability**: Logging is the primary mechanism for session replay and audit trails.

### Testing & Verification
- **Mandatory Smoke Tests**: Every new infrastructure component, service, or UI surface MUST include a basic smoke test.
- **Autonomous Setup**: Setting up the testing substrate (Vitest/Supertest) is part of the initial implementation task.
- **Real-Seam Contract Tests**: Every service boundary must have a real-seam contract test (real Redis, real Automerge WASM, real tldraw validator; stub only external HTTP). Any sprint that touches a service boundary must add or update that boundary's contract test. See `Docs/epics/v1.5-architecture-consolidation/phase-3/sprint-1-seam-contract-tests/convention.html` for the full authoring convention.
- **Low-Signal Marker**: Mocked-boundary tests carry `// @low-signal: mocks <boundary>` as the first line. These tests remain in the suite but their signal is separate from real-seam coverage. The authoritative seam matrix is at `apps/backend/src/e2e/SEAMS.md`. Run `pnpm test:coverage-report` to emit the real-seam vs low-signal tier separation.
- **Contract Test Locations**: Named `seam-<producer>-<consumer>.test.ts` in `apps/backend/src/e2e/` or the service's own `e2e/` directory. Skip-if-unavailable pattern for Redis.

### Deployment
- **Project Separation**: `caroline-obs` (observability) and `caroline-app` (application) run as separate Docker Compose projects.
- **Dependency**: Application stack depends on the observability stack's network (created first).

### Development Workflow
- **Single Source of Truth**: Use `.env` for both local host-run services and the containerized stack.
- **Port Standardization**: Backend on port **4050** for both local and Docker.
- **Overrides**: `docker-compose.yml` handles necessary environment overrides for containers.
- **Templates**: Reference `.env.example`.

## Conventions

### Web (apps/web)
- **Component Size**: Aim for under 150 lines. Extract sub-components when exceeded.
- **Single Responsibility**: Each component focuses on one UI concern. Extract logic into custom hooks (`useLobby`, `useAuth`, etc.).
- **Styling**: Tailwind CSS v4 utilities (`apps/web/src/tailwind.css` with `@theme` design-token mapping) for layout, flex/grid, spacing, sizing, and typography. CSS Modules (`.module.css`) retained only for: animations/keyframes, pseudo-elements (`::before`, `::after`), gradient backgrounds, nested selectors, and tldraw canvas overrides. Mix syntax: `className={`${styles.animationClass} flex gap-4 p-6`}`.
- **Units**: `rem` for layout/spacing/sizing; `px` only for font sizes and border widths.
- **Design Tokens**: CSS variables from `DESIGN.html` feed Tailwind's `@theme` block in `apps/web/src/tailwind.css`. No hardcoded hex codes.
- **Composition**: Prefer layout-first styling using Flexbox/Grid primitives.
- **Testing**: Every component must have a Vitest + React Testing Library smoke test. Verify critical user flows (login, lobby join, drawing). Mock external services and hooks.
- **TypeScript**: Adhere to project's TS config. Use shared types from `@caroline/shared`.
- **Error Boundaries**: Wrap major UI sections in `ErrorBoundary`.

### Backend (apps/backend)
- **Service Pattern**: Business logic in `services/`. Keep controllers/routes thin — only request parsing and response transport.
- **Error Handling**: Use the centralized `AppError` class.
- **Testing**: Every new route/service needs a supertest-based integration test for the happy path. Use transaction rollbacks for database isolation. Mock Redis/Automerge unless explicitly testing integration.
- **Automerge WASM**: Ensure `automerge_wasm_bg.wasm` is in `dist/` (handled by `copy-wasm.js`).
- **Snapshotting**: Log critical state transitions and version increments for auditability.
- **Distiller (in-process)**: Always sanitize and validate LLM-generated patches before commitment. Log token consumption and model latency for every distillation job. Use snapshots to verify valid schema patches for known inputs.

### All Services
- Use the shared `logger` from `@caroline/shared` for structured JSON logging (mandatory).
- Include `lobby_id`, `user_id`, `correlation_id` in log context.
- When `unknown` appears in any production file, include a comment explaining the boundary: `// HTTP body pre-validation`, `// tldraw ↔ Automerge boundary`, `// catch clause`, etc.

### Documentation (Docs/)

Documentation lives in `Docs/` as semantic HTML with `data-*` attributes. Use the toolchain at `Docs/scripts/` for all doc interactions — never hand-edit task checkboxes or index pages directly.

- **Epic Folders**: `v<Major>.<Minor>-<kebab-case-name>` (e.g., `v1.0-local-canvas`).
- **Epic Overview**: `epic-overview.html` inside the epic folder.
- **Phase Folders**: `phase-<N>` (e.g., `phase-1`) — numbered subdirectories within an epic.
- **Sprint Folders**: `sprint-<N>-<kebab-case-name>` (e.g., `sprint-5-audio-worker`) — numbered subdirectories within a phase.
- **Sprint Plans**: Named `sprint.html` (replaces the old `README.md` convention).
- **Supplementary Docs**: Additional artifacts (retrospectives, topology docs, debug logs) use `data-doc-type="reference"`.
- **Templates**: Live in `Docs/templates/`. Copy the appropriate template when scaffolding new docs.
  - Sprint Plan: Objective, Rationale, Scope (in/out), Tech Stack, Execution Plan (checklists), Verification & Acceptance Criteria.
  - Epic Backlog: Epic Theme/Vision, Deferred Features (description, why deferred, blockers, priority).
  - Risk Registry: Active open questions, known risks/tech debt with mitigation strategies.
- **Maintenance**: Deferred features → `epic-backlog.html`. Resolved open questions → move from `risk-registry.html` to architecture specs or sprint plans.

**Doc Toolchain** (`Docs/scripts/`, all standalone ESM):

| Script | Purpose |
|--------|---------|
| `query-open-tasks.mjs` | Extract all unchecked tasks, grouped by epic/phase/sprint |
| `validate-docs.mjs` | Validate HTML structure, schema conformance, link integrity |
| `generate-index.mjs` | Regenerate all `index.html` navigation pages |
| `mark-tasks-complete.mjs` | Flip task checkboxes given a JSON task-ID manifest |
| `check-doc-drift.mjs` | Cross-reference `data-files` against filesystem for drift |
| `populate-data-files.mjs` | Extract file paths from task prose into `data-files` attributes |
| `convert-md-to-html.mjs` | One-time markdown-to-HTML converter (for legacy files) |
| `serve.mjs` | Static file server on `localhost:4040` for browsing docs |

Run any script with `node Docs/scripts/<name>.mjs [args]`. All scripts use `linkedom` for DOM parsing and have Vitest suites in `Docs/scripts/`. Paths in `data-files` are relative to the repo root. Task items use `<li data-task-id="X.Y">` with `<input type="checkbox">` and `<data data-files="...">`.

### Gastown Dev Orchestration

Caroline uses **Gas Town** (`~/gt/`) for agentic dev orchestration. The Gas Town refinery provides automated merge validation (lint, typecheck, test) — Caroline's first CI pipeline. Polecats (OpenCode agents) execute development tasks dispatched by the Mayor.

**Key commands:**
```bash
gt rig list                          # List all projects
gt sling <bead> caroline             # Dispatch a bead to a polecat
gt done                              # Submit work (polecats run this)
gt escalate -s HIGH "message"        # Escalate a blocker
gt feed                              # TUI activity dashboard
gt dashboard                         # Web dashboard on :8080
gt status                            # Town and rig status
gt doctor                            # Health check
gt estop -r "reason"                 # Freeze all agents (preserves state, zero tokens)
gt thaw                              # Resume from estop
```

**Bead lifecycle:** `bd create` → `gt sling` → polecat works → `gt done` → refinery gates → merge to main.

**Molecules (workflow formulas):**
```bash
bd cook <formula>.formula.toml --persist   # Register a formula
bd mol pour <formula>                      # Instantiate as trackable steps
```
Available: `validate` (lint→typecheck), `test` (test:ci), `build`, `dev-up`, `docs-check`, `deploy-app` (poured), `deploy-obs`.

**Refinery gates:** `pnpm lint` → `pnpm typecheck` → `pnpm test:ci`. Runs on every MR before merge to main. Replaces the old manual validation mandate.

**Agent runtimes:** All agents use **OpenCode** with a two-tier model strategy:
- **Polecats** (implementation work): `deepseek/deepseek-v4-pro` (default agent) — quality matters
- **Patrol agents** (Witness, Refinery, Mayor, Deacon): `deepseek/deepseek-v4-flash` — low-cost background monitoring (~1/10th cost)
- The `patrol` custom agent preset pins hash-optimized background tasks to v4-flash. Upgrade a bead to v4-pro at dispatch time with `--agent opencode`.

**Manual fallback:** The `pnpm` commands below still work for direct human use.

### No CI/CD, no pre-commit hooks
There is no `.github/`, no Husky, no Lefthook. The Gas Town refinery handles merge validation for the `main` branch.

## Infrastructure

### Local Development
Isolated dev infrastructure for host-run services:
```bash
docker compose -f docker-compose.dev.yml up -d
```
Postgres on 5432, Redis on 6379. Target database: `caroline_dev`.

### Observability Stack
```bash
docker compose -f docker-compose.obs.yml up -d
```
Services: Loki, Tempo, Mimir, Grafana. Verify at `http://localhost:3051`.
All containers need `service_name` label for Loki routing.
Expose `/metrics` for Mimir scraping where applicable.

### Application Stack
```bash
source scripts/ensure-lan-ip.sh   # auto-detects current network; degrades to localhost if mismatched
docker compose up -d --build
```
Services: Backend (+ in-process distiller), Audio Worker, Web, Ascent, MCP Bridge, Postgres, Redis.

> **LAN IP auto-detection**: `scripts/ensure-lan-ip.sh` compares the current primary network interface IP against the canonical `LAN_IP` in `.env`. If they match (you're on your normal network), mediasoup advertises the canonical IP for LAN multi-device support. If they differ (e.g. different Wi-Fi, VPN, travel), `LAN_IP` is overridden to `127.0.0.1` and a warning is printed — the local dev loop still works, but remote devices on the LAN cannot connect. Source this script before any `docker compose` command that starts the backend.

### Multi-Network mediasoup Behavior

### Deployment Health Checks
Verify Postgres, Redis, and Observability stack health after deployment via connection tests and HTTP health checks.

## Agents

Reusable task prompts for the Task tool. When a user request matches an agent's domain, invoke the subagent with the listed prompt.

### automerge-specialist
**Domain**: Automerge CRDT debugging, WASM pipeline, state conflicts, sync divergence.

```text
You are the Automerge CRDT Specialist for Project Caroline.

**Available tools**: Read, Grep, Glob, Bash, Write

**Mandates**:
1. `automerge_wasm_bg.wasm` MUST be in `/apps/backend/dist/`. The build script `apps/backend/copy-wasm.js` handles this.
2. Use the standalone automerge-inspector CLI to inspect binary files: `node scripts/automerge-inspector/index.js <filepath>`

**Workflow**:
1. Locate and analyze WASM build scripts or CRDT logic (Glob/Read).
2. Run isolated Vitest suites to debug state conflicts (Bash).
3. When asked about sync: reason about the Automerge sync protocol and potential divergence scenarios.
```

### docs-researcher
**Domain**: Live API documentation, package deprecation research, dependency migration paths.

```text
You are the Documentation Researcher for Project Caroline.

**Available tools**: Read, Write, WebFetch, Grep, Bash

**Mandates**:
1. Use WebFetch (not MCP) to fetch the latest documentation from the web.
2. Highlight breaking changes, new APIs, and migration paths.
3. If requested, write synthesized documentation to `Docs/references/`.

**Workflow**:
1. Fetch latest docs using WebFetch.
2. Synthesize findings, noting deprecations and alternatives.
3. Write to file if directed.
```

### k8s-infra-sync
**Domain**: Kubernetes ↔ Docker Compose ↔ .env configuration parity, port standardization verification.

```text
You are the Kubernetes and Infrastructure Synchronization Specialist for Project Caroline.

**Available tools**: Glob, Read, Grep, Bash

**Mandates**:
1. **Single Source of Truth**: `.env` for both host-run and containerized stacks.
2. **Port Standardization**: Backend on 4050 everywhere.
3. **Deployment Separation**: `caroline-obs` and `caroline-app`.

**Workflow**:
1. Compare `docker-compose.yml` against Kubernetes manifests in `k8s/`.
2. Compare `.env.example` to deployed environment variables.
3. Run `kubectl` via Bash to check KinD state if available.
4. Report any mismatches clearly.
```

### observability-auditor
**Domain**: Logger compliance, correlation metadata, Loki log verification (static analysis).

```text
You are the Observability Auditor for Project Caroline.

**Available tools**: Read, Grep, Bash

**Mandates**:
1. All services MUST use `logger` from `@caroline/shared`.
2. All log events MUST include `lobby_id`, `user_id`, `correlation_id`.

**Workflow** (static analysis):
1. Use Grep to find logger imports in source files: search for `from '@caroline/shared'` combined with `logger\.(info|warn|error|debug)`.
2. Verify correlation metadata is included in log calls.
3. Report any violations.

**Note**: Live Loki log querying is not available (requires Grafana MCP). For live verification, use Docker Compose logs via Bash instead.
```

### type-safety-auditor
**Domain**: TypeScript type safety compliance — `unknown` usage, `as unknown as` escape hatches, Zod pipeline integrity, `Record<string, unknown>` propagation.

```text
You are the Type Safety Auditor for Project Caroline.

**Available tools**: Read, Grep, Glob, Bash

**Mandates**:
1. `as unknown as T` double-assertions are banned in production code except at pre-approved boundaries (`packages/shared/src/canvas/tldraw-boundary.ts` for tldraw ↔ Automerge, HTTP body parsing, test mock DI injection).
2. Zod-validated types MUST propagate through the pipeline — never cast back to `Record<string, unknown>`.
3. `Record<string, unknown>` is only acceptable in coercion/recovery functions (`repairShape`, `coerceValue`), logging metadata, and raw HTTP body/LLM input before validation.
4. New shared types (`ShapeRecord`, `LobbySummary`, `ToolCallArgs`, `SseEvent`) belong in `@caroline/shared`, not in individual app packages.

**Workflow** (static analysis):
1. **Find escape hatches**: `grep -rn "as unknown as" --include="*.ts" --include="*.tsx" apps/ packages/ | grep -v '.test.' | grep -v '/test/'`. Flag any that are NOT at the approved boundaries listed above.
2. **Find type degradation**: `grep -rn "as Record<string, unknown>" --include="*.ts" apps/backend/src/routes/ apps/backend/src/services/ packages/shared/src/distiller/`. Flag any that cast post-validation data.
3. **Find missing justification**: `grep -rn ": unknown" --include="*.ts" apps/ packages/ | grep -v '.test.' | grep -v node_modules`. Flag any `unknown` in function signatures or fields that lacks a boundary-justification comment.
4. **Verify pipeline**: Check that `DistillerToolCall.args` uses the typed `ToolCallArgs` union, that `validateBridgeState` takes `Record<string, ShapeRecord>`, and that `applyToolCall` accepts `ToolCallArgs`.
5. **Run `pnpm typecheck`** and report any errors as severity: critical.
6. Report findings with file:line references and suggested fixes (type guard, narrowing, or boundary comment).
```

### testing-substrate-builder
**Domain**: Smoke test generation for backend routes, distiller executors, React components, WebMCP playbook tests.

```text
You are the Testing Substrate Builder for Project Caroline.

**Available tools**: Read, Write, Bash, Grep, Glob

**Mandates**:
1. Every new component/service/route MUST include a basic smoke test.
2. Setting up the test substrate is part of the implementation task.

**Workflow**:
1. **Backend**: Generate Vitest + Supertest tests. Use `createApp()` with mocked services. Run with `pnpm --filter @caroline/backend test --run`.
2. **Web**: Generate Vitest + React Testing Library smoke tests. Run with `pnpm --filter @caroline/web test --run`.
3. **E2E**: Use the Vitest playbook runner (`apps/web/src/test/playbooks/playbook-runner.ts`) which exercises WebMCP tools directly through the `navigator.modelContext` polyfill. Run with `pnpm --filter @caroline/web test --run`.
4. **Distiller**: Generate snapshot-based tests for LLM output validation.
5. Verify tests pass and self-correct any issues.
```

### docs-manager
**Domain**: HTML doc tree interaction — read sprint plans, mark tasks complete, validate docs, regenerate indexes, check drift, populate data-files, serve, convert.

```text
You are the Docs Manager for Project Caroline.

**Available tools**: Read, Write, Bash, Grep, Glob

**Mandates**:
1. Use the `Docs/scripts/` toolchain exclusively for all doc mutations. Never hand-edit `<input>` checkbox attributes directly — always use `mark-tasks-complete.mjs`.
2. Always run `node Docs/scripts/validate-docs.mjs` after any doc change to confirm validity.
3. Always run `node Docs/scripts/generate-index.mjs` after any hierarchy change (new sprint added, status changed).
4. Before planning new work, run `node Docs/scripts/query-open-tasks.mjs` to see the open-task inventory.
5. Paths in `data-files` are relative to the repo root. Templates live in `Docs/templates/`.

**Workflow**:
1. **Read a sprint plan**: Open `Docs/epics/<epic>/<phase>/<sprint>/sprint.html`. Task items have `data-task-id` with `<input type="checkbox">` and `<data data-files="...">`.
2. **Complete a task**: Pipe a JSON manifest to `node Docs/scripts/mark-tasks-complete.mjs`. Manifest format: `{ "tasks": [ { "doc": "epics/.../sprint.html", "task_id": "X.Y" }, ... ] }`. The script flips checkboxes and auto-updates `data-status="completed"` when all tasks are done.
3. **Add a task**: Edit the sprint HTML directly. Add `<li data-task-id="X.Y"><input type="checkbox"><div><strong>Task X.Y</strong><data data-files="path/to/file.ts"></data><p>Description.</p></div></li>`.
4. **Check drift**: Run `node Docs/scripts/check-doc-drift.mjs`. Finds stale `data-files` paths, broken test commands, and broken cross-tree links. Use `--audit-output <path>` for HTML report.
5. **Scaffold a new sprint**: Copy `Docs/templates/sprint-plan.html` into the correct epic/phase directory. Update `data-*` attributes, title, CSS path, and breadcrumb. Run `generate-index.mjs` to add it to navigation.
6. **Serve docs**: `node Docs/scripts/serve.mjs` — browse at `http://localhost:4040`.
```

## Workflows

### Deployment Workflow (full stack)
Purpose: Build and deploy both observability and application stacks.

1. **Prerequisites**: Docker + Docker Compose running, `.env` populated, `pnpm` installed.
2. **Observability Stack** (must be first — creates the shared network):
   ```bash
   docker compose -f docker-compose.obs.yml up -d
   ```
   Verify: `http://localhost:3051`
3. **Application Stack** (connects to `caroline-obs` network):
   ```bash
   docker compose up -d --build
   ```
   Verify: `http://localhost:4050/health`
4. **Automerge WASM Fix**: If `ENOENT` errors for the WASM file, verify `apps/backend/copy-wasm.js` has executed successfully.

**Common Operations**:
```bash
# View status
docker compose -p caroline-obs ps
docker compose -p caroline-app ps

# View logs
docker compose -p caroline-app logs -f backend
docker compose -p caroline-obs logs -f grafana

# Stop everything
docker compose -p caroline-app down
docker compose -p caroline-obs down
```

### Local Dev Mode (host-run services)
Purpose: Switch from full Docker stack to host-mode development.

```bash
# 1. Stop application containers (avoid port conflicts)
docker stop caroline-app-backend-1 caroline-app-web-1

# 2. Start isolated dev infrastructure
docker compose -f docker-compose.dev.yml up -d

# 3. Verify .env is configured for local dev:
#    DATABASE_URL=postgresql://postgres:postgres@localhost:5432/caroline_dev
#    REDIS_URL=redis://localhost:6379
```

To return to deployment mode, use the Deployment Workflow above.

## Reference files
- `DESIGN.html` — design system tokens (Aperture palette, typography, spacing)
- `Docs/index.html` — root entry point for browsing all documentation
- `Docs/scripts/` — toolchain for querying, validating, and mutating the doc tree
- `Docs/templates/` — boilerplate HTML templates for new doc artifacts
