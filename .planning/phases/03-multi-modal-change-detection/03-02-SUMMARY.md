---
phase: 03-multi-modal-change-detection
plan: 02
subsystem: capture
tags: [playwright, capture, extractor, multimodal, vitest]

requires:
  - phase: 02-reliable-polling-visibility
    provides: retry-capable polling worker seam for capture integration
provides:
  - Playwright rendered-page capture contract with explicit readiness and semantic failure classes
  - modality-aware X page extractor that emits normalized text/image/video records
  - fixture-driven regression suite for selector fallback and volatile media filtering
affects: [03-03-PLAN, pollTarget execution, change detector input quality]

tech-stack:
  added: [playwright]
  patterns: [explicit capture error classification, normalized media identity, fixture-first extraction regression coverage]

key-files:
  created:
    - src/capture/renderedPageCapture.ts
    - src/capture/xPageExtractor.ts
    - src/capture/__tests__/x-page-extractor.test.ts
  modified:
    - package.json
    - package-lock.json

key-decisions:
  - "Capture readiness requires visible main/timeline markers and emits classified capture errors instead of silent no-change outcomes."
  - "Extractor output is sorted by stableId and media identifiers strip volatile query/hash fragments for deterministic diffing."
  - "Extractor falls back to selector-pattern HTML parsing when DOM post arrays are empty but semantic markers are present."

patterns-established:
  - "Rendered capture shape (html + dom + screenshot metadata) is the handoff contract into extraction."
  - "Extraction tests assert modality-specific behavior with fixture payloads to catch selector drift."

requirements-completed: [CAPT-01]

duration: 4 min
completed: 2026-02-24
---

# Phase 3 Plan 2: Rendered Capture and Extraction Contracts Summary

**Playwright-backed rendered capture now validates X timeline readiness and feeds a deterministic extractor that emits normalized text/image/video records with regression coverage for selector fallback and volatile-node filtering.**

## Performance

- **Duration:** 4 min
- **Started:** 2026-02-24T12:09:06Z
- **Completed:** 2026-02-24T12:13:11Z
- **Tasks:** 3
- **Files modified:** 5

## Accomplishments
- Added runtime Playwright dependency and a rendered capture module with explicit failure classification.
- Implemented `extractXPageSnapshot` to normalize text/media records for downstream multi-modal detection.
- Added fixture-driven regression tests for readiness semantics, modality extraction, selector fallback, and volatile-noise filtering.

## Task Commits

Each task was committed atomically:

1. **Task 1: Add Playwright capture dependency and render-readiness contract** - `8a3070f` (feat)
2. **Task 2: Implement X rendered-content extractor with modality-aware fields** - `40c4687` (feat)
3. **Task 3: Add fixture-driven extraction regressions for selector stability** - `e0293ae` (test)

**Plan metadata:** pending

## Files Created/Modified
- `src/capture/renderedPageCapture.ts` - Playwright capture adapter with readiness/semantic validation and classified errors.
- `src/capture/xPageExtractor.ts` - Deterministic extractor with media-kind tagging and fallback selector strategy.
- `src/capture/__tests__/x-page-extractor.test.ts` - Fixture-backed regression matrix for guard, ordering, modality, fallback, and noise filtering.
- `package.json` - Added Playwright runtime dependency.
- `package-lock.json` - Locked Playwright dependency graph.

## Decisions Made
- Use explicit `RenderedCaptureError` codes so invalid rendered states are surfaced as capture failures, not no-change results.
- Normalize media identifiers by hostname/path to suppress volatile query-string drift in detector inputs.
- Keep extractor fallback parsing inside one selector-strategy module to reduce brittleness when DOM candidate arrays are empty.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed fallback extraction blocked by over-strict semantic guard**
- **Found during:** Task 3 (Add fixture-driven extraction regressions for selector stability)
- **Issue:** `extractXPageSnapshot` could not execute fallback selector parsing when `dom.posts` was empty because readiness guard incorrectly required pre-populated post candidates.
- **Fix:** Relaxed semantic validation to require semantic markers while allowing extractor fallback to derive post records from HTML patterns.
- **Files modified:** src/capture/renderedPageCapture.ts
- **Verification:** `npm run test -- src/capture/__tests__/x-page-extractor.test.ts`
- **Committed in:** `e0293ae` (part of task commit)

---

**Total deviations:** 1 auto-fixed (1 bug)
**Impact on plan:** Auto-fix was required to satisfy selector fallback contract and keep CAPT-01 readiness semantics reliable.

## Issues Encountered
None.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Rendered capture and modality-aware extraction contracts are ready for integration into poll execution in `03-03-PLAN.md`.
- Regression suite now guards selector drift and readiness semantics needed for downstream detector stability.

---
*Phase: 03-multi-modal-change-detection*
*Completed: 2026-02-24*

## Self-Check: PASSED

- Found summary and key implementation files on disk.
- Found all task commits (`8a3070f`, `40c4687`, `e0293ae`) in git history.
