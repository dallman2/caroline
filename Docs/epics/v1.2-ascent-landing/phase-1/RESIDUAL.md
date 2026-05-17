# Phase 1 Residual Work

*Updated after Sprint 2 (Firebase Edge Deploy) completion. Items A1–A3, B1–B2, B4, C, and D are now planned in Sprints 3–4. See [epic-overview.md](../epic-overview.md) for the full plan.*

---

## Category A: Deferred Feature (Orphaned)

This feature was deferred from Sprint 0 to a sprint that was never created. It remains in the backlog.

### A4. R3F WebGL Scenes / Particle Systems

| Attribute | Detail |
|-----------|--------|
| **Deferred from** | Sprint 0 (App Boilerplate) |
| **Targeted sprint** | "sprint 1.3" — never created |
| **Current state** | `@react-three/fiber` ^9.6.1 and `three` ^0.170.0 are installed as dependencies but never imported. Test setup mocks `Canvas`, `useFrame`, `useThree` but they go unused. No WebGL scene, no particles, no 3D data nodes exist. |
| **Dependencies** | Scroll engine (A1) and palette system (A3) must be stable before 3D scenes can be driven by scroll position |
| **Tracking** | [epic-backlog.md](../epic-backlog.md) |

---

## Category B: Deferred Feature (Production Hardening)

### B3. Custom Domain / SSL Certificate

| Attribute | Detail |
|-----------|--------|
| **Deferred from** | Sprint 1.2 (Firebase Edge Deploy) |
| **Current state** | Served from `caroline-494910.web.app` only. No custom domain configured. |
| **Blockers** | Domain acquisition |
| **Tracking** | [epic-backlog.md](../epic-backlog.md) |
