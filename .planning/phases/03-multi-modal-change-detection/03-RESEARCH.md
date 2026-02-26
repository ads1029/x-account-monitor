# Phase 3: Multi-Modal Change Detection - Research

**Researched:** 2026-02-24
**Domain:** Rendered-page capture and meaningful change detection for text/image/video content
**Confidence:** MEDIUM-HIGH

## User Constraints

- No `CONTEXT.md` exists for this phase, so there are no additional locked decisions beyond roadmap and requirements.
- Must satisfy `CAPT-01`, `CAPT-02`, `CAPT-03`, `CAPT-04`, and `CAPT-05` exactly as defined in `.planning/REQUIREMENTS.md`.
- Phase goal is explicit: detect meaningful account-page changes from rendered X content, not static-source noise.
- Respect roadmap boundaries: Phase 3 delivers detection quality; evidence artifact packaging/timeline UX belongs to Phase 4.
- Preserve Phase 2 reliability semantics: poll runs and retries remain authoritative; detection plugs into `pollTarget` execution.

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| CAPT-01 | User can monitor dynamic X page content that requires browser rendering | Playwright browser-capture pipeline, deterministic readiness contract, semantic validity checks before extraction |
| CAPT-02 | User can detect text updates on the target account page | Canonical text extraction model (normalized strings + stable ordering), hash/diff comparison against prior baseline |
| CAPT-03 | User can detect image-related updates on the target account page | Media manifest extraction (`type=image`, stable URL normalization) plus optional screenshot/pixel fallback thresholding |
| CAPT-04 | User can detect video-related updates on the target account page | Video manifest extraction (`type=video`, poster/src/duration-like fields where present) and inclusion in canonical fingerprint |
| CAPT-05 | User can avoid creating a new event when no meaningful content change is detected | Decision-gated change detector with ignore rules for volatile fields and `didChange=false` on no-op snapshots |
</phase_requirements>

## Summary

Phase 3 should be planned as a deterministic capture-and-diff layer inserted behind the existing `pollTarget` contract. Today, the worker expects `pollTarget(targetId) => { didChange }` (`src/polling/pollWorker.ts`), which is a clean seam: implement rendered capture, canonical extraction, and change decision internally, then return a reliable boolean to the existing poll ledger.

The key planning decision is to compare canonical account state, not raw HTML. Raw `page.content()` diffs are noisy because dynamic pages contain volatile markup and request-timing churn. For this phase, define one canonical snapshot schema (text blocks + media descriptors + stable ordering), compute a fingerprint, compare with prior fingerprint, and mark change only when canonical fields differ materially.

Scope discipline matters: Phase 3 should produce high-confidence change/no-change decisions for text/image/video and a minimal structured diff payload for future use, but should not expand into full evidence artifact workflows (Phase 4). Keep this phase focused on detection correctness and false-positive suppression.

**Primary recommendation:** Implement a Playwright-based capture pipeline that emits canonical text/media snapshots and a deterministic fingerprint decision (`didChange`) while explicitly ignoring known volatile noise fields.

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Playwright | 1.x (current line in docs) | Render dynamic X pages and extract post-render DOM/media state | Official APIs cover navigation, locator-based extraction, screenshot capture, network observation, and stable automation primitives |
| TypeScript | 5.x | Typed snapshot/diff contracts | Prevents drift between extractor, detector, and poll worker return shape |
| BullMQ + existing polling worker | current repo (`bullmq` 5.x) | Execution substrate for periodic checks | Already in place from Phase 2; detection should plug into `pollTarget` without queue redesign |
| Vitest | 3.x (`package.json`) | Unit/integration tests for diff correctness | Existing project test framework and conventions |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| pixelmatch | 7.x | Pixel-level visual diff on normalized screenshots | Use only as fallback signal when media DOM fields are ambiguous or unstable |
| Node `crypto` | Node 24 runtime | Fingerprint hashing (`sha256`) | Always for canonical snapshot fingerprint generation |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Playwright capture | Static HTTP fetch + HTML parsing | Faster but fails CAPT-01 on JS-rendered/lazy-loaded content |
| Canonical snapshot hashing | Raw full-HTML hash | Simpler but high false-positive rate; conflicts with CAPT-05 |
| DOM media-only compare | Full screenshot pixel compare on every run | Better visual coverage but much higher CPU/storage and more noise from cosmetic shifts |

**Installation:**
```bash
npm install playwright pixelmatch
```

## Architecture Patterns

