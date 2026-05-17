# Epic Overview: v1.2 — Ascent Landing

## 1. Epic Vision

Build the visual narrative of the **Caroline Ascent** landing experience — a scroll-driven, three-depth parallax site with dynamic palette shifts that documents the zero-to-one development journey of the Ambient Scribe. The landing page is a standalone SPA deployed to Firebase Hosting on GCP's global CDN, independent of the application backend stack.

Per the [Caroline Ascent Manifesto](../../Caroline%20Ascent%20Manifesto.md), the user begins at the bottom of the facility and ascends upward as they scroll through three depth layers, each with a distinct concept, palette, and atmosphere.

Production hardening (cache headers, observability labels) wraps the epic to ensure the site is performant and monitorable at launch.

## 2. Scope

### In-Scope

| ID | Feature | Source |
|----|---------|--------|
| A1 | `useScrollEngine` hook — binds scroll position to `--scroll-y` CSS variable | Deferred from Sprint 0 |
| A2 | IntersectionObserver narrative triggers — depth viewport entry/exit detection | Deferred from Sprint 0 |
| A3 | Palette switching system — dynamic root-level color shifts driven by active depth | Deferred from Sprint 0 |
| B1 | nginx production cache headers — gzip, `Cache-Control`, security headers | Deferred from Sprint 1.1 |
| B2 | Firebase CDN cache headers — `Cache-Control` rules for hashed assets | Deferred from Sprint 1.2 |
| B4 | Observability labels / Loki integration — log routing for the ascent service | Deferred from Sprint 1.1 |
| C | Consume unused scaffolding — extract `<DepthSection>` component, populate `src/hooks/` with `useScrollEngine` | Present in codebase |
| D | Epic-level documentation — overview, backlog, risk registry | Required by AGENTS.md |

### Out-of-Scope (Deferred)

| ID | Feature | Reason |
|----|---------|--------|
| A4 | R3F WebGL scenes / particle systems / 3D data nodes | Requires scroll engine and palette to be stable first; largest effort item; visual narrative works without 3D |
| B3 | Custom domain / SSL certificate | Domain not yet acquired; Firebase `*.web.app` URL is sufficient for initial deployment |

Deferred items are tracked in [epic-backlog.md](epic-backlog.md).

## 3. Phase Structure

This epic has a single phase (`phase-1`) with five sprints:

| Sprint | Name | Status |
|--------|------|--------|
| Sprint 0 | App Boilerplate | Done |
| Sprint 1 | Docker & Compose Deployment | Done |
| Sprint 2 | Firebase Edge Deploy | Done |
| Sprint 3 | Scroll & Narrative Engine | Planned |
| Sprint 4 | Production Hardening | Planned |

### Sprint 3: Scroll & Narrative Engine
Implements A1 (scroll engine), A2 (IntersectionObserver triggers), and A3 (palette switching). These three features are tightly coupled — the palette is driven by which depth section is active in the viewport. Also extracts the `<DepthSection>` component from `App.tsx`.

### Sprint 4: Production Hardening
Implements B1 (nginx cache headers), B2 (Firebase cache headers), and B4 (observability/Loki). Cleans up remaining unused scaffolding. Final verification of the full stack.

## 4. Architecture

The ascent app is a React 19 + Vite SPA under `apps/ascent/` in the Caroline monorepo. It shares the root TypeScript/ESLint config and `@caroline/shared` types.

- **Build:** Vite 8 → `dist/` static bundle
- **Local dev:** Vite dev server on port 5070
- **Deployment:** Firebase Hosting (GCP CDN) via `scripts/deploy.sh`
- **Local container:** Multi-stage Docker (Node build → nginx:alpine), port 5080
- **No backend dependency** — the landing page is standalone

### Design Tokens
Three depth palettes defined as CSS custom properties:
- **Depth 03** (Deep Foundation): Sodium Vapor Sepia / Repulsion Orange
- **Depth 02** (Industrial Mid-Levels): Crane Red-Orange / Structural Silhouettes
- **Depth 01** (Surface Level): Halogen Cyan / Atmospheric Haze

### Scroll Engine (Planned)
- `useScrollEngine` hook binds `window.scrollY` to `--scroll-y` on `:root` via `requestAnimationFrame`
- `useDepthObserver` hook uses `IntersectionObserver` to track which `.depth` section is active
- Active depth drives a root CSS class (`.depth-active-0` through `.depth-active-2`) that swaps palette custom properties via CSS transitions

## 5. Conventions

- Component size under 150 lines; extract sub-components when exceeded
- CSS custom properties for all design tokens; no hardcoded hex codes
- `rem` for layout/spacing; `px` for font sizes and borders
- Test every component with Vitest + React Testing Library smoke test
- Use the shared `logger` from `@caroline/shared` for structured JSON logging
- Follow monorepo conventions: `pnpm --filter @caroline/ascent` for all commands

## 6. Acceptance Criteria

- [ ] `useScrollEngine` binds `--scroll-y` and updates on scroll
- [ ] IntersectionObserver triggers depth entry/exit with correct `activeDepth` state
- [ ] Palette custom properties swap dynamically as user scrolls between depths
- [ ] nginx.conf includes gzip, `Cache-Control` for hashed assets, and security headers
- [ ] `firebase.json` includes matching `Cache-Control` rules
- [ ] Ascent service has observability labels and appears in Loki
- [ ] `pnpm lint` passes for all ascent files
- [ ] `pnpm --filter @caroline/ascent test --run` passes
- [ ] `pnpm --filter @caroline/ascent build` succeeds
- [ ] `docker compose build` succeeds for full stack
- [ ] `docker compose up` serves all three depth sections with scroll-driven palette
