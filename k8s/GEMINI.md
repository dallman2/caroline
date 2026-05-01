# Infrastructure Instructions (k8s / docker)

## Deployment & Operations

### 1. Local Development (Sprint 2.1)
- **Isolation**: Use `docker compose -f docker-compose.dev.yml up -d` for local infra.
- **Database**: Target the `caroline_dev` database on port 5432.

### 2. Observability
- **Log Labels**: Ensure all containers are labeled with `service_name` for correct routing in Loki.
- **Metrics**: Expose `/metrics` endpoints for Mimir scraping where applicable.

### 3. Testing Posture
- **Infra Smoke Tests**: Use health checks and simple connection tests to verify that Postgres, Redis, and the Observability stack are healthy after deployment.
