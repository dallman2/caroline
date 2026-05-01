# Sprint 3.2: React Frontend Refactoring

## Objective
Improve the maintainability and scalability of the web application by decomposing monolithic views into reusable components and migrating to a more robust, composable styling system.

## Detailed Work Items

### 1. Component Decomposition
Break down the primary views into focused, single-responsibility components.
- [ ] **LobbyView Refactor:** Extract `Sidebar`, `TranscriptView`, `CanvasControls`, and `StatusBar`.
- [ ] **DashboardView Refactor:** Extract `LobbyCard`, `CreateLobbyModal`, and `UserMenu`.
- [ ] **Shared Primitives:** Create a library of shared UI components (e.g., `Button`, `Input`, `Card`, `Tooltip`).

### 2. Styling System Migration
Move away from global CSS files with hardcoded values.
- [ ] **CSS Modules:** Adopt `.module.css` for all components to ensure local scoping and prevent regressions.
- [ ] **Design Tokens:** Extract common values (colors, spacing, typography) into a central `theme.css` or CSS variables file.
- [ ] **Composition:** Implement a layout-first styling approach using Flexbox/Grid primitives instead of repeating layout logic in every component CSS file.

### 3. Separation of Concerns
Isolate UI logic from business logic.
- [ ] **Custom Hooks:** Move state management and API orchestration into hooks (e.g., `useLobby`, `useSync`, `useAuth`).
- [ ] **Service Layer:** Refine the `services/` directory to handle all data fetching and side effects, keeping components strictly for rendering.

## Verification & Definition of Done
- `LobbyView` and `DashboardView` are reduced to under 150 lines of code each, primarily orchestrating sub-components.
- Zero global CSS class collisions (verified by build-time CSS module checks).
- No hardcoded hex codes or pixel values in component-specific CSS (all driven by tokens).
- Comprehensive smoke tests for all newly extracted components.
