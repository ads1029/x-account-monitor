# Architecture Research

**Domain:** Polling-based X account change monitoring and evidence archival
**Researched:** 2026-02-24
**Confidence:** MEDIUM

## Standard Architecture

### System Overview

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ Control Plane                                                          │
│  Poll Scheduler  ->  Job Queue  ->  Worker Lease/Lock                 │
└──────────────────────────────┬──────────────────────────────────────────┘
                               │ poll job (account_id, due_at)
┌──────────────────────────────▼──────────────────────────────────────────┐
│ Capture + Diff Plane                                                   │
│  Fetch Worker (Playwright)                                             │
│      -> Content Extractor/Canonicalizer                                │
│      -> Delta Engine (fingerprint compare)                             │
│      -> Snapshot Decision (changed / unchanged)                        │
└──────────────────────────────┬──────────────────────────────────────────┘
                               │
                ┌──────────────┴──────────────┐
                │                             │
      unchanged │                             │ changed
                │                             │
┌───────────────▼───────────────┐   ┌─────────▼──────────────────────────┐
│ Metadata Store                │   │ Evidence Pipeline                  │
│ (poll_runs, heartbeat, errors)│   │ screenshot + html + media manifest │
└───────────────────────────────┘   └─────────┬──────────────────────────┘
                                              │
                              ┌───────────────▼───────────────────────┐
                              │ Storage Plane                          │
                              │ Object Storage (artifacts)             │
                              │ + Relational DB (versions, pointers)   │
                              └───────────────┬───────────────────────┘
                                              │
                                ┌─────────────▼─────────────┐
                                │ API/Query + Alert Adapter │
                                └───────────────────────────┘
```

### Component Responsibilities

| Component | Responsibility | Communicates With |
|-----------|----------------|-------------------|
| Poll Scheduler | Computes due targets at 3-5 minute cadence, enqueues jobs | Job Queue, Account Config DB |
| Job Queue + Lease | Ensures one worker handles one poll attempt, supports retries/backoff | Poll Scheduler, Workers, Relational DB |
| Fetch Worker | Loads X account page with headless browser, waits for stable state, captures raw page evidence | X Web, Canonicalizer, Evidence Pipeline |
| Canonicalizer | Converts noisy DOM/network output into stable comparable representation (text blocks, media URLs, post IDs) | Fetch Worker, Delta Engine |
| Delta Engine | Compares current fingerprint with last accepted fingerprint per account | Canonicalizer, Relational DB |
| Snapshot Decision | Applies archive rule: persist only on change | Delta Engine, Evidence Pipeline, Metadata Store |
| Evidence Pipeline | Writes screenshot/HTML/manifest, computes artifact checksums, stores immutable artifacts | Object Storage, Relational DB |
| Version Metadata Store | Tracks poll runs, fingerprints, version lineage, "latest" pointer | All core components |
| Query/Alert Layer | Exposes timeline/search API and optional change notifications | Version Metadata Store, Operators/Users |

## Recommended Project Structure

```text
src/
├── scheduler/                 # Poll cadence, due-job generation
│   ├── tick.ts                # Main scheduler loop
│   └── planner.ts             # Next-run computation per account
├── queue/                     # Lease, retry, idempotency around jobs
│   ├── claimJob.ts            # FOR UPDATE SKIP LOCKED claim
│   └── ackJob.ts              # Success/failure bookkeeping
├── capture/                   # Browser capture and extraction
│   ├── browser.ts             # Playwright lifecycle and navigation
│   ├── extract.ts             # Text/media/post extraction
│   └── canonicalize.ts        # Stable normalization for diffing
├── diff/                      # Fingerprint + change decision
│   ├── fingerprint.ts         # Composite hash generation
│   └── detectChange.ts        # Compare against latest baseline
├── archive/                   # Persist evidence when changed
│   ├── artifacts.ts           # Screenshot/html/manifest writes
│   └── versioning.ts          # Version row + latest pointer updates
├── db/                        # Schema, queries, transactions
├── api/                       # Query endpoints and operator APIs
└── observability/             # Structured logs, metrics, alerts
```

### Structure Rationale

- **capture/ and diff/ separated:** keeps extraction stability work independent from storage concerns.
- **queue/ explicit boundary:** required to avoid duplicate processing once multiple workers are introduced.
- **archive/ isolated:** enforces the business invariant "no change, no artifact write" in one place.

## Architectural Patterns

### Pattern 1: Canonical Snapshot + Composite Fingerprint

**What:** Build a deterministic payload from extracted fields (post IDs, normalized text, media URLs/types), then hash it.
**When to use:** Always, before any archive decision.
**Trade-offs:** Slightly more up-front parsing complexity, much lower false positives than raw HTML hash.

**Example:**
```typescript
const canonical = {
  accountId,
  posts: posts
    .map(p => ({ id: p.id, text: normalizeText(p.text), media: normalizeMedia(p.media) }))
    .sort((a, b) => a.id.localeCompare(b.id)),
};

const fingerprint = sha256(JSON.stringify(canonical));
const changed = fingerprint !== latestFingerprint;
```

### Pattern 2: Decision-Gated Archival

**What:** Separate capture from persistence; only write artifacts when delta engine says changed.
**When to use:** Domains where retention must be signal-based, not interval-based.
**Trade-offs:** Requires reliable baseline reads and transactional writes.

**Example:**
```typescript
if (!changed) {
  await db.recordPollHeartbeat(runId, accountId);
  return;
}

