# Sprint 0: Repository Setup & Foundation

## Objective
Initialize the project structure and define the core architectural patterns to ensure a consistent development lifecycle across the monorepo.

## Tech Stack
- **Package Manager:** `pnpm` (with Workspaces).
- **Language:** TypeScript 5.x.
- **Project Scaffold:** Monorepo structure with `apps/` and `packages/`.

## Tasks

### 1. Workspace Initialization
- [ ] **PNPM Workspace:** Run `pnpm init` and create `pnpm-workspace.yaml`.
- [ ] **Base Folder Structure:**
    - `apps/backend`: Node.js Express/Fastify API.
    - `apps/distiller`: Background LLM worker.
    - `apps/web`: React + tldraw frontend.
    - `packages/shared`: Shared types, constants, and Automerge schemas.

### 2. Tooling & DX
- [ ] **TypeScript Config:** Setup base `tsconfig.json` with strict mode enabled and path aliases.
- [ ] **Environment Management:** Create `.env.example` templates for all apps.

### 3. Core Patterns & Conventions
- [ ] **Service Pattern:** Establish a standard for "Services" (logic) vs "Controllers/Routes" (transport) in the backend.
- [ ] **Error Handling:** Define a global error handling strategy and custom `AppError` class.
- [ ] **Logging:** Setup a structured logger (e.g., Pino or Winston) with consistent metadata (e.g., `lobby_id`).
- [ ] **GEMINI.md Update:** Document these patterns and conventions for future agentic collaboration.

## Verification
- [ ] Run `pnpm install` and verify the lockfile is generated correctly.
- [ ] Verify the folder structure is correctly established.
