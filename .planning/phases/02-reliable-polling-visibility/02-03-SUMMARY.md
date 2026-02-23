---
phase: 02-reliable-polling-visibility
plan: 03
subsystem: api
tags: [fastify, polling, status, visibility, vitest]

requires:
  - phase: 02-reliable-polling-visibility
    provides: poll-run ledger and status projection primitives from 02-01
provides:
  - per-target polling status endpoint with lastCheckTime, lastChangeTime, and lastError
  - explicit failed-check history endpoint with run-level failure records
  - integration coverage for visibility route status semantics and 404 behavior
affects: [phase-02-completion, polling visibility API clients, phase-03 readiness]

tech-stack:
  added: []
  patterns: [strict route response schemas, repository-backed status projection, explicit 404 target existence checks]

key-files:
  created: []
  modified:
    - src/api/schemas/targets.ts
    - src/api/routes/targets.ts
    - src/polling/__tests__/targets-polling-visibility-routes.test.ts

key-decisions:
  - "Status route delegates to PollStatusService to keep projection logic centralized."
  - "Failed-check route validates target existence first and returns 404 for unknown target IDs."

patterns-established:
  - "Expose monitoring visibility as dedicated read endpoints instead of overloading lifecycle routes."
  - "Keep failed-run history explicit as a list of records with run metadata and structured errors."

requirements-completed: [POLL-03, TARG-03]

duration: 2 min
completed: 2026-02-23
---

# Phase 2 Plan 3: Polling Visibility API Summary

**Fastify visibility endpoints now expose per-target monitoring status and explicit failed-check history with strict schema contracts and route-level regression coverage.**

## Performance

- **Duration:** 2 min
- **Started:** 2026-02-23T23:46:25Z
- **Completed:** 2026-02-23T23:49:12Z
- **Tasks:** 3
- **Files modified:** 3

## Accomplishments
- Added strict response schemas for `GET /targets/:id/status` and `GET /targets/:id/failed-checks`, including `lastError` and failed record fields.
- Implemented status and failed-check routes with shared target-id parsing, service/repository delegation, and explicit `TARGET_NOT_FOUND` responses.
- Added integration tests that lock in no-run status behavior, mixed success/failure status projection, failed-check ordering, and unknown-target 404 handling.

## Task Commits

Each task was committed atomically:

1. **Task 1: Add status and failed-check API schemas** - `17096d5` (feat)
2. **Task 2: Implement status and failed-check routes on target API** - `5ce9ea9` (feat)
3. **Task 3: Add integration tests for polling visibility routes** - `8a5bb89` (test)

**Plan metadata:** pending

## Files Created/Modified
- `src/api/schemas/targets.ts` - Defines strict response contracts for status and failed-check visibility APIs.
- `src/api/routes/targets.ts` - Adds `/targets/:id/status` and `/targets/:id/failed-checks` handlers with consistent target-id validation and 404 behavior.
- `src/polling/__tests__/targets-polling-visibility-routes.test.ts` - Covers schema strictness and route-level polling visibility regressions.

## Decisions Made
- Reused `PollStatusService` from routes instead of duplicating status projection logic in API handlers.
- Required existence checks on failed-check route before returning history so unknown target IDs never return silent empty lists.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Added visibility route test scaffold in Task 1/2 to satisfy staged verification commands**
- **Found during:** Task 1 (schema work)
- **Issue:** Plan verification for Task 1 and Task 2 targeted `src/polling/__tests__/targets-polling-visibility-routes.test.ts`, which did not exist yet and would block required per-task verification.
- **Fix:** Created and then expanded the test file incrementally so each task's required verification command could execute before moving on.
- **Files modified:** `src/polling/__tests__/targets-polling-visibility-routes.test.ts`
- **Verification:** Task-specific filtered test runs passed for schema and route checks.
- **Committed in:** `17096d5`, `5ce9ea9` (part of task commits)

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** No scope creep; deviation only unblocked required verification sequencing.

## Issues Encountered
None.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Polling visibility API coverage for `POLL-03` and `TARG-03` is now in place.
- Phase 2 is ready for summary-level closure once 02-02 execution metadata is finalized.

---
*Phase: 02-reliable-polling-visibility*
*Completed: 2026-02-23*

## Self-Check: PASSED

- Found summary file and all task commits (`17096d5`, `5ce9ea9`, `8a5bb89`) in git history.
