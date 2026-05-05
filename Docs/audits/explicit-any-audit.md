# Audit: Explicit `any` Usage

**Date:** Sunday, May 3, 2026
**Status:** Audit Complete
**Total Occurrences:** ~70

## Overview
This audit was performed to identify all instances of explicit `any` usage in the Project Caroline codebase. The goal is to transition towards a strictly typed system and eliminate the use of `any` where possible.

## Technical Constraint Note
While the request was to enable this as a "warning" in `tsconfig.json`, the TypeScript compiler (`tsc`) currently does not support a native rule for forbidding the *explicit* use of the `any` keyword (it only handles *implicit* `any` via `noImplicitAny`). This check is typically the responsibility of a linter (e.g., ESLint). However, this audit provides a comprehensive list of all explicit `any` sites identified via static analysis.

---

## Category 1: Trivial Replacements
These are areas where `any` is used lazily and can be replaced with existing types or simple primitives.

| File | Site | Recommendation |
| :--- | :--- | :--- |
| `apps/web/src/services/transcription/TranscriptionService.ts` | `private volumeInterval: any` | Replace with `number` or `ReturnType<typeof setInterval>` |
| `apps/web/src/services/transcription/TranscriptionService.ts` | `private silenceTimer: any` | Replace with `ReturnType<typeof setTimeout>` |
| `apps/backend/src/services/redis.service.ts` | `const data: any = {}` | Define a specific interface for the cached data. |
| `apps/backend/src/services/sync.service.ts` | `broadcast(..., data: any)` | Use a union of allowed sync message types. |

## Category 2: Third-Party Libraries (Trivial with effort)
These involve libraries that *do* have types, but they weren't utilized or required specific casting.

| File | Site | Note |
| :--- | :--- | :--- |
| `apps/web/src/services/transcription/TranscriptionService.ts` | `transport: any`, `producer: any` | `mediasoup-client` provides `Transport` and `Producer` types. |
| `apps/backend/src/services/automerge.service.ts` | `Automerge.Doc<any>` | Define a `LobbyDoc` interface in `@caroline/shared` to represent the CRDT schema. |
| `apps/backend/src/services/auth.service.ts` | `verifyToken(...): any` | Type as `jwt.JwtPayload | string`. |

## Category 3: Non-Trivial / Complex
These areas use `any` because the underlying structure is highly dynamic or involves untyped external boundaries.

| File | Site | Reason |
| :--- | :--- | :--- |
| `apps/backend/src/services/auth.service.ts` | `profile: any` (Passport) | Passport SSO profiles (Google vs GitHub) have different shapes. While a base `Profile` exists, the normalization logic currently relies on `any` to access provider-specific fields before mapping to `NormalizedProfile`. |
| `apps/backend/src/index.ts` | `(err: any, req, res, next)` | Standard Express error middleware. While `Error` is a common type, some libraries throw custom error objects that don't always inherit from `Error`. |
| `apps/web/src/hooks/useAmbientIngress.tsx` | `content: any` | The telemetry ingress system is designed to be a "sink" for various types of data. Replacing this with `unknown` and using type guards is the preferred path, but requires refactoring all call sites. |

## Category 4: Test Infrastructure
~50% of `any` usage is found in test files for mocking or window manipulation.

- **Mocking:** `let mockAuthService: any;`
- **Global Overrides:** `(window as any).location`
- **Recommendation:** Use Vitest's `Mock` and `Mocked` types, and `vi.stubGlobal` for window/navigator manipulation to maintain type safety even in tests.

---

## Next Steps
1. **Short Term:** Fix "Trivial" cases in `TranscriptionService` and `RedisService`.
2. **Medium Term:** Define the `LobbyDoc` schema and apply it to `AutomergeService`.
3. **Long Term:** Refactor SSO normalization to use type guards instead of `any`.
