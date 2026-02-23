import { beforeEach, describe, expect, it, vi } from "vitest";

const queueCtor = vi.fn();
const workerCtor = vi.fn();

const queueUpsert = vi.fn(async () => undefined);
const queueRemove = vi.fn(async () => undefined);

type WorkerProcessor = (job: {
  data: { targetId: number };
  attemptsMade: number;
  opts: { attempts?: number };
}) => Promise<void>;

let workerProcessor: WorkerProcessor | null = null;

vi.mock("bullmq", () => {
  class Queue {
    upsertJobScheduler = queueUpsert;
    removeJobScheduler = queueRemove;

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

import {
  createPollingQueue,
  getPollingQueueDefaultJobOptions,
  getPollingSchedulerClient,
} from "../queue.js";

describe("poll worker retry behavior", () => {
  beforeEach(() => {
    queueCtor.mockReset();
    workerCtor.mockReset();
    queueUpsert.mockReset();
    queueRemove.mockReset();
    workerProcessor = null;
  });

  it("queue bootstrap retry defaults", async () => {
    const queue = createPollingQueue({ connection: { host: "redis" } });

    expect(queueCtor).toHaveBeenCalledWith(
      "target-polling",
      expect.objectContaining({
        connection: { host: "redis" },
        defaultJobOptions: {
          attempts: 3,
          backoff: {
            type: "exponential",
            delay: 30_000,
          },
          removeOnComplete: { count: 500 },
          removeOnFail: { count: 500 },
        },
      }),
    );

    expect(getPollingQueueDefaultJobOptions()).toEqual({
      attempts: 3,
      backoff: {
        type: "exponential",
        delay: 30_000,
      },
      removeOnComplete: { count: 500 },
      removeOnFail: { count: 500 },
    });

    const schedulerClient = getPollingSchedulerClient({
      queue: queue as unknown as {
        upsertJobScheduler: (
          schedulerId: string,
          repeat: { every: number },
        ) => Promise<unknown>;
        removeJobScheduler: (schedulerId: string) => Promise<unknown>;
      },
    });

    await schedulerClient.upsertJobScheduler("target:7", { every: 180_000 });
    await schedulerClient.removeJobScheduler("target:7");

    expect(queueUpsert).toHaveBeenCalledWith("target:7", { every: 180_000 });
    expect(queueRemove).toHaveBeenCalledWith("target:7");
  });

});