### Recommended Project Structure
```text
src/
├── capture/                    # Playwright browser/session + readiness + extraction
├── detection/                  # canonical snapshot, fingerprinting, meaningful-change rules
├── polling/                    # existing worker + pollTarget integration seam
└── polling/__tests__/          # detector and poll integration coverage
```

### Pattern 1: Deterministic Render Contract
**What:** Define explicit readiness checks before extraction (target profile/timeline container present, overlays handled, semantic validity pass).
**When to use:** Every rendered poll run for CAPT-01.
**Example:**
```typescript
// Source: https://playwright.dev/docs/locators
// Source: https://playwright.dev/docs/actionability
await page.goto(targetUrl, { waitUntil: "domcontentloaded" });
await page.locator("main").waitFor({ state: "visible" });

const timeline = page.locator('[data-testid="primaryColumn"]');
await timeline.waitFor({ state: "visible" });

// If semantic markers are missing, classify capture invalid instead of no-change.
```

### Pattern 2: Canonical Multi-Modal Snapshot
**What:** Extract normalized text/media records and sort deterministically before hashing.
**When to use:** Every successful capture prior to change decision.
**Example:**
```typescript
type CanonicalPost = {
  stableId: string;
  text: string;
  media: Array<{ kind: "image" | "video"; key: string }>;
};

type CanonicalSnapshot = {
  handle: string;
  posts: CanonicalPost[];
};
```

### Pattern 3: Meaningful-Change Gate
**What:** Compare current vs baseline canonical snapshot and return `didChange` only for meaningful deltas.
**When to use:** CAPT-05 no-noise decision boundary.
**Example:**
```typescript
const changed = currentFingerprint !== previousFingerprint;
return {
  didChange: changed,
  reason: changed ? "canonical-fingerprint-delta" : "no-meaningful-delta",
};
```

### Anti-Patterns to Avoid
- **Raw HTML equality as signal:** causes false alerts from dynamic runtime noise.
- **Treating invalid captures as no-change:** hides blocked/session/challenge failures and corrupts trust.
- **One giant diff rule with no modality boundaries:** text/image/video regressions become hard to isolate and test.
- **Hard-coding brittle selectors everywhere:** prefer a centralized selector strategy and fallback hierarchy.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Browser rendering engine | Custom Chromium DevTools wrapper | Playwright `browser/context/page` APIs | Mature waiting/locator/network APIs and less flake risk |
| Visual diff math | Custom per-pixel loop | `pixelmatch` | Handles anti-aliasing and threshold tuning with proven behavior |
| Fingerprint algorithm | Ad-hoc string compare pipeline | Deterministic JSON serialization + `sha256` | Stable, testable, and easy to reason about |
| Retry semantics around transient rendering failures | Custom recursive retry timers in detector | Existing BullMQ retry/backoff worker model | Keeps reliability policy centralized in queue layer |

**Key insight:** Phase 3 success depends more on deterministic extraction contracts than algorithm complexity; use existing libraries and spend design effort on canonicalization rules.

## Common Pitfalls

### Pitfall 1: Capture completes before dynamic content stabilizes
**What goes wrong:** Same unchanged profile yields different extracted state between runs.
**Why it happens:** Naive `goto` followed by immediate extraction.
**How to avoid:** Enforce readiness contract with visible locator checks and semantic validation.
**Warning signs:** Flapping `didChange=true`/`false` with no user-visible updates.

### Pitfall 2: Volatile fields pollute canonical snapshot
**What goes wrong:** Frequent false positives from counts/timestamps/query params.
**Why it happens:** Snapshot includes unstable UI metadata.
**How to avoid:** Normalize/strip volatile fields, normalize URLs, and sort lists deterministically.
**Warning signs:** Diffs dominated by tiny metadata changes rather than post/media identity changes.

### Pitfall 3: Media extraction misses video/image distinctions
**What goes wrong:** CAPT-03/04 pass intermittently and regress silently.
**Why it happens:** Detector tracks only text or only generic media URLs.
**How to avoid:** Preserve modality in schema (`kind=image|video`) and test per-modality fixtures.
**Warning signs:** Text updates detected reliably while media-only updates are missed.

### Pitfall 4: No baseline lifecycle strategy
**What goes wrong:** First run, disabled/re-enabled target, and retry scenarios produce inconsistent change decisions.
**Why it happens:** Baseline fingerprint storage/update rules are implicit.
**How to avoid:** Define baseline transitions explicitly (bootstrap baseline, update on accepted run, keep on failed capture).
**Warning signs:** First successful run incorrectly marked as change or repeated duplicate changes after retries.

## Code Examples

