import { describe, expect, it } from "vitest";

import { PollRunRepository } from "../pollRunRepository.js";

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
