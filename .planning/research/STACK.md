# Stack Research

**Domain:** X account page update monitoring with change-triggered evidence archival
**Researched:** 2026-02-24
**Confidence:** MEDIUM-HIGH

## Recommended Stack

### Core Technologies

| Technology | Version | Purpose | Why Recommended | Confidence |
|------------|---------|---------|-----------------|------------|
| Node.js | 24 LTS (24.13.1 current LTS line) | Runtime for crawler, worker, and API services | For 2025+ greenfield Node services, 24 LTS is the stable baseline; Playwright supports Node 20/22/24 and runs well in this envelope. | HIGH |
| TypeScript | 5.9.3 | Typed codebase for crawl/diff/storage pipeline | Prevents silent schema and parsing errors in long-running monitors; 2025 standard for maintainable backend Node systems. | HIGH |
| Playwright | 1.58.2 | Headless browser capture of dynamic X pages (text/image/video state) | X pages are JS-heavy and lazy-loaded; Playwright gives robust navigation, auto-waiting, full-page/element screenshots, and trace artifacts for debugging evidence generation. | HIGH |
| BullMQ + Redis | BullMQ 5.70.1 + Redis OSS 8.6 | Durable polling scheduler and worker queue every 3-5 minutes | Replaces fragile in-process cron. You get persistent jobs, retries/backoff, and horizontal workers. BullMQ 5 recommends Job Schedulers for repeat jobs. | HIGH |
| PostgreSQL | 18.2 | System of record for accounts, run metadata, normalized page fingerprints, and change events | Strong transactional guarantees, rich indexing, and mature operational model. Use relational history tables for auditable change timelines. | HIGH |
| S3-compatible object storage | AWS S3 (Object Lock + Versioning) | Immutable storage for screenshots/snapshots only when changed | This is the evidentiary core: versioning preserves object history; Object Lock provides WORM retention controls for tamper resistance. | HIGH |
| Fastify | 5.7.4 | Operational API (target management, health, review endpoints) | Lightweight, fast Node API framework with good TS ergonomics; enough for control plane without overbuilding. | MEDIUM |

### Supporting Libraries

| Library | Version | Purpose | When to Use | Confidence |
|---------|---------|---------|-------------|------------|
| ioredis | 5.9.3 | Redis client for BullMQ connections | Always with BullMQ in production; configure TLS/auth and separate DB/prefix per environment. | HIGH |
| drizzle-orm + postgres | 0.45.1 + 3.4.8 | SQL access and typed migrations for PostgreSQL | Use when you want typed SQL and low ORM overhead; ideal for event/history-heavy schemas. | MEDIUM |
| @aws-sdk/client-s3 | 3.996.0 | Upload/download evidence artifacts and metadata | Use for object writes, metadata tagging (hashes, capture time), and legal-hold/object-lock APIs where applicable. | HIGH |
| sharp + pixelmatch | 0.34.5 + 7.1.0 | Image normalization and visual diffing | Use when DOM/text hash is unchanged but rendered media changed; reduce false positives by normalizing first. | MEDIUM |
| cheerio + jsondiffpatch | 1.2.0 + 0.7.3 | Structural extraction and semantic diff | Use to compare canonicalized HTML/text blocks and produce human-readable change records. | MEDIUM |
| pino | 10.3.1 | Structured logging for audit and troubleshooting | Always; log job id, account id, capture hash, artifact key, and diff decision reason. | MEDIUM |
| @opentelemetry/sdk-node + prom-client | 0.212.0 + 15.1.3 | Traces and metrics (poll latency, change rate, failure rate) | Use from day one; alert when poll lag exceeds SLA or repeated capture failures occur. | MEDIUM |

### Development Tools

| Tool | Purpose | Notes |
|------|---------|-------|
| Docker + Docker Compose | Reproducible local and CI runtime (Node, Redis, Postgres, worker) | Pin base images and run Playwright with official browser dependencies. |
| Vitest 4.0.18 | Unit/integration tests for diff logic and persistence flow | Focus tests on canonicalization and change/no-change decisions. |
| Playwright Trace Viewer | Debug capture failures and verify rendered evidence path | Keep traces for failed runs; it reduces flaky scraper debugging time. |

## Installation

