---
phase: 06-phase
plan: 02
subsystem: evidence
tags: [playwright, evidence, filesystem, polling, vitest]

requires:
  - phase: 06-phase
    plan: 01
    provides: local evidence contracts/store and latest-by-target repository lookup
provides:
  - full-page rendered capture payloads include writable screenshot bytes
  - evidence artifact service persists screenshot+html bundles with partial-failure metadata
  - poll-target candidates include persisted evidence metadata while preserving didChange gating
affects: [06-03, events-api, poll-worker]

tech-stack:
  added: []
  patterns: [async evidence persistence before candidate return, default screenshot+html artifact set, explicit captureFailures propagation]

key-files:
  created: [src/evidence/__tests__/evidence-artifact-service.test.ts]
  modified: [src/capture/renderedPageCapture.ts, src/evidence/evidenceArtifactService.ts, src/polling/pollTarget.ts, src/polling/__tests__/poll-worker-evidence-events.test.ts, src/polling/__tests__/poll-worker-retry.test.ts]

key-decisions:
  - "Evidence artifact writes run in poll-target capture flow so candidates carry persisted local bundle paths."
  - "Default local evidence now keeps both screenshot and HTML regardless of evidence mode, while mode value remains for compatibility."

patterns-established:
  - "Rendered capture exposes screenshot bytes (`Uint8Array`) and always captures full page by default."
  - "Artifact persistence tolerates missing screenshot capture and records explicit failure codes without dropping HTML evidence."

requirements-completed: []

duration: 4 min
completed: 2026-02-25
---

# Phase 6 Plan 2: Capture-to-Event Local Persistence Summary

**Wired full-page screenshot bytes, local screenshot+HTML persistence, and poll-target event metadata so changed polls produce durable local evidence bundles with explicit partial-failure notes.**

## Performance

- **Duration:** 4 min
- **Started:** 2026-02-25T07:50:00Z
- **Completed:** 2026-02-25T07:54:54Z
- **Tasks:** 3
- **Files modified:** 6

## Accomplishments

- Updated rendered capture to use `page.screenshot({ fullPage: true })` and emit writable screenshot bytes (`Uint8Array`) instead of metadata-only size.
- Refactored evidence artifact service to persist local bundles through `LocalEvidenceStore`, always writing screenshot+HTML defaults and retaining structured `captureFailures` for partial capture issues.
- Updated poll-target candidate assembly to await persisted evidence metadata (bundle paths/artifacts/failures), propagate change tags, and keep worker-facing `{ didChange, changeEventCandidate? }` semantics intact.

## Task Commits

Each task was committed atomically:

1. **Task 1: Update rendered capture payload for full-page screenshots and writable bytes** - `c08ed46` (feat)
2. **Task 2: Refactor evidence artifact service to persist local bundles with partial-failure tolerance** - `f1533a6` (feat)
3. **Task 3: Wire poll-target change-event candidate generation to persisted local evidence metadata** - `a16f82b` (feat)
4. **Verification follow-up: align cross-target pointer assertion** - `9612a7f` (fix)

## Files Created/Modified

- `src/capture/renderedPageCapture.ts` - switched screenshot capture to full-page and emitted screenshot byte payload.
- `src/evidence/evidenceArtifactService.ts` - added async local-write orchestration and partial-failure reporting.
- `src/evidence/__tests__/evidence-artifact-service.test.ts` - added persistence regressions for success and partial screenshot-missing flow.
- `src/polling/pollTarget.ts` - awaited persisted evidence metadata and threaded optional previous-event lookup into candidate context.
- `src/polling/__tests__/poll-worker-evidence-events.test.ts` - updated integration assertions for persisted local metadata and default artifact set.
- `src/polling/__tests__/poll-worker-retry.test.ts` - aligned rendered capture fixture with screenshot byte payload shape.

## Decisions Made

- Kept poll worker contract unchanged while moving evidence persistence to async poll-target candidate creation.
- Preserved evidence mode labeling while standardizing local persisted artifacts to screenshot + HTML by default.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Patched poll-target candidate fields to satisfy evolved change-event contract during Task 1 verification**
- **Found during:** Task 1 (`includes screenshot and archive metadata by mode` verification)
- **Issue:** New event schema fields (`changeTags`, `previousEventId`, `previousEventPath`) were missing from poll-target candidates, causing repository cloning to fail and zero events to persist in the test.
- **Fix:** Added required change tags and null-initialized previous pointers in poll-target candidate assembly, then completed full async/persisted metadata wiring in Task 3.
- **Files modified:** `src/polling/pollTarget.ts`
- **Verification:** `npm run test -- src/polling/__tests__/poll-worker-evidence-events.test.ts -t "includes screenshot and archive metadata by mode"`
- **Committed in:** `c08ed46` (task commit), refined in `a16f82b`

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** Blocking fix was required to keep verification passing after contract evolution; no scope creep beyond planned poll-target integration.

## Issues Encountered

- Plan-level verification initially failed due an incorrect cross-target previous-pointer expectation in a regression test; corrected with a focused follow-up test fix.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Persisted local evidence metadata is now flowing through poll-target candidates and repository writes, ready for Phase 06-03 API contract surfacing.
- No blockers identified for executing `06-03-PLAN.md`.

## Self-Check: PASSED

- Verified summary file exists: `.planning/phases/06-phase/06-02-SUMMARY.md`.
- Verified all task/fix commits exist in git history: `c08ed46`, `f1533a6`, `a16f82b`, `9612a7f`.

---
*Phase: 06-phase*
*Completed: 2026-02-25*
