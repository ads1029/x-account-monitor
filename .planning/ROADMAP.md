# Roadmap: X Account Update Monitor

**Created:** 2026-02-24
**Depth:** standard
**Total v1 requirements:** 18

## Phases

- [x] **Phase 1: Target Onboarding and Control** - Users can register X targets and control whether each target is actively monitored.
- [x] **Phase 2: Reliable Polling Visibility** - Users can run continuous 3-5 minute monitoring and see successful/failed check status.
- [x] **Phase 3: Multi-Modal Change Detection** - Users can detect meaningful text, image, and video changes from rendered X pages.
- [x] **Phase 4: Evidence Timeline and Traceability** - Users can review chronological change events with before/after context and evidence artifacts. (completed 2026-02-24)
- [x] **Phase 5: Change Alerts** - Users can receive notifications only when real change events are recorded. (completed 2026-02-25)
- [x] **Phase 6: Local Evidence Artifact Retention** - Users can persist change-event artifacts (screenshot/HTML/metadata) locally with append-only traceability. (completed 2026-02-25)

## Phase Details

### Phase 1: Target Onboarding and Control
**Goal**: Users can set up monitor targets and control active monitoring scope without losing target definitions.
**Depends on**: Nothing (first phase)
**Requirements**: TARG-01, TARG-02, POLL-01
**Success Criteria** (what must be TRUE):
  1. User can add an X account handle and see it appear as a monitored target.
  2. User can set a per-target polling interval constrained to the 3-5 minute range.
  3. User can disable or re-enable a target while preserving its identity and monitor configuration.
**Plans**: 2 plans

Plans:
- [x] 01-01-PLAN.md - Establish target onboarding data model and validated create/list API.
- [x] 01-02-PLAN.md - Add non-destructive enable/disable lifecycle with scheduler synchronization.

### Phase 2: Reliable Polling Visibility
**Goal**: Users can trust that monitoring runs continuously and can inspect failed checks instead of silent gaps.
**Depends on**: Phase 1
**Requirements**: POLL-02, POLL-03, TARG-03
**Success Criteria** (what must be TRUE):
  1. User can keep monitoring running continuously for enabled targets with automatic retry behavior on transient failures.
  2. User can view monitoring status per target including last check time, last change time, and last error.
  3. User can open explicit failed-check records whenever a poll attempt does not complete successfully.
**Plans**: 3 plans

Plans:
- [x] 02-01-PLAN.md - Build poll-run ledger and status projection primitives for failed-check visibility.
- [x] 02-02-PLAN.md - Implement BullMQ retrying poll worker and close default scheduler no-op wiring.
- [x] 02-03-PLAN.md - Expose per-target status and failed-check APIs with integration coverage.

### Phase 3: Multi-Modal Change Detection
**Goal**: Users can detect meaningful account-page changes from rendered X content instead of static-source noise.
**Depends on**: Phase 2
**Requirements**: CAPT-01, CAPT-02, CAPT-03, CAPT-04, CAPT-05
**Success Criteria** (what must be TRUE):
  1. User can monitor targets whose relevant content requires browser rendering before extraction.
  2. User can detect text updates on the target account page.
  3. User can detect image-related updates and video-related updates on the target account page.
  4. User sees no new change event when no meaningful content change is detected.
**Plans**: 3 plans

Plans:
- [x] 03-01-PLAN.md - Build canonical multi-modal snapshot and meaningful-change detector core.
- [x] 03-02-PLAN.md - Add Playwright rendered capture layer and modality-aware extraction contracts.
- [x] 03-03-PLAN.md - Integrate capture+detector into pollTarget execution with worker-compatible tests.

### Phase 4: Evidence Timeline and Traceability
**Goal**: Users can inspect each detected change as a verifiable event with timeline context and evidence options.
**Depends on**: Phase 3
**Requirements**: EVID-01, EVID-02, EVID-03, EVID-04, EVID-05
**Success Criteria** (what must be TRUE):
  1. User gets a screenshot artifact automatically whenever a change event is recorded.
  2. User can choose full-page snapshot/archive mode as the evidence format for change events.
  3. User can view before/after diff information for each detected change event.
  4. User can browse a chronological timeline and open any event with timestamp and source metadata.
**Plans**: 3 plans

Plans:
- [x] 04-01-PLAN.md - Define immutable change-event contracts and deterministic timeline repository foundations.
- [x] 04-02-PLAN.md - Add target evidence-mode config and worker-integrated change-only evidence event writes.
- [x] 04-03-PLAN.md - Expose chronological event timeline and event-detail APIs with strict traceability payloads.

### Phase 5: Change Alerts
**Goal**: Users are notified quickly for real changes without receiving noise for unchanged polls.
**Depends on**: Phase 4
**Requirements**: ALRT-01, ALRT-02
**Success Criteria** (what must be TRUE):
  1. User receives an email or webhook alert when a new change event is recorded.
  2. User receives no alert for poll outcomes that conclude with no detected change.
**Plans**: 2 plans

Plans:
- [x] 05-01-PLAN.md - Build idempotent webhook alert dispatch primitives and delivery ledger.
- [x] 05-02-PLAN.md - Wire change-event-gated dispatch into worker flow and expose alert APIs.

## Progress Table

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Target Onboarding and Control | 2/2 | Complete | 2026-02-24 |
| 2. Reliable Polling Visibility | 3/3 | Complete | 2026-02-24 |
| 3. Multi-Modal Change Detection | 3/3 | Complete | 2026-02-24 |
| 4. Evidence Timeline and Traceability | 3/3 | Complete   | 2026-02-24 |
| 5. Change Alerts | 2/2 | Complete | 2026-02-25 |
| 6. Local Evidence Artifact Retention | 3/3 | Complete    | 2026-02-25 |

## Coverage Check

- Mapped requirements: 18/18
- Orphaned requirements: 0
- Duplicate mappings: 0

### Phase 6: 增加一个 Phase 来把记录下来的图片变化或其他页面变化，储存为网页、截图或其他保存方式，并记录在本地

**Goal:** Users can persist each detected change as a local evidence bundle (screenshot + HTML + event metadata) with append-only history and inspectable trace links.
**Depends on:** Phase 5
**Requirements:** (none explicitly mapped in ROADMAP; phase delivered by goal-driven must-haves)
**Success Criteria** (what must be TRUE):
  1. Each detected change writes a local event bundle organized by target/date with deterministic filenames and same-minute collision suffixing.
  2. Event metadata captures timestamp, target/source info, change tags, artifact relative paths, and previous-event pointer for that target.
  3. Partial artifact capture failures keep successful files and record explicit failure entries instead of dropping the whole event.
  4. Timeline/detail APIs expose local artifact paths, pointer lineage, and failure notes with strict schema validation.
**Plans:** 3/3 plans complete

Plans:
- [x] 06-01-PLAN.md - Build local evidence contracts, atomic bundle writer, and previous-event lookup primitives.
- [x] 06-02-PLAN.md - Wire full-page capture and persisted screenshot+HTML artifact writes into poll-target evidence flow.
- [x] 06-03-PLAN.md - Expose local evidence traceability fields through strict events timeline/detail API contracts.
