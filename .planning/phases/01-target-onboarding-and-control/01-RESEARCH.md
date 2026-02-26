# Phase 1: Target Onboarding and Control - Research

**Researched:** 2026-02-24
**Domain:** Target lifecycle control and per-target polling configuration for X account monitoring
**Confidence:** HIGH

## User Constraints

- No `CONTEXT.md` exists for this phase, so there are no additional locked decisions beyond roadmap and requirements.
- Must satisfy `TARG-01`, `TARG-02`, `POLL-01` exactly as defined in `.planning/REQUIREMENTS.md` and `.planning/ROADMAP.md`.
- Polling interval must be constrained to the 3-5 minute range.
- Disabling a target must not delete target identity or historical records.

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| TARG-01 | User can add an X account handle as a monitoring target | Canonical target schema, handle validation rules, create-target API contract, uniqueness/index strategy |
| TARG-02 | User can enable or disable a monitoring target without deleting history | Soft-disable lifecycle pattern, immutable history preservation, scheduler gating on `is_enabled` |
| POLL-01 | User can set polling interval per target within a 3-5 minute range | DB/API constraint design (`CHECK` + request validation), scheduler integration with per-target cadence |
</phase_requirements>

## Summary

Phase 1 should establish a strict control-plane foundation: target identity, enable/disable state, and per-target polling cadence. The safest and most planable shape is a single source of truth table for targets plus validated write APIs, with scheduling driven by active targets only. This phase is about correctness of control semantics, not full monitoring execution reliability yet.

Two hard constraints should be enforced at both API and database layers: handle format validity and polling interval bounds (3-5 minutes). X API documentation defines a username pattern of `^[A-Za-z0-9_]{1,15}$` for username-path parameters, which provides a concrete validation baseline for onboarding input. PostgreSQL `CHECK` constraints are appropriate for hard bounds so invalid intervals cannot be persisted even if API validation is bypassed.

For enable/disable behavior, use soft state (`is_enabled`) and never delete rows to preserve continuity for later phases. Scheduler logic should only create due jobs for enabled targets, but target rows remain intact so re-enable can resume from the same identity and configuration.

**Primary recommendation:** Build Phase 1 around a `monitor_targets` control table with strict DB constraints, explicit enable/disable transitions, and BullMQ scheduler upsert keyed by target ID.

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Node.js | 24 LTS | Runtime | Stable LTS baseline for worker/API stack continuity with later phases |
| TypeScript | 5.x | Type-safe contracts | Keeps API/DB/scheduler contracts aligned as system complexity grows |
| Fastify | 5.7.x | Target control API | Built-in JSON-schema validation and high-performance route handling |
| PostgreSQL | 18.x | Target source of truth | Strong constraints (`CHECK`, `UNIQUE`, FK) for lifecycle correctness |
| BullMQ | 5.x | Per-target recurring scheduling | `upsertJobScheduler` supports update-safe recurring schedule management |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| Ajv (via Fastify) | v8 (bundled) | Request validation | Validate handle/interval at route boundaries |
| ioredis | 5.x | BullMQ backend client | Required whenever BullMQ is enabled |
| drizzle-orm (optional) | 0.45+ | Typed SQL and migrations | Use if team prefers typed migrations over raw SQL files |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| BullMQ scheduler | in-process cron | Cron is simpler but not durable across restarts and weak for future retries/visibility |
| Fastify JSON schema | ad-hoc manual validation | Manual validation is faster to start but error-prone and inconsistent |
| DB constraints | API-only validation | API-only checks can be bypassed; DB constraints guarantee invariant enforcement |

**Installation:**
```bash
npm install fastify bullmq ioredis postgres
npm install -D typescript @types/node
```

## Architecture Patterns

### Recommended Project Structure
```text
src/
├── targets/            # target entity model and lifecycle operations
├── scheduler/          # recurring schedule sync from enabled targets
├── api/                # onboarding/control routes
└── db/                 # schema, migrations, constraint definitions
```

