import { beforeEach, describe, expect, it, vi } from "vitest";
import Fastify from "fastify";

const queueSchedulerUpsert = vi.fn(async () => undefined);
const queueSchedulerRemove = vi.fn(async () => undefined);

vi.mock("../../polling/queue.js", () => ({
  getPollingSchedulerClient: () => ({
    upsertJobScheduler: queueSchedulerUpsert,
    removeJobScheduler: queueSchedulerRemove,
  }),
}));

import { registerTargetRoutes } from "../../api/routes/targets.js";
import { TargetRepository } from "../targetRepository.js";
import { TargetService } from "../targetService.js";

describe("target enable/disable lifecycle", () => {
  beforeEach(() => {
    queueSchedulerUpsert.mockReset();
    queueSchedulerRemove.mockReset();
  });

  it("preserves target identity", async () => {
    const repository = new TargetRepository();
    const service = new TargetService({
      targetRepository: repository,
      syncTargetScheduler: () => undefined,
    });

    const created = repository.createTarget({
      handle: "LifecycleTarget",
      handleNormalized: "lifecycletarget",
      pollIntervalMinutes: 5,
    });

    const disabled = await service.setTargetEnabled(created.id, false);
    const enabled = await service.setTargetEnabled(created.id, true);

    expect(disabled).toMatchObject({
      id: created.id,
      handle: created.handle,
      handleNormalized: created.handleNormalized,
      pollIntervalMinutes: created.pollIntervalMinutes,
      isEnabled: false,
    });
    expect(disabled.disabledAt).not.toBeNull();

    expect(enabled).toMatchObject({
      id: created.id,
      handle: created.handle,
      handleNormalized: created.handleNormalized,
      pollIntervalMinutes: created.pollIntervalMinutes,
      isEnabled: true,
      disabledAt: null,
    });

    expect(repository.listTargets()).toHaveLength(1);
  });

  it("default lifecycle syncs scheduler", async () => {
    const repository = new TargetRepository();
    const service = new TargetService({ targetRepository: repository });

    const created = repository.createTarget({
      handle: "DefaultScheduler",
      handleNormalized: "defaultscheduler",
      pollIntervalMinutes: 4,
    });

    await service.setTargetEnabled(created.id, false);
    await service.setTargetEnabled(created.id, true);

    expect(queueSchedulerRemove).toHaveBeenCalledWith(`target:${created.id}`);
    expect(queueSchedulerUpsert).toHaveBeenCalledWith(
      `target:${created.id}`,
      {
        every: 240_000,
      },
      {
        name: "poll-target",
        data: {
          targetId: created.id,
        },
      },
    );
  });

  it("scheduler sync on enable disable", async () => {
    const repository = new TargetRepository();
    const schedulerCalls: string[] = [];

    const service = new TargetService({
      targetRepository: repository,
      schedulerClient: {
        upsertJobScheduler: async (schedulerId, repeat) => {
          schedulerCalls.push(`upsert:${schedulerId}:${repeat.every}`);
          return undefined;
        },
        removeJobScheduler: async (schedulerId) => {
          schedulerCalls.push(`remove:${schedulerId}`);
          return undefined;
        },
      },
    });

    const created = repository.createTarget({
      handle: "ScheduleTarget",
      handleNormalized: "scheduletarget",
      pollIntervalMinutes: 3,
    });

    await service.setTargetEnabled(created.id, false);
    await service.setTargetEnabled(created.id, true);

    expect(schedulerCalls).toEqual([
      `remove:target:${created.id}`,
      `upsert:target:${created.id}:180000`,
    ]);
  });

  it("returns not-found for unknown target id", async () => {
    const repository = new TargetRepository();
    const service = new TargetService({
      targetRepository: repository,
      syncTargetScheduler: () => undefined,
    });

    await expect(service.setTargetEnabled(999, false)).rejects.toMatchObject({
      code: "TARGET_NOT_FOUND",
    });
  });
});

describe("PATCH /targets/:id/enabled", () => {
  it("disables and re-enables target while keeping same id", async () => {
    const repository = new TargetRepository();
    const app = Fastify();

    await registerTargetRoutes(app, { targetRepository: repository });

    const createResponse = await app.inject({
      method: "POST",
      url: "/targets",
      payload: {
        handle: "ApiLifecycle",
        pollIntervalMinutes: 4,
      },
    });

    expect(createResponse.statusCode).toBe(201);
    const createdTarget = createResponse.json().target;

    const disableResponse = await app.inject({
      method: "PATCH",
      url: `/targets/${createdTarget.id}/enabled`,
      payload: { enabled: false },
    });

    expect(disableResponse.statusCode).toBe(200);
    const disabledTarget = disableResponse.json().target;
    expect(disabledTarget).toMatchObject({
      id: createdTarget.id,
      isEnabled: false,
    });
    expect(disabledTarget.disabledAt).not.toBeNull();

    const enableResponse = await app.inject({
      method: "PATCH",
      url: `/targets/${createdTarget.id}/enabled`,
      payload: { enabled: true },
    });

    expect(enableResponse.statusCode).toBe(200);
    const enabledTarget = enableResponse.json().target;
    expect(enabledTarget).toMatchObject({
      id: createdTarget.id,
      isEnabled: true,
      disabledAt: null,
    });

    const listResponse = await app.inject({
      method: "GET",
      url: "/targets",
    });

    expect(listResponse.statusCode).toBe(200);
    expect(listResponse.json().targets).toHaveLength(1);
    expect(listResponse.json().targets[0]).toMatchObject({
      id: createdTarget.id,
      pollIntervalMinutes: 4,
      handle: "ApiLifecycle",
    });

    await app.close();
  });

  it("returns 404 when target does not exist", async () => {
    const repository = new TargetRepository();
    const app = Fastify();

    await registerTargetRoutes(app, { targetRepository: repository });

    const response = await app.inject({
      method: "PATCH",
      url: "/targets/999/enabled",
      payload: { enabled: false },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({
      code: "TARGET_NOT_FOUND",
    });

    await app.close();
  });
});
