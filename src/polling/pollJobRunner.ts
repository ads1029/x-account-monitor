import { createHash } from "node:crypto";

import { isTransientFailure } from "./transientFailure.js";
import type { PollRunRepository } from "./pollRunRepository.js";
import type { ChangeEventRepository } from "../evidence/changeEventRepository.js";
import type { ChangeEvent } from "../evidence/changeEvent.js";
import type { AlertDispatcher } from "../alerts/alertDispatcher.js";

export type PollJobRunnerErrorDTO = {
  code: string;
  message: string;
  at: string;
};

export type PollJobRunnerResult =
  | {
      status: "ok";
      didChange: boolean;
      recordedEvent?: ChangeEvent;
    }
  | {
      status: "retry";
      error: PollJobRunnerErrorDTO;
    }
  | {
      status: "terminal";
      error: PollJobRunnerErrorDTO;
    };

export type PollTargetExecutor = (targetId: number) => Promise<{
  didChange: boolean;
  changeEventCandidate?: Omit<ChangeEvent, "id"> | null;
}>;

export type CreatePollJobRunnerOptions = {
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
      message: "Unknown poll failure",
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
      message: typeof details.message === "string" ? details.message : "Poll failure",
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
    message: error instanceof Error ? error.message : "Poll execution failed",
  };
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

export function createPollJobRunner(options: CreatePollJobRunnerOptions) {
  const now = options.now ?? (() => new Date());

  return async (input: {
    targetId: number;
    attempt: number;
    maxAttempts: number;
  }): Promise<PollJobRunnerResult> => {
    const startedAt = now().toISOString();

    try {
      const result = await options.pollTarget(input.targetId);

      options.pollRunRepository.recordSuccessfulRun({
        targetId: input.targetId,
        startedAt,
        finishedAt: now().toISOString(),
        attemptsMade: input.attempt,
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

        return {
          status: "ok",
          didChange: true,
          recordedEvent,
        };
      }

      return {
        status: "ok",
        didChange: result.didChange,
      };
    } catch (error) {
      const isRetryable = isTransientFailure(error);
      const details = extractErrorDetails(error);
      const errorDTO: PollJobRunnerErrorDTO = {
        code: details.code,
        message: details.message,
        at: now().toISOString(),
      };

      if (isRetryable && input.attempt < input.maxAttempts) {
        return {
          status: "retry",
          error: errorDTO,
        };
      }

      options.pollRunRepository.recordFailedRun({
        targetId: input.targetId,
        startedAt,
        finishedAt: now().toISOString(),
        attemptsMade: input.attempt,
        error: errorDTO,
      });

      return {
        status: "terminal",
        error: errorDTO,
      };
    }
  };
}
