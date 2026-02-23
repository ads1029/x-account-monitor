import { TargetRepository } from "../targets/targetRepository.js";
import { PollRunRepository } from "./pollRunRepository.js";

export class PollStatusTargetNotFoundError extends Error {
  readonly code = "TARGET_NOT_FOUND" as const;

  constructor(targetId: number) {
    super(`Target ${targetId} was not found`);
  }
}

export type TargetMonitoringStatus = {
  targetId: number;
  lastCheckTime: string | null;
  lastChangeTime: string | null;
  lastError: {
    code: string;
    message: string;
    at: string;
  } | null;
};

type PollStatusServiceOptions = {
  targetRepository: TargetRepository;
  pollRunRepository: PollRunRepository;
};

export class PollStatusService {
  private readonly targetRepository: TargetRepository;
  private readonly pollRunRepository: PollRunRepository;

  constructor(options: PollStatusServiceOptions) {
    this.targetRepository = options.targetRepository;
    this.pollRunRepository = options.pollRunRepository;
  }

  getTargetStatus(targetId: number): TargetMonitoringStatus {
    const target = this.targetRepository.getTargetById(targetId);
    if (!target) {
      throw new PollStatusTargetNotFoundError(targetId);
    }

    const latestRun = this.pollRunRepository.getLatestRunForTarget(targetId);
    if (!latestRun) {
      return {
        targetId,
        lastCheckTime: null,
        lastChangeTime: null,
        lastError: null,
      };
    }

    return {
      targetId,
      lastCheckTime: latestRun.finishedAt,
      lastChangeTime: latestRun.lastChangeTime,
      lastError:
        latestRun.outcome === "failed" && latestRun.error
          ? {
              code: latestRun.error.code,
              message: latestRun.error.message,
              at: latestRun.error.at,
            }
          : null,
    };
  }
}
