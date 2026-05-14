# Sprint 5.5: Augmentation of Robustness of Tests — Distiller Coercion & Retry Coverage

## 1. Objective

Fix a critical distiller failure mode where LLM-generated tool calls with superficial type mismatches (case errors, numbers-as-strings) cause the entire batch to be rejected by the backend with a persistent 400, then dead-lettered after 3 retries. The fix adds a **coercion layer** that recovers from these common LLM output quirks and reports the shortcoming. Simultaneously, fill the test coverage gaps that allowed this failure mode to go undetected.

## 2. Rationale & Context

### The Failure Mode

```
Distiller → POST /distill (parsed JSON passes) → Backend → Zod safeParse fails → 400
Distiller retries same payload → 400 → retry again → 400 → dead-letter (batch dropped)
```

The distiller's `parseToolCalls` successfully parses the LLM's JSON output, but the backend's `validateToolCall` rejects all calls because:

- **Case mismatches**: LLM emits `"Text"` for `_type` (Zod expects `"text"`), `"CreateShape"` for tool name (expects `"create_shape"`), `"Blue"` for color (expects `"blue"`)
- **Numbers-as-strings**: LLM emits `x: "100"` instead of `x: 100`
- **String `"null"` for nullable fields**: `fromId: "null"` instead of `null`

These are **not** semantic errors — they are serialization artifacts of the LLM. The system should coerce them, apply the update, and report the shortcoming.

### Why This Wasn't Caught by Tests

| Test layer | Coverage | Gap |
|-----------|----------|-----|
| **E2E (Playwright)** | Audio pipeline only | No distillation test exists at all |
| **Backend integration** | Happy path (perfect tool calls) + 1 trivial 400 | No tests with realistic LLM-like borderline payloads |
| **Distiller unit** | `parseToolCalls()` only | Main loop HTTP call, retry logic, dead-lettering — **zero coverage** |
| **Shared package** | `validateToolCall()` and `applyToolCall()` | Well-tested, but no coercion exists to test |

The two pieces (distiller HTTP call + backend validation) were tested independently but never together with realistic LLM output.

### Retry Logic Flaw

The current retry logic retries the **same unchanged payload** on any error, including 400s. A 400 (validation failure) will never succeed on retry because the payload doesn't change. The retries should be reserved for transient errors (500, network failures), not for permanent validation failures. However, after this sprint adds coercion, a 400 that was previously caused by case/number issues will now succeed on the **first** attempt, making the retry issue moot for the common case.

## 3. Scope

### In-Scope

1. **Coercion layer** (`packages/shared/src/distiller/coerce.ts`): Pre-processes LLM tool call args to normalize casing, coerce string numbers to numbers, and normalize tool names before Zod validation
2. **Backend integration tests**: Realistic LLM-generated borderline tool calls (wrong case, string numbers) that now succeed via coercion
3. **Distiller retry/dead-letter tests**: Extract retry logic into testable function, test retry counter, dead-lettering after `MAX_RETRIES`, cursor advancement
4. **Full pipeline integration test**: Exercises the complete backend route with mixed valid/coercible payloads
5. **Improved error reporting**: Backend 400 response includes per-call failure details; distiller logs response body on failure

### Out-of-Scope

