# Sprint 2.1: Local Development Isolation

## Objective
Establish a clean separation between the host-based development environment (`pnpm dev`) and the Docker-based deployment/staging environment (`docker-compose up`). This resolves port conflicts and data contamination issues.

## Scope
- Create a dedicated infrastructure-only Docker Compose file for local development.
- Update environment variables to support isolated database and cache instances.
- Standardize ports for local development (5432, 6379).

## Tasks
- [x] Create `docker-compose.dev.yml` with Postgres and Redis.
- [x] Update `.env` with `DATABASE_URL` and `REDIS_URL` pointing to local standard ports.
- [x] Verify `pnpm dev` connects to the new isolated infrastructure.
- [x] Update `GEMINI.md` with the new workflow instructions.

## Verification (Smoke Tests)
- [x] Run `docker compose -f docker-compose.dev.yml up -d`
- [x] Run `pnpm dev`
- [x] Confirm backend logs show connection to `localhost:5432` and `localhost:6379`.
- [x] Confirm no port conflicts with existing `caroline-app` Docker stack.