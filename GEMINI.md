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
- **Logging**: Use structured logging (Pino/Winston) with `lobby_id` context whenever possible.

### 3. Development Workflow
- **Package Management**: Use `pnpm`.
- **Environment**: All configuration should be driven by `.env` files (see `.env.example`).
- **Automerge WASM**: The backend requires `automerge_wasm_bg.wasm` in its `dist/` folder. This is handled by `apps/backend/copy-wasm.js` during the build.

### 4. Deployment & Operations
- **Project Separation**: The stack is split into two Docker Compose projects:
  - `caroline-obs`: Observability stack (Loki, Tempo, Mimir, Grafana).
  - `caroline-app`: Core application stack (Backend, Distiller, DB, Redis).
- **Network Dependency**: `caroline-app` depends on the `caroline-obs` external network. Always start the observability stack first.
- **Automation**: Use the `caroline-deploy` skill for consistent local builds and deployments.