### Pattern 1: Dual-Layer Invariant Enforcement
**What:** Validate `handle` and `poll_interval_minutes` at API boundary and enforce again in DB constraints.
**When to use:** All create/update target operations.
**Example:**
```typescript
// Source: https://docs.x.com/x-api/users/get-user-by-username
// Source: https://www.postgresql.org/docs/current/ddl-constraints.html
const handlePattern = /^[A-Za-z0-9_]{1,15}$/;

function validateInput(input: { handle: string; pollIntervalMinutes: number }) {
  if (!handlePattern.test(input.handle)) throw new Error("invalid_handle");
  if (input.pollIntervalMinutes < 3 || input.pollIntervalMinutes > 5) {
    throw new Error("invalid_poll_interval");
  }
}
```

### Pattern 2: Soft Disable, Never Delete
**What:** Use `is_enabled` toggle and audit timestamps; keep target row and history.
**When to use:** Implementing `TARG-02` semantics.
**Example:**
```typescript
// Source: roadmap requirement semantics + PostgreSQL constraints/index patterns
await db.query(
  `UPDATE monitor_targets
   SET is_enabled = $2, updated_at = NOW(), disabled_at = CASE WHEN $2 = false THEN NOW() ELSE NULL END
   WHERE id = $1`,
  [targetId, nextEnabled]
);
```

### Pattern 3: Scheduler Upsert Per Target
**What:** Keep one scheduler definition per enabled target and update on interval/state changes.
**When to use:** After target create/update/enable/disable.
**Example:**
```typescript
// Source: https://docs.bullmq.io/guide/job-schedulers
if (target.isEnabled) {
  await queue.upsertJobScheduler(`target:${target.id}`, { every: target.pollIntervalMinutes * 60_000 });
} else {
  await queue.removeJobScheduler(`target:${target.id}`);
}
```

### Anti-Patterns to Avoid
- **Hard delete for disable:** violates `TARG-02`; use state toggle only.
- **Interval validation only in UI/API:** DB must enforce 3-5 bounds.
- **Regex drift from X format:** centralize one canonical handle validator.
- **Creating duplicate schedulers on every update:** use scheduler upsert with stable key.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Recurring poll orchestration | custom timer + process memory map | BullMQ job schedulers | Durable and update-safe recurring jobs |
| Request schema checks | custom per-route imperative checks | Fastify schema validation (Ajv) | Consistent error handling and lower drift |
| Data integrity enforcement | app-only invariants | PostgreSQL `CHECK`/`UNIQUE` | Survives all write paths and future services |

**Key insight:** Phase 1 is mostly invariants. Let framework and database primitives enforce them so later phases inherit reliable control semantics.

## Common Pitfalls

### Pitfall 1: Disable implemented as delete
**What goes wrong:** Re-enable is impossible and lineage continuity breaks.
**Why it happens:** CRUD defaults bias teams toward delete semantics.
**How to avoid:** Add explicit lifecycle states and disable endpoint semantics in API spec.
**Warning signs:** Missing target rows after disable action.

### Pitfall 2: Poll interval drift outside 3-5
**What goes wrong:** Product promise violated and scheduling behavior diverges.
**Why it happens:** Validation not centralized or not enforced at DB layer.
**How to avoid:** API validation + DB `CHECK (poll_interval_minutes BETWEEN 3 AND 5)`.
**Warning signs:** Records with interval 1, 10, or null values.

### Pitfall 3: Handle normalization inconsistencies
**What goes wrong:** Duplicate logical targets appear under casing/format variants.
**Why it happens:** Input not normalized before uniqueness checks.
**How to avoid:** Normalize to lowercase storage key and unique index on normalized handle.
**Warning signs:** Multiple rows representing same account.

### Pitfall 4: Scheduler-control desync
**What goes wrong:** Disabled targets continue polling or enabled targets never poll.
**Why it happens:** Target update and scheduler update are not coupled.
**How to avoid:** Make scheduler sync part of target write transaction workflow (or reliable outbox).
**Warning signs:** Queue jobs exist for disabled targets.

## Code Examples

