# Work Item: Observability Scaffolding (LGTM Stack)

## Objective
Establish the observability foundation for tracing, metrics, and structured logging using the LGTM stack (Loki, Grafana, Tempo, Mimir) to monitor the real-time data loop.

## Scope
- Structured logging patterns using standard primitives.
- OpenTelemetry (OTel) instrumentation for tracing.
- Metrics collection for system health and LLM performance.
- Docker Compose configuration for the LGTM stack.

## Tasks
- [ ] **Structured Logging:**
    - [ ] Define a standard `LogPayload` interface in `packages/shared`.
    - [ ] Implement a lightweight wrapper around `console.log` that enforces JSON output and includes `trace_id`, `lobby_id`, and `service_name`.
- [ ] **Tracing (Tempo):**
    - [ ] Initialize OpenTelemetry SDK in `apps/backend` and `apps/distiller`.
    - [ ] Configure the OTLP exporter to send traces to Tempo.
- [ ] **Metrics (Mimir/Prometheus):**
    - [ ] Instrument key paths (e.g., Redis stream depth, Distiller latency).
- [ ] **LGTM Stack Setup:**
    - [ ] Create `docker-compose.obs.yml` to spin up Grafana, Loki (Logs), Tempo (Traces), and Mimir (Metrics).
    - [ ] Configure Grafana dashboards for "Ambient Stream Health" and "Distiller Performance."

## Verification
- [ ] Verify that service logs appear as structured JSON in the console.
- [ ] Open Grafana and confirm traces are flowing from `backend` to `distiller` for a single request.
- [ ] Verify that metrics are being scraped and are visible in Grafana.
