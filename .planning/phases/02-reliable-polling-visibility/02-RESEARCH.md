# Phase 2: Reliable Polling Visibility - Research

**Researched:** 2026-02-24
**Domain:** Continuous polling reliability, retry behavior, and failed-check/status visibility
**Confidence:** MEDIUM-HIGH

## User Constraints

- No `CONTEXT.md` exists for this phase, so there are no additional locked decisions beyond roadmap and requirements.
- Must satisfy `POLL-02`, `POLL-03`, and `TARG-03` exactly as defined in `.planning/REQUIREMENTS.md`.
- Phase goal is explicit: users must trust monitoring continuity and inspect failed checks instead of silent gaps.
- Keep alignment with Phase 1 decisions: target enable/disable remains non-destructive and scheduler coupling must not drift.

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| POLL-02 | User can run monitoring continuously with automatic retries for transient failures | BullMQ scheduler + worker retry/backoff pattern, explicit transient/non-transient error classification, stalled-job handling |
| POLL-03 | User can see explicit failed-check records when a poll cannot complete successfully | Poll-attempt ledger model (`poll_runs`), failure detail schema, failed-attempt query endpoints |
| TARG-03 | User can view current monitoring status (last check time, last change time, last error) | Per-target status projection from latest run records and target metadata, status endpoint contract |
</phase_requirements>

## Summary

Phase 2 should add a poll execution plane and a visibility plane at the same time. Reliability without visibility creates silent failure risk; visibility without retries creates noisy operational burden. The recommended shape is: one deterministic scheduler per enabled target, worker attempts with bounded retries/backoff, and a durable per-attempt record that powers both "latest status" and failed-check history.

For planning, the most important design decision is to treat each poll attempt as a first-class record, not just a log line. `POLL-03` requires explicit inspectable failed checks, and `TARG-03` requires projecting target status fields (`lastCheckTime`, `lastChangeTime`, `lastError`) from recorded outcomes. This avoids overwriting critical failure context and gives a clear anti-silent-gap story.

Current repository state indicates a Phase 1 gap: default API wiring can construct `TargetService` without a scheduler client (`.planning/phases/01-target-onboarding-and-control/01-VERIFICATION.md`). Phase 2 planning should include closure of this runtime wiring so enable/disable controls truly govern active polling behavior.

**Primary recommendation:** Implement Phase 2 around a durable poll-attempt ledger plus BullMQ retries/backoff, and derive per-target status from that ledger rather than ad-hoc in-memory flags.

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| BullMQ | 5.x | Durable recurring scheduling + retries | Native `upsertJobScheduler`, retry/backoff, failed/completed states, and queue events align directly to POLL-02/POLL-03 |
| ioredis | 5.x | Redis connection for BullMQ | Required production dependency for BullMQ runtime |
| Fastify | 5.x | Status and failed-check API surface | Existing project API framework with schema-first request/response validation |
| TypeScript | 5.x | Strong contracts for run/status DTOs | Reduces drift between worker output, persistence model, and API response shape |
| Vitest | 3.x/4.x | Deterministic polling/retry tests | Fake timers support fast, stable scheduler/retry behavior tests |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| BullMQ QueueEvents | 5.x | Observe failed/completed lifecycle globally | Use for centralized operational telemetry and optional status projection hooks |
| PostgreSQL (or equivalent durable store) | current project target | Persist poll-run history | Use if requirement interpretation includes restart resilience and auditability |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| BullMQ retries | Custom `setTimeout` retry loops | Simpler initially but weak for stalled detection, visibility, and restart durability |
| Poll-run ledger | Single mutable `lastError` field only | Easier schema but fails POLL-03 explicit failed-record requirement |
| QueueEvents for telemetry | Per-worker local listeners only | Local listeners miss cross-worker visibility as system scales |

**Installation:**
```bash
npm install bullmq ioredis
```

## Architecture Patterns

### Recommended Project Structure
```text
src/
├── polling/                 # poll job payload, worker processor, retry classification
├── polling-status/          # run history + target status projection
├── scheduler/               # target scheduler sync + scheduler bootstrap wiring
├── api/                     # status and failed-check routes/schemas
└── targets/                 # existing target lifecycle control (Phase 1)
```

