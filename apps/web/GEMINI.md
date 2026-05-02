# Frontend Instructions (apps/web)

## Architecture & Conventions

### 1. Component Decomposition
- **Size Limit**: Aim for components to be under 150 lines of code. If a component exceeds this, evaluate it for sub-component extraction.
- **Single Responsibility**: Each component should focus on one part of the UI. Extract logic into custom hooks (e.g., `useLobby`, `useAuth`) where appropriate.

### 2. Styling System
- **CSS Modules**: Use `.module.css` for all component-specific styles to ensure local scoping.
- **Units**: Use `rem` for all layout, spacing, and sizing (e.g., `padding`, `margin`, `width`). Use `px` only for font sizes, border widths, or where sub-pixel precision is required.
- **Design Tokens**: Use CSS variables for colors, spacing, and typography to maintain consistency. Avoid hardcoded hex codes.
- **Composition**: Prefer layout-first styling using Flexbox/Grid primitives.

### 3. Testing Posture
- **Component Smoke Tests**: Every new component MUST have a basic Vitest + React Testing Library smoke test that verifies it renders without crashing.
- **User Flow Verification**: For critical paths (login, lobby join, drawing), verify the primary interaction works as expected.
- **Mocking**: Mock external services and hooks to keep component tests isolated and fast.

### 4. Code Quality
- **TypeScript**: Strictly adhere to the project's TypeScript configuration. Use the shared types from `@caroline/shared`.
- **Error Boundaries**: Wrap major UI sections in the `ErrorBoundary` component.
