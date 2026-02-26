import {
  Queue,
  type JobSchedulerTemplateOptions,
  type JobsOptions,
} from "bullmq";
import { Redis } from "ioredis";

export const POLLING_QUEUE_NAME = "target-polling";
const DEFAULT_RETRY_ATTEMPTS = 3;
const DEFAULT_BACKOFF_DELAY_MS = 30_000;

export type PollingJobData = {
  targetId: number;
};

export type PollingQueueSchedulerClient = {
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

type QueueLike = {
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

type CreatePollingQueueOptions = {
  connection?: unknown;
  queueName?: string;
  redisUrl?: string;
  defaultJobOptions?: JobsOptions;
};

let cachedQueue: Queue<PollingJobData> | null = null;

export function getPollingQueueDefaultJobOptions(): JobsOptions {
  return {
    attempts: DEFAULT_RETRY_ATTEMPTS,
    backoff: {
      type: "exponential",
      delay: DEFAULT_BACKOFF_DELAY_MS,
    },
    removeOnComplete: {
      count: 500,
    },
    removeOnFail: {
      count: 500,
    },
  };
}

export function createPollingQueue(
  options: CreatePollingQueueOptions = {},
): Queue<PollingJobData> {
  const queueName = options.queueName ?? POLLING_QUEUE_NAME;
  const defaultJobOptions = {
    ...getPollingQueueDefaultJobOptions(),
    ...options.defaultJobOptions,
  };

  const connection =
    options.connection ??
    new Redis(options.redisUrl ?? process.env.REDIS_URL ?? "redis://127.0.0.1:6379", {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    });

  return new Queue<PollingJobData>(queueName, {
    connection: connection as never,
    defaultJobOptions,
  });
}

export function getPollingSchedulerClient(options?: {
  queue?: QueueLike;
}): PollingQueueSchedulerClient {
  const getQueue = () =>
    options?.queue ?? (cachedQueue ??= createPollingQueue());

  return {
    upsertJobScheduler: (schedulerId, repeat, jobTemplate) =>
      getQueue().upsertJobScheduler(schedulerId, repeat, jobTemplate),
    removeJobScheduler: (schedulerId) => getQueue().removeJobScheduler(schedulerId),
  };
}