### Pattern 1: Attempt Ledger + Status Projection
**What:** Record every poll attempt outcome, then compute current target status from latest relevant records.
**When to use:** Always for POLL-03 and TARG-03.
**Example:**
```typescript
// Source: requirement semantics + BullMQ job lifecycle conventions
type PollRun = {
  id: string;
  targetId: number;
  startedAt: string;
  finishedAt: string;
  outcome: "success" | "failed";
  errorCode?: string;
  errorMessage?: string;
  attemptsMade: number;
};

type TargetStatus = {
  targetId: number;
  lastCheckTime: string | null;
  lastChangeTime: string | null;
  lastError: { code: string; message: string; at: string } | null;
};
```

### Pattern 2: Scheduler Upsert + Retry Policy as Configuration
**What:** Keep one scheduler per enabled target; define retry/backoff in job template/default options.
**When to use:** Target create/enable/interval updates and queue initialization.
**Example:**
```typescript
// Source: https://docs.bullmq.io/guide/job-schedulers
// Source: https://docs.bullmq.io/guide/retrying-failing-jobs
await queue.upsertJobScheduler(
  `target:${target.id}`,
  { every: target.pollIntervalMinutes * 60_000 },
  {
    name: "poll-target",
    data: { targetId: target.id },
    opts: {
      attempts: 4,
      backoff: { type: "exponential", delay: 5_000, jitter: 0.5 },
      removeOnComplete: 1000,
      removeOnFail: 5000,
    },
  },
);
```

### Pattern 3: Explicit Failure Classification
**What:** Separate retryable transient failures from terminal failures and persist the final failure record.
**When to use:** Worker error handling.
**Example:**
```typescript
// Source: BullMQ retries + project reliability requirements
if (isTransient(error)) {
  throw error; // let BullMQ retry according to attempts/backoff
}

// terminal error: do not keep retrying indefinitely
throw new Error(`terminal:${error.message}`);
```

### Anti-Patterns to Avoid
- **Status-only storage:** Only updating `lastError`/`lastCheck` on target rows loses failed-check history and violates POLL-03 intent.
- **No-op scheduler fallback in runtime path:** Existing Phase 1 gap can cause false confidence that polling is active when it is not.
- **Infinite/unbounded retries:** Masks terminal failures and delays visibility.
- **Treating stalled jobs as success-neutral:** Stalled events must feed failed-check visibility to avoid silent gaps.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Retry/backoff engine | Custom timer recursion | BullMQ `attempts` + `backoff` | Standardized semantics and less edge-case risk |
| Recurring schedule dedupe | Manual map of interval handles | BullMQ `upsertJobScheduler` with stable scheduler IDs | Prevents duplicate recurring jobs on deploy/restart |
| Cross-worker completion/failure telemetry | Ad-hoc process-local event bus | BullMQ `QueueEvents` | Durable event stream and unified visibility |
| Failed-check browsing | Parse logs for errors | Structured `poll_runs` persistence + API | Queryable, user-facing failure inspection |

**Key insight:** Phase 2 is reliability and observability, so framework-native queue primitives plus explicit run records are safer than custom scheduling/retry code.

## Common Pitfalls

### Pitfall 1: Silent success bias
**What goes wrong:** Poll failures happen, but UI still appears healthy because only success timestamps are surfaced.
**Why it happens:** Team stores success path fields but no explicit failed records.
**How to avoid:** Persist every failed terminal attempt with error metadata and expose query endpoint.
**Warning signs:** Long windows without `lastCheckTime` updates and no visible failures.

### Pitfall 2: Scheduler-control drift
**What goes wrong:** Disabled targets continue polling or enabled targets never run.
**Why it happens:** Lifecycle writes and scheduler wiring are decoupled (already flagged in Phase 1 verification).
**How to avoid:** Ensure default runtime path injects real scheduler client and test route-level toggles end-to-end.
**Warning signs:** Queue scheduler list disagrees with target enable state.

### Pitfall 3: Retry policy hides terminal issues
**What goes wrong:** Same non-transient failure keeps retrying, inflating queue noise and delaying operator awareness.
**Why it happens:** No error taxonomy or too-large `attempts` without bounded backoff.
**How to avoid:** Define transient vs terminal error classes and cap retries.
**Warning signs:** Repeated identical failure reasons with high attempts for same target.

### Pitfall 4: Failed-job auto-removal too aggressive
**What goes wrong:** Failed jobs vanish before users can inspect them.
**Why it happens:** `removeOnFail: true` or tiny retention settings.
**How to avoid:** Keep enough failed job history and persist canonical failed-check records in app storage.
**Warning signs:** Missing historical failure detail despite known incidents.

## Code Examples

Verified patterns from official sources:

