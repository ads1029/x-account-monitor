---
phase: 02-reliable-polling-visibility
verified: 2026-02-23T23:55:24Z
status: gaps_found
score: 8/9 must-haves verified
gaps:
  - truth: "Enabled targets keep polling continuously through the queue runtime without manual re-triggering."
    status: failed
    reason: "Scheduler wiring exists, but no runtime creates a poll worker, and scheduled jobs are created without target payload needed by the worker."
    artifacts:
      - path: "src/polling/pollWorker.ts"
        issue: "`createPollWorker` is defined but only referenced in tests; no runtime bootstrap consumes queue jobs."
      - path: "src/scheduler/targetSchedulerSync.ts"
        issue: "`upsertJobScheduler` is called with repeat config only; no job template/data (for `targetId`) is provided."
      - path: "src/polling/queue.ts"
        issue: "Scheduler client API only accepts `(schedulerId, repeat)` so target job payload cannot be passed through."
    missing:
      - "Add runtime worker bootstrap that instantiates `createPollWorker(...)` against the polling queue connection."
      - "Pass per-target job payload (at minimum `targetId`) when scheduling repeat jobs."
      - "Extend scheduler client contract and `syncTargetScheduler` flow to propagate scheduler job template/data."
---

# Phase 2: Reliable Polling Visibility Verification Report

**Phase Goal:** Users can trust that monitoring runs continuously and can inspect failed checks instead of silent gaps.
**Verified:** 2026-02-23T23:55:24Z
**Status:** gaps_found
**Re-verification:** No - initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
| --- | --- | --- | --- |
| 1 | User can open a target's current monitoring status with last check time, last change time, and last error. | ✓ VERIFIED | `PollStatusService.getTargetStatus` returns the three fields from latest run data (`src/polling/pollStatusService.ts:37`), exposed at `GET /targets/:id/status` (`src/api/routes/targets.ts:159`), covered by route tests (`src/polling/__tests__/targets-polling-visibility-routes.test.ts:56`). |
| 2 | User can inspect explicit failed-check entries instead of relying on logs. | ✓ VERIFIED | Failed runs are persisted and queryable (`src/polling/pollRunRepository.ts:91`, `src/polling/pollRunRepository.ts:133`) and exposed via `GET /targets/:id/failed-checks` (`src/api/routes/targets.ts:186`, `src/api/routes/targets.ts:205`). |
| 3 | Status fields are derived from recorded poll attempts, not ad-hoc in-memory flags. | ✓ VERIFIED | Status projection only reads target existence + latest run (`src/polling/pollStatusService.ts:38`, `src/polling/pollStatusService.ts:43`). |
| 4 | Enabled targets keep polling continuously through the queue runtime without manual re-triggering. | ✗ FAILED | No runtime wiring creates a worker (`createPollWorker` only appears in tests: `src/polling/__tests__/poll-worker-retry.test.ts:107`). Scheduler upsert path does not provide job payload (`src/scheduler/targetSchedulerSync.ts:22`, `src/polling/queue.ts:83`) while worker requires `job.data.targetId` (`src/polling/pollWorker.ts:88`). |
| 5 | Transient poll failures are retried automatically with bounded backoff. | ✓ VERIFIED | Queue defaults set attempts/backoff (`src/polling/queue.ts:37`), worker rethrows transient failures before max attempts (`src/polling/pollWorker.ts:101`), and tests cover retry behavior (`src/polling/__tests__/poll-worker-retry.test.ts:103`). |
| 6 | Final failed attempts remain visible in the ledger after retries are exhausted. | ✓ VERIFIED | Worker records terminal/exhausted failures into ledger (`src/polling/pollWorker.ts:107`), then queryable via repository (`src/polling/pollRunRepository.ts:133`). |
| 7 | User can query a target and see `lastCheckTime`, `lastChangeTime`, and `lastError` in one response. | ✓ VERIFIED | Route returns service projection directly (`src/api/routes/targets.ts:171`) with strict schema (`src/api/schemas/targets.ts:113`). |
| 8 | User can open explicit failed-check history for a target when poll attempts fail. | ✓ VERIFIED | Route maps failed runs to API records (`src/api/routes/targets.ts:205`) with strict `failedChecks` schema (`src/api/schemas/targets.ts:145`). |
| 9 | Visibility endpoints return 404 for unknown targets instead of silently returning empty data. | ✓ VERIFIED | Status route catches not-found and returns 404 (`src/api/routes/targets.ts:173`); failed-check route validates existence and returns 404 (`src/api/routes/targets.ts:197`). |

**Score:** 8/9 truths verified

### Required Artifacts

