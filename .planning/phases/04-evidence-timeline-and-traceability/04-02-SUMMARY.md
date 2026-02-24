---
phase: 04-evidence-timeline-and-traceability
plan: 02
subsystem: polling
tags: [evidence, change-events, polling, fastify, vitest]

# Dependency graph
requires:
  - phase: 04-01
    provides: immutable change event contracts and repository dedupe semantics
provides:
  - Target-level evidence mode (`screenshot` or `full-page-archive`) with API validation and repository persistence
  - Mode-aware evidence artifact metadata generation with SHA-256 digests
  - Worker integration that records change events only when `didChange=true` and candidate payload exists
affects: [timeline-api, alerting, evidence-storage]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Poll-target emits optional change-event candidate payload consumed by worker
    - Evidence artifacts use deterministic key layout and SHA-256 metadata hashes

key-files:
  created:
    - src/evidence/evidenceArtifactService.ts
    - src/polling/__tests__/poll-worker-evidence-events.test.ts
  modified:
    - src/targets/targetRepository.ts
    - src/api/schemas/targets.ts
    - src/api/routes/targets.ts
    - src/polling/pollTarget.ts
    - src/polling/pollWorker.ts
    - src/targets/__tests__/targets-create-list.test.ts
    - src/polling/__tests__/poll-worker-retry.test.ts

key-decisions:
  - "Default target evidence mode to screenshot at repository boundary for backward compatibility."
  - "Generate worker event ids from stable fingerprint/time seed so retries map to deterministic event identity."

patterns-established:
  - "Evidence Mode Surface: target create/list contracts always expose evidenceMode so poll execution is deterministic per target."
  - "Change-Only Event Write: worker records evidence timeline events only on accepted didChange outcomes with a candidate payload."

requirements-completed: [EVID-01, EVID-02, EVID-05]

# Metrics
duration: 4 min
completed: 2026-02-24
---

# Phase 4 Plan 2: Change-only evidence capture summary

**Polling now emits mode-aware evidence metadata (screenshot plus optional archive) and persists immutable change events only for real detected deltas.**

## Performance

- **Duration:** 4 min
- **Started:** 2026-02-24T12:43:26Z
- **Completed:** 2026-02-24T12:48:25Z
- **Tasks:** 3
- **Files modified:** 9

## Accomplishments
- Added target evidence mode persistence and API schema validation with `screenshot` default behavior.
- Implemented `createEvidenceArtifactService` to build screenshot/archive artifact descriptors with SHA-256 hashes and mime metadata.
- Extended poll-target and worker contracts so change events are persisted only when meaningful change is detected.

## Task Commits

Each task was committed atomically:

1. **Task 1: Add target-level evidence mode configuration with schema validation** - `18ca951` (feat)
2. **Task 2: Build evidence artifact strategy for screenshot and full-page archive modes** - `d48d783` (feat)
3. **Task 3: Wire worker success path to record change events only on meaningful change** - `9148e0c` (feat)

**Plan metadata:** pending

## Files Created/Modified
- `src/targets/targetRepository.ts` - Adds `evidenceMode` to target DTO and create input with screenshot defaulting.
- `src/api/schemas/targets.ts` - Validates request/response `evidenceMode` values at route schema boundary.
- `src/api/routes/targets.ts` - Accepts and persists evidence mode on target creation.
- `src/evidence/evidenceArtifactService.ts` - Creates hashed screenshot/archive artifact bundles by evidence mode.
- `src/polling/pollTarget.ts` - Produces optional change-event candidate payloads for changed outcomes.
- `src/polling/pollWorker.ts` - Records change events only when `didChange` and candidate payload are present.
- `src/polling/__tests__/poll-worker-evidence-events.test.ts` - Verifies mode-specific artifact metadata and change-only event writes.
- `src/polling/__tests__/poll-worker-retry.test.ts` - Keeps retry semantics regression coverage valid with evidence metadata requirements.
- `src/targets/__tests__/targets-create-list.test.ts` - Covers evidence mode defaults and API persistence behavior.

## Decisions Made
- Defaulted missing `evidenceMode` to `screenshot` inside repository create flow to preserve existing API clients.
- Required screenshot metadata for all evidence modes and only add HTML archive artifact for `full-page-archive` mode.
- Kept worker retry/terminal-failure handling unchanged while layering event writes strictly behind `didChange` + candidate gating.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
- Existing retry-path tests used minimal capture fixtures without screenshot metadata; updated fixtures to include valid rendered capture shape so new evidence requirements remain enforced.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Evidence-mode capture and change-only persistence contracts are in place for timeline API exposure.
- Ready for `04-03-PLAN.md`.

## Self-Check: PASSED
- FOUND: `.planning/phases/04-evidence-timeline-and-traceability/04-02-SUMMARY.md`
- FOUND: `18ca951`
- FOUND: `d48d783`
- FOUND: `9148e0c`
