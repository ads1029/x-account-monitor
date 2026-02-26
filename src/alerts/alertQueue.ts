import { Queue, type JobsOptions } from "bullmq";
import { Redis } from "ioredis";

import type { ChangeEvent } from "../evidence/changeEvent.js";
import type { AlertChannel } from "./alertSubscriptionRepository.js";

export const ALERT_QUEUE_NAME = "change-alerts";

export type AlertDeliveryJobData = {
  eventId: string;
  dedupeKey: string;
  channel: AlertChannel;
  destinationId: string;
  destinationUrl: string;
  event: ChangeEvent;
};

type CreateAlertQueueOptions = {
  connection?: unknown;
  queueName?: string;
  redisUrl?: string;
  defaultJobOptions?: JobsOptions;
};

const DEFAULT_RETRY_ATTEMPTS = 3;
const DEFAULT_BACKOFF_DELAY_MS = 30_000;

export function getAlertQueueDefaultJobOptions(): JobsOptions {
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

export function createAlertQueue(options: CreateAlertQueueOptions = {}): Queue<AlertDeliveryJobData> {
  const queueName = options.queueName ?? ALERT_QUEUE_NAME;
  const defaultJobOptions = {
    ...getAlertQueueDefaultJobOptions(),
    ...options.defaultJobOptions,
  };

  const connection =
    options.connection ??
    new Redis(options.redisUrl ?? process.env.REDIS_URL ?? "redis://127.0.0.1:6379", {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    });

  return new Queue<AlertDeliveryJobData>(queueName, {
    connection: connection as never,
    defaultJobOptions,
  });
}
