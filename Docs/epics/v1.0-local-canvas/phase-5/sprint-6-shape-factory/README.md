# Sprint 5.6: Shape Factory — Deterministic tldraw Shape Construction

## 1. Objective

Replace the fragile, ad-hoc manual tldraw shape construction in `applyToolCall()` with a set of **deterministic, server-side factory functions**. The factory module becomes the single source of truth — defining the LLM contract, validating inputs, and producing fully complete tldraw record objects (including arrow bindings). This supersedes and resolves both Sprint 5.2 (TLDraw Agent Starter Kit) and Sprint 5.3 (Shape Validation Missing Props) through a unified architectural fix.

## 2. Rationale & Context

### The Problem

The distiller pipeline constructs tldraw shapes in two ways, both broken:

| Path | File | Flaw |
|------|------|------|
| **Distiller pipeline** | `packages/shared/src/distiller/index.ts:181-349` | Builds each shape type with ad-hoc JSON object literals. Missing required tldraw props (`labelColor`, `richText`, `fontSizeAdjustment`, `url`). Arrow shapes never create binding records (`typeName: 'binding'`), so arrows with `fromId`/`toId` don't stay attached when target shapes move. |
| **tldraw-agent** | `tldraw-agent/format/convertFocusedShapeToTldrawShape.ts` | Complete, correct, handles all props and bindings — but requires a browser `Editor` instance (`editor.getShape()`, `editor.getShapePageBounds()`, `editor.getShapeGeometry()`). Unusable server-side. |

The distiller's `applyToolCall()` (lines 196-349) has five separate `if/else if` blocks constructing shapes with hardcoded object literals. When tldraw changes its shape schema, every block must be manually updated. This is the root cause of both the `ValidationError: Expected ... got undefined` errors and the lack of arrow bindings.

### The Fix

Create a **factory module** at `packages/shared/src/distiller/factories/` that:

1. **Defines the LLM contract** — clean, stable input types with no tldraw implementation details
2. **Derives Zod schemas + OpenAI tool definitions** from those types (single source of truth)
3. **Produces complete, valid tldraw records** — every required prop filled, every binding created
4. **Is fully deterministic** — no editor, no browser API, no impure functions

### Arrow Binding Strategy

The tldraw-agent's `calculateArrowBindingAnchor()` requires an editor instance for geometry calculations. For server-side use, the factory creates binding records with `normalizedAnchor: { x: 0.5, y: 0.5 }` (center of target shape) as a deterministic default. This produces working bindings — arrows stay attached to their targets when those shapes move. Precise edge anchoring can be added later if needed.

### What This Replaces

- **Sprint 5.2** (TLDraw Agent Starter Kit): Instead of adopting `@tldraw/ai` (which is browser-focused and may not offer server-side factories), we build our own deterministic factories. Same outcome — complete, valid shapes without cascading validation errors.
- **Sprint 5.3** (Shape Validation Missing Props): The factories guarantee every prop is set by construction. No more `Expected ... got undefined` errors.

## 3. Scope

### In-Scope

- Creating the `packages/shared/src/distiller/factories/` module with 6 factory functions
- Defining clean factory input types — the stable LLM contract
- Generating Zod schemas and `WHITEBOARD_TOOLS` OpenAI definitions from factory types
- Arrow binding record creation (fromId/toId) with default center anchor
- Refactoring `applyToolCall()` to delegate all shape creation to the factory
- Updating `validateToolCall()` to validate against factory schemas
- Adding factory unit tests for every shape type in isolation
- Updating existing `index.test.ts` tests to validate factory outputs

### Out-of-Scope

- Changing `update_shape` or `delete_shape` behavior (they mutate existing records, not create new ones)
- Changing the backend `distiller.routes.ts` or `sync.service.ts` (they call `applyToolCall()` unchanged)
- Changing the coercion layer (`coerceDistillerArgs`) — it wraps factory validation as before
- Geometry-aware arrow anchor calculation (uses center as default; edge anchoring deferred)
- Installing `@tldraw/ai` or the TLDraw Agent Starter Kit
- Adding new shape types or new LLM tool calls
- Migrating the frontend or `useLobbyStore.ts`

