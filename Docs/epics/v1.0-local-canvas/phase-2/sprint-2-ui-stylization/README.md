# Sprint 2.2: UI Stylization (The Aesthetic Rebirth)

## Objective
Refine the Caroline UI/UX to align with the "Aperture Science" and "Technical Humanism" design philosophy documented in `DESIGN.md`. This sprint focuses on moving from functional "developer UI" to a polished, atmospheric, and cohesive product experience.

## Detailed Work Items

### 1. Design System Foundation (CSS Variables)
- [x] **Token Implementation:** Migrate tokens from `DESIGN.md` into a centralized CSS variable system in `index.css`.
- [x] **Dark Mode Refinement:** Ensure the "Subterranean Grime" and "Industrial Rust" accents are correctly applied to the dark mode palette.
- [x] **Global Typography:** Apply the system-ui sans and mono fonts with the documented letter-spacing and line-heights.

### 2. Layout & Shell Stylization
- [x] **The "Testing Track" Shell:** Restyle the main application layout with the clinical `Aperture White` borders and "tick marks" for section dividers.
- [x] **Overlay Panels:** Update the sidebar and floating controls to use translucent backdrops and the documented shadows.
- [x] **Navigation & Branding:** Integrate the Aperture-inspired branding elements and update the Dashboard and Lobby navigation.

### 3. Component Refinement
- [x] **Interactive Elements:** Restyle buttons and toggles to use the `Electric Cyan` (active) and `Repulsion Orange` (secondary) kinetic colors.
- [x] **Transcript Feed:** Stylize the live transcript entries to feel like clinical telemetry logs, using the `mono` font for metadata.
- [x] **Whiteboard Integration:** Ensure the `tldraw` interface skin (where possible) respects the primary `Electric Purple` or `Electric Cyan` accents.

### 4. UX & Motion
- [x] **Snappy Transitions:** Implement the snappy 0.1s - 0.3s transitions for hover states and view changes.
- [x] **Error Boundary Skin:** Stylize the newly added `ErrorBoundary` to match the "Industrial Rust" decay aesthetic when things break.

## Verification
- [ ] **Visual Audit:** Compare rendered UI against `DESIGN.md` descriptions.
- [ ] **Dark Mode Toggle:** Verify seamless switching between "Testing Track" (Light) and "The Void" (Dark).
- [ ] **Responsive Check:** Ensure the 8px grid and fluid typography hold up across screen sizes.
