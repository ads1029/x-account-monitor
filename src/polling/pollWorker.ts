import { Worker, type Job } from "bullmq";

import { type PollingJobData, POLLING_QUEUE_NAME } from "./queue.js";
import { PollRunRepository } from "./pollRunRepository.js";
import type { ChangeEventRepository } from "../evidence/changeEventRepository.js";
import type { ChangeEvent } from "../evidence/changeEvent.js";
import type { AlertDispatcher } from "../alerts/alertDispatcher.js";
import { createPollJobRunner, type PollTargetExecutor } from "./pollJobRunner.js";

export type PollTargetResult = {
  didChange: boolean;
  changeEventCandidate?: Omit<ChangeEvent, "id"> | null;
};

export type { PollTargetExecutor };

type CreatePollWorkerOptions = {
  connection?: unknown;
  queueName?: string;
  pollRunRepository: PollRunRepository;
  pollTarget: PollTargetExecutor;
  changeEventRepository?: ChangeEventRepository;
  alertDispatcher?: Pick<AlertDispatcher, "enqueueForEvent">;
  now?: () => Date;
};

function getCurrentAttempt(job: Job<PollingJobData>): number {
  return job.attemptsMade + 1;
}

function getMaxAttempts(job: Job<PollingJobData>): number {
  return job.opts.attempts ?? 1;
}

export function createPollWorker(options: CreatePollWorkerOptions): Worker<PollingJobData> {
  const now = options.now ?? (() => new Date());
  const runJob = createPollJobRunner({
    pollRunRepository: options.pollRunRepository,
    pollTarget: options.pollTarget,
    changeEventRepository: options.changeEventRepository,
    alertDispatcher: options.alertDispatcher,
    now,
  });

  return new Worker<PollingJobData>(
    options.queueName ?? POLLING_QUEUE_NAME,
    async (job) => {
      const attemptsMade = getCurrentAttempt(job);
      const maxAttempts = getMaxAttempts(job);
      const result = await runJob({
        targetId: job.data.targetId,
        attempt: attemptsMade,
        maxAttempts,
      });

      if (result.status === "retry") {
        const retryError = Object.assign(new Error(result.error.message), {
          code: result.error.code,
        });
        throw retryError;
      }
    },
    {
      connection: options.connection as never,
    },
  );
}