## 4. Tech Stack

- **No new dependencies** — everything is server-side TypeScript with Zod
- **Existing**: Zod schemas, `@caroline/shared`, Vitest
- **No**: tldraw browser package, tldraw editor, `@tldraw/ai`

## 5. Execution Plan (Tasks)

### Task 5.6.1 — Create factory module scaffold

**New files**: `packages/shared/src/distiller/factories/types.ts`, `constants.ts`, `rich-text.ts`

- Define `FactoryShapeInput` discriminated union type:
  - `FactoryTextInput { _type: 'text', shapeId, x, y, text, color?, anchor?, note?, fontSize?, maxWidth? }`
  - `FactoryNoteInput { _type: 'note', shapeId, x, y, text?, color?, note? }`
  - `FactoryGeoInput { _type: GeoType, shapeId, x, y, w?, h?, text?, color?, fill?, note? }`
  - `FactoryArrowInput { _type: 'arrow', shapeId, x1, y1, x2, y2, fromId?, toId?, text?, color?, note? }`
  - `FactoryLineInput { _type: 'line', shapeId, x1, y1, x2, y2, color?, note? }`
- Define `FactoryOutput { records: Record<string, unknown> }`
- Define `FactoryShapeFunction = (input: FactoryShapeInput) => FactoryOutput`
- Move `stringToRichText` from `distiller/index.ts` into `rich-text.ts` (exported)
- Define shared constants: color list, geo-type→tldraw mapping, font/style defaults, anchor mappings

**Verification**: `tsc --noEmit` passes for `@caroline/shared`.

- [ ] Task 5.6.1

### Task 5.6.2 — Build factory Zod schemas + LLM tool definitions

**New file**: `packages/shared/src/distiller/factories/schemas.ts`

- Build Zod schemas from factory input types (one schema per shape type, discriminated union)
- Apply defaults at the Zod level (e.g., `color: z.string().default('black')`)
- Generate `WHITEBOARD_TOOLS` OpenAI function definitions from the schemas:
  - `create_shape` — takes `intent: string` + `shape: FactoryShapeSchema`
  - `update_shape` — unchanged (keep existing schema, not factory-generated)
  - `delete_shape` — unchanged
- Export `FactoryCreateActionSchema` and `FactoryCreateActionType`
- Export `WHITEBOARD_FACTORY_TOOLS` array

**Verification**: TypeScript compilation passes. Schema shape matches current `DistillerCreateAction` structure.

- [ ] Task 5.6.2

### Task 5.6.3 — Create text shape factory

**New file**: `packages/shared/src/distiller/factories/text.ts`

```typescript
function createTextShape(input: FactoryTextInput): FactoryOutput
```

Must produce a complete text shape record with:

| Prop | Default / Logic |
|------|----------------|
| `id` | `shape:{shapeId}` |
| `typeName` | `'shape'` |
| `type` | `'text'` |
| `x`, `y` | From input (adjusted for anchor if needed) |
| `rotation` | `0` |
| `index` | `'a1'` |
| `parentId` | `'page:page'` |
| `isLocked` | `false` |
| `opacity` | `1` |
| `props.text` | Input `text` |
| `props.color` | Input `color` or `'black'` |
| `props.font` | `'draw'` |
| `props.textAlign` | Derived from `anchor` (top-left/center-left/bottom-left → `'start'`, center → `'middle'`, right → `'end'`) |
| `props.autoSize` | `true` (unless `maxWidth` is explicitly provided) |
| `props.scale` | `1` |
| `props.size` | `'s'` |
| `props.w` | `maxWidth` if provided, else `200` |
| `props.richText` | `stringToRichText(text)` |
| `meta.note` | Input `note` or `''` |

