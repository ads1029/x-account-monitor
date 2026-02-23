import { describe, expect, it } from "vitest";

import { TargetRepository } from "../targetRepository.js";
import { TargetService } from "../targetService.js";

describe("target enable/disable lifecycle", () => {
  it("preserves target identity", async () => {
    const repository = new TargetRepository();
    const service = new TargetService({ targetRepository: repository });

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
});
