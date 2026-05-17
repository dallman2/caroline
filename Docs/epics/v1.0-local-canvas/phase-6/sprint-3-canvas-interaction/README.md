# Sprint 6.3: Canvas Interaction & Validation

## Objective

Make the canvas feel spatially intelligent — shapes land in sensible locations instead of stacking at origin, users can formalize freehand sketches into structured nodes, and the system validates shape integrity between Automerge state and tldraw rendering.

## Rationale & Context

The distiller currently places all new shapes at hardcoded coordinates (origin `0,0`), causing visual stacking chaos. Each new shape obscures previous ones, requiring users to manually rearrange everything. A spatial placement algorithm that finds the closest unoccupied canvas space to the centroid of existing shapes transforms this from chaotic to immediately usable.

The ROI Promotion Workflow ("Snipping") was specified in the epic (`epic-overview.md:66-69`) as the bridge between freeform brainstorming and structured data. Users sketch freely on the canvas, then promote regions of interest into formalized image nodes. In v1, this is a simple bitmap capture (multimodal LLM analysis is deferred to v2).

The Bridge Validator (`epic-overview.md:57`) is the final safety net in the data flow: Automerge enforces JSON validity, but tldraw enforces shape validity. A post-merge, pre-render validation layer catches structurally invalid states (corrupt bounding boxes, orphaned references, NaN coordinates) and repairs or rejects them before they reach the user's canvas.

## Scope

### In-Scope

- **Shape placement algorithm**: Canvas occupancy analysis computing bounding rects of all existing shapes, finding the nearest unoccupied rectangle to the centroid of visible shapes
- **Distiller integration**: `applyToolCall()` uses computed open space instead of hardcoded origin
- **ROI Selection Tool**: Extends tldraw's select to a "Snipping" mode with dashed bounding box overlay
- **ROI Promotion**: Client-side rasterizes selected canvas region to bitmap via offscreen Canvas, creates formalized image node
- **Bridge Validator**: Post-Automerge-merge structural validation checking: ID uniqueness, finite coordinates, positive bounding boxes, valid parent references, required props per shape type
- **Repair heuristics**: For known corruptions (e.g. negative width → abs, NaN → default position), attempt automatic repair with logged warning

### Out-of-Scope

- Multimodal LLM analysis of promoted bitmaps (v2)
- Automatic shape layout optimization / force-directed graph layout
- Snapping, alignment guides, smart guides
- Shape grouping / ungrouping (tldraw built-in is sufficient)
- Batch shape operations (multi-select promote, multi-undo)

## Tech Stack

- **Frontend**: tldraw `Editor` API (`select`, `getSelectedShapeIds`, `getShapePageBounds`, `createShape`), HTML Canvas API (`drawImage`, `toBlob`), offscreen canvas
- **Shared**: `packages/shared/src/canvas/` for placement + validation logic (used by both distiller backend and web client)
- **Backend**: Existing `applyToolCall()` in `packages/shared/src/distiller/index.ts`, new promote endpoint
- **No new dependencies**

## Execution Plan (Tasks)

### 1. Shape Placement Algorithm

- [ ] **Task 3.1 — Implement findOpenSpace in shared package**
  - File: `packages/shared/src/canvas/placement.ts` (new)
  - Signature: `findOpenSpace(shapes: ShapeBounds[], viewportCenter: Point, preferredSize: Size): Point`
  - Algorithm:
    1. Compute bounding rects of all existing shapes (union overlapping rects)
    2. Start from `viewportCenter` (centroid of visible shapes, or canvas center if empty)
    3. Spiral outward in increasing radius, testing candidate positions
    4. At each candidate position, check if `preferredSize` rect overlaps any existing shape rect
    5. Return first non-overlapping position
  - `ShapeBounds`: `{ x, y, width, height }` — extracted from tldraw shape page bounds
  - Fallback: if no open space found within reasonable search radius, place at viewport center with slight random offset

