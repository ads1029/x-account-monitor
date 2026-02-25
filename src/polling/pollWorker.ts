import { Worker, type Job } from "bullmq";
import { createHash } from "node:crypto";

import { type PollingJobData, POLLING_QUEUE_NAME } from "./queue.js";
import { PollRunRepository } from "./pollRunRepository.js";
import { isTransientFailure } from "./transientFailure.js";
import type { ChangeEventRepository } from "../evidence/changeEventRepository.js";
import type { ChangeEvent } from "../evidence/changeEvent.js";
import type { AlertDispatcher } from "../alerts/alertDispatcher.js";

export type PollTargetResult = {
  didChange: boolean;
  changeEventCandidate?: Omit<ChangeEvent, "id"> | null;
};

export type PollTargetExecutor = (
  targetId: number,
) => Promise<PollTargetResult>;

type CreatePollWorkerOptions = {
  connection?: unknown;
  queueName?: string;
  pollRunRepository: PollRunRepository;
  pollTarget: PollTargetExecutor;
  changeEventRepository?: ChangeEventRepository;
  alertDispatcher?: Pick<AlertDispatcher, "enqueueForEvent">;
  now?: () => Date;
};

type PollErrorDetails = {
  code: string;
  message: string;
};

function extractErrorDetails(error: unknown): PollErrorDetails {
  if (!error || typeof error !== "object") {
    return {
      code: "POLL_UNKNOWN_ERROR",
      message: "Unknown poll worker failure",
    };
  }

  const details = error as {
    code?: unknown;
    status?: unknown;
    message?: unknown;
  };

  if (typeof details.code === "string") {
    return {
      code: details.code,
      message:
        typeof details.message === "string"
          ? details.message
          : "Poll worker failure",
    };
  }

  if (typeof details.status === "number") {
    return {
      code: `HTTP_${details.status}`,
      message:
        typeof details.message === "string"
          ? details.message
          : `HTTP ${details.status} failure`,
    };
  }

  return {
    code: "POLL_EXECUTION_FAILED",
    message:
      typeof details.message === "string"
        ? details.message
        : "Poll worker execution failed",
  };
}

function getCurrentAttempt(job: Job<PollingJobData>): number {
  return job.attemptsMade + 1;
}

function getMaxAttempts(job: Job<PollingJobData>): number {
  return job.opts.attempts ?? 1;
}

function createEventId(candidate: Omit<ChangeEvent, "id">): string {
  const seed = [
    candidate.targetId.toString(),
    candidate.detectedAt,
    candidate.afterFingerprint,
    candidate.beforeFingerprint ?? "none",
  ].join(":");
  return `evt-${createHash("sha256").update(seed).digest("hex").slice(0, 16)}`;
}

export function createPollWorker(options: CreatePollWorkerOptions): Worker<PollingJobData> {
  const now = options.now ?? (() => new Date());

  return new Worker<PollingJobData>(
    options.queueName ?? POLLING_QUEUE_NAME,
    async (job) => {
      const startedAt = now().toISOString();

      try {
        const result = await options.pollTarget(job.data.targetId);

        options.pollRunRepository.recordSuccessfulRun({
          targetId: job.data.targetId,
          startedAt,
          finishedAt: now().toISOString(),
          attemptsMade: getCurrentAttempt(job),
          didChange: result.didChange,
        });

        if (result.didChange && result.changeEventCandidate && options.changeEventRepository) {
          const recordedEvent = options.changeEventRepository.record({
            id: createEventId(result.changeEventCandidate),
            ...result.changeEventCandidate,
          });

          if (options.alertDispatcher) {
            await options.alertDispatcher.enqueueForEvent(recordedEvent);
          }
        }
      } catch (error) {
        const attemptsMade = getCurrentAttempt(job);
        const maxAttempts = getMaxAttempts(job);

        if (isTransientFailure(error) && attemptsMade < maxAttempts) {
          throw error;
        }

        const details = extractErrorDetails(error);

        options.pollRunRepository.recordFailedRun({
          targetId: job.data.targetId,
          startedAt,
          finishedAt: now().toISOString(),
          attemptsMade,
          error: {
            code: details.code,
            message: details.message,
            at: now().toISOString(),
          },
        });
      }
    },
    {
      connection: options.connection as never,
    },
  );
}
