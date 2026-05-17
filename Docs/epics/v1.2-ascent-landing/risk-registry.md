# Risk Registry — v1.2 Ascent Landing

Active risks, open questions, and known technical debt for the epic.

---

## Active Risks

### R1: Scroll Performance on Low-End Devices

| Field | Detail |
|-------|--------|
| **Risk** | `useScrollEngine` binding `--scroll-y` via `requestAnimationFrame` may cause jank on low-end mobile devices if not throttled or if too many elements consume the variable. |
| **Likelihood** | Medium |
| **Impact** | Degraded parallax experience, potential layout thrashing |
| **Mitigation** | Use `will-change: transform` hints on parallax elements. Cap updates to 60fps. Debounce expensive recalculations. Test on a throttled CPU profile (Chrome DevTools). |

### R2: IntersectionObserver Browser Support

| Field | Detail |
|-------|--------|
| **Risk** | `IntersectionObserver` has ~97% global browser coverage. Remaining 3% (IE11, older Safari) would break narrative triggers. |
| **Likelihood** | Low |
| **Impact** | Depth palette would not switch dynamically on unsupported browsers. The static CSS colors would still render — no broken layout. |
| **Mitigation** | Acceptable coverage for a modern landing page. Optionally add a polyfill if analytics show significant unsupported traffic. |

### R3: Palette Transition Smoothness

| Field | Detail |
|-------|--------|
| **Risk** | Switching CSS custom properties on `:root` may cause visible jolts between depth sections rather than smooth transitions. |
| **Likelihood** | Medium |
| **Impact** | Degraded aesthetic — jarring color shifts instead of atmospheric transitions |
| **Mitigation** | Use CSS `transition` on properties that consume the palette variables. Test cross-browser (Chrome, Safari, Firefox) for transition support on custom properties. Consider `cross-fade` overlays if transitions are insufficient. |

### R4: Firebase CLI Global Dependency

| Field | Detail |
|-------|--------|
| **Risk** | `firebase-tools` is a global Node dependency (`npm install -g firebase-tools`), outside pnpm's scope. Developers without it installed cannot deploy. Login tokens expire periodically. |
| **Likelihood** | High — every new developer machine must install and authenticate |
| **Impact** | Deploy blocked until CLI is installed and logged in |
| **Mitigation** | `deploy.sh` detects missing CLI or expired login and exits with actionable instructions. Documented in Sprint 2 README. |

### R5: Monorepo Dockerfile COPY Explosion

| Field | Detail |
|-------|--------|
| **Risk** | Every new workspace added to the monorepo must update every Dockerfile's COPY layer to include the new `package.json`. Missing a single Dockerfile breaks the container build for that service. |
| **Likelihood** | Medium — happens on any workspace addition |
| **Impact** | `docker compose build` fails for affected services |
| **Mitigation** | Documented in Sprint 1 README. Long-term: consider a `pnpm deploy` strategy or a shared build context script to eliminate per-Dockerfile maintenance. |

---

## Open Questions

### Q1: Should `--scroll-y` drive CSS `calc()` transforms or JS-driven `transform` styles?

The manifesto specifies `calc()` in CSS, but complex parallax (e.g., layer speed multipliers, opacity curves) may be cleaner in JS. Decision deferred to Sprint 3 implementation. Likely answer: use `calc()` for simple offsets, JS-driven styles for anything nonlinear.

### Q2: Should the palette switch at depth midpoints or full viewport entry?

`IntersectionObserver` `threshold` can trigger at any ratio (0 = first pixel, 1 = fully visible). The manifesto implies atmospheric transitions, which suggests a midpoint threshold. Decision deferred to Sprint 3 implementation. Likely answer: `threshold: 0.5`.

---

## Known Technical Debt

- **Empty `src/components/` and `src/hooks/` directories** — addressed in Sprint 3 (component extraction) and Sprint 4 (final cleanup)
- **Unused dependencies** (`three`, `@react-three/fiber`, `@caroline/shared`, `@caroline/testing`, `@testing-library/user-event`) — `three` and R3F intentionally kept for future Sprint A4; `shared` and `testing` to be consumed as needed; `user-event` to be used when interactive tests are written
- **Sprint 2 README was stale** — corrected May 2026, all checkboxes now reflect completed work
