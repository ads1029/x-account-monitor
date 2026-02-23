import { describe, expect, it } from "vitest";

import { PollRunRepository } from "../pollRunRepository.js";
import { PollStatusService } from "../pollStatusService.js";
import { TargetRepository } from "../../targets/targetRepository.js";

describe("poll run ledger", () => {
  it("ledger records failed attempts", () => {
    const runRepository = new PollRunRepository();

    runRepository.recordFailedRun({
      targetId: 8,
      startedAt: "2026-02-24T00:00:00.000Z",
      finishedAt: "2026-02-24T00:00:10.000Z",
      attemptsMade: 2,
      error: {
        code: "HTTP_503",
        message: "service unavailable",
        at: "2026-02-24T00:00:10.000Z",
      },
    });

    const latest = runRepository.getLatestRunForTarget(8);
    const failedRuns = runRepository.listFailedRunsForTarget(8);

    expect(latest).toMatchObject({
      targetId: 8,
      outcome: "failed",
      attemptsMade: 2,
    });
    expect(latest?.error).toEqual({
      code: "HTTP_503",
      message: "service unavailable",
      at: "2026-02-24T00:00:10.000Z",
    });
    expect(failedRuns).toHaveLength(1);
    expect(failedRuns[0]?.error).toEqual({
      code: "HTTP_503",
      message: "service unavailable",
      at: "2026-02-24T00:00:10.000Z",
    });
  });
});

describe("poll status projection", () => {
  it("projects target monitoring status", () => {
    const targetRepository = new TargetRepository();
    const pollRunRepository = new PollRunRepository();
    const pollStatusService = new PollStatusService({
      targetRepository,
      pollRunRepository,
    });

    const target = targetRepository.createTarget({
      handle: "StatusTarget",
      handleNormalized: "statustarget",
      pollIntervalMinutes: 3,
    });

    pollRunRepository.recordSuccessfulRun({
      targetId: target.id,
      startedAt: "2026-02-24T00:01:00.000Z",
      finishedAt: "2026-02-24T00:01:05.000Z",
      attemptsMade: 1,
      didChange: true,
    });

    pollRunRepository.recordFailedRun({
      targetId: target.id,
      startedAt: "2026-02-24T00:04:00.000Z",
      finishedAt: "2026-02-24T00:04:03.000Z",
      attemptsMade: 3,
      error: {
        code: "NETWORK_TIMEOUT",
        message: "request timed out",
        at: "2026-02-24T00:04:03.000Z",
      },
    });

    expect(pollStatusService.getTargetStatus(target.id)).toEqual({
      targetId: target.id,
      lastCheckTime: "2026-02-24T00:04:03.000Z",
      lastChangeTime: "2026-02-24T00:01:05.000Z",
      lastError: {
        code: "NETWORK_TIMEOUT",
        message: "request timed out",
        at: "2026-02-24T00:04:03.000Z",
      },
    });
  });
});
