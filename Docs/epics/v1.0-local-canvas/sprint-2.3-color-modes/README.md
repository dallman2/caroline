# Sprint 2.3: Toggleable Color Modes

## Objective
Implement a persistent and toggleable color mode system supporting four distinct modes (Dark Whiteboard, Light Whiteboard, Dark Blackboard, Light Blackboard). Establish a scalable abstraction for interaction with local storage data.

## Rationale & Context
Visual comfort and customization are key to the Human-Edge experience. Providing both light/dark themes and whiteboard/blackboard canvas styles allows users to adapt the tool to their environment and preference. A structured local storage abstraction prevents "magic string" bugs and provides type safety for client-side persistence.

## Scope
### In-Scope
- **Local Storage Abstraction:** A type-safe `StorageService` or utility for managing all client-side persistent data.
- **Theme Definition:** CSS variable sets for all four modes.
- **Theme Persistence:** Automatic saving and loading of the selected mode from local storage.
- **Theme Toggle UI:** A control in the `Header` component to switch between modes.
- **Tldraw Integration:** Ensuring the `tldraw` canvas respects the selected mode.

### Out-of-Scope
- Cloud-synced user preferences (strictly local storage for now).
- High-contrast or accessibility-specific themes (future sprints).
- per-lobby theme overrides.

## Tech Stack
- **React:** For UI components and theme context.
- **CSS Variables:** For theme implementation.
- **TypeScript:** For type-safe storage schemas.
- **Local Storage API:** For persistence.

## Execution Plan (Tasks)

### 1. Infrastructure (Shared/Web)
- [x] Define `StorageSchema` interface in a central location.
- [x] Implement `StorageService` in `apps/web/src/services/storage.service.ts`.
- [x] Refactor `AuthService` to use `StorageService`.

### 2. Theme Engine (Web)
- [x] Define `ColorMode` type (enum or union).
- [x] Update `index.css` to use theme classes (e.g., `:root.theme-light-whiteboard`).
- [x] Define color palettes for Blackboard modes (Black/Deep Grey backgrounds).
- [x] Create `useTheme` hook and `ThemeContext`.

### 3. UI/UX (Web)
- [x] Implement `ThemeToggle` component.
- [x] Integrate `ThemeToggle` into `Header.tsx`.
- [x] Update `CanvasArea.tsx` to pass appropriate `colorScheme` to `Tldraw` based on `ColorMode`.

## Verification & Acceptance Criteria
- [ ] **Persistence Test:** Selecting a theme, refreshing the page, and verifying it remains active.
- [ ] **Visual Verification:** All four modes render correctly with appropriate contrast.
- [ ] **Type Safety:** All local storage interactions are channeled through the `StorageService` with proper typing.
- [ ] **Regression Test:** Auth tokens continue to work correctly through the new storage abstraction.
