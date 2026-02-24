# STATE

## Project Reference

- **Project**: X Account Update Monitor
- **Core Value**: Detect X account page changes within 3-5 minute granularity and preserve traceable evidence only when real changes occur.
- **Current Focus**: Executing Phase 4 evidence timeline plans after establishing immutable event repository foundations.

## Current Position

- **Current Phase**: 4 - Evidence Timeline and Traceability
- **Current Plan**: 04-02 complete (phase 4 plans complete; next: 05-01-PLAN.md)
- **Overall Status**: Phase 4 complete with evidence mode capture, change-only event persistence, and timeline/detail API contracts validated
- **Progress**: 4/5 phases complete (80%)
- **Progress Bar**: [####-] 80% (phase plans: 11/11 complete across Phases 1-4)

## Performance Metrics

- **v1 requirements total**: 18
- **Requirements mapped to phases**: 18/18
- **Roadmap phases**: 5
- **Coverage health**: Complete (no orphans, no duplicates)
- **Latest execution**: Phase 04 Plan 02 in 4 min (3 tasks, 9 files)

## Accumulated Context

### Decisions

- Phase structure follows requirement delivery boundaries: target control -> reliable polling -> detection -> evidence timeline -> alerts.
- Alerts are intentionally separated into a final phase because they depend on trustworthy change events.
- Evidence and timeline requirements are grouped to deliver end-to-end traceability in one milestone.
- [Phase 01]: Use repository-level invariant enforcement plus route-level validation to keep onboarding correctness testable without external DB setup.
- [Phase 01]: Normalize target handles to lowercase once at API ingress and enforce uniqueness on normalized keys to block case-only duplicates.
- [Phase 01]: Keep target disable as state mutation only (never delete) so identity and polling config remain stable across re-enable.
- [Phase 01]: Centralize scheduler reconciliation in service lifecycle transitions to prevent control-state drift.
- [Phase 02]: Status fields derive from recorded poll runs, not mutable status flags.
- [Phase 02]: Each failed poll remains queryable with structured code/message/timestamp metadata.
- [Phase 02]: Status route delegates to PollStatusService to keep projection logic centralized.
- [Phase 02]: Failed-check route validates target existence first and returns 404 for unknown target IDs.
- [Phase 02-reliable-polling-visibility]: Queue retry/backoff and retention policy is defined in one bootstrap module and reused by scheduler clients.
- [Phase 02-reliable-polling-visibility]: Poll worker only records terminal/exhausted failures, while transient intermediate failures are re-thrown for BullMQ retries.
- [Phase 03]: Canonicalization strips URL query/hash noise and normalizes handle/text before fingerprinting.
- [Phase 03]: Baseline initializes on first successful capture, updates on meaningful accepted deltas, and remains unchanged for invalid/no-delta runs.
- [Phase 03]: Detector emits per-modality reasons so text/image/video regressions are explicit and testable.
- [Phase 03]: Rendered capture readiness now requires visible main/timeline plus semantic markers and returns explicit capture-error codes on invalid states.
- [Phase 03]: Extractor output is deterministic by stableId ordering and media identity normalization that strips query/hash volatility.
- [Phase 03]: Selector-pattern HTML fallback is allowed when DOM post arrays are empty but semantic markers are valid.
- [Phase 03]: Poll-target orchestration owns capture -> extract -> detect sequencing and keeps worker contract stable via `{ didChange }`.
- [Phase 03]: Baseline lifecycle remains detector-managed, so initial successful polls bootstrap with no change and unchanged reruns stay suppressed.
- [Phase 03]: Capture/detection integration failures must surface as worker failures and never be converted into successful no-change outcomes.
- [Phase 04]: Repository dedup key uses targetId+afterFingerprint+detectedAt minute bucket to suppress retry duplicates deterministically.
- [Phase 04]: Change-event repository returns cloned DTOs on record/list/detail paths to keep persisted payload immutable for downstream APIs.
- [Phase 04]: Timeline/detail routes return repository DTOs directly to preserve diff/evidence metadata without lossy reshaping.
- [Phase 04]: Timeline API supports optional targetId filtering while retaining deterministic newest-first + id tie-break ordering.
- [Phase 04]: Default target evidence mode to screenshot at repository boundary for backward compatibility.
- [Phase 04]: Worker records change events only when didChange=true and a changeEventCandidate exists to preserve retry semantics.

### Roadmap Evolution

- Phase 6 added: 增加一个 Phase 来把记录下来的图片变化或其他页面变化，储存为网页、截图或其他保存方式，并记录在本地

### TODOs

- Begin Phase 5 Plan 01 for idempotent alert dispatch and delivery ledger foundations.

### Blockers

- None currently.

## Session Continuity

- **Last session**: 2026-02-24T12:48:25Z (plan execution)
- **Stopped at**: Completed 04-02-PLAN.md
- **Resume file**: None
