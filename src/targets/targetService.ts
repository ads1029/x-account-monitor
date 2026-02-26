import type { TargetDTO } from "./targetRepository.js";
import { TargetRepository, TargetRepositoryError } from "./targetRepository.js";
import { syncTargetScheduler as defaultSyncTargetScheduler } from "../scheduler/targetSchedulerSync.js";
import { getPollingSchedulerClient } from "../polling/queue.js";
import type { JobSchedulerTemplateOptions } from "bullmq";

export class TargetNotFoundError extends Error {
  readonly code = "TARGET_NOT_FOUND" as const;

  constructor(targetId: number) {
    super(`Target ${targetId} was not found`);
  }
}

export type SyncTargetScheduler = (
  target: TargetDTO,
) => Promise<void> | void;

type TargetServiceOptions = {
  targetRepository: TargetRepository;
  schedulerClient?: {
    upsertJobScheduler: (
      schedulerId: string,
      repeat: { every: number },
      jobTemplate?: {
        name?: string;
        data?: { targetId: number };
        opts?: JobSchedulerTemplateOptions;
      },
    ) => Promise<unknown>;
    removeJobScheduler: (schedulerId: string) => Promise<unknown>;
  };
  syncTargetScheduler?: SyncTargetScheduler;
};

export class TargetService {
  private readonly targetRepository: TargetRepository;
  private readonly syncTargetScheduler: SyncTargetScheduler;

  constructor(options: TargetServiceOptions) {
    this.targetRepository = options.targetRepository;
    const schedulerClient = options.schedulerClient ?? getPollingSchedulerClient();

    this.syncTargetScheduler =
      options.syncTargetScheduler ??
      (async (target) => {
        await defaultSyncTargetScheduler(schedulerClient, target);
      });
  }

  async setTargetEnabled(targetId: number, enabled: boolean): Promise<TargetDTO> {
    try {
      const target = this.targetRepository.updateTargetEnabled(targetId, enabled);
      await this.syncTargetScheduler(target);
      return target;
    } catch (error) {
      if (
        error instanceof TargetRepositoryError &&
        error.code === "TARGET_NOT_FOUND"
      ) {
        throw new TargetNotFoundError(targetId);
      }

      throw error;
    }
  }
}
