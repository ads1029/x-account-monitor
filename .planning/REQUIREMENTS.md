# Requirements: X Account Update Monitor

**Defined:** 2026-02-24
**Core Value:** 在 3-5 分钟粒度内，可靠发现目标账号页面变化并保存可追溯证据。

## v1 Requirements

Requirements for initial release. Each maps to roadmap phases.

### Target Management

- [x] **TARG-01**: User can add an X account handle as a monitoring target
- [x] **TARG-02**: User can enable or disable a monitoring target without deleting history
- [x] **TARG-03**: User can view current monitoring status (last check time, last change time, last error)

### Polling and Reliability

- [x] **POLL-01**: User can set polling interval per target within a 3-5 minute range
- [x] **POLL-02**: User can run monitoring continuously with automatic retries for transient failures
- [x] **POLL-03**: User can see explicit failed-check records when a poll cannot complete successfully

### Capture and Detection

- [x] **CAPT-01**: User can monitor dynamic X page content that requires browser rendering
- [x] **CAPT-02**: User can detect text updates on the target account page
- [x] **CAPT-03**: User can detect image-related updates on the target account page
- [x] **CAPT-04**: User can detect video-related updates on the target account page
- [x] **CAPT-05**: User can avoid creating a new event when no meaningful content change is detected

### Evidence and Timeline

- [x] **EVID-01**: User can automatically save a screenshot when a change is detected
- [x] **EVID-02**: User can choose full-page snapshot/archive mode as evidence format for detected changes
- [x] **EVID-03**: User can view before/after diff information for each detected change event
- [x] **EVID-04**: User can browse a chronological timeline of all detected change events
- [x] **EVID-05**: User can open each event with timestamp and source metadata for traceability

### Alerts

- [x] **ALRT-01**: User can receive an alert (email or webhook) when a change event is recorded
- [x] **ALRT-02**: User can receive no alert when polling result indicates no change

## v2 Requirements

Deferred to future release. Tracked but not in current roadmap.

### Detection Quality

- **DQTY-01**: User can classify change severity to suppress low-value visual noise alerts
- **DQTY-02**: User can track edit chains for updated posts as a continuous history

### Integrations and Scale

- **INTG-01**: User can receive alerts through additional channels (Slack/Telegram)
- **INTG-02**: User can monitor large target sets with dashboard-level freshness and backlog metrics

### Compliance-grade Archival

- **COMP-01**: User can export signed evidence bundles for stronger legal/compliance workflows
- **COMP-02**: User can use optional WARC-style archival output for long-term retention workflows

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| Multi-platform monitoring (Instagram, Weibo, etc.) | v1 focuses on X-only reliability and validation |
| Automated social actions (like, reply, repost) | Product purpose is read-only monitoring and evidence capture |
| 1-minute default polling for all targets | Increases block risk and cost; conflicts with 3-5 minute reliability target |
| Full media download/transcoding for every check | Excessive storage/processing cost and compliance complexity for v1 |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| TARG-01 | Phase 1 | Complete |
| TARG-02 | Phase 1 | Complete |
| TARG-03 | Phase 2 | Complete |
| POLL-01 | Phase 1 | Complete |
| POLL-02 | Phase 2 | Complete |
| POLL-03 | Phase 2 | Complete |
| CAPT-01 | Phase 3 | Complete |
| CAPT-02 | Phase 3 | Complete |
| CAPT-03 | Phase 3 | Complete |
| CAPT-04 | Phase 3 | Complete |
| CAPT-05 | Phase 3 | Complete |
| EVID-01 | Phase 4 | Complete |
| EVID-02 | Phase 4 | Complete |
| EVID-03 | Phase 4 | Complete |
| EVID-04 | Phase 4 | Complete |
| EVID-05 | Phase 4 | Complete |
| ALRT-01 | Phase 5 | Complete |
| ALRT-02 | Phase 5 | Complete |

**Coverage:**
- v1 requirements: 18 total
- Mapped to phases: 18
- Unmapped: 0

---
*Requirements defined: 2026-02-24*
*Last updated: 2026-02-25 after Phase 5 completion*
