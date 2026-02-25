---
created: 2026-02-25T11:06:06.185Z
title: Handle data-structure persistence + X login/challenge flow
area: general
files:
  - src/runtime/demoRuntime.ts
  - src/targets/targetRepository.ts
  - src/polling/pollRunRepository.ts
  - src/detection/baselineRepository.ts
  - src/evidence/changeEventRepository.ts
  - src/alerts/alertSubscriptionRepository.ts
  - src/alerts/alertDeliveryRepository.ts
  - src/capture/renderedPageCapture.ts
  - src/polling/pollTarget.ts
---

## Problem

The current runnable demo (API + workers) relies heavily on in-memory repositories and a naive Playwright capture path:

- In-memory state means targets, baselines, poll history, events, alert subscriptions, and delivery attempts are lost on restart and cannot be shared if API and workers run as separate processes.
- Real-world X capture frequently requires login and may return challenge/blocked pages. Without a session model and explicit capture validity classification for login/challenge states, the system can drift into false trust ("no changes" vs "capture invalid/blocked").

## Solution

- Persistence (data-structure fix): define repository interfaces and add a durable backing store (SQLite/Postgres or local file-based ledger) for:
  - targets
  - poll runs
  - detection baselines
  - change events
  - alert subscriptions + delivery ledger
  Ensure API and workers can run independently while sharing the same storage.

- Login/challenge handling: introduce a capture auth/session module for Playwright:
  - store/reuse `storageState` (cookies/localStorage) securely
  - detect login/challenge/blocked pages and classify as `invalid_capture`/`blocked` (do not treat as successful no-change)
  - provide a re-auth workflow (manual bootstrap) and a kill switch when block rate spikes
