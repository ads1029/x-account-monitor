# Phase 4: Evidence Timeline and Traceability - Research

**Researched:** 2026-02-24
**Domain:** Change-event evidence packaging, before/after traceability, and timeline query design
**Confidence:** MEDIUM-HIGH

## User Constraints

- No `CONTEXT.md` exists for this phase directory, so there are no additional locked decisions beyond roadmap and requirements.
- Must satisfy `EVID-01`, `EVID-02`, `EVID-03`, `EVID-04`, and `EVID-05` exactly as defined in `.planning/REQUIREMENTS.md`.
- Phase 4 depends on Phase 3 outputs, so planning must assume detector/capture contracts from `03-01/02/03-PLAN.md`.
- Preserve Phase 2 reliability semantics: retries and failure recording remain authoritative; evidence creation must happen only on accepted change outcomes.
- Keep scope discipline: this phase delivers evidence + timeline traceability, not notifications (Phase 5) and not compliance-grade WARC export bundles (v2/Phase 6 direction).

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| EVID-01 | User can automatically save a screenshot when a change is detected | Add a change-event write path that always persists screenshot artifact metadata on `didChange=true`.
| EVID-02 | User can choose full-page snapshot/archive mode as evidence format for detected changes | Introduce per-target evidence mode (`screenshot` vs `full-page-archive`) and use Playwright `fullPage` + `page.content()` capture APIs when archive mode is selected.
| EVID-03 | User can view before/after diff information for each detected change event | Persist structured diff summary (`added/removed/updated`, modality reasons, fingerprint delta) with each event.
| EVID-04 | User can browse a chronological timeline of all detected change events | Add timeline repository/query API sorted by event timestamp descending with stable tie-break (`id`).
| EVID-05 | User can open each event with timestamp and source metadata for traceability | Store event envelope fields: target id, source URL/handle, capture timestamp UTC, artifact hashes/keys, and detector reason metadata.
</phase_requirements>

## Summary

Phase 4 should be planned as a new, explicit `change event` layer that sits between Phase 3 detection and Phase 5 alerts. Right now the worker stores run-level outcomes in `PollRunRepository` (`didChange`, timestamps, failures), but no event model exists for evidence artifacts or human review. The planning focus should be: when `didChange=true`, create one immutable event record with evidence pointers and diff payload, and keep run telemetry separate.

The lowest-risk implementation path is to preserve the current worker contract surface (`didChange`) while extending it with optional event payload metadata from `pollTarget` orchestration. This avoids rewriting retry logic in `src/polling/pollWorker.ts` and keeps failure semantics consistent. Event persistence can start with in-memory repository patterns (matching existing repo style) but must define storage boundaries now so Phase 6 local archive upgrades do not require API/schema rewrites.

For requirements fit, treat evidence as a bundle: screenshot (always on change), optional full-page archive payload, before/after diff summary, and immutable trace metadata. The timeline and event-detail API should read from the event repository, not infer history from poll runs.

**Primary recommendation:** Plan Phase 4 around an immutable `ChangeEvent` domain model (artifact metadata + diff + source provenance) written only on meaningful change and queried through dedicated timeline/detail endpoints.

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Playwright | 1.x | Screenshot and full-page archive evidence capture | Official API supports full-page screenshots, buffer capture, and HTML content extraction needed by EVID-01/EVID-02.
| TypeScript | 5.9.x (`package.json`) | Typed change-event/evidence contracts | Prevents drift between capture, detector, repository, and API DTOs.
| Fastify | 5.6.x (`package.json`) | Timeline and event-detail HTTP routes | Existing API framework in repo; no need for a new web stack.
| Vitest | 3.2.x (`package.json`) | Event write/read and diff serialization tests | Existing test framework and command patterns.

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| Node `crypto` | Node 24 runtime | Artifact digest (`sha256`) for traceability metadata | Always for artifact integrity fields on event records.
| Node `fs/promises` | Node 24 runtime | Local evidence artifact persistence adapter | Use when moving from in-memory-only artifacts to local files.
| `jsondiffpatch` (optional) | current | Human-readable nested diff rendering | Use only if Phase 3 detector diff payload is insufficient for EVID-03 UI/API clarity.

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Dedicated change-event repository | Reconstruct from `PollRunRepository` | Simpler short-term but fails EVID-03/04/05 fidelity and mixes telemetry with evidence.
| Immutable artifact keys | Mutable `latest.png` files | Easier writes but breaks traceability and reproducibility.
| Store full raw snapshots per event | Store only summarized diff + artifact pointers | Raw snapshots improve forensic depth but increase storage/cost; summary+pointers is better v1 balance.

