# Phase 5: Change Alerts - Research

**Researched:** 2026-02-24
**Domain:** Change-event driven notification delivery (webhook/email) with strict no-noise guarantees
**Confidence:** MEDIUM-HIGH

## User Constraints

- No `CONTEXT.md` exists for this phase directory, so there are no additional locked decisions beyond roadmap and requirements.
- Must satisfy `ALRT-01` and `ALRT-02` exactly as defined in `.planning/REQUIREMENTS.md`.
- Phase 5 depends on Phase 4 event modeling; alerts must be triggered from recorded change events, not from raw polling attempts.
- Preserve Phase 2 retry/failure behavior and Phase 3 no-change suppression semantics (`didChange=false` must never emit alerts).
- Keep v1 scope discipline: alert transport is `email or webhook` (one channel is sufficient for requirement compliance), while multi-channel expansion belongs to v2 (`INTG-01`).

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| ALRT-01 | User can receive an alert (email or webhook) when a change event is recorded | Emit alert jobs from immutable `ChangeEvent` records and deliver via channel adapters (`webhook` first, optional `email`). |
| ALRT-02 | User can receive no alert when polling result indicates no change | Gate alert enqueueing strictly on event creation (`didChange=true` + event persisted), never on successful poll runs alone. |
</phase_requirements>

## Summary

Plan Phase 5 around an event-driven alert pipeline: `change event recorded -> alert job enqueued -> channel delivery attempted -> delivery result persisted`. This is the only architecture that naturally satisfies both requirements: notify quickly on real changes and emit nothing for unchanged polls. If alerting is wired to `PollRunRepository` success records, ALRT-02 will be fragile because successful no-change polls are common and noisy by design.

The current codebase already has the right reliability primitives: BullMQ queue/backoff defaults in `src/polling/queue.ts`, worker retry semantics in `src/polling/pollWorker.ts`, and a strict `{ didChange }` boundary from `src/polling/pollTarget.ts`. The missing piece is a dedicated alert domain (subscriptions, dispatch queue, delivery ledger, channel adapters) that consumes Phase 4 change events. Reusing BullMQ for delivery retries avoids introducing a second async system.

Primary planning risk is duplicate or noisy alerts caused by retries/reprocessing. Prevent this with deterministic idempotency keys (for example `eventId + channel + destination`) and queue-level dedupe (`jobId`) plus repository-level uniqueness checks. Also treat non-2xx webhook responses and SMTP failures as retriable delivery failures with bounded attempts and explicit terminal status.

**Primary recommendation:** Trigger alerts from persisted change events only, and implement a BullMQ-backed idempotent alert dispatcher with webhook-first delivery (email optional) to satisfy ALRT-01/02 without changing existing poll reliability semantics.

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| BullMQ | `^5.61.0` (`package.json`) | Alert delivery queue, retries, backoff | Already used in polling; same operational model and retry controls apply to alert delivery. |
| Fastify | `^5.6.0` (`package.json`) | Subscription configuration APIs and delivery visibility APIs | Existing HTTP framework and schema conventions already in repo. |
| TypeScript | `^5.9.2` (`package.json`) | Alert DTOs, channel contracts, idempotency keys | Keeps event/alert contracts explicit across queue, worker, and API layers. |
| Node built-in `fetch` | Node runtime | Webhook delivery transport | Native, stable API in modern Node; no extra dependency for webhook POST delivery. |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| Node `AbortSignal.timeout()` | Node runtime | Enforce webhook request timeout to avoid stuck workers | Always for outbound webhook calls. |
| Node `crypto.createHmac` | Node runtime | Optional webhook signature headers (`X-Signature`) | Use when endpoint secret/signing is enabled. |
| Nodemailer | current | SMTP email delivery channel | Use only if Phase 5 chooses email channel in v1 or dual-channel support. |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Event-triggered dispatch | Poll-run-triggered dispatch | Simpler wiring, but violates ALRT-02 unless heavily guarded and still risks noisy duplicates. |
| BullMQ async delivery | Inline HTTP/email send in poll worker | Lower code surface but hurts poll latency and couples detection reliability to third-party notification health. |
| Webhook-first v1 | Email-first v1 (Nodemailer) | Webhook avoids SMTP credentials and provider setup; email is user-friendly but adds transport config overhead. |

**Installation:**
```bash
# Only if email channel is included in Phase 5 scope
npm install nodemailer
```

## Architecture Patterns

### Recommended Project Structure
```text
src/
├── alerts/                          # alert domain models, subscription repo, delivery ledger
│   ├── channels/                    # webhook/email adapter implementations
│   ├── alertQueue.ts                # BullMQ queue + defaults for alert jobs
│   ├── alertDispatcher.ts           # enqueue logic from change events
│   └── alertWorker.ts               # retrying delivery worker
├── evidence/                        # phase-4 change-event repository (source of truth)
├── api/routes/                      # alert subscription + delivery status endpoints
└── alerts/__tests__/                # queue/worker/idempotency and route tests
```

