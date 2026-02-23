# Project Research Summary

**Project:** X Account Update Monitor
**Domain:** Polling-based X account change monitoring with change-triggered evidence archival
**Researched:** 2026-02-24
**Confidence:** MEDIUM

## Executive Summary

This project is a monitoring-and-evidence product, not a social automation tool: poll selected X accounts every 3-5 minutes, detect meaningful changes across text/image/video, and persist verifiable artifacts only when a real change occurs. The research converges on a practical expert pattern: deterministic browser capture, canonical state extraction, composite fingerprint diffing, and decision-gated archival to immutable object storage with relational lineage.

Recommended implementation is a TypeScript/Node 24 service stack using Playwright for dynamic rendering, BullMQ+Redis for durable scheduling/retries, PostgreSQL for run/version history, and S3-compatible storage (with versioning/Object Lock where needed) for evidence artifacts. This is the shortest path to launch reliability while keeping a clear upgrade path to stronger compliance workflows and scale.

The biggest risk is not purely technical; it is acquisition compliance and capture validity. If access patterns violate policy or session/challenge failures are treated as successful polls, the system can silently drift into false trust. Mitigation should be phased from day one: explicit compliance gate, semantic capture-validity checks, idempotent write guarantees, and freshness/backlog SLO alerts.

## Key Findings

### Recommended Stack

`STACK.md` strongly supports a modern Node backend with durable queueing and immutable artifact storage. The combination is optimized for frequent polling plus selective archival, and avoids known anti-patterns like in-process cron and mutable local file evidence.

**Core technologies:**
- `Node.js 24 LTS` + `TypeScript 5.9`: stable long-lived service baseline with safer schema-heavy pipeline code.
- `Playwright 1.58`: reliable dynamic X page rendering, screenshot/trace capabilities, and better capture determinism controls.
- `BullMQ 5` + `Redis 8`: persistent scheduling, retries/backoff, and worker horizontalization.
- `PostgreSQL 18`: transactional run/event/version ledger with uniqueness constraints for idempotency.
- `S3-compatible storage` (versioning/Object Lock): immutable, auditable evidence retention.
- `Fastify 5`: lean operational API for target management, health, timeline, and review endpoints.

### Expected Features

`FEATURES.md` defines a clear launch scope and a disciplined defer list.

**Must have (table stakes):**
- Scheduled polling at 3-5 minute cadence with per-account jitter.
- Reliable dynamic rendering and multi-modal change detection (text/image/video).
- Change-only evidence capture (screenshot + normalized state + timestamp).
- Before/after diff timeline and basic alerting (email/webhook).
- Retry/failure handling with explicit failed-check states.

**Should have (competitive):**
- Edit-chain aware tracking for post edits.
- Coverage health dashboard (staleness, failures, backlog visibility).
- Noise suppression/semantic severity scoring to reduce alert fatigue.

**Defer (v2+):**
- Forensic signed bundles + optional WARC export.
- Dual-source API+render fusion engine.
- Multi-platform monitoring beyond X.

### Architecture Approach

`ARCHITECTURE.md` recommends a control-plane/capture-plane/storage-plane split with a strict decision boundary: capture and canonicalize every poll, but archive only when fingerprint delta is confirmed. The most important patterns are canonical snapshot hashing, DB-leased claims (`FOR UPDATE SKIP LOCKED`), and transaction-safe version pointer updates.

**Major components:**
1. Scheduler + Queue Lease - compute due jobs, claim work once, retry/backoff safely.
2. Capture + Canonicalizer + Delta Engine - produce stable comparable state and change decision.
3. Evidence Pipeline + Metadata Store - persist immutable artifacts and auditable version lineage.
4. API/Alert Layer - expose timeline/query and notification hooks without blocking archival path.

### Critical Pitfalls

`PITFALLS.md` highlights risks that directly shape roadmap ordering.

1. **Prohibited acquisition path** - add a Phase 1 compliance gate and kill-switch before scale.
2. **Non-deterministic dynamic capture** - enforce readiness contracts and semantic validity checks.
3. **Noisy/non-canonical diffing** - hash canonical state, not raw HTML or volatile fields.
4. **Weak evidence integrity** - store hash/provenance metadata with immutable artifact keys.
5. **Missing idempotency and lease guarantees** - enforce uniqueness constraints and single-flight claims.

## Implications for Roadmap

Based on dependencies and failure modes, use a five-phase delivery plan:

### Phase 1: Compliance Gate + Data Model Foundation
**Rationale:** Wrong acquisition assumptions invalidate the whole product, so policy and schema must be fixed first.
**Delivers:** Approved acquisition method, legal/policy checklist, kill-switch criteria, core DB schema (`accounts`, `poll_runs`, `versions`, latest pointer, uniqueness keys).
**Addresses:** Polling baseline, reliability preconditions, change-event lineage.
**Avoids:** Pitfall 1 (prohibited access), early duplicate-event debt.