- Testing the actual LLM/Baseten API (mock LLM client)
- Playwright browser-based e2e tests for distillation (backend-to-backend flow doesn't route through the browser)
- Changing the dead-letter behavior to use an actual DLQ (drops are still logged, not queued)
- Semantic tool-name aliasing (e.g., `draw_shape` → `create_shape` — these are truly wrong and should fail)
- Coercion of content fields (text, note, shapeId, intent — these are content, not types)
- Modifying the web frontend

## 4. Tech Stack

- **Test framework**: Vitest 4.x (`globals: true`, `environment: 'node'`)
- **Zod**: Existing schema validation with `safeParse` (add `preprocess` via coercion function)
- **HTTP testing**: `supertest` (backend integration tests)
- **Mocking**: `vi.mock()`, `vi.stubGlobal()` for `fetch`, `vi.fn()`
- **Redis mocking**: `ioredis` mock (existing pattern from backend tests)
- **Automerge**: Real `AutomergeService` in backend tests (existing pattern, WASM works in test env)

## 5. Execution Plan (Tasks)

### Task 5.5.1 — Create Coercion Layer

**New file**: `packages/shared/src/distiller/coerce.ts`

Define the coercion function that pre-processes LLM tool call arguments before Zod validation:

```typescript
export type CoercionReason = 'string_to_number' | 'case_normalization' | 'null_string';

export interface CoercionWarning {
  path: string;       // e.g., "shape.x", "update.color", "toolName"
  original: unknown;  // e.g., "100", "Blue"
  coerced: unknown;   // e.g., 100, "blue"
  reason: CoercionReason;
}

export interface CoercionResult {
  coerced: Record<string, unknown>;
  warnings: CoercionWarning[];
  coercedToolName: string;
}

export function coerceDistillerArgs(
  toolName: string,
  args: Record<string, unknown>
): CoercionResult;
```

**Coercion rules**:

| Rule | Fields | Example Input → Output |
|------|--------|----------------------|
| Lowercase + normalize tool name | `name` param | `"CreateShape"`, `"create-shape"`, `"createshape"` → `"create_shape"` |
| Lowercase string enums | `color`, `anchor`, `fill`, `_type` | `"Light-Blue"`, `"Top-Left"`, `"Text"` → `"light-blue"`, `"top-left"`, `"text"` |
| String → number | `x`, `y`, `w`, `h`, `x1`, `y1`, `x2`, `y2`, `fontSize` | `"100"` → `100`, `"3.14"` → `3.14` |
| String `"null"` → null | `fromId`, `toId`, `maxWidth` | `"null"` → `null` |
| Recursive object walk | `shape.*`, `update.*` | `shape: { x: "100" }` → `shape: { x: 100 }` |

**Tool name normalization algorithm**:
1. Lowercase
2. Replace hyphens and spaces with underscores
3. Remove all non-alphanumeric/non-underscore characters
4. Expand common contractions: `createshape` → `create_shape`, `updateshape` → `update_shape`, `deleteshape` → `delete_shape`
5. Match against known names: `create_shape`, `update_shape`, `delete_shape`
6. If no match, return original unchanged (will fail validation — semantic error, not casing)

**Non-coerced fields** (left as-is, passed through):
- Content strings: `text`, `note`, `shapeId`, `intent`
- Unknown/hallucinated fields (stripped by Zod's `.parse()` default behavior)

**Design decision**: Coercion happens in a standalone function called BEFORE `safeParse`, NOT inside the Zod schemas via `z.preprocess()`. This keeps the schemas clean and allows the coercion function to collect and return warnings alongside the coerced data.

---

### Task 5.5.2 — Wire Coercion into `validateToolCall`

**Edit file**: `packages/shared/src/distiller/index.ts`

**a. Import coercion function**:

```typescript
import { coerceDistillerArgs, type CoercionWarning } from './coerce';
```

**b. Update `ValidatedToolCall` type** to include optional `warnings` on success variants:

```typescript
export type ValidatedToolCall =
  | { success: true; name: 'create_shape'; data: DistillerCreateActionType; warnings?: CoercionWarning[] }
  | { success: true; name: 'update_shape'; data: DistillerUpdateActionType; warnings?: CoercionWarning[] }
  | { success: true; name: 'delete_shape'; data: DistillerDeleteActionType; warnings?: CoercionWarning[] }
  | { success: false };
```

**c. Update `validateToolCall`** to call coercion before `safeParse`:

```typescript
export function validateToolCall(name: string, args: Record<string, unknown>): ValidatedToolCall {
  try {
    const { coerced, warnings, coercedToolName } = coerceDistillerArgs(name, args);
    
    switch (coercedToolName) {
      case 'create_shape': {
        const result = DistillerCreateAction.safeParse(coerced);
        if (result.success) return { 
          success: true, name: 'create_shape', data: result.data,
          ...(warnings.length > 0 ? { warnings } : {}),
        };
        return { success: false };
      }
      case 'update_shape': {
        const result = DistillerUpdateAction.safeParse(coerced);
        if (result.success) return { 
          success: true, name: 'update_shape', data: result.data,
          ...(warnings.length > 0 ? { warnings } : {}),
        };
        return { success: false };
      }
      case 'delete_shape': {
        const result = DistillerDeleteAction.safeParse(coerced);
        if (result.success) return { 
          success: true, name: 'delete_shape', data: result.data,
          ...(warnings.length > 0 ? { warnings } : {}),
        };
        return { success: false };
      }
      default:
        return { success: false };
    }
  } catch {
    return { success: false };
  }
}
```

**d. Add exports** for `coerceDistillerArgs`, `CoercionWarning`, `CoercionResult` (re-exported from `coerce.ts`).

---

### Task 5.5.3 — Coercion Unit Tests

**New file**: `packages/shared/src/distiller/coerce.test.ts`

| # | Test | Input | Expected coercion | Warning path(s) |
|---|------|-------|-------------------|-----------------|
| 1 | Lowercase tool name | `name: "CreateShape"` | `coercedToolName: "create_shape"` | `"toolName"` |
| 2 | Normalize hyphenated | `name: "create-shape"` | `"create_shape"` | `"toolName"` |
| 3 | Normalize no separator | `name: "createshape"` | `"create_shape"` | `"toolName"` |
| 4 | Normalize with spaces | `name: "Create Shape"` | `"create_shape"` | `"toolName"` |
| 5 | Update shape tool name | `name: "UpdateShape"` | `"update_shape"` | `"toolName"` |
| 6 | Delete shape tool name | `name: "delete-shape"` | `"delete_shape"` | `"toolName"` |
| 7 | Unknown tool name left alone | `name: "draw_shape"` | `"draw_shape"` (unchanged) | none |
| 8 | Already correct tool name | `name: "create_shape"` | `"create_shape"` | none |
| 9 | Lowercase `_type` literal | `_type: "Text"` | `"text"` | `"_type"` |
| 10 | Lowercase `_type` geo | `_type: "Rectangle"` | `"rectangle"` | `"_type"` |
| 11 | String `x` → number | `x: "150"` | `150` | `"x"` |
| 12 | String `y` → number | `y: "100.5"` | `100.5` | `"y"` |
| 13 | String `w` → number | `w: "200"` | `200` | `"w"` |
| 14 | String `h` → number | `h: "150"` | `150` | `"h"` |
| 15 | Negative number string | `x: "-50"` | `-50` | `"x"` |
| 16 | Non-numeric string left alone | `x: "abc"` | `"abc"` | none |
| 17 | Nested shape coercion | `shape: { x: "100", _type: "Note" }` | `shape: { x: 100, _type: "note" }` | `"shape.x"`, `"shape._type"` |
| 18 | Enum color casing | `color: "Light-Red"` | `"light-red"` | `"color"` |
| 19 | Enum anchor casing | `anchor: "Top-Left"` | `"top-left"` | `"anchor"` |
| 20 | Enum fill casing | `fill: "Solid"` | `"solid"` | `"fill"` |
| 21 | String null → null | `fromId: "null"` | `null` | `"fromId"` |
| 22 | String null for toId | `toId: "null"` | `null` | `"toId"` |
| 23 | Already valid, no warnings | `x: 100, _type: "text"` | unchanged | none |
| 24 | Mixed coercions | `x: "100"`, `y: 200`, `text: "hello"` | `x: 100`, `y: 200`, `text: "hello"` | `"x"` |
| 25 | Update args coercion | `update: { x: "50", color: "Blue" }` | `update: { x: 50, color: "blue" }` | `"update.x"`, `"update.color"` |
| 26 | Arrow coords | `x1: "0"`, `x2: "100"` | `x1: 0`, `x2: 100` | `"x1"`, `"x2"` |
| 27 | Line coords | `x1: "0"`, `y1: "50"`, `x2: "300"`, `y2: "0"` | numeric equivalents | 4 warnings |
| 28 | fontSize coercion | `fontSize: "16"` | `16` | `"fontSize"` |
| 29 | Object coercion (arg itself is object) | `{ shape: { x: "100" } }` | root object walk | `"shape.x"` |
| 30 | Delete args coercion | `shapeId unchanged` | no coercion needed | none |

**Verification**: `pnpm --filter @caroline/shared test --run` passes.

---

### Task 5.5.4 — Update Shared `validateToolCall` Tests

**Edit file**: `packages/shared/src/distiller/index.test.ts`

Add tests for `validateToolCall` with coercion:

| # | Test | Input to `validateToolCall` | Expected |
|---|------|---------------------------|----------|
| 1 | Coerces cased tool name + cased `_type` | `("CreateShape", {intent, shape: {_type:"Text", x:0, y:0, shapeId:"a"}})` | `success: true`, `name: "create_shape"`, `warnings.length > 0` |
| 2 | Coerces numeric string `x`, `y` | `("create_shape", {intent, shape: {x:"100", y:"200", _type:"text", shapeId:"a"}})` | `success: true`, `data.shape.x === 100`, `data.shape.y === 200` |
| 3 | Coerces cased enum values | `("create_shape", {intent, shape: {color:"Blue", _type:"text", x:0, y:0, shapeId:"a"}})` | `success: true`, `data.shape.color === "blue"` |
| 4 | Still rejects missing required fields | `("create_shape", {intent: "hi"})` (no `shape`) | `success: false` |
| 5 | Still rejects completely unknown tool name | `("unknown_tool", {})` | `success: false` |
| 6 | Update shape with coercion | `("UpdateShape", {intent, update: {shapeId:"s", x:"50", color:"Red"}})` | `success: true`, `name: "update_shape"`, coerced values |
| 7 | Delete shape with cased name | `("DeleteShape", {intent, shapeId:"s"})` | `success: true`, `name: "delete_shape"` |

**Verification**: `pnpm --filter @caroline/shared test --run` passes (both `coerce.test.ts` and `index.test.ts`).

---

### Task 5.5.5 — Backend: Log Coercion Warnings + Improve Error Reporting

**Edit file**: `apps/backend/src/routes/distiller.routes.ts`

**a. Log coercion warnings from successful tool calls** (lines 28-35):

After `validateToolCall` returns success with `warnings`, log them:

```typescript
const validCalls: DistillerToolCall[] = toolCalls
  .map(call => {
    const result = validateToolCall(call.name, call.args as Record<string, unknown>);
    if (result.success && result.warnings?.length) {
      logger.warn('Coerced distiller tool call', { 
        lobbyId, 
        name: result.name, 
        warnings: result.warnings 
      });
    }
    return result;
  })
  .filter((result): result is Extract<ValidatedToolCall, { success: true }> => result.success)
  .map(result => ({ name: result.name, args: result.data as Record<string, unknown> }));
```

**b. Include per-call failure details in 400 response** (line 33-35):

```typescript
if (validCalls.length === 0) {
  const failures = results.map(r => ({
    name: 'name' in r ? r.name : undefined,
    success: r.success,
    ...(r.success && r.warnings ? { warnings: r.warnings } : {}),
  }));
  logger.warn('All tool calls failed validation', { lobbyId, failures });
  return res.status(400).json({ 
    error: 'No valid tool calls provided',
    failures,
  });
}
```

The `results` variable needs to be hoisted — collect ALL validation results (not just successful ones) before filtering.

**Verification**: The backend test "returns 400 when all tool calls fail validation" still passes (and now includes `failures` in the response body).

---

### Task 5.5.6 — Distiller: Log Response Body on Failure

**Edit file**: `apps/distiller/src/index.ts`

**a. In the `else` branch (line 170-179)** that handles `!distillRes.ok`, read and log the response body:

```typescript
if (!distillRes.ok) {
  const body = await distillRes.text();
  logger.error('Failed to apply distillation updates', { 
    status: distillRes.status, 
    lobbyId, 
    retries,
    responseBody: body.slice(0, 2000),
  });
  // ... existing retry logic
}
```

This makes it possible to debug *why* the backend rejected the payload without needing to reproduce the failure.

---

### Task 5.5.7 — Extract Distiller Retry Logic for Testability

**Edit file**: `apps/distiller/src/index.ts`

Extract lines 150-190 (the retry/dead-letter logic) into an exported standalone function:

```typescript
export async function applyDistillationBatch(
  redis: Redis,
  lobbyId: string,
  parsedCalls: Array<{ name: string; args: Record<string, unknown> }>,
  newLastId: string | undefined,
  backendUrl: string,
  psk: string
): Promise<void> {
  const MAX_RETRIES = 3;
  const retryKey = `lobby:${lobbyId}:distiller:retries`;

  const distillRes = await fetch(`${backendUrl}/api/v1/internal/distiller/lobby/${lobbyId}/distill`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-distiller-psk': psk
    },
    body: JSON.stringify({ toolCalls: parsedCalls })
  });

  if (distillRes.ok) {
    logger.info(`Successfully applied ${parsedCalls.length} distillation updates`, { lobbyId });
    if (newLastId) await redis.set(`lobby:${lobbyId}:distiller:lastId`, newLastId);
    await redis.del(retryKey);
  } else {
    const body = await distillRes.text();
    const retries = parseInt(await redis.get(retryKey) || '0', 10) + 1;
    await redis.set(retryKey, retries.toString());
    if (retries >= MAX_RETRIES) {
      logger.error('Dead-lettering failed distillation after max retries', { lobbyId, retries, responseBody: body.slice(0, 2000) });
      if (newLastId) await redis.set(`lobby:${lobbyId}:distiller:lastId`, newLastId);
      await redis.del(retryKey);
    } else {
      logger.error('Failed to apply distillation updates, will retry', { status: distillRes.status, lobbyId, retries, responseBody: body.slice(0, 2000) });
    }
  }
}
```

Then in `workerLoop()`, replace the inline logic with a call to this function:

```typescript
if (toolCalls && toolCalls.length > 0) {
  const parsedCalls = parseToolCalls(toolCalls, lobbyId);
  if (parsedCalls.length > 0) {
    await applyDistillationBatch(redis, lobbyId, parsedCalls, newLastId, BACKEND_URL, DISTILLER_PSK);
  } else {
    if (newLastId) await redis.set(lastIdKey, newLastId);
    await redis.del(retryKey);
  }
} else {
  if (newLastId) await redis.set(lastIdKey, newLastId);
  await redis.del(retryKey);
}
```

**Verification**: `tsc --noEmit` passes for `@caroline/distiller`. No behavior change — this is a pure extraction.

---

### Task 5.5.8 — Distiller Retry/Dead-Letter Tests

**New file**: `apps/distiller/src/retry.test.ts`

Test the extracted `applyDistillationBatch` function with mocked `fetch` and `Redis`:

| # | Test | Mock setup | Expected |
|---|------|-----------|----------|
| 1 | Success on first attempt | `fetch` returns `{ ok: true }` | Cursor advances, retry key deleted |
| 2 | Retry on 500, success on 2nd | `fetch` returns 500, then 200 | retry key = `"2"`, cursor advances on success |
| 3 | Retry across 5xx variants | 500, 503, 200 | retry increments each time, succeeds on 3rd |
| 4 | Dead-letter after 3 failures | `fetch` returns 400 × 3 | Cursor advances, retry key deleted, dead-letter log |
| 5 | Dead-letter after network errors | `fetch` throws × 3 | Same as #4 |
| 6 | Retry key increments correctly | Before: `"1"`, another failure | After: `"2"` |
| 7 | Max retries reached at exactly 3 | retries was `"3"` (from prior) | Dead-lettered immediately |
| 8 | Success clears retry key | retry key was `"1"`, fetch returns 200 | retry key deleted |
| 9 | No retry key on first success | retry key absent, fetch returns 200 | No retry key created |
| 10 | Cursor not advanced on retry | `fetch` returns 500 | `lastId` key unchanged |
| 11 | Cursor advanced on dead-letter | `fetch` returns 400 × 3 | `lastId` key set to `newLastId` |

**Mock `fetch`**:
```typescript
vi.stubGlobal('fetch', vi.fn());
```

**Mock `ioredis`**:
```typescript
vi.mock('ioredis', () => ({
  default: vi.fn(() => ({
    get: vi.fn(),
    set: vi.fn().mockResolvedValue('OK'),
    del: vi.fn().mockResolvedValue(1),
    keys: vi.fn().mockResolvedValue([]),
    on: vi.fn(),
    quit: vi.fn().mockResolvedValue(undefined),
  })),
}));
```

**Verification**: `pnpm --filter @caroline/distiller test --run` passes.

---

### Task 5.5.9 — Backend Integration: Realistic LLM-Generated Tool Call Tests

**Edit file**: `apps/backend/src/distiller-pipeline.test.ts`

Add tests that exercise the coercion layer end-to-end through the HTTP endpoint. These tests POST borderline tool calls and verify they succeed (with coercion) or fail (when unfixable):

| # | Test | Input POST body | Expected status | Expected doc state |
|---|------|----------------|-----------------|-------------------|
| 1 | Wrong tool name casing | `name: "CreateShape"` with valid shape | 200 | Shape created in doc |
| 2 | Wrong `_type` casing (text) | `_type: "Text"` | 200 | Shape type = `"text"` |
| 3 | Wrong `_type` casing (geo) | `_type: "Rectangle"` | 200 | Geo type resolved correctly |
| 4 | Number-as-string `x`, `y` | `x: "150"`, `y: "300"` | 200 | `shape.x === 150`, `shape.y === 300` |
| 5 | Number-as-string `w`, `h` (geo) | `w: "200"`, `h: "150"` | 200 | `shape.w === 200`, `shape.h === 150` |
| 6 | Arrow with string coords | `x1: "0"`, `x2: "300"` | 200 | Arrow created correctly |
| 7 | Cased color enum | `color: "Light-Blue"` | 200 | `shape.props.color === "light-blue"` |
| 8 | Cased anchor enum | `anchor: "Top-Left"` | 200 | Anchor defaulted correctly |
| 9 | Cased fill enum | `fill: "Solid"` | 200 | Fill = `"solid"` |
| 10 | String `"null"` → null | `fromId: "null"` | 200 | `fromId === null` |
| 11 | Mixed valid + coercible | 1 valid + 1 cased tool name | 200, count: 2 | Both applied |
| 12 | Structurally unfixable | `create_shape` with no `_type` | 400 | No change to doc |
| 13 | Unknown tool name | `name: "draw_shape"` | 400 | No change to doc |
| 14 | No coercion needed (pure valid) | Already correct input | 200 | No warnings, shape applied |

**Verification**: `pnpm --filter @caroline/backend test --run distiller-pipeline` passes.

---

### Task 5.5.10 — Full Pipeline Integration Test

**Edit file**: `apps/backend/src/distiller-pipeline.test.ts` (add at end of file)

Add a test that exercises the full round-trip through the backend endpoint:

1. **Setup**: Create a lobby doc with one existing shape via `POST /distill`
2. **Mixed batch**: Post batch containing 1 valid update_shape + 1 coercible create_shape (cased name, string coords)
3. **Verify response**: 200, `count: 2`, both applied
4. **Verify snapshot**: Both shapes present with correct values
5. **Negative case**: Post batch with 1 unfixable + 1 valid call → verify 200 with 1 applied (partial success)
6. **Full rejection**: Post batch with 2 unfixable calls → 400 with `failures` array in response

**Verification**: `pnpm --filter @caroline/backend test --run distiller-pipeline` passes.

---

### Task 5.5.11 — Final Verification

Run all test suites and typecheck:

```bash
pnpm --filter @caroline/shared test --run
pnpm --filter @caroline/backend test --run
pnpm --filter @caroline/distiller test --run
pnpm typecheck
pnpm lint
```

Also run full CI suite:
```bash
pnpm test:ci
```

**Expected**: All existing tests continue to pass. New tests add ~50+ test cases across 3 packages.

## 6. Verification & Acceptance Criteria

- [ ] `pnpm --filter @caroline/shared test --run` passes (includes new `coerce.test.ts` + updated `index.test.ts`)
- [ ] `pnpm --filter @caroline/backend test --run` passes (includes extended `distiller-pipeline.test.ts` with coercion + integration tests)
- [ ] `pnpm --filter @caroline/distiller test --run` passes (includes new `retry.test.ts` + refactored `applyDistillationBatch`)
- [ ] `pnpm typecheck` passes for all packages
- [ ] `pnpm lint` passes
- [ ] `pnpm test:ci` passes (all packages, single run)
- [ ] Backend 400 response now includes `failures` array with per-call details
- [ ] Distiller logs response body on failed POST to `/distill`
- [ ] Coercion warnings are logged by the backend route handler
- [ ] LLM-emitted tool calls with case mismatches (e.g., `"Text"`, `"CreateShape"`) now succeed
- [ ] LLM-emitted tool calls with numbers-as-strings (e.g., `x: "100"`) now succeed
- [ ] Structurally broken tool calls (missing required fields) still return 400
- [ ] Completely wrong tool names (e.g., `"draw_shape"`) still return 400
- [ ] Retry counter correctly tracks attempts and dead-letters after `MAX_RETRIES`
- [ ] Cursor in Redis advances on success and on dead-letter, but NOT on retry
- [ ] No production code behavior changed beyond coercion + improved logging

## 7. Risk Mitigation

| Risk | Mitigation |
|------|-----------|
| Coercion is too liberal (e.g., converting `"abc"` to `NaN`) | Only coerce strings matching `^-?\d+(\.\d+)?$`; non-numeric strings pass through unchanged |
| Coercion normalizes tool names that mean different things | Only normalize casing/formatting, NOT semantics. `"draw_shape"` stays `"draw_shape"` and fails validation |
| Existing tests break due to `ValidatedToolCall` type change | The `warnings` field is optional (`warnings?`) — existing tests that check `result.success && result.data` are unaffected |
| `ValidatedToolCall` type change breaks backend route filter | The `.filter()` predicate `result.success` still works for both `{ success, warnings }` and `{ success }` variants |
| Extracting `applyDistillationBatch` changes worker loop behavior | Pure extraction — the function receives the same parameters and performs the same operations in the same order |
| `vi.stubGlobal('fetch')` not available in distiller test env | `vi.stubGlobal` is part of Vitest core; distiller uses `globals: true` and `environment: 'node'` (Node 18+ native `fetch`) |
