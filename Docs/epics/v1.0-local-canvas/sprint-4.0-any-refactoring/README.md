# Sprint 4.0: Explicit `any` Refactoring

## Objective
Eliminate ~70 instances of explicit `any` usage identified in the audit to reach a "Zero Any" posture, improving type safety and developer productivity.

## Rationale & Context
The recent [Explicit Any Audit](../../audits/explicit-any-audit.md) revealed that significant portions of our core logic (Mediasoup, Automerge, and Auth) rely on `any`. This introduces hidden risks and makes the codebase harder to reason about. By formalizing this refactoring as a sprint, we ensure that technical debt is addressed before further feature expansion.

## Scope

### In-Scope
- Refactoring trivial `any` usage in services and hooks.
- Mapping third-party library types (Mediasoup, Automerge, Passport).
- Establishing a shared `LobbyDoc` schema in `@caroline/shared`.
- Refactoring test infrastructure to use Vitest's native mocking types.

### Out-of-Scope
- Implementing new features.
- Changing the runtime behavior of existing logic.
- Adding ESLint (per user preference; remaining in `tsconfig` and manual enforcement).

## Tech Stack
- **TypeScript**: Shared types in `@caroline/shared`.
- **Vitest**: Enhanced mocking patterns.

## Execution Plan

### Subsprint 4.1: Trivial & Local (Category 1)
- [ ] Refactor `TranscriptionService` (volume intervals, silence timers).
- [ ] Type the `RedisService` cache retrieval data.
- [ ] Refactor `SyncService` to use a union of sync message types.

### Subsprint 4.2: External Boundary Mapping (Category 2)
- [ ] Apply `mediasoup-client` types (`Transport`, `Producer`) in `TranscriptionService`.
- [ ] Apply `@automerge/automerge` types.
- [ ] Define and apply `LobbyDoc` schema across backend services.
- [ ] Type JWT payloads in `AuthService`.

### Subsprint 4.3: Complex Boundaries (Category 3)
- [ ] Implement type guards for Passport SSO profiles in `AuthService`.
- [ ] Refactor telemetry ingress "sink" to use `unknown` and type validation.
- [ ] Refactor Express error middleware to use specialized error types.

### Subsprint 4.4: Test Infrastructure (Category 4)
- [ ] Refactor all mock declarations in `api.test.ts` and `ingress.test.ts`.
- [ ] Replace `as any` window manipulation with `vi.stubGlobal`.

## Verification & Acceptance Criteria
- [ ] **Full Project Build**: `pnpm build` must pass across all workspaces.
- [ ] **Smoke Tests**: All existing backend and frontend smoke tests must pass (`pnpm test`).
- [ ] **Manual Verification**: Verify that transcription and lobby sync still function correctly in the local dev environment.
- [ ] **Zero Any Audit**: A follow-up `grep` search for `any` should return zero results (excluding necessary `any` in generic constraints or unavoidable library internals).
