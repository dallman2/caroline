# Caroline: Project Mandates

This file contains the foundational architectural mandates for Project Caroline. Domain-specific instructions are distributed throughout the workspace for progressive disclosure.

## 1. High-Level Architecture
- **Monorepo**: Powered by `pnpm` workspaces.
- **Core Stack**: React (Web), Express/Fastify (Backend), Automerge (CRDT), Redis/Postgres (Persistence).
- **Edge-Cloud Symbiosis**: Heavy ML (transcription/vision) happens on the Human Edge; the Cloud (Backend/Distiller) handles coordination and distillation.

## 2. Directory-Specific Instructions
Refer to local `GEMINI.md` files for domain-specific rules:
- **Project Documentation**: `Docs/GEMINI.md` (Standardized structure and templates)
- **Web Frontend**: `apps/web/GEMINI.md`
- **Backend API**: `apps/backend/GEMINI.md`
- **Distiller Worker**: `apps/distiller/GEMINI.md`
- **Infrastructure/K8s**: `k8s/GEMINI.md`

## 3. Global Engineering Standards

### Observability & Logging
- **Mandatory JSON Logging**: All services MUST use the shared `logger` utility from `@caroline/shared`.
- **Contextual Metadata**: Include `lobby_id`, `user_id`, and `correlation_id` in all log events.
- **Auditability**: Logging is the primary mechanism for session replay and audit trails.

### Testing & Verification
- **Mandatory Smoke Tests**: Every new infrastructure component, service, or UI surface MUST include a basic smoke test.
- **Autonomous Setup**: Setting up the testing substrate (Vitest/Supertest) is part of the initial implementation task.

### Deployment
- **Project Separation**: 
  - `caroline-obs`: Observability stack (Loki, Tempo, Mimir, Grafana).
  - `caroline-app`: Core application stack (Backend, Distiller, DB, Redis).
- **Dependency**: The application stack depends on the observability stack's network.

## 4. Development Workflow

### Environment Management
- **Single Source of Truth**: Use `.env` for both local host-run services and the containerized stack.
- **Port Standardization**: The backend is standardized on port **4050** for both local and Docker deployments.
- **Overrides**: `docker-compose.yml` handles necessary environment overrides (e.g., service hostnames) for the containerized stack.
- **Templates**: Reference `.env.example`.

### Automerge WASM
- **Management**: `automerge_wasm_bg.wasm` MUST be in the backend's `dist/` folder. This is handled by `apps/backend/copy-wasm.js` during the build process.