Verified patterns from official sources:

### Render + Extract + Screenshot Buffer
```typescript
// Source: https://playwright.dev/docs/screenshots
await page.goto(url, { waitUntil: "domcontentloaded" });
await page.locator("main").waitFor({ state: "visible" });

const screenshotBuffer = await page.screenshot();
const html = await page.content();
```

### Response-anchored readiness for dynamic sections
```typescript
// Source: https://playwright.dev/docs/network
const timelineResponse = page.waitForResponse((response) =>
  response.url().includes("/UserTweets") || response.url().includes("/Timeline"),
);

await page.goto(url);
await timelineResponse;
```

### Pixelmatch fallback compare
```typescript
// Source: https://github.com/mapbox/pixelmatch
const diffPixels = pixelmatch(imgA, imgB, diff, width, height, {
  threshold: 0.1,
});
const visuallyChanged = diffPixels > pixelThreshold;
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Hash raw fetched HTML | Render page + extract canonical structured state | Modern dynamic SPAs; current Playwright-centric monitoring practice | Major false-positive reduction, better CAPT-05 performance |
| CSS/XPath-heavy brittle selectors | Locator-first, user-facing/contract selectors | Playwright locator guidance | Better stability across UI changes |
| Single-modality text-only monitor | Multi-modal schema (text + image + video descriptors) | Needed for content-rich feeds | Meets CAPT-02/03/04 with one detector pipeline |

**Deprecated/outdated:**
- Static-source-only polling for X-like dynamic pages is not sufficient for CAPT-01.

## Open Questions

1. **What exact canonical fields should define “meaningful” text changes?**
   - What we know: CAPT-02 and CAPT-05 require high-signal textual detection.
   - What's unclear: Whether to include profile-level metadata (bio/name) in this phase or focus on timeline posts only.
   - Recommendation: Start with timeline post text + stable identifiers; add profile metadata behind explicit rule flags.

2. **Should pixel-based diff be mandatory or fallback-only in Phase 3?**
   - What we know: DOM/media-manifest comparison is cheaper and more deterministic.
   - What's unclear: How often X media DOM fields are missing/unstable in real runs.
   - Recommendation: Plan fallback-only pixel diff, enabled per target when manifest confidence is low.

3. **Where does Phase 3 baseline live before Phase 4 evidence schema lands?**
   - What we know: Current repositories are in-memory (`PollRunRepository`, `TargetRepository`) and still useful for phase progression.
   - What's unclear: Whether durable baseline persistence is expected now or can remain minimal until Phase 4.
   - Recommendation: Implement a minimal baseline repository interface now with in-memory default and persistence-ready adapter boundary.

## Sources

### Primary (HIGH confidence)
- https://playwright.dev/docs/screenshots - screenshot API, full-page/element capture, buffer usage.
- https://playwright.dev/docs/locators - locator-first resilient extraction patterns.
- https://playwright.dev/docs/actionability - auto-wait/actionability model for stable interactions.
- https://playwright.dev/docs/network - request/response observation and `waitForResponse` patterns for dynamic readiness.
- https://playwright.dev/docs/api/class-page#page-content - full HTML content API semantics.
- https://github.com/mapbox/pixelmatch - pixel diff API, thresholds, anti-aliased-pixel handling.

### Secondary (MEDIUM confidence)
- `.planning/REQUIREMENTS.md` - CAPT-01..05 requirement semantics and scope boundaries.
- `.planning/ROADMAP.md` - Phase 3 goal/success criteria and dependency on Phase 2.
- `.planning/STATE.md` - continuity constraints from completed Phase 2 implementation.
- `src/polling/pollWorker.ts` - integration seam (`pollTarget` result currently only requires `didChange`).
- `src/polling/pollRunRepository.ts` - current run ledger behavior and `lastChangeTime` projection coupling.
- `.planning/research/STACK.md`, `.planning/research/ARCHITECTURE.md`, `.planning/research/PITFALLS.md` - project-level research priors.

### Tertiary (LOW confidence)
- https://help.x.com/en/rules-and-policies/x-automation - policy context was referenced in project research, but direct fetch returned 403 in this session; re-validate manually before production policy decisions.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - Playwright/pixelmatch capabilities are directly documented and align with current repository stack.
- Architecture: MEDIUM-HIGH - strong fit to requirements and current code seams, but canonical-field specifics still need implementation validation.
- Pitfalls: MEDIUM - patterns are well-known, but real X page variability should be validated with fixture captures.

**Research date:** 2026-02-24
**Valid until:** 2026-03-10
