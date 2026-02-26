import type { TargetDTO } from "../targets/targetRepository.js";
import type { PollingJobData } from "../polling/queue.js";
import type { JobSchedulerTemplateOptions } from "bullmq";

export type TargetSchedulerClient = {
  upsertJobScheduler: (
    schedulerId: string,
    repeat: { every: number },
    jobTemplate?: {
      name?: string;
      data?: PollingJobData;
      opts?: JobSchedulerTemplateOptions;
    },
  ) => Promise<unknown>;
  removeJobScheduler: (schedulerId: string) => Promise<unknown>;
};

export function getTargetSchedulerId(targetId: number): string {
  return `target:${targetId}`;
}

export async function syncTargetScheduler(
  scheduler: TargetSchedulerClient,
  target: TargetDTO,
): Promise<void> {
  const schedulerId = getTargetSchedulerId(target.id);

  if (target.isEnabled) {
    await scheduler.upsertJobScheduler(schedulerId, {
      every: target.pollIntervalMinutes * 60_000,
    }, {
      name: "poll-target",
      data: {
        targetId: target.id,
      },
    });
    return;
  }

  await scheduler.removeJobScheduler(schedulerId);
}
