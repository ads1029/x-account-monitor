---
phase: 01-target-onboarding-and-control
plan: 02
subsystem: api
tags: [target-lifecycle, scheduler-sync, fastify, vitest]
requires:
  - phase: 01-target-onboarding-and-control
    provides: target onboarding baseline APIs and repository invariants from 01-01
provides:
  - non-destructive target enable/disable lifecycle transitions with typed not-found behavior
  - scheduler synchronization keyed by stable target scheduler IDs
  - PATCH /targets/:id/enabled endpoint for pause/resume control
  - regression test coverage for identity preservation, scheduler sync, and toggle API errors
affects: [phase-02-polling-visibility, scheduler-control, target-management]
tech-stack:
  added: []
  patterns: [soft-disable lifecycle, deterministic scheduler key per target, service-mediated state transitions]
key-files:
  created:
    - src/targets/targetService.ts
    - src/scheduler/targetSchedulerSync.ts
    - src/targets/__tests__/target-enable-disable.test.ts
  modified:
    - src/targets/targetRepository.ts
    - src/api/routes/targets.ts
key-decisions:
  - "Keep target disable as state mutation only (never delete) so identity and polling config remain stable across re-enable."
  - "Centralize scheduler reconciliation in service lifecycle transitions to prevent control-state drift."
patterns-established:
  - "Pattern 1: TargetService handles lifecycle mutation and error mapping before route responses."
  - "Pattern 2: Scheduler reconciliation uses `target:{id}` as a single recurring scheduler identity."
requirements-completed: [TARG-02]
duration: 2 min
completed: 2026-02-23
---

# Phase 1 Plan 2: Target Lifecycle Control Summary

**Delivered reversible target pause/resume controls via a dedicated lifecycle service, scheduler state synchronization, and a public toggle API with regression coverage.**

## Performance

- **Duration:** 2 min
- **Started:** 2026-02-23T22:33:35Z
- **Completed:** 2026-02-23T22:36:25Z
- **Tasks:** 3
- **Files modified:** 5

## Accomplishments
- Added repository and service-level lifecycle transitions that toggle `isEnabled` and maintain `disabledAt` without deleting targets.
- Implemented scheduler sync helper that removes or upserts scheduler definitions using deterministic `target:{id}` keys.
- Exposed `PATCH /targets/:id/enabled` and added regression tests for disable/re-enable, not-found behavior, scheduler sync, and stable target identity.

## Task Commits

Each task was committed atomically:

1. **Task 1: Implement non-destructive enable/disable lifecycle** - `2daf4ed` (feat)
2. **Task 2: Sync BullMQ scheduler with target enabled state** - `e9c31f1` (feat)
3. **Task 3: Expose toggle endpoint and add lifecycle regression tests** - `d5d3e00` (feat)

## Files Created/Modified
- `src/targets/targetRepository.ts` - Adds enable-state update path with timestamp semantics and not-found signaling.
- `src/targets/targetService.ts` - Implements `setTargetEnabled` lifecycle orchestration with typed errors and scheduler hook.
- `src/scheduler/targetSchedulerSync.ts` - Provides deterministic scheduler upsert/remove logic keyed by target ID.
- `src/api/routes/targets.ts` - Adds `PATCH /targets/:id/enabled` route delegating to `TargetService`.
- `src/targets/__tests__/target-enable-disable.test.ts` - Covers identity preservation, scheduler sync behavior, and API-level toggle regressions.

## Decisions Made
- Route-level toggle control delegates to `TargetService` to keep lifecycle behavior and scheduler synchronization in one place.
- Scheduler synchronization runs immediately during enable/disable transitions, rather than deferred reconciliation, to avoid drift.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Phase 1 is now complete for onboarding + lifecycle control requirements and is ready for Phase 2 polling visibility work.
- Target state transitions now expose stable API and scheduler boundaries for upcoming worker execution/status tracking.

## Self-Check: PASSED

---
*Phase: 01-target-onboarding-and-control*
*Completed: 2026-02-23*
