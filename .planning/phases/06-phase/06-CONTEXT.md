# Phase 6: 增加一个 Phase 来把记录下来的图片变化或其他页面变化，储存为网页、截图或其他保存方式，并记录在本地 - Context

**Gathered:** 2026-02-25
**Status:** Ready for planning

<domain>
## Phase Boundary

Capture detected image/page changes as local evidence artifacts (such as screenshots and page snapshots) and store traceable local records for each change event. This phase defines how evidence is captured and recorded locally, within the existing monitoring scope.

</domain>

<decisions>
## Implementation Decisions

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

</decisions>

<specifics>
## Specific Ideas

- Prefer evidence that is both quickly reviewable (image) and deeply inspectable (HTML).
- Prioritize local traceability and manual inspectability of files and event bundles.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope.

</deferred>

---

*Phase: 06-phase*
*Context gathered: 2026-02-25*