### Retry with exponential backoff + jitter
```typescript
// Source: https://docs.bullmq.io/guide/retrying-failing-jobs
await queue.add(
  "poll-target",
  { targetId: 42 },
  {
    attempts: 4,
    backoff: {
      type: "exponential",
      delay: 1000,
      jitter: 0.5,
    },
  },
);
```

### Global queue failure/completion visibility
```typescript
// Source: https://docs.bullmq.io/guide/events
import { QueueEvents } from "bullmq";

const queueEvents = new QueueEvents("target-polling");

queueEvents.on("failed", ({ jobId }) => {
  // load job + persist failed-check record
});
```

### Deterministic timer-driven tests
```typescript
// Source: https://vitest.dev/guide/mocking/timers
import { vi } from "vitest";

vi.useFakeTimers();
// schedule polling logic...
vi.advanceTimersByTime(180_000);
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Repeatable-job APIs as primary recurring abstraction | Job Scheduler APIs (`upsertJobScheduler`) | BullMQ v5 era guidance | Easier idempotent recurring job management |
| QueueScheduler required for stall checks | Worker-internal stalled handling (QueueScheduler no longer required from BullMQ 2+) | BullMQ 2+ | Simpler runtime topology |
| Pure in-process events for queue state | `QueueEvents` over Redis streams | BullMQ modern pattern | Better cross-worker observability guarantees |

**Deprecated/outdated:**
- `getRepeatableJobs` is marked deprecated in BullMQ API docs; prefer `getJobSchedulers`/scheduler APIs for recurring jobs.

## Open Questions

1. **Should failed-check history be sourced from BullMQ failed jobs only, app DB only, or both?**
   - What we know: BullMQ exposes failed state and reasons; app-level query UX often needs stable domain records.
   - What's unclear: Retention window and long-term audit expectations for this project.
   - Recommendation: Use app-level `poll_runs` as source of truth, BullMQ as execution substrate/short-term introspection.

2. **What qualifies as transient failure for retries in this phase?**
   - What we know: POLL-02 explicitly requires retry for transient failures.
   - What's unclear: Exact classifier categories before full capture pipeline in Phase 3.
   - Recommendation: Start with infrastructure/network/transient HTTP classes as retryable and keep classifier extensible.

3. **Is restart durability mandatory for Phase 2 acceptance?**
   - What we know: Requirement language emphasizes trust and no silent gaps.
   - What's unclear: Whether current implementation stage accepts in-memory attempt history.
   - Recommendation: Plan durable storage now if scope allows; otherwise explicitly mark as a follow-up risk.

## Sources

### Primary (HIGH confidence)
- https://docs.bullmq.io/guide/job-schedulers - recurring job scheduler model and `upsertJobScheduler` behavior.
- https://docs.bullmq.io/guide/retrying-failing-jobs - `attempts`, backoff strategies, jitter, retry semantics.
- https://docs.bullmq.io/guide/events - `QueueEvents` model, Redis stream guarantees, event retention note.
- https://docs.bullmq.io/guide/queues/auto-removal-of-jobs - `removeOnComplete`/`removeOnFail` retention behavior.
- https://docs.bullmq.io/guide/jobs/stalled - stalled-job behavior and limits.
- https://api.docs.bullmq.io/classes/v5.Queue.html - queue methods (`getFailed`, `getJobs`, `getJobSchedulers`, deprecations).
- https://api.docs.bullmq.io/classes/v5.Job.html - job fields like `failedReason`, `attemptsMade`, `stacktrace`.
- https://vitest.dev/guide/mocking/timers - fake timer strategy for deterministic polling tests.

### Secondary (MEDIUM confidence)
- `.planning/REQUIREMENTS.md` - requirement semantics for POLL-02/POLL-03/TARG-03.
- `.planning/ROADMAP.md` - phase goal and success criteria.
- `.planning/STATE.md` - continuity constraints and current focus.
- `.planning/phases/01-target-onboarding-and-control/01-VERIFICATION.md` - known scheduler-wiring gap to close in Phase 2.

### Tertiary (LOW confidence)
- None.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - strongly supported by current repo direction and official BullMQ/Vitest docs.
- Architecture: MEDIUM - robust pattern, but final shape depends on decision about durability scope in this phase.
- Pitfalls: MEDIUM-HIGH - directly mapped to requirements and confirmed by existing Phase 1 gap plus queue docs.

**Research date:** 2026-02-24
**Valid until:** 2026-03-26