```bash
# Core
npm install fastify playwright bullmq ioredis drizzle-orm postgres @aws-sdk/client-s3 sharp pixelmatch cheerio jsondiffpatch pino zod @opentelemetry/sdk-node prom-client

# Dev dependencies
npm install -D typescript vitest @types/node tsx
```

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|-------------------------|
| Playwright | Puppeteer | Choose Puppeteer only if your team already has deep Chrome-only tooling and no Firefox/WebKit parity needs. |
| BullMQ + Redis | Temporal | Choose Temporal when workflows become multi-step, long-running, and cross-service with compensation logic; overkill for a single periodic monitor MVP. |
| PostgreSQL | ClickHouse | Choose ClickHouse only if you need high-volume analytics-first workloads; for transactional evidence registry, Postgres is the better default. |
| S3 + Object Lock | Local disk/NAS only | Choose local-only storage only for disposable prototypes with no evidentiary requirements. |

## What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| `node-cron` as the primary scheduler | In-process cron loses durability on restarts/deploys and gives weak retry/visibility for missed polling windows. | BullMQ Job Scheduler + Redis |
| Selenium + custom driver management | Heavier ops burden and weaker DX for high-frequency capture; slower iteration for dynamic page scraping tasks. | Playwright |
| Saving evidence only to mutable local files | Weak chain-of-custody, easy tampering, poor disaster recovery. | S3 versioned buckets with Object Lock and metadata hashes |
| SQLite as primary database | Fine for toy prototypes, but poor fit for concurrent workers, queue-adjacent metadata, and long audit history growth. | PostgreSQL 18 |
| "Capture every poll forever" storage policy | Explodes storage costs without increasing signal quality for this use case. | Persist only on change, store hash + run metadata for no-change polls |

## Stack Patterns by Variant

**If monitoring <= 20 accounts with one region:**
- Use a single worker service, one Redis, one Postgres, one S3 bucket.
- Keep polling at 3-5 minutes and tune worker concurrency conservatively.

**If monitoring 20-500 accounts:**
- Split scheduler and workers; shard queues by account group.
- Add per-account jitter and backoff to avoid bursty fetch waves.

**If strict evidentiary/regulatory posture is required:**
- Enable S3 Object Lock governance/compliance mode and bucket versioning.
- Record immutable artifact hash (sha256), capture timestamp, and source URL in Postgres.

## Version Compatibility

| Package A | Compatible With | Notes |
|-----------|-----------------|-------|
| `playwright@1.58.2` | Node 20.x / 22.x / 24.x | Official docs list these supported Node lines. |
| `bullmq@5.70.1` | Redis 6+ (recommended modern Redis) | Use Job Scheduler APIs for repeat jobs in v5+. |
| `@aws-sdk/client-s3@3.996.0` | Node 18+ (modern runtime) | Prefer Node 24 LTS baseline for longer support horizon. |

## Prescriptive Recommendation (2025 Greenfield)

Build this as a Node 24 + TypeScript service using Playwright for rendering, BullMQ+Redis for durable 3-5 minute polling, PostgreSQL for change ledger, and S3 Object Lock storage for immutable evidence artifacts. This is the most practical standard stack in 2025 for "dynamic page monitoring + evidentiary archive on change" without introducing workflow-engine complexity too early.

## Sources

- https://nodejs.org/en/about/previous-releases - verified active LTS/current release lines (HIGH)
- https://playwright.dev/docs/intro - verified Node compatibility and install baseline (HIGH)
- https://playwright.dev/docs/screenshots - verified screenshot capture APIs (HIGH)
- https://playwright.dev/docs/trace-viewer - verified trace artifact capabilities (HIGH)
- https://docs.bullmq.io - verified queue semantics and repeat scheduling docs (HIGH)
- https://docs.bullmq.io/guide/jobs/repeatable - verified deprecation note toward Job Schedulers in v5.16+ (HIGH)
- https://www.postgresql.org/ - verified current major/stable release line (HIGH)
- https://redis.io/downloads/ - verified Redis OSS current downloadable line (MEDIUM)
- https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html - verified WORM/object lock behavior (HIGH)
- https://docs.aws.amazon.com/AmazonS3/latest/userguide/versioning-workflows.html - verified versioning semantics (HIGH)
- npm registry (`npm view ... version`) for package versions: playwright, bullmq, ioredis, drizzle-orm, postgres, fastify, sharp, pixelmatch, cheerio, jsondiffpatch, pino, typescript, vitest, prom-client, @opentelemetry/sdk-node, @aws-sdk/client-s3 (MEDIUM)

---
*Stack research for: X account update monitoring and change archival*
*Researched: 2026-02-24*
