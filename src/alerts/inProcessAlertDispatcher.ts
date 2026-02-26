import { createWebhookChannel, type WebhookChannel } from "./channels/webhookChannel.js";
import type { ChangeEvent } from "../evidence/changeEvent.js";
import type {
  AlertSubscriptionRepository,
  AlertSubscriptionDTO,
} from "./alertSubscriptionRepository.js";
import type { AlertDeliveryRepository } from "./alertDeliveryRepository.js";

type RetryPolicy = {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs?: number;
  jitterRatio?: number;
};

function withJitter(valueMs: number, jitterRatio: number): number {
  const jitter = valueMs * jitterRatio;
  const delta = (Math.random() * 2 - 1) * jitter;
  return Math.max(0, Math.round(valueMs + delta));
}

function computeBackoff(attempt: number, policy: RetryPolicy): number {
  const raw = policy.baseDelayMs * 2 ** Math.max(0, attempt - 1);
  const capped = policy.maxDelayMs ? Math.min(raw, policy.maxDelayMs) : raw;
  return withJitter(capped, policy.jitterRatio ?? 0.2);
}

function createDedupeKey(eventId: string, subscription: AlertSubscriptionDTO): string {
  return `${eventId}:${subscription.channel}:${subscription.destinationId}`;
}

export type InProcessAlertDispatcher = {
  enqueueForEvent: (event: ChangeEvent) => Promise<{ enqueued: number }>;
  close: () => Promise<void>;
};

export function createInProcessAlertDispatcher(options: {
  alertSubscriptionRepository: Pick<AlertSubscriptionRepository, "listSubscriptions">;
  alertDeliveryRepository: AlertDeliveryRepository;
  webhookChannel?: WebhookChannel;
  now?: () => Date;
  retryPolicy?: RetryPolicy;
}): InProcessAlertDispatcher {
  const webhookChannel = options.webhookChannel ?? createWebhookChannel();
  const now = options.now ?? (() => new Date());
  const retryPolicy: RetryPolicy =
    options.retryPolicy ?? {
      maxAttempts: 3,
      baseDelayMs: 30_000,
      maxDelayMs: 5 * 60_000,
      jitterRatio: 0.2,
    };

  const timers = new Map<string, NodeJS.Timeout>();
  let closed = false;

  function clearTimer(dedupeKey: string) {
    const timer = timers.get(dedupeKey);
    if (!timer) {
      return;
    }
    clearTimeout(timer);
    timers.delete(dedupeKey);
  }

  function schedule(dedupeKey: string, delayMs: number, fn: () => void) {
    clearTimer(dedupeKey);
    const timer = setTimeout(() => {
      timers.delete(dedupeKey);
      fn();
    }, delayMs);
    timers.set(dedupeKey, timer);
  }

  async function deliverOnce(input: {
    event: ChangeEvent;
    subscription: AlertSubscriptionDTO;
    dedupeKey: string;
  }): Promise<void> {
    if (closed) {
      return;
    }

    const attemptedAt = now().toISOString();
    const record = options.alertDeliveryRepository.markPending({
      dedupeKey: input.dedupeKey,
      eventId: input.event.id,
      channel: input.subscription.channel,
      destinationId: input.subscription.destinationId,
      destinationUrl: input.subscription.destination.url,
      attemptedAt,
    });

    try {
      await webhookChannel.deliver({
        event: input.event,
        destinationUrl: input.subscription.destination.url,
        dedupeKey: input.dedupeKey,
      });

      options.alertDeliveryRepository.markDelivered({
        dedupeKey: input.dedupeKey,
        deliveredAt: now().toISOString(),
      });
      return;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Alert delivery failed";
      const code =
        Boolean(error) && typeof error === "object" && error !== null && "code" in error
          ? String((error as { code?: unknown }).code ?? "ALERT_DELIVERY_FAILED")
          : "ALERT_DELIVERY_FAILED";

      options.alertDeliveryRepository.recordFailure({
        dedupeKey: input.dedupeKey,
        failedAt: now().toISOString(),
        error: {
          code,
          message,
        },
      });

      if (record.attemptsMade < retryPolicy.maxAttempts) {
        const delay = computeBackoff(record.attemptsMade, retryPolicy);
        schedule(input.dedupeKey, delay, () => {
          void deliverOnce(input);
        });
      }
    }
  }

  return {
    async enqueueForEvent(event) {
      const subscriptions = options.alertSubscriptionRepository.listSubscriptions({
        enabledOnly: true,
      });

      for (const subscription of subscriptions) {
        const dedupeKey = createDedupeKey(event.id, subscription);
        const existing = options.alertDeliveryRepository.getByDedupeKey(dedupeKey);
        if (existing?.status === "delivered") {
          continue;
        }

        // If there's already a scheduled retry, do not schedule a second one.
        if (timers.has(dedupeKey)) {
          continue;
        }

        schedule(dedupeKey, 0, () => {
          void deliverOnce({
            event,
            subscription,
            dedupeKey,
          });
        });
      }

      return { enqueued: subscriptions.length };
    },

    async close() {
      closed = true;
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    },
  };
}
