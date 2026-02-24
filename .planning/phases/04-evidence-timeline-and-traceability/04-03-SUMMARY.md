---
phase: 04-evidence-timeline-and-traceability
plan: 03
subsystem: api
tags: [events, timeline, traceability, fastify, vitest]
requires:
  - phase: 04-01
    provides: immutable change-event repository list/detail queries with deterministic ordering
provides:
  - strict response schemas for event timeline and event detail payloads
  - Fastify routes for chronological event browsing and per-event detail lookup
  - regression tests for ordering, filtering, not-found behavior, and metadata fidelity
affects: [phase-4-ui-consumers, phase-5-alerts]
tech-stack:
  added: []
  patterns: [schema-bound API contracts, repository-backed timeline reads, strict route regression coverage]
key-files:
  created: [src/api/schemas/events.ts, src/api/routes/events.ts]
  modified: [src/evidence/__tests__/events-routes.test.ts]
key-decisions:
  - "Timeline/detail routes return repository DTOs directly to preserve persisted diff and evidence metadata without lossy reshaping."
  - "Timeline query supports optional targetId filtering while preserving deterministic newest-first and id tie-break ordering semantics."
patterns-established:
  - "Event API responses require source, fingerprint diff, and artifact descriptor fields with additionalProperties: false."
  - "Route-level tests seed repository fixtures and assert full event payload equality for traceability-critical contracts."
requirements-completed: [EVID-03, EVID-04, EVID-05]
duration: 2 min
completed: 2026-02-24
---

# Phase 4 Plan 3: Event Timeline APIs Summary

**Chronological `/events` and `/events/:id` APIs now expose immutable change-event diff, source, and evidence metadata through strict schema contracts.**

## Performance

- **Duration:** 2 min
- **Started:** 2026-02-24T12:43:00Z
- **Completed:** 2026-02-24T12:44:51Z
- **Tasks:** 3
- **Files modified:** 3

## Accomplishments
- Added `listEventsTimelineSchema` and `getEventDetailSchema` with strict nested diff/evidence payload constraints.
- Implemented `registerEventRoutes` with repository-backed `GET /events` timeline listing and `GET /events/:id` detail lookup.
- Expanded route-level regression coverage for newest-first ordering, equal-timestamp tie-break, target filter correctness, 404 behavior, and exact detail metadata payloads.

## Task Commits

Each task was committed atomically:

1. **Task 1: Define strict timeline and event-detail API schemas** - `06aaf32` (feat)
2. **Task 2: Implement timeline and detail routes over change-event repository** - `3af5c07` (feat)
3. **Task 3: Add route regressions for ordering, filtering, and metadata fidelity** - `d775643` (test)

**Plan metadata:** pending

## Files Created/Modified
- `src/api/schemas/events.ts` - strict Fastify schemas for timeline and event detail responses.
- `src/api/routes/events.ts` - repository-backed timeline/detail routes and not-found handling.
- `src/evidence/__tests__/events-routes.test.ts` - schema and route regression tests for ordering/filtering/trace metadata.

## Decisions Made
- Returned persisted event DTOs from route handlers instead of reconstructing derived view models, so evidence/diff trace fields remain lossless and stable.
- Kept timeline query filtering optional (`targetId`) at the API layer while preserving repository deterministic ordering behavior.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Corrected tie-break regression fixture colliding with repository dedup key**
- **Found during:** Task 3 (Add route regressions for ordering, filtering, and metadata fidelity)
- **Issue:** Equal-timestamp ordering test seeded two events with identical dedup candidate keys (`targetId + afterFingerprint + minute bucket`), so one record was intentionally suppressed and ordering assertion failed.
- **Fix:** Updated the tie-break fixture to use distinct `afterFingerprint` values while keeping identical timestamps, so ordering behavior is tested without dedup interference.
- **Files modified:** `src/evidence/__tests__/events-routes.test.ts`
- **Verification:** `npm run test -- src/evidence/__tests__/events-routes.test.ts`
- **Committed in:** `d775643` (part of task commit)

---

**Total deviations:** 1 auto-fixed (1 bug)
**Impact on plan:** Fix was test-fixture scope only; no production behavior or plan scope changed.

## Issues Encountered
- Initial tie-break test failed because fixture collided with repository dedup semantics; resolved by adjusting fixture fingerprints.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Timeline/detail API contracts are now ready for consumers needing evidence trace views and alert-trigger read paths.
- No blockers found for completing remaining Phase 4 documentation/state synchronization.

---
*Phase: 04-evidence-timeline-and-traceability*
*Completed: 2026-02-24*

## Self-Check: PASSED

- Verified summary file exists on disk.
- Verified task commit hashes are present in git history (`06aaf32`, `3af5c07`, `d775643`).
