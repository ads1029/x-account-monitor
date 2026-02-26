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
import { PollRunRepository } from "../pollRunRepository.js";
import { createPollWorker } from "../pollWorker.js";
import { createPollTargetExecutor } from "../pollTarget.js";

function createExtractedSnapshot(input: {
  capturedAt: string;
  text: string;
  imageSrc?: string;
  videoSrc?: string;
}) {
  return {
    url: "https://x.com/example",
    capturedAt: input.capturedAt,
    records: [
      {
        stableId: "tweet-1",
        text: input.text,
        media: [
          input.imageSrc
            ? {
                kind: "image" as const,
                id: input.imageSrc,
                src: input.imageSrc,
              }
            : null,
          input.videoSrc
            ? {
                kind: "video" as const,
                id: input.videoSrc,
                src: input.videoSrc,
              }
            : null,
        ].filter(
          (entry): entry is { kind: "image" | "video"; id: string; src: string } =>
            Boolean(entry),
        ),
      },
    ],
  };
}

function createRenderedCaptureFixture(capturedAt: string) {
  return {
    sourceUrl: "https://x.com/example",
    finalUrl: "https://x.com/example",
    capturedAt,
    html: "<main><article data-testid=\"tweet\">content</article></main>",
    screenshot: {
      data: new Uint8Array([137, 80, 78, 71]),
      mimeType: "image/png" as const,
    },
    dom: {
      mainVisible: true,
      timelineVisible: true,
      semanticMarkers: ["tweetText"],
      posts: [],
    },
  };
}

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
          jobTemplate?: {
            name?: string;
            data?: { targetId: number };
          },
        ) => Promise<unknown>;
        removeJobScheduler: (schedulerId: string) => Promise<unknown>;
      },
    });

    await schedulerClient.upsertJobScheduler(
      "target:7",
      { every: 180_000 },
      {
        name: "poll-target",
        data: {
          targetId: 7,
        },
      },
    );
    await schedulerClient.removeJobScheduler("target:7");

    expect(queueUpsert).toHaveBeenCalledWith(
      "target:7",
      { every: 180_000 },
      {
        name: "poll-target",
        data: {
          targetId: 7,
        },
      },
    );
    expect(queueRemove).toHaveBeenCalledWith("target:7");
  });

  it("retries transient failures and records terminal failures", async () => {
    const pollRunRepository = new PollRunRepository();
    const pollTarget = vi.fn();

    createPollWorker({
      connection: { host: "redis" },
      pollRunRepository,
      pollTarget,
      now: () => new Date("2026-02-24T00:00:00.000Z"),
    });

    expect(workerCtor).toHaveBeenCalledWith(
      "target-polling",
      expect.objectContaining({ connection: { host: "redis" } }),
    );
    expect(workerProcessor).not.toBeNull();

    pollTarget.mockRejectedValueOnce({
      code: "NETWORK_TIMEOUT",
      message: "request timed out",
    });

    await expect(
      workerProcessor?.({
        data: { targetId: 1 },
        attemptsMade: 0,
        opts: { attempts: 3 },
      }),
    ).rejects.toMatchObject({ code: "NETWORK_TIMEOUT" });

    expect(pollRunRepository.listFailedRunsForTarget(1)).toHaveLength(0);

    pollTarget.mockRejectedValueOnce({
      code: "NETWORK_TIMEOUT",
      message: "request timed out",
    });

    await workerProcessor?.({
      data: { targetId: 1 },
      attemptsMade: 2,
      opts: { attempts: 3 },
    });

    const exhaustedFailure = pollRunRepository.getLatestRunForTarget(1);
    expect(exhaustedFailure).toMatchObject({
      targetId: 1,
      outcome: "failed",
      attemptsMade: 3,
    });

    pollTarget.mockRejectedValueOnce({
      code: "TERMINAL_PARSE_ERROR",
      message: "markup mismatch",
    });

    await workerProcessor?.({
      data: { targetId: 2 },
      attemptsMade: 0,
      opts: { attempts: 3 },
    });

    const terminalFailure = pollRunRepository.getLatestRunForTarget(2);
    expect(terminalFailure).toMatchObject({
      targetId: 2,
      outcome: "failed",
      attemptsMade: 1,
      error: {
        code: "TERMINAL_PARSE_ERROR",
        message: "markup mismatch",
      },
    });
  });

  it("records successful changed and no-change outcomes using pollTarget executor", async () => {
    const pollRunRepository = new PollRunRepository();
    const capture = vi
      .fn()
      .mockResolvedValueOnce(createRenderedCaptureFixture("2026-02-24T00:00:00.000Z") as never)
      .mockResolvedValueOnce(createRenderedCaptureFixture("2026-02-24T00:01:00.000Z") as never)
      .mockResolvedValueOnce(createRenderedCaptureFixture("2026-02-24T00:02:00.000Z") as never);
    const extract = vi
      .fn()
      .mockReturnValueOnce(
        createExtractedSnapshot({
          capturedAt: "2026-02-24T00:00:00.000Z",
          text: "first",
          imageSrc: "https://cdn.x.com/media/1.jpg",
        }),
      )
      .mockReturnValueOnce(
        createExtractedSnapshot({
          capturedAt: "2026-02-24T00:01:00.000Z",
          text: "first",
          imageSrc: "https://cdn.x.com/media/1.jpg",
        }),
      )
      .mockReturnValueOnce(
        createExtractedSnapshot({
          capturedAt: "2026-02-24T00:02:00.000Z",
          text: "second",
          imageSrc: "https://cdn.x.com/media/1.jpg",
        }),
      );

    const pollTarget = createPollTargetExecutor({
      targetRepository: {
        getTargetById: () => ({
          id: 5,
          handle: "Example",
          handleNormalized: "example",
        }),
      },
      capture,
      extract,
    });

    createPollWorker({
      connection: { host: "redis" },
      pollRunRepository,
      pollTarget,
      now: () => new Date("2026-02-24T00:05:00.000Z"),
    });

    await workerProcessor?.({
      data: { targetId: 5 },
      attemptsMade: 0,
      opts: { attempts: 3 },
    });

    expect(pollRunRepository.getLatestRunForTarget(5)).toMatchObject({
      targetId: 5,
      outcome: "success",
      didChange: false,
    });

    await workerProcessor?.({
      data: { targetId: 5 },
      attemptsMade: 0,
      opts: { attempts: 3 },
    });

    expect(pollRunRepository.getLatestRunForTarget(5)).toMatchObject({
      targetId: 5,
      outcome: "success",
      didChange: false,
    });

    await workerProcessor?.({
      data: { targetId: 5 },
      attemptsMade: 0,
      opts: { attempts: 3 },
    });

    const latest = pollRunRepository.getLatestRunForTarget(5);
    expect(latest).toMatchObject({
      targetId: 5,
      outcome: "success",
      didChange: true,
      attemptsMade: 1,
    });

    const failed = pollRunRepository.listFailedRunsForTarget(5);
    expect(failed).toHaveLength(0);
  });

  it("records capture and detection failures as worker failures", async () => {
    const pollRunRepository = new PollRunRepository();
    const extract = vi.fn(() => {
      throw Object.assign(new Error("extract failed"), {
        code: "CAPTURE_SEMANTIC_INVALID",
      });
    });

    const pollTarget = createPollTargetExecutor({
      targetRepository: {
        getTargetById: () => ({
          id: 9,
          handle: "Example",
          handleNormalized: "example",
        }),
      },
      capture: vi.fn(async () => createRenderedCaptureFixture("2026-02-24T00:03:00.000Z") as never),
      extract,
    });

    createPollWorker({
      connection: { host: "redis" },
      pollRunRepository,
      pollTarget,
      now: () => new Date("2026-02-24T00:06:00.000Z"),
    });

    await workerProcessor?.({
      data: { targetId: 9 },
      attemptsMade: 2,
      opts: { attempts: 3 },
    });

    const failure = pollRunRepository.getLatestRunForTarget(9);
    expect(failure).toMatchObject({
      targetId: 9,
      outcome: "failed",
      didChange: false,
      attemptsMade: 3,
      error: {
        code: "CAPTURE_SEMANTIC_INVALID",
        message: "extract failed",
      },
    });
  });

});
