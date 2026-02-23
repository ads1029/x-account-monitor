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

  it("returns failed runs in reverse chronological order", () => {
    const runRepository = new PollRunRepository();

    runRepository.recordFailedRun({
      targetId: 9,
      startedAt: "2026-02-24T00:00:00.000Z",
      finishedAt: "2026-02-24T00:00:05.000Z",
      attemptsMade: 1,
      error: {
        code: "HTTP_500",
        message: "server error",
        at: "2026-02-24T00:00:05.000Z",
      },
    });
    runRepository.recordFailedRun({
      targetId: 9,
      startedAt: "2026-02-24T00:01:00.000Z",
      finishedAt: "2026-02-24T00:01:06.000Z",
      attemptsMade: 2,
      error: {
        code: "HTTP_503",
        message: "service unavailable",
        at: "2026-02-24T00:01:06.000Z",
      },
    });

    const failedRuns = runRepository.listFailedRunsForTarget(9);

    expect(failedRuns.map((run) => run.error?.code)).toEqual([
      "HTTP_503",
      "HTTP_500",
    ]);
    expect(runRepository.getLatestRunForTarget(9)?.error?.code).toBe("HTTP_503");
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

  it("returns null status fields for never-checked target", () => {
    const targetRepository = new TargetRepository();
    const pollRunRepository = new PollRunRepository();
    const pollStatusService = new PollStatusService({
      targetRepository,
      pollRunRepository,
    });

    const target = targetRepository.createTarget({
      handle: "NeverChecked",
      handleNormalized: "neverchecked",
      pollIntervalMinutes: 4,
    });

    expect(pollStatusService.getTargetStatus(target.id)).toEqual({
      targetId: target.id,
      lastCheckTime: null,
      lastChangeTime: null,
      lastError: null,
    });
  });

  it("keeps lastChangeTime null after successful no-change check", () => {
    const targetRepository = new TargetRepository();
    const pollRunRepository = new PollRunRepository();
    const pollStatusService = new PollStatusService({
      targetRepository,
      pollRunRepository,
    });

    const target = targetRepository.createTarget({
      handle: "NoChange",
      handleNormalized: "nochange",
      pollIntervalMinutes: 3,
    });

    pollRunRepository.recordSuccessfulRun({
      targetId: target.id,
      startedAt: "2026-02-24T00:10:00.000Z",
      finishedAt: "2026-02-24T00:10:02.000Z",
      attemptsMade: 1,
      didChange: false,
    });

    expect(pollStatusService.getTargetStatus(target.id)).toEqual({
      targetId: target.id,
      lastCheckTime: "2026-02-24T00:10:02.000Z",
      lastChangeTime: null,
      lastError: null,
    });
  });

  it("keeps lastError inspectable across repeated terminal failures", () => {
    const targetRepository = new TargetRepository();
    const pollRunRepository = new PollRunRepository();
    const pollStatusService = new PollStatusService({
      targetRepository,
      pollRunRepository,
    });

    const target = targetRepository.createTarget({
      handle: "RetryFailure",
      handleNormalized: "retryfailure",
      pollIntervalMinutes: 5,
    });

    pollRunRepository.recordFailedRun({
      targetId: target.id,
      startedAt: "2026-02-24T00:20:00.000Z",
      finishedAt: "2026-02-24T00:20:05.000Z",
      attemptsMade: 1,
      error: {
        code: "TERMINAL_PARSE_ERROR",
        message: "markup mismatch",
        at: "2026-02-24T00:20:05.000Z",
      },
    });

    pollRunRepository.recordFailedRun({
      targetId: target.id,
      startedAt: "2026-02-24T00:23:00.000Z",
      finishedAt: "2026-02-24T00:23:04.000Z",
      attemptsMade: 2,
      error: {
        code: "TERMINAL_PARSE_ERROR",
        message: "markup mismatch",
        at: "2026-02-24T00:23:04.000Z",
      },
    });

    expect(pollStatusService.getTargetStatus(target.id).lastError).toEqual({
      code: "TERMINAL_PARSE_ERROR",
      message: "markup mismatch",
      at: "2026-02-24T00:23:04.000Z",
    });

    const failedRuns = pollRunRepository.listFailedRunsForTarget(target.id);
    expect(failedRuns).toHaveLength(2);
    expect(failedRuns.every((run) => run.error?.code === "TERMINAL_PARSE_ERROR")).toBe(
      true,
    );
  });
});
