# Pitfalls Research

**Domain:** X account update monitoring and change archival (3-5 minute polling)
**Researched:** 2026-02-24
**Confidence:** MEDIUM

## Critical Pitfalls

### Pitfall 1: Building on prohibited access patterns

**What goes wrong:**
The monitor relies on website scripting/scraping paths that violate platform terms, then gets throttled, blocked, or suspended after initial success.

**Why it happens:**
Teams optimize for fast prototype delivery and treat policy as legal paperwork instead of a core system dependency.

**How to avoid:**
Define a compliance gate in Phase 1: approved data acquisition method, explicit allowed interfaces, legal review sign-off, and a technical kill switch if challenge/block rate spikes.

**Warning signs:**
- Sudden increase in login/challenge pages in captures.
- Repeated 403/429-like behavior or unexplained blank/partial pages.
- Monitoring only works from a "warmed" session and fails after account/device changes.

**Phase to address:**
Phase 1 - Compliance and acquisition design.

---

### Pitfall 2: Treating dynamic profile pages as static HTML

**What goes wrong:**
The system captures before content stabilizes (lazy media, overlays, late requests), causing false "changes" and missed real updates.

**Why it happens:**
Polling systems often use naive `goto + screenshot + hash` flow without explicit readiness contracts.

**How to avoid:**
Create a deterministic capture contract: wait for stable target locators, track key network responses, block known noisy surfaces, and retry capture when readiness checks fail.

**Warning signs:**
- Same profile captured twice within minutes yields different hashes with no real account activity.
- Screenshots intermittently include popups or partial feed rendering.
- Diffs correlate with frontend layout shifts rather than post changes.

**Phase to address:**
Phase 2 - Deterministic capture pipeline.

---

### Pitfall 3: Diffing noisy fields instead of canonical state

**What goes wrong:**
The detector compares volatile fields (view counts, timestamps rendered differently, CDN query params), generating alert fatigue and reducing trust.

**Why it happens:**
Early versions optimize for speed by hashing whole documents or raw response blobs.

**How to avoid:**
Define a canonical state model per account snapshot: normalized text, ordered media fingerprints, stable post identifiers, and explicit ignore-rules for volatile UI metadata.

**Warning signs:**
- High daily alert volume with low analyst-confirmed change rate.
- Frequent "change-revert-change" patterns on unchanged posts.
- Large diff payloads with tiny human-visible differences.

**Phase to address:**
Phase 3 - Canonical extraction and diff semantics.

---

### Pitfall 4: Evidence that is not forensically defensible

**What goes wrong:**
Only screenshots are stored, without capture metadata, hashing, or chain-of-custody fields, so evidence is hard to verify later.

**Why it happens:**
Teams confuse "human-readable proof" with "verifiable evidence package".

**How to avoid:**
Persist evidence bundles: screenshot, DOM or archive payload, normalized state JSON, capture timestamp (UTC), source URL, collector version, cryptographic hashes, and immutable object key.

**Warning signs:**
- Cannot reproduce a historical detection decision from stored artifacts.
- Same artifact path overwritten by later runs.
- Missing UTC timestamp, timezone, or collector build ID in records.

**Phase to address:**
Phase 4 - Evidence model and archival integrity.

---

### Pitfall 5: Missing idempotency and uniqueness guarantees

**What goes wrong:**
Concurrent polls or retries create duplicate events, duplicate evidence writes, or inconsistent "latest state" pointers.

**Why it happens:**
Scheduler and storage are built independently without a shared idempotency key strategy.

**How to avoid:**
Use deterministic keys (`account_id + canonical_state_hash + observed_at_bucket`), enforce DB uniqueness constraints, and make write-path upserts explicit.

**Warning signs:**
- Same change appears multiple times with different event IDs.
- Duplicate alerts from retried jobs.
- Intermittent unique-constraint errors in production logs.

**Phase to address:**
Phase 4 - Event model, storage constraints, and exactly-once behavior at application level.

---

### Pitfall 6: Poller overlap and silent monitoring gaps

