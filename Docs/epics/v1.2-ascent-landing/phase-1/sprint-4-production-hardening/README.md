# Sprint 1.4: Production Hardening

## Objective
Harden the ascent app for production by adding cache headers to nginx and Firebase, integrating observability labels for Loki, and cleaning up remaining unused scaffolding.

## Rationale & Context
Sprint 3 delivered the scroll engine, narrative triggers, and palette switching — the landing page is now functionally complete. This final sprint ensures the site is performant at the edge (CDN caching), secure (security headers), and observable (Loki log routing). It also resolves the remaining Category C scaffolding items not consumed by Sprint 3.

These are small, configuration-only tasks that wrap the epic cleanly.

## Scope

### In-Scope
- **B1**: nginx production cache headers — gzip compression, `Cache-Control` for hashed assets, `X-Content-Type-Options`, `X-Frame-Options`
- **B2**: Firebase CDN cache headers — `Cache-Control` rules in `firebase.json` matching nginx
- **B4**: Observability labels / Loki integration — verify `service_name` label exists in `docker-compose.yml`
- **C**: Cleanup remaining unused scaffolding — verify `user-event` import available for future tests, add TODO comments on intentionally-unused deps (R3F, three)
- Final full-stack verification

### Out-of-Scope
- Custom domain / SSL certificate — deferred (see epic-backlog.md B3)
- R3F WebGL scenes — deferred (see epic-backlog.md A4)
- CDN purge / invalidation strategy — no CI/CD in this project
- Automated deployment pipeline — no CI/CD in this project

## Tech Stack
- **nginx**: `nginx:alpine` (runtime stage of Dockerfile)
- **Firebase Hosting**: `firebase.json` `headers` configuration
- **Docker Compose**: `caroline-app` project, `service_name` labels
- **Loki**: Log aggregation via Docker Compose labels (observability stack)

## Execution Plan (Tasks)

### 1. nginx Cache & Security Headers (B1)
- [ ] Update `apps/ascent/nginx.conf`:
  - Enable gzip: `gzip on`, `gzip_types` for text/css/js/svg
  - Add `location ~* \.(js|css|woff2?)$ { expires 1y; add_header Cache-Control "public, immutable"; }` for hashed assets
  - Add `location /index.html { add_header Cache-Control "no-cache"; }` (SPA entry never cached)
  - Add security headers: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`
- [ ] Verify: `docker compose build ascent && docker compose up ascent` — check headers with `curl -I http://localhost:5080`

### 2. Firebase Cache Headers (B2)
- [ ] Update `apps/ascent/firebase.json`:
  - Add `headers` array matching nginx rules:
    - `source: "**/*.@(js|css)"` → `Cache-Control: public, max-age=31536000, immutable`
    - `source: "**/*.@(woff2|woff)"` → `Cache-Control: public, max-age=31536000, immutable`
    - `source: "**/*.@(svg|png|jpg|webp)"` → `Cache-Control: public, max-age=86400`
- [ ] Verify: `firebase.json` is valid JSON, headers block matches nginx intent

### 3. Observability Labels (B4)
- [ ] Review `docker-compose.yml` ascent service block — verify `labels: service_name: "caroline-ascent"` is present
- [ ] Add `com.docker.compose.project: "caroline-app"` label if not already present (Loki uses this for log routing)
- [ ] Document ascent service in observability reference (if observability docs exist) or add note that labels are in place for future Loki integration
- [ ] Verify: `docker compose -f docker-compose.yml config | grep -A5 ascent` shows correct labels

### 4. Scaffolding Cleanup (C)
- [ ] Verify `@testing-library/user-event` is importable in test files (add a comment in `src/test/setup.ts` noting it's available for future interactive tests)
- [ ] Add comment in `App.tsx` or `main.tsx` noting that `@react-three/fiber` and `three` are intentionally installed but deferred to future R3F sprint
- [ ] Verify `@caroline/shared` path alias resolves correctly (import a type in a test to confirm, then remove)
- [ ] Remove any unused imports across source files

### 5. Final Verification
- [ ] `pnpm --filter @caroline/ascent exec tsc -b` — typecheck passes
- [ ] `pnpm --filter @caroline/ascent test --run` — all tests pass
- [ ] `pnpm --filter @caroline/ascent build` — Vite build succeeds
- [ ] `pnpm lint` — no errors from ascent files
- [ ] `docker compose build` — full-stack build succeeds
- [ ] `docker compose up` — all services healthy, ascent serves at port 5080 with correct headers
- [ ] `curl -I http://localhost:5080/assets/*.js` — returns `Cache-Control: public, max-age=31536000, immutable`
- [ ] `curl -I http://localhost:5080/` — returns `Cache-Control: no-cache` (SPA entry)
- [ ] Manual: scroll through landing page — palette switching still smooth (no regression from Sprint 3)

## Verification & Acceptance Criteria
- [ ] nginx returns gzip-compressed responses with correct `Cache-Control` headers
- [ ] `firebase.json` includes matching cache headers
- [ ] Security headers present on nginx responses
- [ ] Ascent service has `service_name: caroline-ascent` label in Docker Compose
- [ ] No unused imports remain in source files
- [ ] All tests pass, lint passes, build succeeds
- [ ] Full-stack Docker Compose verification passes

## Risk Notes
- **Cache invalidation**: Hashed asset filenames (Vite default) provide natural cache busting. The `immutable` directive is safe because a new build produces new hashed filenames.
- **nginx.conf in Docker**: Changes to `nginx.conf` are included in the Docker image at build time. Any changes require a `docker compose build` to take effect.
- **Firebase headers**: Firebase Hosting applies headers at the CDN edge. The `firebase.json` `headers` block is well-documented and widely used.
- **Loki labels**: Labels are passive metadata. If the observability stack is not running, the labels have no effect — no breakage.
