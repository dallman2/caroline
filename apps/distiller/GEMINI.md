# Distiller Instructions (apps/distiller)

## Architecture & Conventions

### 1. Background Processing
- **LLM Safety**: Always sanitize and validate LLM-generated patches before they are considered for commitment.
- **Novelty Check**: Use the embedding-based novelty pre-filter to avoid redundant LLM invocations.

### 2. Testing Posture
- **LLM Output Smoke Tests**: Use snapshots to verify that the distiller produces valid schema patches for known inputs.
- **Rate Limit Resilience**: Tests should verify that the service handles 429 errors gracefully using the internal retry logic.

### 3. Logging
- **Token Usage**: Log token consumption and model latency for every distillation job.