- [ ] **Task 3.2 — Integrate placement into applyToolCall**
  - File: `packages/shared/src/distiller/index.ts`
  - In `applyToolCall()` for `create_shape`: call `findOpenSpace` with current doc shapes + desired size
  - Use returned position instead of hardcoded `x: 0, y: 0`
  - Pass shape bounds from current Automerge doc records
  - Handle edge case: empty canvas (first shape) → place at reasonable default (e.g., `{ x: 300, y: 200 }`)

- [ ] **Task 3.3 — Expose shape bounds from Automerge doc**
  - Helper: `getShapeBoundsFromDoc(doc)` → `ShapeBounds[]`
  - Extract `x, y` + compute `width, height` from shape type defaults (note ~200×160, geo ~200×200, text ~300×100, arrow ~200×0)
  - Arrow bounds: use start/end points for bounding rect
  - Handle missing/incomplete shape records gracefully (skip, don't crash)

- [ ] **Task 3.4 — Unit tests for placement**
  - File: `packages/shared/src/canvas/placement.test.ts` (new)
  - Test: empty canvas → returns default position
  - Test: one existing shape at center → new shape placed adjacent (not overlapping)
  - Test: densely packed canvas → still finds position or falls back safely
  - Test: shapes at origin only → new shape placed away from origin

### 2. ROI Promotion Workflow (Snipping)

- [ ] **Task 3.5 — Create SnippingTool overlay component**
  - File: `apps/web/src/components/lobby/SnippingTool.tsx` + `SnippingTool.module.css`
  - Triggered by a "Snip" button in the canvas toolbar (or a keyboard shortcut, e.g. `Cmd+Shift+S`)
  - On activate: overlay dashed bounding box on canvas, user drags to define region
  - Shows dimensions (width × height) during drag
  - "Promote" button appears when region is defined; "Cancel" dismisses
  - After promote: draws a subtle flash animation on the promoted region

- [ ] **Task 3.6 — Implement canvas rasterization**
  - File: `apps/web/src/services/canvas/capture.ts` (new)
  - Function: `captureCanvasRegion(editor: Editor, bounds: Box): Promise<Blob>`
  - Uses tldraw's `Editor` API to get the canvas element
  - Creates offscreen Canvas at region size
  - Calls `offscreenCtx.drawImage(canvasElem, srcX, srcY, srcW, srcH, 0, 0, dstW, dstH)`
  - Returns PNG blob via `offscreenCanvas.toBlob('image/png')`
  - Handle device pixel ratio: multiply bounds by `window.devicePixelRatio` for source rect

- [ ] **Task 3.7 — Create promoted image node**
  - File: `apps/web/src/services/canvas/promote.ts` (new)
  - Function: `promoteRegion(editor: Editor, bounds: Box): Promise<void>`
  - Convert PNG blob to data URL or object URL
  - Create tldraw image shape at region bounds: `editor.createShape({ type: 'image', x: bounds.x, y: bounds.y, props: { url: dataUrl, w: bounds.w, h: bounds.h } })`
  - Add metadata: `meta: { promoted: true, promotedAt: timestamp, sourceShapeIds: [...] }`
  - Optionally: delete or fade original freehand shapes in the promoted region? (UX decision — default: leave original shapes, user can delete manually)

- [ ] **Task 3.8 — Backend promote endpoint (for persistence)**
  - File: `apps/backend/src/routes/canvas.routes.ts` (new)
  - `POST /api/v1/lobby/:id/promote` — body: `{ bounds: { x, y, w, h }, imageDataUrl: string }`
  - Creates image shape record in Automerge doc with promoted metadata
  - Broadcasts via SSE so other clients render the promoted node
  - This ensures promoted nodes are part of the shared state, not just local

- [ ] **Task 3.9 — Promote UI integration**
  - File: `apps/web/src/components/lobby/CanvasArea.tsx`
  - Add SnippingTool as overlay child of the tldraw container
  - Wire promote action to backend endpoint (if connected) or client-only (if offline/not yet synced)

### 3. Bridge Validator

- [ ] **Task 3.10 — Implement validateBridgeState**
  - File: `packages/shared/src/canvas/validator.ts` (new)
  - Function: `validateBridgeState(shapes: Record<string, unknown>): ValidationResult`
  - `ValidationResult`: `{ valid: boolean, errors: ValidationError[], warnings: ValidationWarning[] }`
  - Checks per shape:
    - **ID uniqueness**: no duplicate `id` values
    - **Coordinate validity**: `x`, `y` are finite numbers; `rotation` is finite
    - **Bounds sanity**: computed bounding box has positive width/height (for non-arrow shapes)
    - **Arrow bindings**: `start.type` and `end.type` targets exist in shape set; `start.boundShapeId` / `end.boundShapeId` reference valid shapes
    - **Required props**: each shape type's required `props` are present (`labelColor` for note/geo/arrow, `url` for note/geo/image, `richText` for note/geo/arrow)
    - **Group references**: `parentId` references existing shape or `'page'`
    - **Type validity**: `type` is a known tldraw shape type
  - Returns all violations — does NOT stop at first error

- [ ] **Task 3.11 — Implement repair heuristics**
  - File: `packages/shared/src/canvas/validator.ts`
  - Function: `repairShape(shape: unknown, error: ValidationError): unknown | null`
  - Known repairs:
    - Negative width/height → `Math.abs()` with warning
    - NaN coordinates → replace with `0` with warning
    - Missing `labelColor` → default to `'black'` with info
    - Missing `richText` → generate from `text` prop if available with info
    - Missing `url` → default to `''` with info
    - Orphaned arrow binding → remove binding with warning
  - Return repaired shape or `null` if irreparable (delete it)

- [ ] **Task 3.12 — Integrate validator into useLobbyStore sync**
  - File: `apps/web/src/hooks/tldraw/useLobbyStore.ts`
  - In the sync callback (where `Object.values(doc.whiteboard.records)` are fed to `store.mergeRemoteChanges`):
    - Call `validateBridgeState(shapes)` before merging
    - If errors: attempt repair via `repairShape` for each invalid shape
    - Log all validation errors/warnings via `logger.warn`
    - Only merge shapes that pass validation or were successfully repaired
    - Do NOT crash — gracefully handle invalid state

- [ ] **Task 3.13 — Integrate validator into backend sync/distiller**
  - File: `apps/backend/src/services/sync.service.ts`
  - After `Automerge.change()`, run `validateBridgeState` on resulting records
  - Log violations; if severe, broadcast `lobby:validation-error` SSE event for observability
  - This is a safety net — the Sanity Layer (`validateToolCall`) should prevent most issues upstream

- [ ] **Task 3.14 — Unit tests for validator**
  - File: `packages/shared/src/canvas/validator.test.ts` (new)
  - Test: valid shape set → `{ valid: true, errors: [] }`
  - Test: duplicate IDs → error
  - Test: NaN coordinates → error + repair to 0
  - Test: negative width → error + repair to positive
  - Test: orphaned arrow binding → error + repair (remove binding)
  - Test: missing required props → error + repair (defaults)
  - Test: unknown shape type → error, not repairable (reject)

## Verification & Acceptance Criteria

- [ ] Distiller-created shapes appear in visible canvas area, not stacked at origin
- [ ] Second distiller shape is placed adjacent to first, not overlapping
- [ ] Canvas with 20+ shapes still finds placement for new shapes (no failure)
- [ ] ROI selection: drag bounding box, region dimensions shown during drag
- [ ] ROI promote: captures correct canvas region to PNG, creates image node at region bounds
- [ ] Promoted image nodes persist across page refresh (via Automerge)
- [ ] Bridge Validator catches: duplicate IDs, NaN coordinates, negative bounds, orphaned arrow bindings
- [ ] Repaired shapes are logged with `logger.warn` and don't crash `mergeRemoteChanges`
- [ ] Known-good shape sets pass validation with zero errors
- [ ] `pnpm --filter @caroline/shared test --run` passes (placement + validator tests)
- [ ] `pnpm --filter @caroline/backend test --run` passes (promote endpoint)
- [ ] `pnpm --filter @caroline/web test --run` passes (SnippingTool, promote flow smoke tests)
