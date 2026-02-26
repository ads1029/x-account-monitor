# Phase 6: 增加一个 Phase 来把记录下来的图片变化或其他页面变化，储存为网页、截图或其他保存方式，并记录在本地 - Research

**Researched:** 2026-02-25
**Domain:** Local evidence artifact persistence and traceable on-disk event bundles
**Confidence:** HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
### Capture outputs
- Default artifact set is screenshot plus HTML snapshot.
- Screenshot capture defaults to full-page mode.
- For non-visual page changes, save rendered HTML snapshot as evidence.
- If only part of artifact capture succeeds, keep successful artifacts and record explicit failure notes for missing artifacts.

### Local organization
- Organize evidence top-level by target, then by date.
- Store each change event as one bundled event folder containing artifacts and metadata.
- Use file naming pattern: timestamp + target + artifact type.
- For repeated captures within the same minute, append a sequence suffix to avoid collisions.

### Version history behavior
- History is append-only: each detected change creates a new event.
- Close-together changes remain separate events (no merge).
- No retention pruning in this phase; keep full local history.

### Record detail level
- Minimum record metadata includes timestamp, target identifier/URL, change type, and artifact file paths.
- Record simple change-level tags: visual, content, structural.
- Canonical record format is one JSON file per event.
- Each event record includes a previous-event pointer for the same target.

### Claude's Discretion
- Behavior for unchanged runs (whether to write no-change heartbeat artifacts/records) is left to implementation discretion.

### Deferred Ideas (OUT OF SCOPE)
None — discussion stayed within phase scope.
</user_constraints>

## Summary

Phase 6 should add a file-system persistence layer for change-event evidence without changing the Phase 4/5 event semantics: one meaningful change still produces one immutable event, and alerts still trigger from persisted events only. The major gap in current code is that evidence descriptors are generated (`key`, `hash`, `mimeType`) but no artifact files are actually written locally.

The least-risk approach is introducing a dedicated local evidence storage adapter under `src/evidence/` and wiring it into the existing `pollTarget -> pollWorker -> changeEventRepository` path. This keeps retry, dedupe, and alert behavior intact while adding durable screenshots/HTML and per-event `event.json` metadata bundles.

**Primary recommendation:** Implement an atomic local bundle writer that persists screenshot/html/event metadata in `target/date/event-folder` layout, records partial-capture failures explicitly, and preserves append-only chronology with previous-event pointers.

## Current Codebase Touchpoints

| File | Current Role | Phase 6 Impact |
|------|--------------|----------------|
| `src/capture/renderedPageCapture.ts` | Captures rendered HTML and screenshot metadata (`bytes`, `mimeType`) | Must carry screenshot bytes (or a file/blob handle) so local PNG can actually be written; set screenshot default to full-page. |
| `src/evidence/evidenceArtifactService.ts` | Produces logical artifact descriptors and hashes only | Convert to orchestrate real writes (or delegate to `LocalEvidenceStore`) and include write failures in event metadata. |
| `src/polling/pollTarget.ts` | Builds `changeEventCandidate` with evidence bundle | Keep contract but enrich candidate with persisted local paths and partial-failure notes. |
| `src/polling/pollWorker.ts` | Records events when `didChange=true`; dedupe via deterministic event ID | Keep unchanged; local write should happen before `changeEventRepository.record` to avoid metadata/path drift. |
| `src/evidence/changeEvent.ts` | Event schema lacks local storage and previous-pointer fields | Add local record fields (event folder path, artifact relative paths, previous event pointer, failure notes). |
| `src/evidence/changeEventRepository.ts` | In-memory append-only timeline with dedupe key | Add previous-event lookup support per target and ensure pointer is set on write. |
| `src/api/schemas/events.ts` | Strict response schema for timeline/detail | Extend schema to expose local artifact paths and capture failure notes safely. |

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Playwright | `^1.58.2` | Full-page screenshot + rendered HTML capture | Already used; official APIs directly cover locked outputs (`page.screenshot`, `page.content`). |
| Node `fs/promises` | Node runtime | Local directory creation and artifact writes | Native file persistence primitives, no new storage dependency needed. |
| Node `path` | Node runtime | Safe cross-platform path construction | Prevents brittle string path concat and separator bugs. |
| TypeScript | `^5.9.2` | Immutable storage/event contracts | Keeps event metadata, storage schema, and API DTOs synchronized. |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| Node `crypto` | Node runtime | Artifact/content hash integrity | Keep existing hash behavior for traceability and quick integrity checks. |
| Fastify | `^5.6.0` | Event detail/timeline payload validation | Continue strict schema-first responses after adding local-path metadata. |
| Vitest | `^3.2.4` | Storage and edge-case regression tests | Add deterministic tests for naming, collision suffixing, and partial-capture paths. |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Local filesystem bundle store | SQLite/BLOB storage | More queryability, but unnecessary complexity for this phase's local inspectable-file goal. |
| Event-folder-per-change | Shared flat artifact pool | Slightly less duplication, but weaker manual traceability and harder cleanup/debugging. |
| Storing only screenshot path | Store screenshot + html + JSON record | Screenshot-only is insufficient for non-visual changes and locked decisions require both defaults. |

