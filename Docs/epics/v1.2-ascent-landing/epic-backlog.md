# Epic Backlog — v1.2 Ascent Landing

Features deferred from this epic, tracked for future sprints or epics.

---

## A4: R3F WebGL Scenes / Particle Systems

| Field | Detail |
|-------|--------|
| **Description** | Build custom WebGL shaders, particle systems, and 3D data nodes using `@react-three/fiber` (Canvas, useFrame, useThree) to represent development metrics of the Ambient Scribe. Add visual depth and atmosphere to the parallax experience. |
| **Why deferred** | Requires the scroll engine (A1) and palette system (A3) to be stable before 3D scenes can be driven by scroll position. Largest effort item in the epic. The visual narrative is complete and functional without 3D. |
| **Blockers** | Sprint 3 (Scroll & Narrative Engine) must be complete. |
| **Dependencies** | `@react-three/fiber` ^9.6.1, `three` ^0.170.0 (already installed). Test mocks for `Canvas`, `useFrame`, `useThree` already in `src/test/setup.ts`. |
| **Priority** | Medium — adds visual polish but not critical to narrative |
| **Target** | Phase 2 (future) |

---

## B3: Custom Domain / SSL Certificate

| Field | Detail |
|-------|--------|
| **Description** | Configure a custom domain (e.g., `caroline.antigrav.dev`) for the Firebase Hosting deployment with automatic SSL provisioning. |
| **Why deferred** | Domain not yet purchased or configured in GCP. The default Firebase `*.web.app` URL (`caroline-494910.web.app`) is sufficient for initial deployment and testing. |
| **Blockers** | Domain acquisition, DNS configuration |
| **Priority** | Low — cosmetic / branding only |
| **Target** | Production hardening sprint (future) |
