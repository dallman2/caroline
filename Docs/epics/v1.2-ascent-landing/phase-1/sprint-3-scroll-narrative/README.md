# Sprint 1.3: Scroll & Narrative Engine

## Objective
Implement the scroll-driven parallax engine (`useScrollEngine`), `IntersectionObserver`-based narrative triggers (`useDepthObserver`), and dynamic palette switching system. Extract the `<DepthSection>` component from `App.tsx` into `src/components/`.

## Rationale & Context
Sprints 0–2 established the app scaffold, Docker deployment, and Firebase edge hosting. The landing page currently renders three static depth sections with hardcoded colors. This sprint brings the [Caroline Ascent Manifesto](../../../../Caroline%20Ascent%20Manifesto.md) visual narrative to life: as the user scrolls, the scroll position binds to the `--scroll-y` CSS variable, depth sections trigger palette shifts as they enter the viewport, and the three color palettes transition dynamically.

The scroll engine uses native `requestAnimationFrame` (per manifesto: "no heavy, opinionated scroll-jacking libraries"). The narrative triggers use the native `IntersectionObserver` API. These three features (A1, A2, A3) are implemented together because they are tightly coupled — the active depth determines the palette, and both are driven by scroll position.

## Scope

### In-Scope
- `src/hooks/useScrollEngine.ts` — binds `window.scrollY` to `--scroll-y` CSS variable on `:root` via `requestAnimationFrame`
- `src/hooks/useDepthObserver.ts` — `IntersectionObserver` on `.depth` sections, exposes `activeDepth` state (0–2)
- Dynamic palette switching — `activeDepth` drives a root CSS class (`.depth-active-0`, `.depth-active-1`, `.depth-active-2`) that swaps `--palette-*` custom properties
- CSS transitions on palette-dependent properties for smooth color shifts
- Extract `<DepthSection>` component into `src/components/DepthSection.tsx`
- Vitest smoke tests for scroll binding, observer triggers, and palette class toggling

### Out-of-Scope
- R3F WebGL scenes / particle systems — deferred to future sprint (see epic-backlog.md)
- Canvas-based animation — not in the manifesto spec
- Custom shaders — deferred with R3F
- Parallax transform math beyond `calc()` in CSS — complex nonlinear transforms deferred

## Tech Stack
- **Runtime**: React 19 hooks (`useEffect`, `useRef`, `useState`)
- **Browser APIs**: `requestAnimationFrame`, `IntersectionObserver`
- **Styling**: CSS custom properties, CSS `transition`, root class toggling
- **Test**: Vitest + React Testing Library, jsdom (IntersectionObserver mock already in `src/test/setup.ts`)

## Execution Plan (Tasks)

### 1. useScrollEngine Hook (A1)
- [ ] Create `src/hooks/useScrollEngine.ts`
  - Set `--scroll-y` on `document.documentElement.style` to current `window.scrollY`
  - Throttle via `requestAnimationFrame` — single rAF per frame, read scrollY in the callback
  - Return nothing (side-effect-only hook)
  - Cleanup: cancel rAF on unmount
- [ ] Import and invoke in `App.tsx` (or `AscentView`)

### 2. useDepthObserver Hook (A2)
- [ ] Create `src/hooks/useDepthObserver.ts`
  - Accept an array of section refs (or query `.depth` elements)
  - Use `IntersectionObserver` with `threshold: 0.5` to determine active depth
  - Expose `activeDepth` state: `0 | 1 | 2 | null`
  - Return `activeDepth`
  - Cleanup: disconnect observer on unmount
- [ ] Import and invoke in `App.tsx` (or `AscentView`)

### 3. Palette Switching System (A3)
- [ ] Add root-level CSS palette variable blocks in `src/index.css`:
  - `:root.depth-active-0 { --palette-bg: ...; --palette-accent: ...; --palette-text: ...; }`
  - `:root.depth-active-1 { ... }`
  - `:root.depth-active-2 { ... }`
- [ ] Refactor `.depth--03`, `.depth--02`, `.depth--01` to use `var(--palette-*)` instead of hardcoded colors
- [ ] Add `transition: background-color 0.6s ease, color 0.6s ease` on depth sections
- [ ] Wire `activeDepth` from `useDepthObserver` to toggle root class in `AscentView`

### 4. Component Extraction (C partial)
- [ ] Create `src/components/DepthSection.tsx`
  - Props: `depth: '03' | '02' | '01'`, `label: string`, `title: string`, `description: string`
  - Renders a `<section className={depth--${depth}}>` with `.depth__content`, `.depth__label`, `h2`, `p`
- [ ] Refactor `App.tsx` to map over depth data array, rendering `<DepthSection>` components
- [ ] Ensure `App.tsx` stays under 150 lines

### 5. Tests
- [ ] Add test for `useScrollEngine` — verifies `--scroll-y` is set on document root after render
- [ ] Add test for `useDepthObserver` — verifies correct `activeDepth` is reported when a depth section intersects
- [ ] Expand `App.test.tsx` — verify root class toggles based on active depth, palette variables are applied
- [ ] Test `<DepthSection>` renders correct depth class and content

### 6. Verification
- [ ] `pnpm --filter @caroline/ascent exec tsc -b` — typecheck passes
- [ ] `pnpm --filter @caroline/ascent test --run` — all tests pass
- [ ] `pnpm --filter @caroline/ascent build` — Vite build succeeds
- [ ] `pnpm lint` — no errors from ascent files
- [ ] Manual: scroll through the landing page — verify `--scroll-y` updates in DevTools, palette shifts at depth boundaries, transitions are smooth

## Verification & Acceptance Criteria
- [ ] `--scroll-y` CSS variable updates in real-time as user scrolls
- [ ] `activeDepth` changes from 0 → 1 → 2 (and back) as sections enter/exit the viewport
- [ ] Root class (`.depth-active-N`) toggles in sync with `activeDepth`
- [ ] Palette colors transition smoothly (no jarring jumps)
- [ ] `<DepthSection>` component is extracted and reusable
- [ ] All Vitest tests pass
- [ ] `pnpm lint` passes

## Risk Notes
- **Performance**: `requestAnimationFrame` + CSS variable writes are fast on modern browsers, but test on a throttled CPU profile to confirm no jank. See risk R1 in [risk-registry.md](../../risk-registry.md).
- **IntersectionObserver threshold**: Using 0.5 (midpoint) means a section is "active" when 50% visible. This may need tuning for short viewports or tall sections. See open question Q2.
- **CSS custom property transitions**: Safari had historical issues with transitions on custom properties. Verify cross-browser. See risk R3.
- **Hook testing**: Testing `useScrollEngine` (a side-effect-only hook) requires jsdom to support `document.documentElement.style` writes. Our jsdom environment supports this.
