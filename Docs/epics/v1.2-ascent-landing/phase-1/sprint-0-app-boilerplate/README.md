# Sprint 1.0: App Boilerplate

## Objective
Scaffold the `@caroline/ascent` React 19 + Vite app within the monorepo's `apps/` directory, establishing the build toolchain, test substrate, type system, and lint integration to match existing app conventions.

## Rationale & Context
Per the [Caroline Ascent Manifesto](../../../../../Caroline%20Ascent%20Manifesto.md), the landing experience is a standalone narrative parallax site documenting the zero-to-one development journey of the Ambient Scribe. Rather than a sibling repo, it lives as a first-class monorepo app under `apps/ascent/`, sharing `@caroline/shared` types, the root TypeScript/ESLint config, and the monorepo's build orchestration.

The visual design uses three depth layers (Deep Foundation, Industrial Mid-Levels, Surface Level) each with distinct palettes. Scroll-driven parallax, WebGL set pieces (`@react-three/fiber`), and `IntersectionObserver` narrative triggers are deferred to subsequent sprints.

## Scope

### In-Scope
- New `apps/ascent/` app matching `apps/web/` conventions (package.json, tsconfig, vite/vitest configs, index.html, src/ entry)
- R3F v9 + Three.js dependencies with React 19-compatible peer versions
- Browser globals ESLint block extended to cover `apps/ascent/`
- Typecheck integration (`tsc -b`) added to root `typecheck` script
- Smoke test verifying all three depth sections render
- Test setup mocking IntersectionObserver, R3F Canvas/useFrame/useThree, and localStorage
- CSS custom properties for all three manifesto palettes, `--scroll-y` variable, base reset

### Out-of-Scope
- Scroll engine hook (`useScrollEngine`) — deferred to sprint 1.2
- IntersectionObserver narrative triggers — deferred to sprint 1.2
- R3F WebGL scenes / particle systems — deferred to sprint 1.3
- Palette switching system — deferred to sprint 1.2
- Firebase Hosting / deployment pipeline — deferred to sprint 1.1 (Docker/nginx first)
- Firebase config (`firebase.json`, `.firebaserc`) — deferred to sprint 2.x

## Tech Stack
- **Framework**: React 19, React Router 7, TypeScript ~6.0
- **Build**: Vite 8, `@vitejs/plugin-react` 6
- **3D (future)**: `@react-three/fiber` 9, Three.js 0.170
- **Test**: Vitest 4, Testing Library 16, jsdom 29
- **Shared**: `@caroline/shared` (workspace protocol), `@caroline/testing`

## Execution Plan (Tasks)

### 1. Directory & Configuration
- [x] Create `apps/ascent/` directory tree (src/, src/components/, src/hooks/, src/test/)
- [x] `package.json` — `@caroline/ascent`, ESM, react/react-dom/react-router-dom, R3F v9.6.1 + three 0.170, workspace deps
- [x] `tsconfig.json` — project references (app + node)
- [x] `tsconfig.app.json` — extends root, es2023+DOM, bundler, react-jsx, path aliases
- [x] `tsconfig.node.json` — node types for vite.config.ts
- [x] `vite.config.ts` — @vitejs/plugin-react, port 5070
- [x] `vitest.config.ts` — jsdom, globals, path aliases, setupFiles
- [x] `.gitignore` — standard Vite/editor ignores

### 2. Entry Points & App Shell
- [x] `index.html` — SPA entry with Inter, Space Grotesk, Space Mono fonts
- [x] `src/main.tsx` — createRoot + StrictMode
- [x] `src/App.tsx` — BrowserRouter with single `/` route rendering three depth sections matching manifesto text
- [x] `src/index.css` — CSS variables for Depth 03 (Sodium Vapor Sepia), Depth 02 (Crane Red-Orange), Depth 01 (Halogen Cyan); reset; depth layout styles

### 3. Root Integration
- [x] `package.json` — added `@caroline/ascent` to root `typecheck` script chain
- [x] `eslint.config.js` — extended web browser block to `{apps/web,apps/ascent}/**/*.{ts,tsx}`
- [x] `pnpm install` — dependencies resolved, R3F v9.6.1 satisfies React 19 peer requirement

### 4. Test Substrate
- [x] `src/test/setup.ts` — mocks for IntersectionObserver, @react-three/fiber (Canvas, useFrame, useThree), localStorage
- [x] `src/App.test.tsx` — smoke test: renders all three depth sections (Deep Foundation, Industrial Mid-Levels, Surface Level) and all three depth labels

## Verification & Acceptance Criteria
- [x] `pnpm --filter @caroline/ascent exec tsc -b` — typecheck passes with no errors
- [x] `pnpm --filter @caroline/ascent test --run` — 1 test file, 1 test, all passing
- [x] `pnpm --filter @caroline/ascent build` — Vite build succeeds, produces dist/
- [x] `pnpm lint` — no errors from ascent files (ESLint browser block active)
- [x] `pnpm dev` includes ascent on port 5070 via `@caroline/*` filter
