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
- `<ScrollIndicator>` component — fixed chevron overlay that fades when user scrolls up (beyond the initial bottom-of-page position)
- Vitest smoke tests for scroll binding, observer triggers, palette class toggling, DepthSection, and ScrollIndicator

### Out-of-Scope
- R3F WebGL scenes / particle systems — deferred to future sprint (see epic-backlog.md)
- Canvas-based animation — not in the manifesto spec
- Custom shaders — deferred with R3F
- Parallax transform math beyond `calc()` in CSS — complex nonlinear transforms deferred

## Tech Stack
- **Runtime**: React 19 hooks (`useEffect`, `useRef`, `useState`)
- **Browser APIs**: `requestAnimationFrame`, `IntersectionObserver`
- **Styling**: CSS custom properties, CSS `transition`, root class toggling
- **Routing**: React Router 7 (single `/` route wrapping `AscentView`)
- **Test**: Vitest + React Testing Library, jsdom (IntersectionObserver mock already in `src/test/setup.ts`)

## Execution Plan (Tasks)

### 1. useScrollEngine Hook (A1)
- [x] Create `src/hooks/useScrollEngine.ts`
  - Set `--scroll-y` on `document.documentElement.style` to current `window.scrollY`
  - Throttle via `requestAnimationFrame` — single rAF per frame, read scrollY in the callback
  - Return nothing (side-effect-only hook)
  - Cleanup: cancel rAF on unmount
- [x] Import and invoke in `App.tsx` (or `AscentView`)

### 2. useDepthObserver Hook (A2)
- [x] Create `src/hooks/useDepthObserver.ts`
  - Accept an array of section refs (or query `.depth` elements)
  - Use `IntersectionObserver` with `threshold: 0.5` to determine active depth
  - Expose `activeDepth` state: `0 | 1 | 2 | null`
  - Return `activeDepth`
  - Cleanup: disconnect observer on unmount
  - **Implementation note**: queries `document.querySelectorAll('.depth')` directly (no ref array). Maps `data-depth` values via `3 - parseInt(depthAttr)` so depth 03 → activeDepth 0, depth 02 → activeDepth 1, depth 01 → activeDepth 2.
- [x] Import and invoke in `App.tsx` (or `AscentView`)

### 3. Palette Switching System (A3)
- [x] Add root-level CSS palette variable blocks in `src/index.css`:
  - `:root.depth-active-0 { --palette-bg: var(--depth-03-bg); --palette-accent: var(--depth-03-amber); --palette-text: var(--depth-03-text); }`
  - `:root.depth-active-1 { --palette-bg: var(--depth-02-bg); --palette-accent: var(--depth-02-orange); --palette-text: var(--depth-02-text); }`
  - `:root.depth-active-2 { --palette-bg: var(--depth-01-bg); --palette-accent: var(--depth-01-cyan); --palette-text: var(--depth-01-text); }`
- [ ] Refactor `.depth--03`, `.depth--02`, `.depth--01` to use `var(--palette-*)` instead of hardcoded colors
  - **Deferred**: Depth sections currently reference their own depth-specific variables (`var(--depth-03-bg)` etc.) directly, not `var(--palette-bg)`. The `html` element background uses `var(--palette-bg)` and transitions with active depth. Refactoring depth sections to use palette vars would cause all visible sections to share the same palette color — which may not be the desired visual (each depth level should retain its signature color when scrolled into view). This needs design review.
- [x] Add `transition: background-color 0.6s ease, color 0.6s ease` on depth sections
- [x] Add `transition: background-color 0.6s ease` on `body` for smooth body-level palette transitions
- [x] Wire `activeDepth` from `useDepthObserver` to toggle root class in `AscentView`

### 4. Component Extraction
- [x] Create `src/components/DepthSection.tsx`
  - Props: `depth: '03' | '02' | '01'`, `label: string`, `title: string`, `description: string`
  - Renders a `<section>` with `data-depth` attribute, `.depth` and `.depth--${depth}` classes
  - Renders `.depth__content` > `.depth__label` + `h2` + `p`
- [x] Refactor `App.tsx` to map over `DEPTH_DATA` array, rendering `<DepthSection>` components
- [x] Ensure `App.tsx` stays under 150 lines (currently ~45 lines)

### 5. Additional Component — ScrollIndicator
- [x] Create `src/components/ScrollIndicator.tsx`
  - Fixed-position chevron + "scroll up to ascend" label at top of viewport
  - Uses passive scroll listener to detect distance from page bottom
  - Hides (opacity: 0) when user scrolls up beyond `BOTTOM_THRESHOLD` (50px)
  - CSS pulse animation on the chevron SVG
