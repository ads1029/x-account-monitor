---
status: testing
phase: 02-reliable-polling-visibility
source:
  - 02-01-SUMMARY.md
  - 02-02-SUMMARY.md
  - 02-03-SUMMARY.md
started: 2026-02-24T11:34:57Z
updated: 2026-02-24T11:34:57Z
---

## Current Test

number: 1
name: Target Status Endpoint Returns Monitoring Fields
expected: |
  Calling GET /targets/:id/status for an existing target returns one status object with
  lastCheckTime, lastChangeTime, and lastError fields present in the response schema.
  For a never-polled target, these fields are null rather than missing.
awaiting: user response

## Tests

### 1. Target Status Endpoint Returns Monitoring Fields
expected: Calling GET /targets/:id/status for an existing target returns lastCheckTime, lastChangeTime, and lastError fields; never-polled targets return null values, not missing fields.
result: pending

### 2. Failed-Check History Endpoint Returns Explicit Records
expected: Calling GET /targets/:id/failed-checks for a target with failed attempts returns explicit failed check entries with runId, attemptsMade, error, startedAt, and finishedAt.
result: pending

### 3. Unknown Target IDs Return 404 for Visibility Endpoints
expected: Calling GET /targets/:id/status or GET /targets/:id/failed-checks with a non-existent target ID returns 404 instead of an empty success payload.
result: pending

### 4. Enabled Target Lifecycle Performs Real Scheduler Sync
expected: Enabling a target triggers scheduler upsert behavior and disabling triggers scheduler removal behavior; lifecycle changes do not silently no-op.
result: pending

### 5. Transient Poll Failures Retry Automatically with Backoff
expected: When a poll attempt fails transiently, retries happen automatically (bounded attempts/backoff) and polling does not stop after a single transient failure.
result: pending

### 6. Final Poll Failures Stay Inspectable in Failed-Check History
expected: After retries are exhausted or a terminal error occurs, a final failed attempt remains visible through failed-check history with structured error metadata.
result: pending

## Summary

total: 6
passed: 0
issues: 0
pending: 6
skipped: 0

## Gaps

none yet
