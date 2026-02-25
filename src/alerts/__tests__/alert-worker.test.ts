import { describe, expect, it } from "vitest";

import { AlertDeliveryRepository } from "../alertDeliveryRepository.js";
import { AlertSubscriptionRepository } from "../alertSubscriptionRepository.js";

describe("alert repositories", () => {
  it("persists delivery attempt ledger and dedupe keys", () => {
    const subscriptions = new AlertSubscriptionRepository();
    const deliveries = new AlertDeliveryRepository();

    const subscription = subscriptions.createSubscription({
      channel: "webhook",
      destination: {
        url: "https://example.test/hooks/target",
      },
    });

    const dedupeKey = "evt-1:webhook:dest-1";
    deliveries.markPending({
      dedupeKey,
      eventId: "evt-1",
      channel: "webhook",
      destinationId: subscription.destinationId,
      destinationUrl: subscription.destination.url,
      attemptedAt: "2026-02-25T00:00:00.000Z",
    });

    deliveries.recordFailure({
      dedupeKey,
      failedAt: "2026-02-25T00:00:02.000Z",
      error: {
        code: "WEBHOOK_HTTP_500",
        message: "Webhook endpoint returned 500",
      },
    });

    deliveries.markPending({
      dedupeKey,
      eventId: "evt-1",
      channel: "webhook",
      destinationId: subscription.destinationId,
      destinationUrl: subscription.destination.url,
      attemptedAt: "2026-02-25T00:00:10.000Z",
    });

    deliveries.markDelivered({
      dedupeKey,
      deliveredAt: "2026-02-25T00:00:11.000Z",
    });

    const ledger = deliveries.listDeliveries();
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({
      eventId: "evt-1",
      destinationId: "dest-1",
      dedupeKey,
      attemptsMade: 2,
      status: "delivered",
      error: null,
    });

    const firstRead = subscriptions.getSubscriptionById(subscription.id);
    expect(firstRead).not.toBeNull();
    firstRead!.destination.url = "https://mutated.example.test";

    const secondRead = subscriptions.getSubscriptionById(subscription.id);
    expect(secondRead?.destination.url).toBe("https://example.test/hooks/target");
  });
});
