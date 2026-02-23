# Feature Research

**Domain:** X account update monitoring and change archival
**Researched:** 2026-02-24
**Confidence:** MEDIUM

## Feature Landscape

### Table Stakes (Users Expect These)

Features users assume exist. Missing these = product feels incomplete.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Scheduled account polling (3-5 minute cadence) | Baseline expectation for "monitoring" products is configurable recurring checks. | LOW | Must support per-account interval and jitter to avoid synchronized spikes. |
| Reliable page rendering for dynamic content | X profile/media surfaces are JS-driven; static fetches miss updates. | MEDIUM | Use headless browser rendering and wait conditions before extraction. |
| Multi-modal change detection (text/image/video) | Users expect one monitor to catch profile text edits plus media post changes. | HIGH | Detect from both structured fields (post text, media keys, edit IDs) and visual snapshots. |
| Change-only evidence capture | Core user value is "leave evidence when changed," not archive every poll. | MEDIUM | Persist only on detected deltas: screenshot + extracted state + timestamps. |
| Before/after diff view and event timeline | Competitors treat version history and diff as core UX, not add-on. | MEDIUM | Show textual diff and visual compare side-by-side with event metadata. |
| Alerting and delivery integrations | Monitoring without actionable alerts is considered incomplete. | LOW | At minimum: email/webhook; later add Slack/Telegram. Include deep link to evidence record. |
| Failure handling and retry logic | Monitoring tools are expected to survive transient failures. | MEDIUM | Retries, timeout classes, captchas/blocks signal, and explicit "check failed" state. |

### Differentiators (Competitive Advantage)

Features that set the product apart. Not required, but valuable.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Dual-source detection (X API + rendered page fallback) | Reduces false negatives when either API access or rendering path is degraded. | HIGH | Primary on API fields; fallback to browser DOM/visual diff when API unavailable. |
| Forensic evidence bundle (hash + signed manifest + optional WARC) | Makes captures defensible for legal/compliance workflows, not just "screenshots." | HIGH | Include SHA-256 per artifact, capture time, source URL, and immutable event ID. |
| Edit-chain aware post tracking | Distinguishes new posts vs edited posts, critical for narrative integrity. | MEDIUM | Use `edit_history_tweet_ids` and `edit_controls` to track content evolution. |
| Noise suppression and semantic change scoring | Reduces alert fatigue from cosmetic/layout churn. | HIGH | Classify delta severity (critical/content vs cosmetic) before notifying. |
| Coverage health dashboard | Improves operator trust by exposing blind spots and staleness in near real-time. | MEDIUM | Surface last successful poll, failure rate, blocked sessions, and backlog age. |

### Anti-Features (Commonly Requested, Often Problematic)

Features that seem good but create problems.

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| "Monitor everything every minute" default | Feels "more real-time" and safer. | High cost, higher block risk, and noisy duplicates; weak signal-to-noise. | Keep 3-5 minute default with adaptive burst mode after a detected change. |
| Full media downloading/transcoding for every video | Users want complete archives. | Storage and processing explode quickly; legal/compliance risk increases. | Capture player state, media metadata, thumbnail/frame evidence, and canonical URLs by default. |
| Multi-platform support in v1 (X + Instagram + others) | Appears to expand market quickly. | Delays reliability on core X use case and multiplies anti-bot complexity. | Ship X-first reliability, then add connectors after detection quality KPI is met. |
| Automated interaction actions (like/reply/repost) | Some users ask for growth automation. | Violates product purpose and increases policy/account risk. | Keep product read-only monitoring and evidence capture only. |

## Feature Dependencies

```
[Reliable page rendering]
    +--requires--> [Scheduled account polling]

[Multi-modal change detection]
    +--requires--> [Reliable page rendering]
                       +--requires--> [Failure handling and retry logic]

[Change-only evidence capture]
    +--requires--> [Multi-modal change detection]

[Before/after diff view and event timeline]
    +--requires--> [Change-only evidence capture]

[Alerting and delivery integrations]
    +--requires--> [Change-only evidence capture]

[Forensic evidence bundle]
    +--enhances--> [Change-only evidence capture]

[Noise suppression and semantic change scoring]
    +--enhances--> [Alerting and delivery integrations]

["Monitor everything every minute"]
    +--conflicts--> [Reliability under platform limits]
```

### Dependency Notes

- **Multi-modal change detection requires reliable rendering:** X content is often JS-rendered, so extraction quality depends on browser-ready page state.
- **Evidence capture requires accurate detection:** if detection is weak, evidence is either missing (false negative) or wasteful/noisy (false positive).
- **Diff timeline requires normalized evidence schema:** before/after comparisons are only trustworthy when every event stores consistent artifacts.
- **Aggressive polling conflicts with reliability:** request pressure and anti-bot protections reduce long-run monitor quality.