Verified patterns from official sources:

### Target Table Constraints
```sql
-- Source: https://www.postgresql.org/docs/current/ddl-constraints.html
CREATE TABLE monitor_targets (
  id BIGSERIAL PRIMARY KEY,
  handle TEXT NOT NULL,
  handle_normalized TEXT NOT NULL,
  poll_interval_minutes INTEGER NOT NULL CHECK (poll_interval_minutes BETWEEN 3 AND 5),
  is_enabled BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  disabled_at TIMESTAMPTZ,
  UNIQUE (handle_normalized)
);
```

### Enabled-Only Query Optimization
```sql
-- Source: https://www.postgresql.org/docs/current/indexes-partial.html
CREATE INDEX idx_targets_enabled_due
  ON monitor_targets (updated_at)
  WHERE is_enabled = true;
```

### Fastify Route Schema Validation
```typescript
// Source: https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/
const createTargetSchema = {
  body: {
    type: "object",
    required: ["handle", "pollIntervalMinutes"],
    properties: {
      handle: { type: "string", pattern: "^[A-Za-z0-9_]{1,15}$" },
      pollIntervalMinutes: { type: "integer", minimum: 3, maximum: 5 }
    }
  }
};
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| In-process cron for recurring jobs | Durable queue scheduler (`upsertJobScheduler`) | BullMQ v5 scheduler guidance | Better operational safety for restarts and updates |
| API-only input validation | API + DB constraints | Mature backend reliability practice | Eliminates invalid persisted state |
| Delete-on-disable CRUD | Soft lifecycle control (`is_enabled`) | Standard monitoring control-plane pattern | Preserves target continuity and history linkage |

**Deprecated/outdated:**
- Repeat-job management patterns that create new schedulers without stable IDs lead to duplication drift; prefer scheduler upsert by deterministic key.

## Open Questions

1. **Should Phase 1 validate handle existence against X API or only syntax?**
   - What we know: Syntax can be enforced now with high confidence from X docs.
   - What's unclear: Whether API credential setup should be included in this phase boundary.
   - Recommendation: Keep Phase 1 to syntax validation + persistence; add existence verification in Phase 2 when polling pipeline exists.

2. **How strict should handle normalization be?**
   - What we know: Username path pattern is case-insensitive in practice, and duplicates are harmful.
   - What's unclear: Whether display casing should be preserved separately from normalized key.
   - Recommendation: Store both `handle` (original) and `handle_normalized` (lowercase unique key).

## Sources

### Primary (HIGH confidence)
- https://docs.x.com/x-api/users/get-user-by-username - username path pattern (`^[A-Za-z0-9_]{1,15}$`) and user lookup contract.
- https://docs.x.com/x-api/fundamentals/rate-limits - per-endpoint limits and 429 recovery headers.
- https://docs.bullmq.io/guide/job-schedulers - scheduler upsert model for recurring jobs.
- https://docs.bullmq.io/guide/retrying-failing-jobs - retry/backoff semantics for failed jobs.
- https://www.postgresql.org/docs/current/ddl-constraints.html - `CHECK`, `UNIQUE`, and constraint guarantees.
- https://www.postgresql.org/docs/current/indexes-partial.html - partial index strategy for active target queries.
- https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/ - schema validation behavior with Ajv.
- https://help.x.com/en/rules-and-policies/x-automation - automation policy constraints (non-API scripting prohibition).

### Secondary (MEDIUM confidence)
- `.planning/research/STACK.md` - project-level stack baseline to keep phase consistency.
- `.planning/research/ARCHITECTURE.md` - queue/control-plane separation patterns.
- `.planning/research/PITFALLS.md` - phase-specific risk themes.

### Tertiary (LOW confidence)
- None.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - aligned with project baseline and official docs.
- Architecture: HIGH - control-plane patterns are mature and directly mapped to requirements.
- Pitfalls: MEDIUM - mostly pattern-based, but implementation details depend on future phase boundaries.

**Research date:** 2026-02-24
**Valid until:** 2026-03-26
