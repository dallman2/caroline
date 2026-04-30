# Sprint 2 Debug Log: Authentication & Infrastructure Stabilization

## Incident Overview
During the initial rollout of the Sprint 2 Human Client, several critical blockers were identified that prevented successful authentication and local development iteration. These issues required immediate intervention outside of the primary work-item scope.

## 1. Authentication Redirect Loop & 502 Errors
### Issue: 
The frontend was caught in an infinite redirect loop between `/` and `/login`. Initial investigation showed the backend crashing with `TypeError`.
### Root Causes:
- **Mock User Missing in DB:** The `dev-login` mock was generating JWTs for users that didn't exist in the Postgres database. The frontend `/auth/me` call failed with 404, triggering a logout.
- **Drizzle Relation Missing:** The backend crashed with `relation "user_identities" does not exist` because the database schema hadn't been applied to the live Postgres container.
- **TypeError in Normalization:** Mock profile objects were missing fields (`id`, `photos`) expected by the `AuthService` normalization logic.

### Fixes:
- **`dev-login` Implementation:** Refactored the route to use `handleSSOCallback` to ensure the mock developer user is persisted to the DB before redirect.
- **Drizzle Sync:** Created `apps/backend/drizzle.config.ts` and updated the `Dockerfile` to support schema pushes from within/against the container. Executed `drizzle-kit push`.
- **Robust Mocks:** Corrected mock profile structures to match OAuth2 provider shapes.

## 2. Infrastructure & Port Conflicts
### Issue:
The default Vite port (5173) conflicted with the user's environment, and asset errors (504/404) appeared after project re-scaffolding.
### Fixes:
- **Port Offset:** Shifted web app to port **5050** to follow the project's +50 offset convention.
- **Cache Purge:** Cleared `.vite` dependency cache to resolve "Outdated Optimize Dep" errors.

## 3. Observability Gap
### Issue:
Grafana was active but showed no logs for `caroline-backend`, making debugging the 502 errors difficult.
### Fixes:
- **Container Force Recreate:** Recreated Loki and Grafana to flush stale volume/config states.
- **Promtail Configuration:** Added Promtail to the observability stack and fixed a Docker API version mismatch by using the `latest` image.
- **Docker Labels:** Added `service_name` labels to `docker-compose.yml` to allow Promtail to correctly tag logs in Loki.
- **Improved Request Logging:** Enhanced the backend's logging middleware to capture HTTP status codes and response durations for better visibility.
- **Verification:** Confirmed Loki is correctly indexing logs with the `service` label via direct API query.

## Future Recommendations
- **Auto-Sync DB:** Add a `drizzle-kit push` step to the backend container startup or as part of the `caroline-deploy` skill.
- **Mock Identity Persistence:** Ensure developer mock users are part of the seed data or handled automatically by the auth service.
- **Port Awareness:** Always use the defined port offsets in `docker-compose` and `.env` for consistency.