**Installation:**
```bash
# No new package is required for default approach.
```

## Evidence Capture Options and Constraints

### What to capture (locked)
- Capture screenshot + HTML snapshot for every detected change event.
- Default screenshot mode is full-page.
- For non-visual changes, HTML snapshot remains required evidence.

### Current constraints found in code
- `RenderedCapturePayload.screenshot` currently stores metadata only (`bytes`, `mimeType`), not PNG bytes; this blocks actual local image persistence.
- `captureRenderedPage` currently calls `page.screenshot({ fullPage: false })`, conflicting with locked default full-page behavior.
- `evidenceArtifactService` builds descriptor keys under `targets/<id>/events/<eventKey>/...` but does not create directories/files.

### Prescriptive guidance
- Update capture contract to include screenshot binary payload for write-path use.
- Change screenshot default to `fullPage: true`.
- Keep artifact descriptor generation, but generate descriptors from actual persisted files (or in-memory bytes destined for writes), not from synthetic placeholders.
- Keep partial success behavior explicit: do not fail whole event if one artifact write fails; persist what succeeded and record failures.

## Local Storage Schema Guidance

### Recommended on-disk layout
```text
evidence/
  target-<targetId>-<handleNormalized>/
    YYYY-MM-DD/
      <timestamp>-<target>-event-<seq>/
        <timestamp>-<target>-screenshot.png
        <timestamp>-<target>-page.html
        <timestamp>-<target>-event.json
```

### Naming and collision policy
- `timestamp`: UTC ISO basic format safe for filenames (e.g., `20260225T161530Z`).
- `target`: normalized handle (sanitized to `[a-z0-9_-]`).
- `artifact type`: `screenshot`, `page`, `event`.
- `seq`: default `01`; increment within same minute and target when folder already exists.

### `event.json` canonical schema (one file per event)
```json
{
  "id": "evt-...",
  "target": {
    "id": 7,
    "handleNormalized": "example",
    "sourceUrl": "https://x.com/example"
  },
  "detectedAt": "2026-02-25T16:15:30.000Z",
  "changeTags": ["visual", "content"],
  "previousEventId": "evt-previous-or-null",
  "previousEventPath": "relative/path/or-null",
  "artifacts": [
    {
      "type": "screenshot",
      "relativePath": "20260225T161530Z-example-screenshot.png",
      "mimeType": "image/png",
      "hash": "sha256:...",
      "status": "written"
    },
    {
      "type": "html",
      "relativePath": "20260225T161530Z-example-page.html",
      "mimeType": "text/html",
      "hash": "sha256:...",
      "status": "written"
    }
  ],
  "captureFailures": [
    {
      "artifactType": "html",
      "code": "WRITE_FAILED",
      "message": "..."
    }
  ]
}
```

## Architecture Patterns

### Pattern 1: Atomic Event Bundle Write
**What:** Write artifacts to a temp event folder, then finalize with rename.
**When to use:** Every change event write.
**Why:** Prevents half-visible folders from crashes/interruption during writes.

### Pattern 2: Previous-Event Pointer Resolution
**What:** On new event for a target, resolve latest existing event and store pointer in `event.json`.
**When to use:** During event finalization before repository record.
**Why:** Satisfies locked traceability requirement without complex graph building.

### Pattern 3: Partial-Capture Tolerant Recording
**What:** Persist successful files, append explicit failure entries for missing artifacts.
**When to use:** Any artifact write/capture error where at least one artifact succeeded.
**Why:** Matches locked decision to keep successful evidence while documenting misses.

### Anti-Patterns to Avoid
- **All-or-nothing artifact writes:** Loses usable evidence when one write fails.
- **Flat global artifact directory:** Breaks target/date/event manual traceability.
- **Timestamp-only folder naming:** Collides on bursts and conflicts with locked sequence suffix rule.
- **Silent write failures:** Makes timeline entries unverifiable and undermines trust.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Filesystem path concatenation | Manual `"a/" + b + ...` | `path.join` and normalized segments | Avoid separator and traversal mistakes. |
| Directory bootstrap race handling | Custom lock/flag files | `fs.mkdir(path, { recursive: true })` | Native idempotent directory creation for concurrent workers. |
| Browser screenshot/archive mechanics | Custom DOM/image tooling | Playwright `page.screenshot` and `page.content` | Already proven in codebase and supported officially. |
| Metadata serialization format | Ad hoc multiline logs | Canonical per-event JSON file | Deterministic, machine-readable, and manually inspectable. |