**Installation:**
```bash
npm install playwright
```

If richer structured diff output is needed:
```bash
npm install jsondiffpatch
```

## Architecture Patterns

### Recommended Project Structure
```text
src/
├── evidence/                      # change-event model, evidence write adapters, diff payload mapping
├── polling/                       # pollTarget + worker integration seam (unchanged retry semantics)
├── api/routes/                    # timeline/event detail endpoints
└── polling/__tests__/             # worker + event integration tests
```

### Pattern 1: Change-Event Candidate Contract
**What:** Extend poll-target orchestration to emit optional `changeEventCandidate` only when change is meaningful.
**When to use:** Immediately after Phase 3 detector decision inside poll execution.
**Example:**
```typescript
type PollTargetResult = {
  didChange: boolean;
  changeEventCandidate?: {
    detectedAt: string;
    sourceUrl: string;
    beforeFingerprint: string | null;
    afterFingerprint: string;
    diff: unknown;
    evidence: {
      screenshotPng: Buffer;
      fullPageHtml?: string;
    };
  };
};
```

### Pattern 2: Decision-Gated Evidence Write
**What:** Persist artifacts and event metadata only when `didChange=true` and candidate exists.
**When to use:** Worker success path after detection decision.
**Example:**
```typescript
if (result.didChange && result.changeEventCandidate) {
  await changeEventRepository.record(result.changeEventCandidate);
}

pollRunRepository.recordSuccessfulRun({
  targetId,
  startedAt,
  finishedAt,
  attemptsMade,
  didChange: result.didChange,
});
```

### Pattern 3: Evidence Mode Strategy
**What:** Resolve per-target evidence mode and produce a normalized artifact envelope.
**When to use:** Before writing event artifacts.
**Example:**
```typescript
// Source: https://playwright.dev/docs/screenshots
const screenshot = await page.screenshot({ fullPage: mode === "full-page-archive" });

// Source: https://playwright.dev/docs/api/class-page#page-content
const html = mode === "full-page-archive" ? await page.content() : undefined;
```

### Pattern 4: Timeline-First Event Query
**What:** Event repository provides timeline listing + detail lookup; ordering is explicit and deterministic.
**When to use:** `GET /events` and `GET /events/:id` routes.
**Example:**
```typescript
const timeline = events
  .filter((event) => event.targetId === targetId)
  .sort((a, b) => {
    const byTime = Date.parse(b.detectedAt) - Date.parse(a.detectedAt);
    return byTime !== 0 ? byTime : b.id - a.id;
  });
```

### Anti-Patterns to Avoid
- **Using poll runs as timeline records:** poll telemetry and evidence events have different semantics.
- **Writing artifacts before confirming meaningful change:** violates "change-only evidence" product value.
- **Storing only image path with no hash/metadata:** fails EVID-05 traceability.
- **Event IDs based on timestamps only:** risks collisions under retries/concurrency.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Screenshot rendering | Custom headless screenshot tooling | Playwright screenshot APIs | Stable cross-browser capture primitives already exist.
| Full-page archive capture | Manual DOM stitching scripts | Playwright `fullPage` screenshot + `page.content()` | Less brittle and directly aligned with EVID-02.
| Artifact integrity checks | Ad-hoc checksum strings | Node `crypto` SHA-256 | Deterministic and standard for trace metadata.
| Timeline sorting/filtering | Client-only reconstruction from mixed records | Server-side event repository query methods | Keeps chronology deterministic and API-friendly.

**Key insight:** Phase 4 complexity is domain modeling (event immutability + provenance), not image capture mechanics. Reuse Playwright/Node primitives and spend effort on event contract boundaries.

## Common Pitfalls

### Pitfall 1: Duplicated events from retries
**What goes wrong:** One real change appears as multiple timeline entries.
**Why it happens:** Worker retries re-write event without idempotency key.
**How to avoid:** Introduce deterministic uniqueness key (`targetId + afterFingerprint + detectedAtBucket`) and repository-level de-dup rules.
**Warning signs:** Same diff hash repeated across adjacent event IDs.

### Pitfall 2: Missing before-state in diff payload
**What goes wrong:** Event detail cannot explain "what changed", only that change occurred.
**Why it happens:** Detector output saves after-snapshot only.
**How to avoid:** Require both before and after references (fingerprints plus summarized delta fields) in event schema.
**Warning signs:** Timeline entries show generic reason strings with empty diff blocks.

### Pitfall 3: Traceability metadata drift
**What goes wrong:** Artifacts exist but cannot be tied confidently to source/collector/time.
**Why it happens:** Metadata fields are optional or inconsistent across modes.
**How to avoid:** Make source URL, normalized handle, UTC timestamp, artifact hash, and collector version required in DTO.
**Warning signs:** Null metadata fields in successful changed events.