**What goes wrong:**
Runs overlap under load, then backlog grows and effective interval drifts beyond 5 minutes; outages are detected too late.

**Why it happens:**
Teams schedule at fixed cron intervals but do not enforce no-overlap locks, timeout budgets, or gap SLOs.

**How to avoid:**
Implement lease-based single-flight per account, hard execution timeout, queue-based backpressure, and SLO alarms on "max age since last successful capture".

**Warning signs:**
- p95 capture latency exceeds polling interval.
- Queue depth grows while capture success rate looks superficially healthy.
- Long periods with no snapshots but no paging.

**Phase to address:**
Phase 5 - Scheduler reliability and observability.

---

### Pitfall 7: Storage growth and retention debt

**What goes wrong:**
Screenshots and snapshots accumulate without lifecycle policy, causing cost spikes or disk exhaustion that halts captures.

**Why it happens:**
Initial scope says "store only on change," but no retention classes are defined for hot vs. cold evidence.

**How to avoid:**
Set retention tiers up front: hot evidence window, compressed long-term archive, hash-only tombstones for expired artifacts, and automated storage budget alerts.

**Warning signs:**
- Storage cost or disk usage grows faster than change volume.
- Cleanup requires manual scripts.
- Deletes break historical linkage in reports.

**Phase to address:**
Phase 5 - Retention policy and cost controls.

---

### Pitfall 8: Session/auth dependency not modeled as a failure domain

**What goes wrong:**
Monitoring quality collapses when cookies expire, challenge flows appear, or account state changes; system reports "no changes" instead of "capture invalid".

**Why it happens:**
Capture success criteria check HTTP success, not semantic page validity.

**How to avoid:**
Add semantic validity checks (profile handle present, post container count threshold, no challenge markers) and classify results as `valid_capture`, `invalid_capture`, or `blocked`.

**Warning signs:**
- Flatline of changes across all monitored accounts after auth/session events.
- Captures contain login/challenge UI but pipeline marks success.
- Sudden drop in media detection while text detection remains.

**Phase to address:**
Phase 2 initially, hardened in Phase 5.

---

## Technical Debt Patterns

Shortcuts that seem reasonable but create long-term problems.

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Hash full page HTML as change signal | Fast MVP | Constant false positives from volatile markup | MVP spike only (max 1-2 weeks) |
| Screenshot-only archival | Easy to implement | Weak evidentiary value, hard replay/debug | Never for production evidence |
| Single monolithic poller process | Simple deployment | Noisy failures, hard per-account isolation, poor scaling | Small pilot with <10 accounts |
| No uniqueness constraints in DB | Fewer migrations | Duplicates and alert storms during retries | Never |

## Integration Gotchas

Common mistakes when connecting to external services.

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| X acquisition path | Assuming browser scripting is always allowed | Treat terms/policy as hard requirement; secure explicit approved interface before scale |
| Playwright capture | Capturing immediately after navigation | Wait for deterministic readiness and verify semantic validity before evidence write |
| Object storage | Using mutable filenames like `latest.png` | Use immutable content-addressed keys and pointer records for "latest" |

## Performance Traps

Patterns that work at small scale but fail as usage grows.

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Full-page screenshot every cycle | CPU spikes, slow polls, backlog | Capture only on detected candidate change; use bounded viewport + selective full capture | Usually >20-50 accounts on one worker |
| Serial per-account polling | Missed 3-5 minute target | Per-account concurrency control with queue and leases | ~10+ accounts with rich media |
| No checkpoint/maintenance on SQLite WAL | Growing WAL file, slower reads | Configure checkpoints and monitor WAL size | Days to weeks under sustained writes |

## Security Mistakes

Domain-specific security issues beyond general web security.

| Mistake | Risk | Prevention |
|---------|------|------------|
| Storing authenticated session artifacts in plain text | Account takeover, monitoring abuse | Encrypt secrets at rest, isolate runtime identity, rotate frequently |
| Evidence objects without tamper checks | Undetected manipulation of historical records | Store SHA-256 per artifact and verify on read/audit |
| Over-broad operator access to raw captures | Privacy and legal exposure | Role-based access, audit trails, least privilege for evidence retrieval |

