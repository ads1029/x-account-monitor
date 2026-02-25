import { Worker, type Job } from "bullmq";

import { ALERT_QUEUE_NAME, type AlertDeliveryJobData } from "./alertQueue.js";
import {
  createWebhookChannel,
  type WebhookChannel,
  type WebhookDeliveryError,
} from "./channels/webhookChannel.js";
import { AlertDeliveryRepository } from "./alertDeliveryRepository.js";

type CreateAlertWorkerOptions = {
  connection?: unknown;
  queueName?: string;
  alertDeliveryRepository: AlertDeliveryRepository;
  webhookChannel?: WebhookChannel;
  now?: () => Date;
};

type DeliveryErrorDetails = {
  code: string;
  message: string;
};

function getCurrentAttempt(job: Job<AlertDeliveryJobData>): number {
  return job.attemptsMade + 1;
}

function getMaxAttempts(job: Job<AlertDeliveryJobData>): number {
  return job.opts.attempts ?? 1;
}

function extractDeliveryError(error: unknown): DeliveryErrorDetails {
  const details = error as Partial<WebhookDeliveryError>;

  if (typeof details?.code === "string") {
    return {
      code: details.code,
      message:
        typeof details.message === "string"
          ? details.message
          : "Alert delivery failed",
    };
  }

  return {
    code: "ALERT_DELIVERY_FAILED",
    message: error instanceof Error ? error.message : "Alert delivery failed",
  };
}

export function createAlertWorker(options: CreateAlertWorkerOptions): Worker<AlertDeliveryJobData> {
  const now = options.now ?? (() => new Date());
  const webhookChannel = options.webhookChannel ?? createWebhookChannel();

  return new Worker<AlertDeliveryJobData>(
    options.queueName ?? ALERT_QUEUE_NAME,
    async (job) => {
      const attemptedAt = now().toISOString();
      const attemptsMade = getCurrentAttempt(job);
      const maxAttempts = getMaxAttempts(job);

      options.alertDeliveryRepository.markPending({
        dedupeKey: job.data.dedupeKey,
        eventId: job.data.eventId,
        channel: job.data.channel,
        destinationId: job.data.destinationId,
        destinationUrl: job.data.destinationUrl,
        attemptedAt,
      });

      try {
        await webhookChannel.deliver({
          event: job.data.event,
          destinationUrl: job.data.destinationUrl,
          dedupeKey: job.data.dedupeKey,
        });

        options.alertDeliveryRepository.markDelivered({
          dedupeKey: job.data.dedupeKey,
          deliveredAt: now().toISOString(),
        });
      } catch (error) {
        const details = extractDeliveryError(error);

        options.alertDeliveryRepository.recordFailure({
          dedupeKey: job.data.dedupeKey,
          failedAt: now().toISOString(),
          error: {
            code: details.code,
            message: details.message,
          },
        });

        if (attemptsMade < maxAttempts) {
          throw error;
        }
      }
    },
    {
      connection: options.connection as never,
    },
  );
}