const artifactSet = await archiveEvidence(capture);
await db.insertVersionAndAdvancePointer(accountId, fingerprint, artifactSet);
```

### Pattern 3: DB-Leased Work Claims

**What:** Workers claim due jobs with row locking and `SKIP LOCKED`, process once, then ack/retry.
**When to use:** As soon as there is more than one worker process.
**Trade-offs:** Couples queue throughput to DB performance; simplest reliable path for greenfield.

## Data Flow

### Poll-to-Archive Flow (Direction Explicit)

```text
Scheduler -> Job Queue -> Worker Claim
Worker Claim -> Fetch Worker -> Canonicalizer -> Delta Engine
Delta Engine -> [unchanged] -> Poll Run Log (DB)
Delta Engine -> [changed] -> Evidence Pipeline -> Object Storage
Evidence Pipeline -> Version Metadata (DB) -> Latest Pointer update
Version Metadata -> API/Alert Layer -> Operator/User
```

### Failure/Recovery Flow

```text
Fetch/Extract failure -> Poll Run error record -> retry_at scheduled
retry attempts exceeded -> dead-letter state + operator alert
```

### Build Order Implications (for roadmap phasing)

1. **Data model first:** accounts, poll_runs, versions, latest_fingerprint pointer, unique constraints.
2. **Single-worker happy path:** one scheduler + one worker + canonical diff + changed-only DB writes.
3. **Evidence artifacts:** add screenshot/html storage and version linkage.
4. **Reliability layer:** retries/backoff, lease timeouts, dead-letter handling, structured metrics.
5. **Horizontal scale:** multi-worker claims (`FOR UPDATE ... SKIP LOCKED`), storage lifecycle, alerts/API.

Dependency chain:

```text
Schema -> Capture -> Canonical Diff -> Decision Gate -> Artifact Storage -> Queue Hardening -> API/Alerts
```

## Scaling Considerations

| Scale | Architecture Adjustments |
|-------|--------------------------|
| 1-20 monitored accounts | Single process is acceptable; keep strict module boundaries to avoid rewrite. |
| 20-2,000 accounts | Split scheduler and workers; DB-backed lease queue; object storage for artifacts. |
| 2,000+ accounts | Shard targets by account_id hash, add browser pool management, tune polling windows and lifecycle retention tiers. |

### First Bottlenecks

1. **Browser/session cost:** headless page loads dominate runtime; fix with worker pool + bounded concurrency.
2. **Artifact storage growth:** changed pages with media can grow quickly; fix with lifecycle/retention policy and checksum dedupe.

## Anti-Patterns

### Anti-Pattern 1: Archive Every Poll

**What people do:** Store screenshot/html on every 3-5 minute run.
**Why it's wrong:** Explodes storage and obscures meaningful history.
**Do this instead:** Persist poll metadata every run, but artifacts only on fingerprint change.

### Anti-Pattern 2: Raw HTML Equality as Delta Signal

**What people do:** Compare `page.content()` output directly.
**Why it's wrong:** Dynamic scripts/timestamps produce frequent false positives.
**Do this instead:** Extract stable fields first, then hash canonical payload.

### Anti-Pattern 3: No Lease Semantics

**What people do:** Cron starts overlapping workers with no claim lock.
**Why it's wrong:** Duplicate captures and racey latest-pointer updates.
**Do this instead:** Introduce explicit job claiming and idempotent version insert constraints.

## Integration Points

### External Services

| Service | Integration Pattern | Notes |
|---------|---------------------|-------|
| X website | Headless browser page fetch | X automation rules prohibit non-API automation in many contexts; legal/policy validation is mandatory before production use. |
| Object storage (S3-compatible) | Immutable artifact put + lifecycle rules | Versioning/lifecycle help retention and rollback, but each version is full-object cost. |
| Alert destination (email/webhook) | Event on new version row | Keep non-blocking so alert failure does not block archival. |

### Internal Boundaries

| Boundary | Communication | Notes |
|----------|---------------|-------|
| scheduler <-> queue | DB/API calls | Keep payload minimal (`account_id`, `due_at`, `attempt`). |
| capture <-> diff | In-memory DTO | Freeze DTO schema early to stabilize tests. |
| diff <-> archive | Boolean + fingerprint + capture ref | This is the critical decision boundary for "changed-only" behavior. |

## Sources

- Playwright screenshots API (`page.screenshot`, `fullPage`): https://playwright.dev/docs/screenshots (HIGH)
- Playwright page content API (`page.content` returns full HTML): https://playwright.dev/docs/api/class-page#page-content (HIGH)
- PostgreSQL `SELECT ... FOR UPDATE ... SKIP LOCKED` syntax: https://www.postgresql.org/docs/current/sql-select.html (HIGH)
- PostgreSQL unique index behavior for idempotent constraints: https://www.postgresql.org/docs/current/indexes-unique.html (HIGH)
- Amazon S3 Versioning (retains full object versions): https://docs.aws.amazon.com/AmazonS3/latest/userguide/Versioning.html (HIGH)
- Amazon S3 Lifecycle (transition/expiration for cost control): https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lifecycle-mgmt.html (HIGH)
- X Automation Rules (updated October 2025; includes prohibition on non-API website scripting): https://help.x.com/en/rules-and-policies/x-automation (HIGH)

---
*Architecture research for: X account update monitoring and change archival*
*Researched: 2026-02-24*