## UX Pitfalls

Common user experience mistakes in this domain.

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Alerting on every low-confidence diff | Users ignore alerts | Confidence scoring and thresholded notification policy |
| No "why changed" explanation | Slow triage | Show canonical field-level diff summary + artifact links |
| Hiding capture-invalid states as "no change" | False trust in monitoring | Explicit health states and incident bannering |

## "Looks Done But Isn't" Checklist

Things that appear complete but are missing critical pieces.

- [ ] **Change detection:** Often missing canonicalization rules - verify stable field mapping tests pass.
- [ ] **Evidence archive:** Often missing hash and provenance metadata - verify each artifact has digest + collector version + UTC timestamp.
- [ ] **Scheduler:** Often missing no-overlap guarantee - verify concurrent trigger test cannot produce duplicate runs.
- [ ] **Monitoring health:** Often missing semantic validity checks - verify blocked/challenge captures are classified as failures, not success.
- [ ] **Compliance:** Often missing explicit approved acquisition path - verify policy decision record exists before production rollout.

## Recovery Strategies

When pitfalls occur despite prevention, how to recover.

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Prohibited acquisition path blocked | HIGH | Pause capture, switch to approved interface, re-baseline accounts, document legal/compliance controls |
| Noisy diff model in production | MEDIUM | Freeze notifications, reprocess recent snapshots with canonical rules, backfill corrected events |
| Non-defensible evidence history | HIGH | Start integrity metadata collection immediately, mark legacy evidence as low-trust, re-capture priority targets |
| Duplicate event storms | MEDIUM | Add uniqueness constraints and idempotency keys, dedupe historical events, reset alert queues |

## Pitfall-to-Phase Mapping

How roadmap phases should address these pitfalls.

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| Building on prohibited access patterns | Phase 1 | Compliance checklist signed and tested against enforcement scenarios |
| Dynamic page captured before stability | Phase 2 | Determinism test: repeated captures without account changes produce same canonical hash |
| Noisy/non-canonical diffing | Phase 3 | Precision metric: high confirmed-change ratio on sampled alerts |
| Weak evidence integrity | Phase 4 | Every artifact has immutable key, metadata envelope, and verified digest |
| Missing idempotency/uniqueness | Phase 4 | Retry and overlap tests produce no duplicate business events |
| Poller overlap and silent gaps | Phase 5 | SLO dashboards and alerts for capture freshness and backlog thresholds |
| Retention/cost runaway | Phase 5 | Storage growth stays within defined monthly budget envelope |
| Auth/session silent failure | Phase 2 + 5 | Invalid capture classification rate is visible and alerting works |

## Sources

- X Help Center - Automation rules (updated Oct 2025): https://help.x.com/en/rules-and-policies/x-automation (HIGH)
- X Terms of Service (effective Jan 15, 2026): https://x.com/tos (HIGH)
- Playwright docs - Auto-waiting: https://playwright.dev/docs/actionability (HIGH)
- Playwright docs - Screenshots: https://playwright.dev/docs/screenshots (HIGH)
- Playwright docs - Visual comparisons and screenshot determinism: https://playwright.dev/docs/test-snapshots (HIGH)
- Playwright docs - Network events and service worker gotchas: https://playwright.dev/docs/network (HIGH)
- SQLite docs - WAL behavior and checkpoint starvation: https://sqlite.org/wal.html (HIGH)
- SQLite docs - ON CONFLICT/constraint behavior for idempotent writes: https://sqlite.org/lang_conflict.html (HIGH)
- Library of Congress format note on WARC archival format and ISO 28500 references (updated 2024-04-29): https://www.loc.gov/preservation/digital/formats/fdd/fdd000236.shtml (MEDIUM)

---
*Pitfalls research for: X account monitoring and evidence capture*
*Researched: 2026-02-24*
