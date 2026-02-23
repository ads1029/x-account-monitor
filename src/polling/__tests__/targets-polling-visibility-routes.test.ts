import { describe, expect, it } from "vitest";
import Fastify from "fastify";

import {
  getTargetStatusSchema,
  listTargetFailedChecksSchema,
} from "../../api/schemas/targets.js";
import { registerTargetRoutes } from "../../api/routes/targets.js";
import { PollRunRepository } from "../pollRunRepository.js";
import { TargetRepository } from "../../targets/targetRepository.js";

describe("schema-valid visibility responses", () => {
  it("keeps strict response schemas for status and failed checks", () => {
    expect(getTargetStatusSchema.response[200]).toMatchObject({
      additionalProperties: false,
      required: ["targetId", "lastCheckTime", "lastChangeTime", "lastError"],
    });

    expect(listTargetFailedChecksSchema.response[200]).toMatchObject({
      additionalProperties: false,
      required: ["failedChecks"],
    });
  });
});

describe("polling visibility routes", () => {
  it("returns target status and failed checks", async () => {
    const targetRepository = new TargetRepository();
    const pollRunRepository = new PollRunRepository();
    const app = Fastify();

    await registerTargetRoutes(app, { targetRepository, pollRunRepository });

    const target = targetRepository.createTarget({
      handle: "VisibilityTarget",
      handleNormalized: "visibilitytarget",
      pollIntervalMinutes: 3,
    });

    pollRunRepository.recordSuccessfulRun({
      targetId: target.id,
      startedAt: "2026-02-24T00:00:00.000Z",
      finishedAt: "2026-02-24T00:00:10.000Z",
      attemptsMade: 1,
      didChange: true,
    });
    pollRunRepository.recordFailedRun({
      targetId: target.id,
      startedAt: "2026-02-24T00:05:00.000Z",
      finishedAt: "2026-02-24T00:05:11.000Z",
      attemptsMade: 2,
      error: {
        code: "UPSTREAM_TIMEOUT",
        message: "Request timed out",
        at: "2026-02-24T00:05:11.000Z",
      },
    });

    const statusResponse = await app.inject({
      method: "GET",
      url: `/targets/${target.id}/status`,
    });
    expect(statusResponse.statusCode).toBe(200);
    expect(statusResponse.json()).toMatchObject({
      targetId: target.id,
      lastCheckTime: "2026-02-24T00:05:11.000Z",
      lastChangeTime: "2026-02-24T00:00:10.000Z",
      lastError: {
        code: "UPSTREAM_TIMEOUT",
        message: "Request timed out",
        at: "2026-02-24T00:05:11.000Z",
      },
    });

    const failedChecksResponse = await app.inject({
      method: "GET",
      url: `/targets/${target.id}/failed-checks`,
    });
    expect(failedChecksResponse.statusCode).toBe(200);
    expect(failedChecksResponse.json()).toMatchObject({
      failedChecks: [
        {
          runId: 2,
          attemptsMade: 2,
          error: {
            code: "UPSTREAM_TIMEOUT",
            message: "Request timed out",
            at: "2026-02-24T00:05:11.000Z",
          },
          startedAt: "2026-02-24T00:05:00.000Z",
          finishedAt: "2026-02-24T00:05:11.000Z",
        },
      ],
    });

    await app.close();
  });
});