### Pattern 1: Event-Only Alert Trigger
**What:** Enqueue alert only after `ChangeEvent` persistence succeeds.
**When to use:** In Phase 4 event write success path, not in generic poll success path.
**Example:**
```typescript
if (pollResult.didChange && pollResult.changeEventCandidate) {
  const event = await changeEventRepository.record(pollResult.changeEventCandidate);
  await alertDispatcher.enqueueForEvent(event.id);
}
```

### Pattern 2: Deterministic Dedupe Key
**What:** Use a deterministic unique key per destination/channel/event.
**When to use:** Every queued alert delivery attempt.
**Example:**
```typescript
const dedupeKey = `${eventId}-${channel}-${destinationId}`;

await alertQueue.add(
  "deliver-alert",
  { eventId, channel, destinationId },
  { jobId: dedupeKey },
);
```

### Pattern 3: Delivery Ledger with Terminal States
**What:** Persist each attempt outcome (`pending`, `delivered`, `failed`) with retry counters and error details.
**When to use:** Inside alert worker processor for all attempts.
**Example:**
```typescript
try {
  await channel.deliver(payload);
  deliveryRepository.markDelivered({ dedupeKey, deliveredAt: nowIso });
} catch (error) {
  deliveryRepository.recordFailure({ dedupeKey, error, attemptedAt: nowIso });
  throw error; // Let BullMQ retry until max attempts
}
```

### Pattern 4: Webhook Timeout + Signature
**What:** Bound request duration and optionally sign payload.
**When to use:** Webhook channel adapter.
**Example:**
```typescript
const body = JSON.stringify(eventPayload);
const signature = createHmac("sha256", secret).update(body).digest("hex");

const response = await fetch(url, {
  method: "POST",
  headers: {
    "content-type": "application/json",
    "x-alert-signature": signature,
  },
  body,
  signal: AbortSignal.timeout(10_000),
});

if (!response.ok) {
  throw new Error(`WEBHOOK_HTTP_${response.status}`);
}
```

### Anti-Patterns to Avoid
- **Alerting on poll success:** poll success includes many no-change runs and will produce noise.
- **No idempotency boundary:** retries can produce duplicate user alerts.
- **Treating webhook 4xx/5xx as success:** silently drops failed notifications.
- **Blocking poll worker on network sends:** slows core monitoring and couples unrelated failures.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Retry/backoff engine | Custom retry timers and state loops | BullMQ attempts + backoff | Existing stack already relies on BullMQ; operational behavior is known. |
| Webhook transport client | Raw `http.request` wrapper with manual timeout plumbing | Node `fetch` + `AbortSignal.timeout()` | Simpler and less error-prone for JSON POST notifications. |
| Signature primitive | Custom hash/signature logic | `crypto.createHmac` | Standard, audited primitive for shared-secret payload signing. |
| SMTP protocol details | Manual SMTP socket implementation | Nodemailer transporter | Avoids protocol edge cases and auth/TLS complexity. |

**Key insight:** Phase 5 complexity is reliability and dedupe semantics, not transport protocol implementation. Reuse queue/runtime primitives and focus on alert-trigger boundaries.

## Common Pitfalls

### Pitfall 1: Duplicate alerts from retries or replays
**What goes wrong:** Users receive repeated alerts for one event.
**Why it happens:** No deterministic dedupe key across retries/process restarts.
**How to avoid:** Use `jobId` + repository uniqueness on `(eventId, channel, destination)`.
**Warning signs:** Multiple delivered records for same event/channel/destination.

### Pitfall 2: Noise alerts for unchanged polls
**What goes wrong:** ALRT-02 fails and trust drops.
**Why it happens:** Alert trigger is tied to poll completion instead of event creation.
**How to avoid:** Dispatch only from persisted change event creation path.
**Warning signs:** Alert count approximately equals poll success count.

### Pitfall 3: Slow or hanging webhook endpoints degrade worker throughput
**What goes wrong:** Alert backlog grows and "quickly" objective is missed.
**Why it happens:** No outbound timeout/concurrency controls.
**How to avoid:** Set strict timeout (`AbortSignal.timeout`) and worker concurrency/backoff.
**Warning signs:** Long-running jobs and increasing queue wait time.

### Pitfall 4: Missing delivery observability
**What goes wrong:** Cannot explain whether alert was sent, failed, or retried.
**Why it happens:** No delivery ledger persisted per attempt.
**How to avoid:** Store attempt metadata (`attempt`, `status`, `error`, `timestamps`) and expose via API/logs.
**Warning signs:** Production incidents with no per-event delivery trace.

