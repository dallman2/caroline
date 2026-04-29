# Sprint 1.1: Testing Substrate

## Objective
Establish a scalable, high-performance testing harness using Vitest across the entire monorepo. This sprint ensures that the code written in Sprint 1 is verified and provides a standard pattern for all future development.

## Why Vitest?
- **Fast:** Leverages Vite's transformation pipeline for instant start and HMR.
- **Unified DX:** Same tool for Frontend and Backend; simplifies configuration and dependency management.
- **Modern:** Built-in support for ESM, TypeScript, and top-level await.
- **Compatible:** Jest-compatible API, making migration easy if needed.

## Tasks

### 1. Infrastructure Setup
- [x] **Root Configuration:** Define a `vitest.workspace.ts` to manage testing across all packages.
- [x] **Dependency Management:** Add `vitest` and related plugins to the root `package.json`.
- [x] **Shared Test Utils:** Create `packages/testing` for shared mocks, database helpers, and Automerge simulators.

### 2. Backend Verification (Unit & Integration)
- [x] **Auth Tests:** Verify JWT generation/verification and OAuth2 normalization.
- [x] **Redis Buffer Tests:** Verify stream ingress/egress and time-windowing logic.
- [x] **Automerge Persistence Tests:** Verify doc hydration from Postgres and periodic snapshotting.
- [x] **API Smoke Tests:** Use `supertest` or Vitest's built-in fetch to test core routes.

### 3. CI Integration
- [x] **NPM Scripts:** Add a global `pnpm test` command that runs all tests in parallel.

## Verification & Testing Patterns

### 1. The "Test Database" Pattern
For integration tests involving Postgres, we will use a separate `caroline_test` database or a schema-based isolation strategy to ensure tests are deterministic and don't pollute local development data.

### 2. Redis Mocking
Use `ioredis-mock` for unit tests; use a real Redis instance (via Docker) for integration tests.

### 3. Automerge Simulators
Utility to simulate multiple concurrent users syncing changes to verify interleaving integrity.
