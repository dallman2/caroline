# GEMINI Instructions

This file contains foundational mandates and instructions for Gemini CLI within this workspace.

## Repository Patterns & Conventions

### 1. Monorepo Structure
- **apps/backend**: Express/Fastify API.
- **apps/distiller**: Background LLM worker.
- **apps/web**: React + tldraw frontend.
- **packages/shared**: Shared types, constants, and Automerge schemas.

### 2. Architectural Patterns
- **Service Pattern**: Business logic should reside in `services/`, keeping `routes/` or `controllers/` focused on transport.
- **Error Handling**: Use a centralized `AppError` class for consistent API responses.

### 3. Structured Logging & Observability
- **Mandatory JSON Logging**: All services MUST use the shared `logger` utility from `@caroline/shared`. NEVER use `console.log` directly in backend or worker code.
- **Contextual Metadata**: Always include relevant context in log calls (e.g., `lobby_id`, `user_id`, `correlation_id`).
- **Semantic Levels**: 
  - `info`: Key system events (startup, user join, snapshot save).
  - `error`: Unexpected failures (include stack traces).
  - `warn`: Recoverable issues or security-relevant events (invalid token).
- **Auditability**: Logging is the primary mechanism for session replayability and audit trails. Ensure critical state transitions in Automerge or Redis are logged with their resulting IDs or versions.

### 4. Testing Posture
- **Mandatory Smoke Tests**: Every new infrastructure component, service, or UI surface MUST include a basic smoke test as part of the initial implementation.
- **Boilerplate First**: Setting up the testing substrate (test files, configuration, and basic assertions) is mandatory and should be performed autonomously without explicit instruction.
- **Keep it Simple**: Prioritize basic "smoke tests" that verify the component mounts, initializes, or handles a basic happy path. Do not over-engineer tests unless specifically directed.
- **Sprint Integration**: All sprint plans and task lists generated or updated MUST include explicit "Smoke Test" tasks for every new surface or feature.

### 5. Development Workflow
- **Package Management**: Use `pnpm`.
- **Environment**: All configuration should be driven by `.env` files (see `.env.example`).
- **Automerge WASM**: The backend requires `automerge_wasm_bg.wasm` in its `dist/` folder. This is handled by `apps/backend/copy-wasm.js` during the build.

### 6. Deployment & Operations
- **Project Separation**: The stack is split into two Docker Compose projects:
  - `caroline-obs`: Observability stack (Loki, Tempo, Mimir, Grafana).
  - `caroline-app`: Core application stack (Backend, Distiller, DB, Redis).
- **Network Dependency**: `caroline-app` depends on the `caroline-obs` external network. Always start the observability stack first.
- **Automation**: Use the `caroline-deploy` skill for consistent local builds and deployments.

### 7. Local Infrastructure (Sprint 2.1)
- **Isolation**: For local development (`pnpm dev`), use the dedicated infrastructure stack.
- **Workflow**:
  1. Start infrastructure: `docker compose -f docker-compose.dev.yml up -d`
  2. Start services: `pnpm dev`
- **Data**: Local development uses the `caroline_dev` database and standard ports (5432, 6379) to avoid conflicts with the full `caroline-app` stack.
