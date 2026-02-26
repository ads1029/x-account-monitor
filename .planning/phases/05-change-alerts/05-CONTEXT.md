# Phase 5: Change Alerts - Context

**Gathered:** 2026-02-24
**Status:** Ready for planning

<domain>
## Phase Boundary

Phase 5 delivers user notifications for real, persisted change events only. The scope is alert destination configuration, event-gated dispatch, delivery retries, and delivery trace visibility. No new product capability is added beyond ALRT-01 and ALRT-02.

</domain>

<decisions>
## Implementation Decisions

### Trigger Boundary and Noise Control
- Alerts are triggered only after a change event is successfully persisted.
- Poll outcomes with `didChange=false` never enqueue alert jobs.
- Failed poll runs and transient retries never generate alerts unless they later produce a persisted change event.

### v1 Channel and Subscription Model
- v1 ships webhook as the required alert channel (email remains optional and can be added later).
- Subscription scope is global by default (applies to all targets) to keep v1 simple.
- Data model should remain extensible for future per-target subscriptions without breaking existing records.

### Idempotency, Retry, and Delivery States
- Dedupe key is deterministic: `eventId:channel:destinationId`.
- Queue job `jobId` uses the same dedupe key to suppress duplicate dispatch under replay/retry.
- Delivery ledger tracks explicit states (`pending`, `delivered`, `failed`) with attempt count and last error.
- Worker retries transport failures and non-2xx webhook responses with bounded attempts/backoff.

### API Surface for v1
- Include subscription create/list and enable-disable operations for webhook destinations.
- Include delivery history query endpoint with minimal filters (`eventId`, `status`) for debugging and acceptance checks.
- Use strict request validation and explicit error responses for malformed URL/status/filter input.

### Claude's Discretion
- Exact webhook payload shape beyond required trace fields (`eventId`, `targetId`, `detectedAt`, diff/evidence summary).
- Internal repository implementation details (in-memory patterns consistent with existing phases).
- Operational constants (timeout, retry attempts, backoff) as long as behavior remains deterministic and test-covered.

</decisions>

<specifics>
## Specific Ideas

- Keep alerting asynchronous via BullMQ so poll reliability is not coupled to outbound webhook latency.
- Use Node `fetch` + `AbortSignal.timeout()` for webhook delivery.
- Preserve current worker reliability semantics from Phase 2/3 while adding change-event-gated dispatch.

</specifics>

<deferred>
## Deferred Ideas

- Multi-channel destinations (Slack/Telegram) remain in v2 (`INTG-01`).
- Advanced subscription policies (per-target routing rules, severity-based routing) are future enhancements.

</deferred>

---

*Phase: 05-change-alerts*
*Context gathered: 2026-02-24*
