import type { TargetDTO } from "../targets/targetRepository.js";

export type TargetSchedulerClient = {
  upsertJobScheduler: (
    schedulerId: string,
    repeat: { every: number },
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
    });
    return;
  }

  await scheduler.removeJobScheduler(schedulerId);
}