Anchor-based positioning: if anchor is `'top-center'`, offset x by `-bounds.w/2`. If `'center'`, offset both x and y. For the initial factory (no editor to measure bounds), use a simple table of offsets based on common text width estimates or skip positioning adjustment (tldraw's `autoSize` will handle it). **Decision**: skip anchor positioning in v1 — set x/y directly from input. Anchor only affects `textAlign`. Anchor adjustments can be added later.

**Verification**: Unit test in `factories/text.test.ts`.

- [ ] Task 5.6.3

### Task 5.6.4 — Create note shape factory

**New file**: `packages/shared/src/distiller/factories/note.ts`

```typescript
function createNoteShape(input: FactoryNoteInput): FactoryOutput
```

Must produce a complete note shape record with:

| Prop | Default |
|------|---------|
| `type` | `'note'` |
| `props.color` | Input color or `'black'` |
| `props.font` | `'draw'` |
| `props.align` | `'middle'` |
| `props.growY` | `0` |
| `props.size` | `'s'` |
| `props.scale` | `1` |
| `props.verticalAlign` | `'middle'` |
| `props.labelColor` | `'black'` |
| `props.richText` | `stringToRichText(input.text || '')` |
| `props.fontSizeAdjustment` | `0` |
| `props.url` | `''` |

This is the shape type that currently triggers `ValidationError: At shape(type = note).props.labelColor` — the factory guarantees all props by construction.

**Verification**: Unit test in `factories/note.test.ts`.

- [ ] Task 5.6.4

### Task 5.6.5 — Create geo shape factory

**New file**: `packages/shared/src/distiller/factories/geo.ts`

```typescript
function createGeoShape(input: FactoryGeoInput): FactoryOutput
```

Must produce a complete geo shape record with:

| Prop | Default / Logic |
|------|----------------|
| `type` | `'geo'` |
| `props.geo` | Mapped from input `_type` via `FOCUSED_TO_GEO_TYPES` |
| `props.w` | Input `w` or `200` |
| `props.h` | Input `h` or `100` |
| `props.color` | Input color or `'black'` |
| `props.fill` | Input fill → tldraw fill (`'background'`/`'tint'` → `'semi'`, otherwise pass through) |
| `props.dash` | `'draw'` |
| `props.size` | `'s'` |
| `props.scale` | `1` |
| `props.font` | `'draw'` |
| `props.align` | `'middle'` |
| `props.verticalAlign` | `'middle'` |
| `props.growY` | `0` |
| `props.labelColor` | `'black'` |
| `props.richText` | `stringToRichText(input.text || '')` |
| `props.fontSizeAdjustment` | `0` |
| `props.url` | `''` |

**Verification**: Unit test in `factories/geo.test.ts`. Test each of the 19 geo sub-types.

- [ ] Task 5.6.5

### Task 5.6.6 — Create arrow shape factory

**New file**: `packages/shared/src/distiller/factories/arrow.ts`

```typescript
function createArrowShape(input: FactoryArrowInput): FactoryOutput
```

Must produce:
1. An arrow shape record with `start`/`end` translated from `x1,y1,x2,y2` (relative to `minX`, `minY` bounding box origin)
2. If `fromId` is provided: a binding record `binding:{shapeId}:start` with `normalizedAnchor: { x: 0.5, y: 0.5 }`, `terminal: 'start'`, `fromId: 'shape:{arrowShapeId}'`, `toId: 'shape:{fromId}'`
3. If `toId` is provided: a binding record `binding:{shapeId}:end` with `terminal: 'end'`

Arrow shape props:

| Prop | Default |
|------|---------|
| `type` | `'arrow'` |
| `props.color` | Input color or `'black'` |
| `props.dash` | `'draw'` |
| `props.size` | `'s'` |
| `props.scale` | `1` |
| `props.fill` | `'none'` |
| `props.font` | `'draw'` |
| `props.arrowheadStart` | `'none'` |
| `props.arrowheadEnd` | `'arrow'` |
| `props.bend` | `0` |
| `props.labelColor` | `'black'` |
| `props.richText` | `stringToRichText(input.text || '')` |
| `props.fontSizeAdjustment` | `0` |
| `props.start` | `{ x: x1 - minX, y: y1 - minY }` |
| `props.end` | `{ x: x2 - minX, y: y2 - minY }` |
| `x`, `y` | `minX`, `minY` |

Binding record format:

```json
{
  "id": "binding:{shapeId}:start",
  "typeName": "binding",
  "type": "arrow",
  "fromId": "shape:{arrowShapeId}",
  "toId": "shape:{fromId}",
  "props": {
    "normalizedAnchor": { "x": 0.5, "y": 0.5 },
    "isExact": false,
    "isPrecise": false,
    "terminal": "start"
  },
  "meta": {}
}
```

**Verification**: Unit test in `factories/arrow.test.ts`. Test with and without bindings.

- [ ] Task 5.6.6

### Task 5.6.7 — Create line shape factory

**New file**: `packages/shared/src/distiller/factories/line.ts`

```typescript
function createLineShape(input: FactoryLineInput): FactoryOutput
```

Must produce a complete line shape record with `points.a1`/`points.a2` translated from `x1,y1,x2,y2` coordinates (relative to bounding box origin).

Line shape props:

| Prop | Default |
|------|---------|
| `type` | `'line'` |
| `props.color` | Input color or `'black'` |
| `props.dash` | `'draw'` |
| `props.size` | `'s'` |
| `props.scale` | `1` |
| `props.spline` | `'line'` |
| `props.points.a1` | `{ id: 'a1', index: 'a1', x: x1 - minX, y: y1 - minY }` |
| `props.points.a2` | `{ id: 'a2', index: 'a2', x: x2 - minX, y: y2 - minY }` |

**Verification**: Unit test in `factories/line.test.ts`.

- [ ] Task 5.6.7

### Task 5.6.8 — Create top-level factory dispatcher

**New file**: `packages/shared/src/distiller/factories/index.ts`

```typescript
function createShape(input: FactoryShapeInput): FactoryOutput
```

Dispatches to the appropriate sub-factory based on `input._type`. Also exports all public types, schemas, and the `WHITEBOARD_FACTORY_TOOLS` array.

Exports:
- `createShape` — main factory function
- `FactoryShapeInput`, `FactoryOutput` — public types
- `FactoryCreateActionSchema`, `FactoryCreateActionType` — Zod schema + inferred type
- `WHITEBOARD_FACTORY_TOOLS` — OpenAI tool definitions
- Individual factory functions for testing: `createTextShape`, `createNoteShape`, `createGeoShape`, `createArrowShape`, `createLineShape`

**Verification**: `tsc --noEmit` passes.

- [ ] Task 5.6.8

### Task 5.6.9 — Refactor `applyToolCall()` to use factories

**Edit file**: `packages/shared/src/distiller/index.ts`

**a. Imports**: Add `import { createShape } from './factories'` and `import { FactoryShapeInput } from './factories/types'`

**b. Replace `create_shape` case** (lines 192-350):
- Delete all five `if/else if` blocks (text, note, arrow, line, geo)
- Replace with:

```typescript
case 'create_shape': {
  const { shape } = args as DistillerCreateActionType;
  const output = createShape(shape as unknown as FactoryShapeInput);
  for (const [key, record] of Object.entries(output.records)) {
    doc.records[key] = record;
  }
  break;
}
```

**c. Remove `stringToRichText`** from file (delegates to factory's `rich-text.ts`)

**d. Keep everything else unchanged**: `update_shape` case, `delete_shape` case, `GEO_SHAPE_TYPES` set, `validateToolCall` function.

**Verification**: All existing `index.test.ts` tests pass with the refactored `applyToolCall()`.

- [ ] Task 5.6.9

### Task 5.6.10 — Update `DistillerShapeSchema` and `WHITEBOARD_TOOLS` exports

**Edit file**: `packages/shared/src/distiller/index.ts`

- Replace the `WHITEBOARD_TOOLS` array with a re-export from `WHITEBOARD_FACTORY_TOOLS`
- Re-export `DistillerCreateAction` and `DistillerCreateActionType` from `FactoryCreateActionSchema`
- `DistillerUpdateAction` and `DistillerDeleteAction` remain as-is (not factory-generated)
- Update `DistillerShapeSchema` to use the factory's shape discriminated union

**Verification**: `WHITEBOARD_TOOLS` object shape matches what the LLM expects. No regression in tool call parsing.

- [ ] Task 5.6.10

### Task 5.6.11 — Update `validateToolCall()` to use factory schemas

**Edit file**: `packages/shared/src/distiller/index.ts`

- In the `'create_shape'` branch, replace `DistillerCreateAction.safeParse(coerced)` with `FactoryCreateActionSchema.safeParse(coerced)`
- The coercion layer (`coerceDistillerArgs`) still wraps this — unchanged
- `update_shape` and `delete_shape` branches unchanged

**Verification**: Existing `validateToolCall` coercion tests pass.

- [ ] Task 5.6.11

### Task 5.6.12 — Update existing `index.test.ts` tests

**Edit file**: `packages/shared/src/distiller/index.test.ts`

- All `applyToolCall` tests should continue passing — the factory produces the same tldraw records, just with all props filled
- Update any assertions that checked for the *absence* of props (e.g., `shape.props.text` was `undefined` for notes — now it's not a prop on notes; `richText` carries the text instead)
- Add assertions verifying that **arrow bindings** are created when `fromId`/`toId` are provided
- Add assertions for `labelColor`, `richText`, `fontSizeAdjustment`, `url` on all applicable shapes

**Specific test updates:**

1. **Note shape test** (line 330-348): `expect(shape.props.text).toBeUndefined()` is still valid (notes use `richText`, not `text`). Keep it. Verify `labelColor`, `fontSizeAdjustment`, `url` are present.

2. **Arrow shape test** (line 428-445): Add assertions that `doc.records['binding:arr-1:start']` and `doc.records['binding:arr-1:end']` exist when `fromId`/`toId` are provided. Verify binding record structure.

3. **New test**: Arrow with `fromId` and `toId` set to non-null values → both binding records created.

4. **New test**: Arrow with `fromId: null, toId: null` → no binding records created.

**Verification**: `pnpm --filter @caroline/shared test --run` passes.

- [ ] Task 5.6.12

### Task 5.6.13 — Add factory unit tests

**New files**: `packages/shared/src/distiller/factories/text.test.ts`, `note.test.ts`, `geo.test.ts`, `arrow.test.ts`, `line.test.ts`

Each test file covers:

| Shape | Test count | Scenarios |
|-------|-----------|-----------|
| **text** | 5 | Minimal defaults, full props, anchor→textAlign mapping, maxWidth→autoSize:false, missing optional fields get defaults |
| **note** | 4 | Minimal defaults, full props, empty text, all required tldraw props present |
| **geo** | 7 | Rectangle with defaults, ellipse with color+fill, each of the 19 geo sub-types maps correctly, fill='background'→'semi', missing text→empty richText, missing w/h→defaults |
| **arrow** | 6 | Minimal defaults, with text+color, with fromId only (1 binding), with toId only (1 binding), with both fromId+toId (2 bindings), null fromId/toId → no bindings, binding record structure validated |
| **line** | 3 | Minimal defaults, full props, coordinate translation to points |

**Verification**: `pnpm --filter @caroline/shared test --run` passes with 25+ new test cases.

- [ ] Task 5.6.13

### Task 5.6.14 — Final verification

Run all checks:

```bash
pnpm --filter @caroline/shared test --run
pnpm --filter @caroline/backend test --run
pnpm typecheck
pnpm lint
```

**Expected**: All existing tests pass. Factory tests add ~25 test cases. Backend distiller pipeline tests may need minor updates if they assert on specific shape internals — fix as needed.

- [ ] Task 5.6.14

## 6. Verification & Acceptance Criteria

- [ ] `pnpm --filter @caroline/shared test --run` passes (includes 6 new factory test files + updated `index.test.ts`)
- [ ] `pnpm --filter @caroline/backend test --run` passes (distiller pipeline tests unaffected or minimally updated)
- [ ] `pnpm typecheck` passes for all packages
- [ ] `pnpm lint` passes
- [ ] `applyToolCall()` is free of manual `if (shape._type === '...')` shape construction — all creation goes through `createShape()`
- [ ] Every factory-produced shape has `labelColor`, `richText`, `fontSizeAdjustment` (and `url` where applicable) set to non-undefined values
- [ ] Arrow shapes with `fromId`/`toId` produce binding records in `doc.records` alongside the arrow shape
- [ ] Arrow shapes with `null` fromId/toId produce no binding records
- [ ] Binding records have correct structure: `type: 'arrow'`, `typeName: 'binding'`, valid `fromId`/`toId`, `normalizedAnchor`, `terminal`
- [ ] LLM tool definitions (`WHITEBOARD_FACTORY_TOOLS`) match the factory input types — every field the LLM can emit is validated by the factory schema
- [ ] The coercion layer (`coerceDistillerArgs`) still wraps factory validation and normalizes LLM quirks before schema parsing
- [ ] No production behavior change beyond shape completeness and binding creation
- [ ] Sprint 5.2 and Sprint 5.3 concerns are resolved by this sprint (missing props + validation errors)

## 7. Risk Mitigation

| Risk | Mitigation |
|------|-----------|
| Factory produces subtly different shapes that break sync | Factory output matches current `applyToolCall()` output exactly for existing props, plus adds missing ones. Tests compare before/after shape structures. |
| Arrow bindings don't render correctly in tldraw | Default center anchor is valid tldraw behavior. Test by running frontend against backend with factory-produced arrows. |
| Factory types drift from tldraw's schema over time | Factory is the single source of truth — when tldraw changes, only the factory file for that shape type needs updating, not scattered object literals across the codebase. |
| Breaking change for backend distiller tests | Backend tests call `applyToolCall()` indirectly via the HTTP endpoint. If they assert on specific shape internals (e.g., missing props), minor test updates may be needed. Most backend tests use `POST /distill` → `GET /snapshot` and validate high-level properties (`shape.type`, `shape.x`, `shape.props.color`), which should be unaffected. |
| Coercion layer no longer matches schema | Coercion rules (case normalization, string→number) are orthogonal to shape structure. They normalize field *values*, not field *presence*. The factory schema defines which fields exist; coercion ensures their values are in the right format. |
| `WHITEBOARD_TOOLS` changes break LLM behavior | New tool definitions are structurally identical to current ones — same `create_shape`/`update_shape`/`delete_shape` names, same parameter shapes. The LLM sees no change. |

## 8. Relationship to Other Sprints

| Sprint | Impact |
|--------|--------|
| **5.2** (TLDraw Agent Kit) | **Superseded.** The factory achieves the same goal (complete, valid shapes without validation errors) without depending on `@tldraw/ai` or browser APIs. |
| **5.3** (Shape Validation) | **Superseded.** The factory guarantees all props by construction. No more missing `labelColor`/`richText`/etc. errors. |
| **5.4** (Pipeline Regression Tests) | **Simplified.** Factory has its own isolated test suite. Pipeline tests can verify that factory-produced shapes survive the full backend round-trip, but don't need to test shape internals. |
| **5.5** (Coercion & Retry) | **Unaffected.** Coercion still wraps factory validation. The only structural change is which Zod schema `validateToolCall()` uses for `create_shape` — the coercion layer doesn't know or care. |
