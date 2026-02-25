import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChangeEvent } from "../../evidence/changeEvent.js";

type WorkerProcessor = (job: {
  data: {
    eventId: string;
    dedupeKey: string;
    channel: "webhook";
    destinationId: string;
    destinationUrl: string;
    event: ChangeEvent;
  };
  attemptsMade: number;
  opts: { attempts?: number };
}) => Promise<void>;

const queueCtor = vi.fn();
const queueAdd = vi.fn<
  (name: string, data: any, options?: any) => Promise<unknown>
>(async () => undefined);
const workerCtor = vi.fn();
let workerProcessor: WorkerProcessor | null = null;

vi.mock("bullmq", () => {
  class Queue {
    add = queueAdd;

    constructor(name: string, options: unknown) {
      queueCtor(name, options);
    }
  }

  class Worker {
    constructor(name: string, processor: WorkerProcessor, options: unknown) {
      workerCtor(name, options);
      workerProcessor = processor;
    }
  }

  return {
    Queue,
    Worker,
  };
});

import { createAlertDispatcher } from "../alertDispatcher.js";
import { AlertDeliveryRepository } from "../alertDeliveryRepository.js";
import { createAlertWorker } from "../alertWorker.js";
import { AlertSubscriptionRepository } from "../alertSubscriptionRepository.js";

function createEvent(id: string): ChangeEvent {
  return {
    id,
    targetId: 7,
    handleNormalized: "example",
    sourceUrl: "https://x.com/example",
    detectedAt: "2026-02-25T00:00:00.000Z",
    beforeFingerprint: "fp-before",
    afterFingerprint: "fp-after",
    diff: {
      beforeFingerprint: "fp-before",
      afterFingerprint: "fp-after",
      reasons: ["text.updated"],
      added: [],
      removed: [],
      updated: ["tweet-1"],
    },
    evidence: {
      mode: "screenshot",
      collectorVersion: "capture@1.0.0",
      artifacts: [
        {
          mode: "screenshot",
          key: "targets/7/events/evt-1/screenshot.png",
          hash: "sha256:abc",
          mimeType: "image/png",
        },
      ],
    },
  };
}

describe("alert repositories", () => {
  beforeEach(() => {
    queueCtor.mockReset();
    queueAdd.mockReset();
    workerCtor.mockReset();
    workerProcessor = null;
  });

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

  it("delivers webhook alerts with retry-aware status transitions", async () => {
    const subscriptions = new AlertSubscriptionRepository();
    const deliveries = new AlertDeliveryRepository();
    const event = createEvent("evt-2");

    subscriptions.createSubscription({
      channel: "webhook",
      destination: {
        url: "https://example.test/hooks/target",
      },
    });

    const dispatcher = createAlertDispatcher({
      alertSubscriptionRepository: subscriptions,
      alertQueue: {
        add: queueAdd,
      },
    });

    await dispatcher.enqueueForEvent(event);

    expect(queueAdd).toHaveBeenCalledWith(
      "deliver-alert",
      expect.objectContaining({
        eventId: "evt-2",
        destinationId: "dest-1",
        dedupeKey: "evt-2:webhook:dest-1",
      }),
      expect.objectContaining({
        jobId: "evt-2:webhook:dest-1",
      }),
    );

    const webhookChannel = {
      deliver: vi
        .fn()
        .mockRejectedValueOnce({
          code: "WEBHOOK_HTTP_500",
          message: "Webhook endpoint returned HTTP 500",
        })
        .mockResolvedValueOnce(undefined),
    };

    createAlertWorker({
      connection: { host: "redis" },
      alertDeliveryRepository: deliveries,
      webhookChannel,
      now: () => new Date("2026-02-25T00:10:00.000Z"),
    });

    expect(workerCtor).toHaveBeenCalledWith(
      "change-alerts",
      expect.objectContaining({ connection: { host: "redis" } }),
    );

    const queuedJob = queueAdd.mock.calls[0]?.[1] as unknown as Parameters<
      NonNullable<typeof workerProcessor>
    >[0]["data"];
    expect(queuedJob).toBeDefined();

    await expect(
      workerProcessor?.({
        data: queuedJob,
        attemptsMade: 0,
        opts: { attempts: 3 },
      }),
    ).rejects.toMatchObject({ code: "WEBHOOK_HTTP_500" });

    expect(deliveries.getByDedupeKey("evt-2:webhook:dest-1")).toMatchObject({
      attemptsMade: 1,
      status: "failed",
      error: {
        code: "WEBHOOK_HTTP_500",
      },
    });

    await workerProcessor?.({
      data: queuedJob,
      attemptsMade: 1,
      opts: { attempts: 3 },
    });

    expect(deliveries.getByDedupeKey("evt-2:webhook:dest-1")).toMatchObject({
      attemptsMade: 2,
      status: "delivered",
      error: null,
    });
  });

  it("suppresses duplicate event dispatch by deterministic jobId", async () => {
    const subscriptions = new AlertSubscriptionRepository();
    const event = createEvent("evt-3");
    const acceptedJobIds = new Set<string>();
    const acceptedPayloads: unknown[] = [];

    subscriptions.createSubscription({
      channel: "webhook",
      destination: {
        url: "https://example.test/hooks/a",
      },
    });

    const dispatcher = createAlertDispatcher({
      alertSubscriptionRepository: subscriptions,
      alertQueue: {
        add: vi.fn(async (_name, data, options?: { jobId?: string }) => {
          const jobId = options?.jobId;
          if (jobId && !acceptedJobIds.has(jobId)) {
            acceptedJobIds.add(jobId);
            acceptedPayloads.push(data);
          }
        }),
      },
    });

    await dispatcher.enqueueForEvent(event);
    await dispatcher.enqueueForEvent(event);

    expect(acceptedJobIds.size).toBe(1);
    expect(acceptedPayloads).toHaveLength(1);
  });

  it("records terminal failed state with last error details after retries exhaust", async () => {
    const deliveries = new AlertDeliveryRepository();
    const webhookChannel = {
      deliver: vi.fn().mockRejectedValue({
        code: "WEBHOOK_TIMEOUT",
        message: "Webhook delivery timed out",
      }),
    };

    createAlertWorker({
      connection: { host: "redis" },
      alertDeliveryRepository: deliveries,
      webhookChannel,
      now: () => new Date("2026-02-25T00:20:00.000Z"),
    });

    const jobData = {
      eventId: "evt-4",
      dedupeKey: "evt-4:webhook:dest-1",
      channel: "webhook" as const,
      destinationId: "dest-1",
      destinationUrl: "https://example.test/hooks/target",
      event: createEvent("evt-4"),
    };

    await expect(
      workerProcessor?.({
        data: jobData,
        attemptsMade: 0,
        opts: { attempts: 3 },
      }),
    ).rejects.toMatchObject({ code: "WEBHOOK_TIMEOUT" });

    await expect(
      workerProcessor?.({
        data: jobData,
        attemptsMade: 1,
        opts: { attempts: 3 },
      }),
    ).rejects.toMatchObject({ code: "WEBHOOK_TIMEOUT" });

    await workerProcessor?.({
      data: jobData,
      attemptsMade: 2,
      opts: { attempts: 3 },
    });

    expect(deliveries.getByDedupeKey("evt-4:webhook:dest-1")).toMatchObject({
      attemptsMade: 3,
      status: "failed",
      error: {
        code: "WEBHOOK_TIMEOUT",
        message: "Webhook delivery timed out",
      },
    });
  });
});