## Code Examples

Verified patterns from official sources:

### BullMQ retries with exponential backoff
```typescript
await alertQueue.add("deliver-alert", payload, {
  attempts: 3,
  backoff: {
    type: "exponential",
    delay: 1000,
  },
});
```

### BullMQ dedupe via `jobId`
```typescript
await alertQueue.add("deliver-alert", payload, {
  jobId: `${eventId}-${channel}-${destination}`,
});
```

### Nodemailer send flow (if email channel enabled)
```typescript
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: 587,
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

await transporter.sendMail({
  from: "alerts@example.com",
  to: "user@example.com",
  subject: "Change detected",
  text: "A monitored account changed.",
});
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Poll-driven notification attempts | Event-driven notification dispatch from immutable change events | Required by ALRT-01/ALRT-02 coupling | Eliminates no-change alert noise and clarifies trigger semantics. |
| Fire-and-forget outbound calls | Retry-aware queue-backed delivery with explicit terminal states | Standard in reliable async systems | Higher delivery reliability and clearer operational debugging. |
| Best-effort duplicate suppression | Deterministic idempotency key + queue/repository dedupe | Needed for retry-safe alerting | Prevents duplicate user notifications under failures/retries. |

**Deprecated/outdated:**
- Treating `didChange` poll runs alone as sufficient alert history is insufficient once change events and delivery tracking become first-class artifacts.

## Open Questions

1. **What is the v1 subscription scope: global, per-target, or both?**
   - What we know: ALRT-01 needs at least one configured destination.
   - What's unclear: whether users configure one destination for all targets or target-specific destinations.
   - Recommendation: start with one global destination and keep schema extensible to per-target mapping.

2. **Which single channel should be mandatory in Phase 5 implementation?**
   - What we know: requirement says "email or webhook".
   - What's unclear: product preference and ops readiness for SMTP credentials.
   - Recommendation: ship webhook first (lowest dependency cost), add email adapter if needed in same phase.

3. **How should delivery failures be surfaced to users in v1?**
   - What we know: retries and failure records are already a product pattern in polling.
   - What's unclear: whether failed alert deliveries need dedicated user-facing endpoint now.
   - Recommendation: include minimal `GET /alerts/deliveries` trace endpoint for debugging and acceptance verification.

## Sources

### Primary (HIGH confidence)
- https://docs.bullmq.io/guide/retrying-failing-jobs - retry semantics, built-in backoff strategies, attempts behavior.
- https://docs.bullmq.io/guide/jobs/job-ids - queue-level dedupe behavior with `jobId` and uniqueness scope.
- https://nodejs.org/api/globals.html#fetch - native `fetch` availability and standard behavior in Node runtime.
- https://nodejs.org/api/globals.html#static-method-abortsignaltimeoutdelay - timeout control for outbound requests.
- https://nodejs.org/api/crypto.html#cryptocreatehmacalgorithm-key-options - HMAC signing primitive for webhook signatures.
- https://nodemailer.com/usage - transporter lifecycle and `sendMail` usage pattern.
- https://nodemailer.com/smtp - SMTP transport configuration, TLS/auth behavior, verification flow.
- https://www.fastify.io/docs/latest/Reference/Validation-and-Serialization/ - strict schema validation and serialization patterns used by current API style.

### Secondary (MEDIUM confidence)
- `.planning/REQUIREMENTS.md` - ALRT-01/ALRT-02 definitions and phase mapping.
- `.planning/ROADMAP.md` - Phase 5 goal/dependency/success criteria.
- `.planning/STATE.md` - sequencing constraints and prior-phase design decisions.
- `package.json` - actual dependency versions in this repo.
- `src/polling/pollWorker.ts` - current retry/failure semantics and poll result contract.
- `src/polling/pollTarget.ts` - `didChange` decision seam for downstream event/alert gating.
- `src/polling/queue.ts` - existing queue defaults and backoff configuration patterns.
- `src/polling/pollRunRepository.ts` - distinction between run telemetry and user-facing change artifacts.
- `src/api/routes/targets.ts` - route schema/error handling conventions to mirror for alert APIs.

### Tertiary (LOW confidence)
- Phase 4 implementation files referenced in `.planning/phases/04-evidence-timeline-and-traceability/*.md` are planned but not yet present in `src/`, so final integration points may shift slightly.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - driven by current repo dependencies and official docs.
- Architecture: MEDIUM-HIGH - event-driven design maps strongly to requirements, but exact Phase 4 concrete interfaces are not yet implemented.
- Pitfalls: MEDIUM-HIGH - retry/noise/idempotency risks are well-established in queue-based notification systems and visible in current worker patterns.

**Research date:** 2026-02-24
**Valid until:** 2026-03-10
