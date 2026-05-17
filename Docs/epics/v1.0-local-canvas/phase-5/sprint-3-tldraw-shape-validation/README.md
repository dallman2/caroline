# Sprint 5.3: TLDraw Shape Validation — Missing Props Fix

## 1. Objective

Fix the `ValidationError: At shape(type = note).props.labelColor: Expected "black" or "grey" or "light-violet" or "violet" or "blue" or "light-blue" or "yellow" or "orange" or "green" or "light-green" or "light-red" or "red" or "white", got undefined` error by adding all missing required tldraw props (`labelColor`, `richText`, `fontSizeAdjustment`, `url`) to the distiller's `applyToolCall()` shape construction logic. Update existing tests to verify the fix.

## 2. Rationale & Context

The distiller LLM produces tool calls via `WHITEBOARD_TOOLS` that flow through `applyToolCall()` in `packages/shared/src/distiller/index.ts`. This function constructs tldraw shape records manually with hardcoded defaults, then writes them directly into the Automerge document. When the Automerge doc is synced to the web client, `useLobbyStore.ts` calls `store.put()` which bypasses tldraw's `onBeforeCreate` hooks — so missing props remain `undefined`, triggering tldraw's runtime validation.

The parallel `tldraw-agent` code path in `convertFocusedShapeToTldrawShape.ts` (lines 556-567) correctly sets `labelColor`, `richText`, `fontSizeAdjustment`, and `url` with proper defaults, but the distiller does not use that path — it constructs records manually in `applyToolCall()`.

The following props are missing per shape type:

| Shape Type | Missing Required Props |
|------------|----------------------|
| **note** (line 205-213) | `labelColor`, `richText`, `fontSizeAdjustment`, `url` |
| **arrow** (line 236-249) | `labelColor`, `richText`, `fontSizeAdjustment` |
| **geo** (line 298-312) | `labelColor`, `richText`, `fontSizeAdjustment`, `url` |

## 3. Scope

- **In-Scope:**
  - Adding a `stringToRichText()` helper to convert plain text to tldraw's `TLRichText` ProseMirror-doc format (inline, no new dependencies).
  - Adding `labelColor`, `richText`, `fontSizeAdjustment`, and `url` with sensible defaults to `applyToolCall()` for note, arrow, and geo shapes.
  - Updating existing unit tests in `packages/shared/src/distiller/index.test.ts` to assert the new props.
  - Running the shared package test suite to verify.

- **Out-of-Scope:**
  - Adding `tldraw` as a production dependency to `@caroline/shared` (the helper is inlined to avoid this).
  - Fixing the `tldraw-agent` path (it already works correctly).
  - Adding new shape types or new LLM tool calls.
  - Refactoring `useLobbyStore.ts` to use `store.put()` differently (out of scope; this fix ensures the records being `put` are always fully valid).

## 4. Tech Stack

- **Same dependencies** — no new packages required.
- `@caroline/shared` — inlined `stringToRichText()` helper (14 lines).
- `packages/shared/src/distiller/index.ts` — edit `applyToolCall()` in 3 shape branches.
- `packages/shared/src/distiller/index.test.ts` — update 3 test assertions.

## 5. Execution Plan (Tasks)

- [ ] **Task 5.3.1 — Add `stringToRichText` helper**
  - File: `packages/shared/src/distiller/index.ts`
  - Add at top of file (after imports):
    ```typescript
    function stringToRichText(text: string) {
      return {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text,
              },
            ],
          },
        ],
      };
    }
    ```
  - This converts a plain string to tldraw's `TLRichText` ProseMirror structure. No import from `tldraw` required — it's just a plain JSON object.

- [ ] **Task 5.3.2 — Fix note shape props**
  - File: `packages/shared/src/distiller/index.ts`, lines 205-215
  - Add after `verticalAlign: 'middle'` (before closing braces):
    ```typescript
    labelColor: 'black',
    richText: stringToRichText(shape.text || ''),
    fontSizeAdjustment: 0,
    url: '',
    ```

- [ ] **Task 5.3.3 — Fix arrow shape props**
  - File: `packages/shared/src/distiller/index.ts`, lines 236-249
  - Add after `text: shape.text || ''` (before closing braces):
    ```typescript
    labelColor: 'black',
    richText: stringToRichText(shape.text || ''),
    fontSizeAdjustment: 0,
    ```

- [ ] **Task 5.3.4 — Fix geo shape props**
  - File: `packages/shared/src/distiller/index.ts`, lines 298-312
  - Add after `growY: 0` (before closing braces):
    ```typescript
    labelColor: 'black',
    richText: stringToRichText(shape.text || ''),
    fontSizeAdjustment: 0,
    url: '',
    ```

- [ ] **Task 5.3.5 — Update note shape test**
  - File: `packages/shared/src/distiller/index.test.ts`, lines 172-184
  - Add assertions after line 183 (`expect(shape.props.align).toBe('middle')`):
    ```typescript
    expect(shape.props.labelColor).toBe('black');
    expect(shape.props.richText).toBeDefined();
    expect(shape.props.richText.type).toBe('doc');
    expect(shape.props.richText.content[0].content[0].text).toBe('Note text');
    expect(shape.props.fontSizeAdjustment).toBe(0);
    expect(shape.props.url).toBe('');
    ```

- [ ] **Task 5.3.6 — Update arrow shape test**
  - File: `packages/shared/src/distiller/index.test.ts`, lines 214-226
  - Add assertions after line 225 (`expect(shape.props.arrowheadEnd).toBe('arrow')`):
    ```typescript
    expect(shape.props.labelColor).toBe('black');
    expect(shape.props.richText).toBeDefined();
    expect(shape.props.fontSizeAdjustment).toBe(0);
    ```

- [ ] **Task 5.3.7 — Update geo shape test**
  - File: `packages/shared/src/distiller/index.test.ts`, lines 186-199 (rectangle test)
  - Add assertions after line 199:
    ```typescript
    expect(shape.props.labelColor).toBe('black');
    expect(shape.props.richText.type).toBe('doc');
    expect(shape.props.fontSizeAdjustment).toBe(0);
    expect(shape.props.url).toBe('');
    ```

- [ ] **Task 5.3.8 — Verify**
  - Run the test suite:
    ```bash
    pnpm --filter @caroline/shared test --run
    ```
  - Verify all tests pass, including the existing ones and the new assertions.
  - If tests fail, debug and fix before marking complete.

## 6. Verification & Acceptance Criteria

- [ ] `pnpm --filter @caroline/shared test --run` passes all tests.
- [ ] Distiller-created note shapes no longer produce `ValidationError: At shape(type = note).props.labelColor` on sync.
- [ ] Distiller-created arrow shapes include `labelColor`, `richText`, `fontSizeAdjustment` in their props.
- [ ] Distiller-created geo shapes include `labelColor`, `richText`, `fontSizeAdjustment`, `url` in their props.
- [ ] TypeScript compilation (`tsc --noEmit`) passes for `@caroline/shared`.
- [ ] The `stringToRichText` helper produces a valid `TLRichText`-compatible object (verified by test assertions on `richText.type` and `richText.content[0].content[0].text`).