### Pitfall 4: Archive mode changes detector semantics
**What goes wrong:** Switching to full-page mode changes detection behavior unexpectedly.
**Why it happens:** Capture mode and canonical diff logic become tightly coupled.
**How to avoid:** Keep detector input contract stable; evidence mode should affect artifact breadth only, not change decision rules.
**Warning signs:** Same content reports different `didChange` by mode.

## Code Examples

Verified patterns from official sources:

### Full-page screenshot evidence capture
```typescript
// Source: https://playwright.dev/docs/screenshots
const screenshotBuffer = await page.screenshot({
  fullPage: true,
});
```

### Archive-mode HTML payload capture
```typescript
// Source: https://playwright.dev/docs/api/class-page#page-content
const htmlSnapshot = await page.content();
```

### Event trace metadata envelope
```typescript
import { createHash } from "node:crypto";

const screenshotSha256 = createHash("sha256")
  .update(screenshotBuffer)
  .digest("hex");
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Poll-level `didChange` boolean only | Dedicated change-event model with diff and artifact pointers | Needed at Phase 4 for user-facing evidence browsing | Enables timeline UX and traceability APIs.
| Screenshot-only without provenance | Evidence bundle with metadata hashes and source/timestamp context | Standard practice for auditable monitoring | Improves trust and replay/debug capability.
| Ad-hoc latest-state inspection | Chronological timeline + event detail retrieval | Required for EVID-04/EVID-05 user workflows | Supports investigation and downstream alerts.

**Deprecated/outdated:**
- Using `PollRunRepository` as the primary history source for user evidence review is insufficient after Phase 3.

## Open Questions

1. **What should be the exact per-target evidence mode configuration surface?**
   - What we know: EVID-02 requires user-selectable full-page snapshot/archive mode.
   - What's unclear: whether mode belongs on target config (`TargetRepository`) or request-time override.
   - Recommendation: Add mode to target config for deterministic polling behavior; avoid per-request mode toggles.

2. **How detailed should EVID-03 diff payload be in v1?**
   - What we know: Must show before/after information for each event.
   - What's unclear: summary-only vs full field-level patch representation.
   - Recommendation: ship summary + modality reasons first; keep extensible `diffDetails` object for richer rendering later.

3. **What persistence boundary is required in this phase?**
   - What we know: current repositories are in-memory, but timeline value increases with durability.
   - What's unclear: whether phase acceptance expects restart-safe event history now.
   - Recommendation: define repository interface + in-memory impl in Phase 4, then add file/object storage adapter in follow-up without API contract changes.

## Sources

### Primary (HIGH confidence)
- https://playwright.dev/docs/screenshots - verified screenshot API, full-page capture option, and buffer capture mode.
- https://playwright.dev/docs/api/class-page#page-content - verified full HTML snapshot API for archive mode.

### Secondary (MEDIUM confidence)
- `.planning/REQUIREMENTS.md` - EVID-01..05 requirement definitions and phase mapping.
- `.planning/ROADMAP.md` - Phase 4 goal, dependency, and success criteria.
- `.planning/STATE.md` - phase sequencing and reliability constraints from prior phases.
- `.planning/phases/03-multi-modal-change-detection/03-RESEARCH.md` - detector/capture contracts and boundaries with evidence phase.
- `.planning/phases/03-multi-modal-change-detection/03-01-PLAN.md`, `.planning/phases/03-multi-modal-change-detection/03-02-PLAN.md`, `.planning/phases/03-multi-modal-change-detection/03-03-PLAN.md` - expected Phase 3 artifacts and integration seams.
- `src/polling/pollWorker.ts` - current worker contract and retry/failure behavior.
- `src/polling/pollRunRepository.ts` - current run ledger shape and limits for timeline/evidence use.
- `src/api/routes/targets.ts` - existing API route patterns and status/failed-check boundaries.

### Tertiary (LOW confidence)
- `jsondiffpatch` package usage for human-readable diffs is ecosystem-common but not yet validated against this repo's exact payload shape.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - Playwright/TypeScript/Fastify/Vitest are already in or aligned with current project and official docs.
- Architecture: MEDIUM-HIGH - event-model recommendation aligns strongly with requirements, but exact Phase 3 implementation outputs are not yet executed in this repo.
- Pitfalls: MEDIUM - risks are clear from current architecture and known patterns, but idempotency behavior needs real integration tests once Phase 3 code lands.

**Research date:** 2026-02-24
**Valid until:** 2026-03-10