### Phase 2: Deterministic Capture Pipeline
**Rationale:** Detection quality depends on capture validity; this is the first technical risk center.
**Delivers:** Playwright capture contract (readiness rules, retries/timeouts), semantic validity classification (`valid_capture`/`invalid_capture`/`blocked`), raw extraction DTO.
**Uses:** Node/TS, Playwright, queue worker loop.
**Implements:** Fetch worker + canonicalizer input boundary.
**Avoids:** Pitfall 2 and Pitfall 8 (session/challenge silent failures).

### Phase 3: Canonical Diff + Change Decision + MVP Alerts
**Rationale:** Core product value is trustworthy change decisions and actionable notifications.
**Delivers:** Canonical state model, composite fingerprinting, decision-gated writes, before/after diff timeline, email/webhook alerts.
**Addresses:** Multi-modal detection, change-only archival behavior, P1 user loop closure.
**Avoids:** Pitfall 3 (noise), UX alert fatigue from low-quality deltas.

### Phase 4: Evidence Integrity + Idempotent Archival
**Rationale:** Once detection works, evidence must become defensible and replayable.
**Delivers:** Artifact bundle (screenshot/DOM or snapshot/state JSON/metadata hashes), immutable object keys, transactional version insert + latest-pointer update, idempotent upsert strategy.
**Uses:** PostgreSQL constraints, S3 versioning/Object Lock patterns.
**Implements:** Evidence pipeline + version metadata store hardening.
**Avoids:** Pitfall 4 and Pitfall 5.

### Phase 5: Operational Hardening + Cost Control + Scale
**Rationale:** Reliability and economics determine production viability after functional MVP.
**Delivers:** Lease timeout tuning, dead-letter handling, freshness/backlog SLOs, coverage dashboard, retention tiers/lifecycle policy, bounded concurrency scaling.
**Addresses:** Should-have ops features and sustained 3-5 minute SLA.
**Avoids:** Pitfall 6 and Pitfall 7.

### Phase Ordering Rationale

- Dependencies are strict: schema and compliance -> deterministic capture -> canonical diff -> evidence integrity -> scaling/ops.
- Architecture boundaries map cleanly to phases, reducing cross-cutting rework.
- The order front-loads trust risks (policy, validity, false positives) before feature expansion.

### Research Flags

Phases likely needing deeper research during planning:
- **Phase 1:** Acquisition legality and approved interfaces for X; needs explicit policy/legal validation.
- **Phase 2:** Deterministic capture on dynamic X surfaces under challenge/auth variability.
- **Phase 4:** Forensic packaging scope (hash signing, optional WARC, retention/compliance mode selection).

Phases with standard patterns (can usually skip deep research-phase):
- **Phase 3:** Canonical diff + alerting patterns are well-established in monitoring products.
- **Phase 5:** Queue/lease observability and storage lifecycle controls are mature operational practices.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | Versions and compatibility are grounded in official Node/Playwright/Postgres/Redis/S3 docs. |
| Features | MEDIUM | Strong market pattern alignment, but competitive sources include vendor marketing and need product validation. |
| Architecture | MEDIUM | Pattern quality is high, but architecture assumes acquisition path remains viable under policy constraints. |
| Pitfalls | MEDIUM | Risks are realistic and well-mapped to phases, though some sources are mixed (official + practitioner guidance). |

**Overall confidence:** MEDIUM

### Gaps to Address

- **Acquisition compliance ambiguity:** Validate acceptable X data acquisition mode before committing to production scraping mechanics.
- **Rate-limit and block behavior under load:** Run controlled pilot to calibrate concurrency, jitter, and retry budgets.
- **Evidence standard depth:** Decide MVP evidence bar (hash + metadata) versus full forensic bundle/signing scope.
- **Ground-truth quality metrics:** Define precision/recall sampling process for change detector before scaling monitor count.

## Sources

### Primary (HIGH confidence)
- Node release schedule - LTS baseline verification: https://nodejs.org/en/about/previous-releases
- Playwright docs (intro, screenshots, trace, actionability, API): https://playwright.dev/docs/intro
- PostgreSQL docs (`SKIP LOCKED`, unique indexes): https://www.postgresql.org/docs/current/sql-select.html
- AWS S3 docs (versioning, object lock, lifecycle): https://docs.aws.amazon.com/AmazonS3/latest/userguide/Versioning.html
- X developer/platform policy and automation rules: https://help.x.com/en/rules-and-policies/x-automation

### Secondary (MEDIUM confidence)
- X API data dictionary/edit/rate-limit/compliance stream references: https://docs.x.com/x-api/fundamentals/data-dictionary
- Competitor capability references (Visualping, Distill, changedetection.io) for feature parity framing: https://visualping.io/
- npm registry package-version checks for stack pinning.

### Tertiary (LOW confidence)
- Compliance archiving market positioning and WARC framing used as directional input, not hard requirements.

---
*Research completed: 2026-02-24*
*Ready for roadmap: yes*
