import type { JobsOptions } from "bullmq";

import { createAlertQueue, type AlertDeliveryJobData } from "./alertQueue.js";
import type {
  AlertSubscriptionDTO,
  AlertSubscriptionRepository,
} from "./alertSubscriptionRepository.js";
import type { ChangeEvent } from "../evidence/changeEvent.js";

export type AlertQueuePublisher = {
  add: (
    name: string,
    data: AlertDeliveryJobData,
    options?: JobsOptions,
  ) => Promise<unknown>;
};

type CreateAlertDispatcherOptions = {
  alertQueue?: AlertQueuePublisher;
  alertSubscriptionRepository: Pick<AlertSubscriptionRepository, "listSubscriptions">;
};

function createDedupeKey(eventId: string, subscription: AlertSubscriptionDTO): string {
  return `${eventId}:${subscription.channel}:${subscription.destinationId}`;
}

export function createAlertDispatcher(options: CreateAlertDispatcherOptions) {
  const alertQueue = options.alertQueue ?? createAlertQueue();

  return {
    async enqueueForEvent(event: ChangeEvent): Promise<{ enqueued: number }> {
      const subscriptions = options.alertSubscriptionRepository.listSubscriptions({
        enabledOnly: true,
      });

      for (const subscription of subscriptions) {
        const dedupeKey = createDedupeKey(event.id, subscription);
        await alertQueue.add(
          "deliver-alert",
          {
            eventId: event.id,
            dedupeKey,
            channel: subscription.channel,
            destinationId: subscription.destinationId,
            destinationUrl: subscription.destination.url,
            event,
          },
          {
            jobId: dedupeKey,
          },
        );
      }

      return { enqueued: subscriptions.length };
    },
  };
}

export type AlertDispatcher = ReturnType<typeof createAlertDispatcher>;
