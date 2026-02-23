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
  it("returns empty status fields before target has poll runs", async () => {
    const targetRepository = new TargetRepository();
    const pollRunRepository = new PollRunRepository();
    const app = Fastify();

    await registerTargetRoutes(app, { targetRepository, pollRunRepository });

    const target = targetRepository.createTarget({
      handle: "NoRunsTarget",
      handleNormalized: "norunstarget",
      pollIntervalMinutes: 4,
    });

    const statusResponse = await app.inject({
      method: "GET",
      url: `/targets/${target.id}/status`,
    });

    expect(statusResponse.statusCode).toBe(200);
    expect(statusResponse.json()).toEqual({
      targetId: target.id,
      lastCheckTime: null,
      lastChangeTime: null,
      lastError: null,
    });

    await app.close();
  });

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

  it("orders failed checks newest first", async () => {
    const targetRepository = new TargetRepository();
    const pollRunRepository = new PollRunRepository();
    const app = Fastify();

    await registerTargetRoutes(app, { targetRepository, pollRunRepository });

    const target = targetRepository.createTarget({
      handle: "FailureOrder",
      handleNormalized: "failureorder",
      pollIntervalMinutes: 3,
    });

    pollRunRepository.recordFailedRun({
      targetId: target.id,
      startedAt: "2026-02-24T00:01:00.000Z",
      finishedAt: "2026-02-24T00:01:10.000Z",
      attemptsMade: 1,
      error: {
        code: "NETWORK_RESET",
        message: "Connection reset",
        at: "2026-02-24T00:01:10.000Z",
      },
    });
    pollRunRepository.recordSuccessfulRun({
      targetId: target.id,
      startedAt: "2026-02-24T00:03:00.000Z",
      finishedAt: "2026-02-24T00:03:15.000Z",
      attemptsMade: 1,
      didChange: false,
    });
    pollRunRepository.recordFailedRun({
      targetId: target.id,
      startedAt: "2026-02-24T00:05:00.000Z",
      finishedAt: "2026-02-24T00:05:20.000Z",
      attemptsMade: 3,
      error: {
        code: "UPSTREAM_TIMEOUT",
        message: "Request timed out",
        at: "2026-02-24T00:05:20.000Z",
      },
    });

    const failedChecksResponse = await app.inject({
      method: "GET",
      url: `/targets/${target.id}/failed-checks`,
    });

    expect(failedChecksResponse.statusCode).toBe(200);
    expect(failedChecksResponse.json()).toEqual({
      failedChecks: [
        {
          runId: 3,
          attemptsMade: 3,
          error: {
            code: "UPSTREAM_TIMEOUT",
            message: "Request timed out",
            at: "2026-02-24T00:05:20.000Z",
          },
          startedAt: "2026-02-24T00:05:00.000Z",
          finishedAt: "2026-02-24T00:05:20.000Z",
        },
        {
          runId: 1,
          attemptsMade: 1,
          error: {
            code: "NETWORK_RESET",
            message: "Connection reset",
            at: "2026-02-24T00:01:10.000Z",
          },
          startedAt: "2026-02-24T00:01:00.000Z",
          finishedAt: "2026-02-24T00:01:10.000Z",
        },
      ],
    });

    await app.close();
  });

  it("returns 404 for unknown targets on status and failed-check routes", async () => {
    const targetRepository = new TargetRepository();
    const pollRunRepository = new PollRunRepository();
    const app = Fastify();

    await registerTargetRoutes(app, { targetRepository, pollRunRepository });

    const statusResponse = await app.inject({
      method: "GET",
      url: "/targets/999/status",
    });
    expect(statusResponse.statusCode).toBe(404);
    expect(statusResponse.json()).toMatchObject({ code: "TARGET_NOT_FOUND" });

    const failedChecksResponse = await app.inject({
      method: "GET",
      url: "/targets/999/failed-checks",
    });
    expect(failedChecksResponse.statusCode).toBe(404);
    expect(failedChecksResponse.json()).toMatchObject({
      code: "TARGET_NOT_FOUND",
    });

    await app.close();
  });
});