| Artifact | Expected | Status | Details |
| --- | --- | --- | --- |
| `src/polling/pollRunRepository.ts` | durable poll-attempt ledger abstraction with failed-run query support | ✓ VERIFIED | Exists, substantive (166 lines), used by status service, worker, and routes. |
| `src/polling/pollStatusService.ts` | per-target status projection from latest poll-run outcomes | ✓ VERIFIED | Exists, substantive, used by target status route. |
| `src/polling/__tests__/poll-status-service.test.ts` | regression coverage for status projection and failed-check visibility | ✓ VERIFIED | Exists, substantive (229 lines), tests core status/ledger semantics. |
| `src/polling/queue.ts` | BullMQ queue + scheduler client bootstrap with retry/backoff defaults | ✓ VERIFIED | Exists, substantive, used by `TargetService` default scheduler client. |
| `src/polling/pollWorker.ts` | poll worker execution pipeline that records run outcomes | ⚠️ ORPHANED | Exists and substantive, but not wired into runtime (only referenced by tests). |
| `src/polling/transientFailure.ts` | transient vs terminal failure classifier | ✓ VERIFIED | Exists, substantive, invoked by worker retry logic. |
| `src/targets/targetService.ts` | default lifecycle path performs real scheduler sync | ✓ VERIFIED | Exists, substantive, default path resolves `getPollingSchedulerClient()`. |
| `src/api/routes/targets.ts` | target monitoring status and failed-check listing endpoints | ✓ VERIFIED | Exists, substantive, contains both visibility endpoints. |
| `src/api/schemas/targets.ts` | schema contracts for status and failed-check responses | ✓ VERIFIED | Exists, substantive, strict schemas for both endpoints. |
| `src/polling/__tests__/targets-polling-visibility-routes.test.ts` | API-level regression coverage for visibility flows | ✓ VERIFIED | Exists, substantive (232 lines), covers no-runs, mixed runs, ordering, and 404s. |

### Key Link Verification

| From | To | Via | Status | Details |
| --- | --- | --- | --- | --- |
| `src/polling/pollStatusService.ts` | `src/polling/pollRunRepository.ts` | derive status from latest successful/failed attempts | ✓ WIRED | Uses `getLatestRunForTarget` (`src/polling/pollStatusService.ts:43`). |
| `src/polling/pollStatusService.ts` | `src/targets/targetRepository.ts` | target existence and metadata lookup | ✓ WIRED | Uses `getTargetById` (`src/polling/pollStatusService.ts:38`). |
| `src/polling/pollWorker.ts` | `src/polling/pollRunRepository.ts` | record each attempt result and final failure outcome | ✓ WIRED | Calls `recordSuccessfulRun` and `recordFailedRun` (`src/polling/pollWorker.ts:90`, `src/polling/pollWorker.ts:107`). |
| `src/targets/targetService.ts` | `src/polling/queue.ts` | default scheduler client injection | ✓ WIRED | Imports and uses `getPollingSchedulerClient` (`src/targets/targetService.ts:4`, `src/targets/targetService.ts:36`). |
| `src/polling/pollWorker.ts` | `src/polling/transientFailure.ts` | retryable vs terminal classification | ✓ WIRED | Uses `isTransientFailure` (`src/polling/pollWorker.ts:101`). |
| `src/api/routes/targets.ts` | `src/polling/pollStatusService.ts` | status endpoint delegates projection service | ✓ WIRED | Calls `pollStatusService.getTargetStatus` (`src/api/routes/targets.ts:171`). |
| `src/api/routes/targets.ts` | `src/polling/pollRunRepository.ts` | failed-check endpoint queries per-target failed runs | ✓ WIRED | Calls `listFailedRunsForTarget` (`src/api/routes/targets.ts:206`). |
| `src/api/routes/targets.ts` | `src/targets/targetRepository.ts` | validate target existence before returning history | ✓ WIRED | Calls `getTargetById` (`src/api/routes/targets.ts:197`). |
| `src/scheduler/targetSchedulerSync.ts` | `src/polling/pollWorker.ts` | scheduler job payload consumed by worker | ✗ NOT_WIRED | Scheduler upsert path does not send job data, but worker requires `job.data.targetId`. |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| --- | --- | --- | --- | --- |
| POLL-02 | `02-02-PLAN.md` | User can run monitoring continuously with automatic retries for transient failures | ✗ BLOCKED | Retry logic exists (`src/polling/pollWorker.ts:101`) but continuous runtime wiring is incomplete (no worker bootstrap usage, missing scheduler job payload). |
| POLL-03 | `02-01-PLAN.md`, `02-03-PLAN.md` | User can see explicit failed-check records when a poll cannot complete successfully | ✓ SATISFIED | Failed runs persisted (`src/polling/pollRunRepository.ts:91`) and exposed via API (`src/api/routes/targets.ts:205`). |
| TARG-03 | `02-01-PLAN.md`, `02-03-PLAN.md` | User can view current monitoring status (last check time, last change time, last error) | ✓ SATISFIED | Status projection service + API endpoint + tests (`src/polling/pollStatusService.ts:37`, `src/api/routes/targets.ts:159`, `src/polling/__tests__/targets-polling-visibility-routes.test.ts:56`). |

Orphaned requirements mapped to Phase 2 in `.planning/REQUIREMENTS.md`: **None** (all Phase 2 IDs are claimed by plan frontmatter).

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| --- | --- | --- | --- | --- |
| `src/polling/pollRunRepository.ts` | 127 | `return null` | ℹ️ Info | Legitimate not-found path in lookup method. |
| `src/targets/targetRepository.ts` | 85 | `return null` | ℹ️ Info | Legitimate not-found path in lookup method. |
| `src/api/routes/targets.ts` | 228 | `return null` | ℹ️ Info | Legitimate invalid-id parse guard. |

### Human Verification Required

None yet. Automated verification found blocking wiring gaps before human-only checks.

### Gaps Summary

Phase 2 mostly delivers status visibility and failed-check inspectability, but the core continuous-run trust claim is not fully achieved. Queue scheduling is wired from target lifecycle, yet runtime worker consumption is not bootstrapped in production code and scheduler upsert does not carry `targetId` payload required by the worker processor. This leaves a critical execution-plane gap for POLL-02.

---

_Verified: 2026-02-23T23:55:24Z_
_Verifier: Claude (gsd-verifier)_
