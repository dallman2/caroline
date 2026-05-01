# Backend Instructions (apps/backend)

## Architecture & Conventions

### 1. Service Pattern
- **Logic Location**: Business logic MUST reside in `services/`.
- **Controllers/Routes**: Keep these thin, focusing only on request parsing and response transport.
- **Error Handling**: Use the centralized `AppError` class.

### 2. Testing Posture
- **Integration Smoke Tests**: Every new route or service must include a supertest-based integration test verifying the basic happy path.
- **Database Isolation**: Use transaction rollbacks or clean-up logic to ensure tests do not leak state between runs.
- **Redis/Automerge**: Mock complex infrastructure dependencies unless explicitly testing the integration.

### 3. Causal Consistency (Automerge)
- **WASM Management**: Remember that `automerge_wasm_bg.wasm` must be in the `dist/` folder (handled by `copy-wasm.js`).
- **Snapshotting**: Log critical state transitions and version increments for auditability.