**Key insight:** Phase 6 complexity is durable evidence lifecycle and naming/idempotency, not capture primitives.

## Edge Cases and Failure Handling

### Edge case 1: Same-minute burst events for one target
- **Risk:** Folder/filename collisions.
- **Handling:** Reserve suffix `-01`, `-02`, ... per target+minute; retry suffix increment until free.

### Edge case 2: Partial artifact capture/write failure
- **Risk:** Missing screenshot or HTML breaks trust.
- **Handling:** Persist available artifact(s), include `captureFailures[]` in `event.json`, and keep event append-only.

### Edge case 3: Retry/replay duplicates
- **Risk:** Duplicate event folders for same change.
- **Handling:** Reuse existing event dedupe boundary (`targetId + afterFingerprint + minute bucket`) before final folder commit when possible.

### Edge case 4: Filesystem errors (`EACCES`, `ENOSPC`, `EMFILE`)
- **Risk:** No durable evidence despite detected change.
- **Handling:** Fail artifact write path with structured error codes; still preserve run failure records and avoid silent success.

### Edge case 5: Unsafe handle/path characters
- **Risk:** Invalid paths or traversal vulnerabilities.
- **Handling:** Sanitize handle segment, never trust raw input as path segment, always build with `path.join`.

### Edge case 6: Previous-event pointer on first event
- **Risk:** Broken pointer assumptions.
- **Handling:** Explicit `null` pointer fields for first event per target.

## Open Decisions Left to Discretion

1. **No-change heartbeat behavior**
   - Options: write heartbeat records for unchanged runs, or keep change-only local records.
   - Recommendation: keep change-only local evidence in this phase to avoid storage noise and preserve current product semantics.
   - If changed later: add a separate heartbeat namespace (not mixed with change-event bundles).

2. **Root evidence directory location**
   - Options: repository-relative (`./evidence`) vs configurable absolute path.
   - Recommendation: start with repo-relative default plus env override (e.g., `EVIDENCE_ROOT_DIR`) for deployment flexibility.

3. **Local path exposure in API**
   - Options: expose raw absolute path vs repo-relative path.
   - Recommendation: expose repo-relative safe paths in API, keep absolute paths internal.

## Code Examples

Verified patterns from official sources:

### Full-page screenshot capture
```typescript
// Source: https://playwright.dev/docs/screenshots
const screenshotBuffer = await page.screenshot({ fullPage: true });
```

### Rendered HTML snapshot capture
```typescript
// Source: https://playwright.dev/docs/api/class-page#page-content
const htmlSnapshot = await page.content();
```

### Idempotent directory creation
```typescript
// Source: https://nodejs.org/api/fs.html#fspromisesmkdirpath-options
await fs.mkdir(eventDir, { recursive: true });
```

### Safe path construction
```typescript
// Source: https://nodejs.org/api/path.html#pathjoinpaths
const eventDir = path.join(rootDir, targetDir, dateDir, eventFolder);
```

## Sources

### Primary (HIGH confidence)
- https://playwright.dev/docs/screenshots - Full-page screenshot and buffer capture semantics.
- https://playwright.dev/docs/api/class-page#page-content - Full rendered HTML content capture.
- https://nodejs.org/api/fs.html#fspromisesmkdirpath-options - Recursive directory creation behavior.
- https://nodejs.org/api/fs.html#fspromiseswritefilefile-data-options - File write API semantics.
- https://nodejs.org/api/path.html#pathjoinpaths - Cross-platform path joining.

### Secondary (MEDIUM confidence)
- `.planning/phases/06-phase/06-CONTEXT.md` - Locked decisions, discretion, and scope boundary.
- `.planning/ROADMAP.md` - Phase 6 objective and dependency context.
- `.planning/STATE.md` - Current sequencing and existing architecture decisions.
- `src/evidence/evidenceArtifactService.ts` - Current descriptor-only evidence behavior.
- `src/capture/renderedPageCapture.ts` - Current screenshot/html capture contracts and defaults.
- `src/polling/pollTarget.ts` - Change event candidate assembly path.
- `src/polling/pollWorker.ts` - Event persistence and retry boundary.
- `src/evidence/changeEvent.ts` - Current event schema boundaries.

### Tertiary (LOW confidence)
- None.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - relies on already-installed project dependencies and official Node/Playwright APIs.
- Architecture: HIGH - directly constrained by locked decisions and existing write path seams.
- Pitfalls: MEDIUM-HIGH - derived from concrete current code gaps plus common file persistence failure modes.

**Research date:** 2026-02-25
**Valid until:** 2026-03-11
