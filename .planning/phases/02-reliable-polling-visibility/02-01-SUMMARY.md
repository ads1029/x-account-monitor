---
phase: 02-reliable-polling-visibility
plan: 01
subsystem: polling
tags: [polling, status, ledger, vitest]

requires:
  - phase: 01-target-onboarding-and-control
    provides: target lifecycle repository and enable-state controls
provides:
  - poll-run ledger abstraction with explicit failed-run queries
  - deterministic target status projection from recorded poll attempts
  - regression tests for failed-check visibility and status field semantics
affects: [02-02-PLAN, 02-03-PLAN, polling worker, status API]

tech-stack:
  added: []
  patterns: [in-memory run ledger, status-from-ledger projection, failure metadata retention]

key-files:
  created:
    - src/polling/pollRunRepository.ts
    - src/polling/pollStatusService.ts
    - src/polling/__tests__/poll-status-service.test.ts
  modified:
    - src/targets/targetRepository.ts

key-decisions:
  - "Status fields derive from recorded poll runs, not mutable status flags."
  - "Each failed poll remains queryable with structured code/message/timestamp metadata."

patterns-established:
  - "Ledger-first polling visibility: persist each attempt then project status."
  - "lastChangeTime carries forward from latest successful changed run."

requirements-completed: [POLL-03, TARG-03]

duration: 2 min
completed: 2026-02-23
---

# Phase 2 Plan 1: Poll-run Ledger and Status Projection Summary

**In-memory poll-run ledger now stores explicit failed attempts and powers deterministic per-target status fields (`lastCheckTime`, `lastChangeTime`, `lastError`).**

## Performance

- **Duration:** 2 min
- **Started:** 2026-02-23T23:40:50Z
- **Completed:** 2026-02-23T23:42:57Z
- **Tasks:** 3
- **Files modified:** 4

## Accomplishments
- Added `PollRunRepository` with success/failure recording and latest/failed query methods.
- Added `PollStatusService` to project status fields directly from run ledger outcomes.
- Added regression coverage for failed-check persistence, ordering, never-checked targets, no-change checks, and repeated terminal failures.

## Task Commits

Each task was committed atomically:

1. **Task 1: Create poll-run ledger primitives and target lookup hooks** - `9e68392` (feat)
2. **Task 2: Implement status projection service from poll-run ledger** - `6cb9283` (feat)
3. **Task 3: Add regression tests for failed-check records and status fields** - `2ae9690` (test)

**Plan metadata:** pending

## Files Created/Modified
- `src/polling/pollRunRepository.ts` - Poll attempt ledger with explicit failed-run storage and queries.
- `src/polling/pollStatusService.ts` - Target status projection from latest run and retained change/error data.
- `src/polling/__tests__/poll-status-service.test.ts` - Regression suite for ledger and status semantics.
- `src/targets/targetRepository.ts` - Added `getTargetById` and `listEnabledTargets` read helpers.

## Decisions Made
- Used ledger-projected status (`getLatestRunForTarget`) as the authoritative source for status fields.
- Retained failure metadata as structured values (`code`, `message`, `at`) on each failed record for inspectable POLL-03 history.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Reliable status and failed-check primitives are in place for queue worker integration and API exposure.
- Ready for `02-02-PLAN.md` to wire retrying poll execution.

---
*Phase: 02-reliable-polling-visibility*
*Completed: 2026-02-23*

## Self-Check: PASSED

- Found summary and all key implementation files on disk.
- Found all task commits (`9e68392`, `6cb9283`, `2ae9690`) in git history.