## MVP Definition

### Launch With (v1)

Minimum viable product - what's needed to validate the concept.

- [ ] Scheduled account polling (3-5 minutes) - directly matches core requirement and expected responsiveness.
- [ ] Multi-modal detection for text/image/video changes - validates that monitoring catches the target update types.
- [ ] Change-only evidence capture (screenshot + normalized state JSON + timestamp) - proves "change happens -> evidence exists".
- [ ] Basic alerting (email or webhook) - closes loop from detection to user action.
- [ ] Event timeline with before/after diff - lets users quickly verify what changed.

### Add After Validation (v1.x)

Features to add once core is working.

- [ ] Edit-chain aware tracking - add after stable post-level detection to reduce complexity in initial pipeline.
- [ ] Coverage health dashboard - add when monitor count grows and operations visibility becomes bottleneck.
- [ ] Noise suppression scoring - add when users report alert fatigue.

### Future Consideration (v2+)

Features to defer until product-market fit is established.

- [ ] Forensic evidence bundle with signatures and optional WARC export - valuable but implementation-heavy for early validation.
- [ ] Dual-source API+render fusion engine - strong reliability upside, but higher architecture and maintenance cost.

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Scheduled account polling (3-5 min) | HIGH | LOW | P1 |
| Multi-modal detection (text/image/video) | HIGH | HIGH | P1 |
| Change-only evidence capture | HIGH | MEDIUM | P1 |
| Basic alerting (email/webhook) | HIGH | LOW | P1 |
| Event timeline + diff | HIGH | MEDIUM | P1 |
| Edit-chain aware tracking | MEDIUM | MEDIUM | P2 |
| Coverage health dashboard | MEDIUM | MEDIUM | P2 |
| Noise suppression scoring | MEDIUM | HIGH | P2 |
| Forensic evidence bundle | HIGH | HIGH | P3 |
| Dual-source API+render fusion | HIGH | HIGH | P3 |

**Priority key:**
- P1: Must have for launch
- P2: Should have, add when possible
- P3: Nice to have, future consideration

## Competitor Feature Analysis

| Feature | Competitor A (Visualping) | Competitor B (Distill.io / changedetection.io) | Our Approach |
|---------|----------------------------|--------------------------------------------------|--------------|
| Visual/text change detection | Strong visual compare and highlighted screenshot diffs | Strong selector-based monitoring, conditions, and history | Combine structured X-object detection with visual fallback. |
| Version history | Keeps change history for monitored pages | Explicit version history and diffing | Event-first evidence timeline optimized for X account changes. |
| Alerting | Email + integrations + team workflows | Email/SMS/apps/webhooks via integrations | Start with email/webhook, keep integration interface extensible. |
| Dynamic content support | Monitors dynamic pages (SaaS focus) | Browser-based/dynamic page support with browser steps | Render X pages reliably with deterministic wait/capture rules. |
| Compliance-grade archival | Not primary positioning | Partial (history), not full legal chain-of-custody by default | Add optional hash-signed evidence bundle and exportable archive manifest. |

## Sources

- X API data fields and media/edit metadata: https://docs.x.com/x-api/fundamentals/data-dictionary (HIGH)
- X post edit behavior and edit history fields: https://docs.x.com/x-api/fundamentals/edit-posts.md (HIGH)
- X API rate limits and polling constraints: https://docs.x.com/x-api/fundamentals/rate-limits.md (HIGH)
- X compliance streams for delete/edit/profile modification events: https://docs.x.com/x-api/compliance/streams/introduction.md (HIGH)
- X developer policy (offline storage must reflect current state): https://docs.x.com/developer-terms/policy (HIGH)
- Visualping product capabilities (alerts, before/after compare, social profile monitoring): https://visualping.io/ (MEDIUM)
- Distill.io capabilities (custom frequency, version history, alerts): https://distill.io/ (MEDIUM)
- changedetection.io capabilities (selectors, browser steps, screenshot notifications): https://raw.githubusercontent.com/dgtlmoon/changedetection.io/master/README.md (MEDIUM)
- Social media compliance archive expectations (tamper-proof, timestamp, hash, edit/delete capture): https://www.pagefreezer.com/products/social-media-archiving/ (MEDIUM)
- WARC standard for archival packaging concepts: https://iipc.github.io/warc-specifications/specifications/warc-format/warc-1.1/ (MEDIUM)

---
*Feature research for: X account update monitoring and change archival*
*Researched: 2026-02-24*
