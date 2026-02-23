---
phase: 02-reliable-polling-visibility
plan: 02
subsystem: polling
tags: [bullmq, retries, scheduler, polling, vitest]

requires:
  - phase: 01-target-onboarding-and-control
    provides: target lifecycle controls and scheduler sync contract
  - phase: 02-reliable-polling-visibility
    provides: poll-run ledger and status projection primitives from 02-01
provides:
  - BullMQ polling queue bootstrap with centralized attempts/backoff/retention defaults
  - retry-aware poll worker that classifies transient failures and records final failures
  - default target lifecycle wiring that performs real scheduler sync via queue client
affects: [02-03-PLAN, polling runtime, target lifecycle]

tech-stack:
  added: [bullmq, ioredis]
  patterns: [centralized queue defaults, transient-failure classification, default scheduler client injection]

key-files:
  created:
    - src/polling/queue.ts
    - src/polling/pollWorker.ts
    - src/polling/transientFailure.ts
    - src/polling/__tests__/poll-worker-retry.test.ts
  modified:
    - package.json
    - package-lock.json
    - src/targets/targetService.ts
    - src/targets/__tests__/target-enable-disable.test.ts

key-decisions:
  - "Queue retry/backoff and retention policy is defined in one bootstrap module and reused by scheduler clients."
  - "Poll worker only records terminal/exhausted failures, while transient intermediate failures are re-thrown for BullMQ retries."

patterns-established:
  - "Default target lifecycle construction resolves scheduler clients from polling queue bootstrap instead of no-op fallbacks."
  - "Retry behavior is controlled through error classification (`isTransientFailure`) + BullMQ attempts metadata."

requirements-completed: [POLL-02]

duration: 4 min
completed: 2026-02-23
---

# Phase 2 Plan 2: Reliable Queue Retry and Scheduler Wiring Summary

**BullMQ queue bootstrap now enforces shared retry/backoff defaults, poll worker retries transient failures automatically, and default target lifecycle toggles sync real scheduler operations instead of silently no-oping.**

## Performance

- **Duration:** 4 min
- **Started:** 2026-02-23T23:45:31Z
- **Completed:** 2026-02-23T23:50:28Z
- **Tasks:** 3
- **Files modified:** 8

## Accomplishments
- Added queue bootstrap utilities with deterministic queue identity and centralized retry policy defaults.
- Implemented poll worker execution flow with transient failure classification and final failure ledger recording.
- Closed Phase 1 runtime drift gap by wiring default target lifecycle paths to a real polling scheduler client.

## Task Commits

Each task was committed atomically:

1. **Task 1: Add BullMQ polling queue bootstrap with retry/backoff defaults** - `e12e71f` (feat)
2. **Task 2: Implement retry-aware poll worker and failure classification** - `e967932` (feat)
3. **Task 3: Remove default no-op scheduler sync from target lifecycle path** - `8bb7a73` (fix)

**Plan metadata:** pending

## Files Created/Modified
- `src/polling/queue.ts` - Polling queue bootstrap, default job policy, and scheduler client adapter.
- `src/polling/pollWorker.ts` - Worker processing pipeline for poll execution, retry control, and failure recording.
- `src/polling/transientFailure.ts` - Shared transient failure classifier used by worker retry logic.
- `src/polling/__tests__/poll-worker-retry.test.ts` - Queue and worker retry regression coverage.
- `src/targets/targetService.ts` - Default scheduler wiring now resolves real polling scheduler client.
- `src/targets/__tests__/target-enable-disable.test.ts` - Regression coverage for default lifecycle scheduler sync.
- `package.json` - Added BullMQ and ioredis runtime dependencies.
- `package-lock.json` - Locked dependency graph updates for queue runtime packages.

## Decisions Made
- Centralized retry/backoff defaults in `queue.ts` so worker behavior and scheduler wiring consume one policy source.
- Kept explicit `syncTargetScheduler` override in `TargetService` for tests/DI, while making production default always perform scheduler sync.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Polling runtime now has retry-capable execution and scheduler lifecycle wiring required for continuous monitoring.
- Ready for `02-03-PLAN.md` API visibility assumptions to run against concrete retry + scheduler behavior.

---
*Phase: 02-reliable-polling-visibility*
*Completed: 2026-02-23*

## Self-Check: PASSED

- Found summary and key implementation files on disk.
- Found all task commits (`e12e71f`, `e967932`, `8bb7a73`) in git history.