- [x] Import and render in `AscentView`
- [x] Add smoke test in `src/components/ScrollIndicator.test.tsx`

### 6. App.tsx Navigation Scaffold
- [x] Wrap `AscentView` in React Router 7 `<BrowserRouter>` + `<Routes>` (single `/` route)
- [x] On mount, scroll to bottom of page (`window.scrollTo` with `behavior: 'instant'`) so user starts at Depth 03 and scrolls UP to ascend
- [x] `useEffect` toggles `.depth-active-N` classes on `document.documentElement` when `activeDepth` changes

### 7. Tests
- [x] Add test for `useScrollEngine` — verifies `--scroll-y` is set on document root after render
- [x] Add test for `useDepthObserver` — verifies correct `activeDepth` (0, 1, 2, or null) for each depth section intersecting
- [x] Expand `App.test.tsx` — verify root class toggles based on active depth, palette variables are applied, all 3 depth sections render
- [x] Test `<DepthSection>` renders correct depth class, `data-depth` attribute, and content
- [x] Test `<ScrollIndicator>` renders label text

### 8. Verification
- [x] `pnpm --filter @caroline/ascent exec tsc -b` — typecheck passes
- [x] `pnpm --filter @caroline/ascent test --run` — all tests pass (14 tests across 5 files)
- [x] `pnpm --filter @caroline/ascent build` — Vite build succeeds (verified via Firebase deploy workflow)
- [x] `pnpm lint` — no errors from ascent files
- [x] Manual: scroll through the landing page — verify `--scroll-y` updates in DevTools, palette shifts at depth boundaries, transitions are smooth

## Verification & Acceptance Criteria
- [x] `--scroll-y` CSS variable updates in real-time as user scrolls
- [x] `activeDepth` changes from 0 → 1 → 2 (and back) as sections enter/exit the viewport
- [x] Root class (`.depth-active-N`) toggles in sync with `activeDepth`
- [x] Palette colors transition smoothly (no jarring jumps) — `html` background transitions via `var(--palette-bg)`
- [x] `<DepthSection>` component is extracted and reusable
- [x] All Vitest tests pass (14 tests, 5 test files, 0 failures)
- [x] `pnpm lint` passes

## Current File Map

```
apps/ascent/src/
  main.tsx                     — React 19 entry point
  App.tsx                      — BrowserRouter + AscentView (DEPTH_DATA mapping)
  index.css                    — 3 depth palettes, palette switching, scroll indicator styles
  hooks/
    useScrollEngine.ts         — rAF loop → --scroll-y CSS var
    useDepthObserver.ts        — IntersectionObserver → activeDepth (0|1|2|null)
  components/
    DepthSection.tsx           — <section> with depth class, data-depth attr, label/title/desc
    ScrollIndicator.tsx        — Fixed chevron with "scroll up to ascend" label
  test/
    setup.ts                   — IntersectionObserver mock, rAF mock, R3F mock, localStorage mock
src/ tests (co-located):
  App.test.tsx                 — 5 tests: renders sections, --scroll-y, depth class toggles
  hooks/useDepthObserver.test.ts   — 4 tests: null/0/1/2 activeDepth
  hooks/useScrollEngine.test.ts    — 1 test: --scroll-y set
  components/DepthSection.test.tsx — 3 tests: class, data-attr, content
  components/ScrollIndicator.test.tsx — 1 test: label renders
```

## Risk Notes
- **Performance**: `requestAnimationFrame` + CSS variable writes are fast on modern browsers, but test on a throttled CPU profile to confirm no jank. See risk R1 in [risk-registry.md](../../risk-registry.md).
- **IntersectionObserver threshold**: Using 0.5 (midpoint) means a section is "active" when 50% visible. This may need tuning for short viewports or tall sections. See open question Q2.
- **CSS custom property transitions**: Safari had historical issues with transitions on custom properties. Verify cross-browser. See risk R3.
- **Hook testing**: Testing `useScrollEngine` (a side-effect-only hook) requires jsdom to support `document.documentElement.style` writes. Our jsdom environment supports this.
- **Depth section palette refactoring**: Task 3.2 (refactoring depth sections to use `var(--palette-*)`) is deferred. This requires design review — making all sections use the same palette variable would cause them to share the active depth's color, losing each section's signature palette identity.
