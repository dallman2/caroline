---
name: caroline-deploy
description: Build and deploy the Caroline application stack and observability stack as separate Docker Compose projects. Use this skill when the user wants to start or update the local development environment.
---

# Caroline Deployment Workflow

This skill automates the process of building and deploying the Caroline stack, ensuring that the observability and application layers are correctly separated and networked.

## Prerequisites

- `docker` and `docker compose` installed and running.
- `.env` file populated with necessary variables (see `.env.example`).
- `pnpm` installed for building shared packages.

## Deployment Sequence

Deployment MUST happen in this specific order to ensure network dependencies are met.

### 0. Cleanup Local Dev
If switching from local development mode, tear down the isolated infrastructure to free up standard ports (5432, 6379).

```bash
docker compose -f docker-compose.dev.yml down
```

### 1. Observability Stack

The observability stack creates the `caroline-obs` network which the application stack depends on.

```bash
docker compose -f docker-compose.obs.yml up -d
```
- **Project Name:** `caroline-obs`
- **Services:** Loki, Tempo, Mimir, Grafana.
- **Verification:** `http://localhost:3051` (Grafana).

### 2. Application Stack

The application stack connects to the `caroline-obs` network. By default, you should ONLY rebuild the specific services that have changed during the current task to save time and resources.

**Surgical Build (Default):**
```bash
docker compose up -d --build <service-name>
```
Example: `docker compose up -d --build backend`

**Full Rebuild:**
Only perform a full rebuild if explicitly requested by the user or if cross-cutting changes (like `packages/shared`) require it.
```bash
docker compose up -d --build
```
- **Project Name:** `caroline-app`
- **Services:** Backend, Distiller, Audio Worker, Postgres, Redis.
- **Verification:** `http://localhost:4050/health` (Backend).

## Build Fixes & Utilities

### Automerge WASM Fix
The backend service requires `automerge_wasm_bg.wasm` to be present in its `dist` directory. This is handled by a utility script in the backend app:

- **Path:** `apps/backend/copy-wasm.js`
- **Execution:** Triggered automatically by `pnpm run build` in the backend directory.

If you encounter `ENOENT` errors for the WASM file, verify that `copy-wasm.js` has successfully executed.

## Common Operations

### View Status
```bash
docker compose -p caroline-obs ps
docker compose -p caroline-app ps
```

### View Logs
```bash
docker compose -p caroline-app logs -f backend
docker compose -p caroline-obs logs -f grafana
```

### Stop Everything
```bash
docker compose -p caroline-app down
docker compose -p caroline-obs down
```
