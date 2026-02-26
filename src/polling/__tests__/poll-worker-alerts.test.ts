import { beforeEach, describe, expect, it, vi } from "vitest";

type WorkerProcessor = (job: {
  data: { targetId: number };
  attemptsMade: number;
  opts: { attempts?: number };
}) => Promise<void>;

const workerCtor = vi.fn();
let workerProcessor: WorkerProcessor | null = null;

vi.mock("bullmq", () => {
  class Worker {
    constructor(name: string, processor: WorkerProcessor, options: unknown) {
      workerCtor(name, options);
      workerProcessor = processor;
    }
  }

  class Queue {}

  return {
    Queue,
    Worker,
  };
});

import { InMemoryChangeEventRepository } from "../../evidence/changeEventRepository.js";
import { PollRunRepository } from "../pollRunRepository.js";
import { createPollWorker } from "../pollWorker.js";

describe("poll worker alerts integration", () => {
  beforeEach(() => {
    workerCtor.mockReset();
    workerProcessor = null;
  });

  it("enqueues alerts only for changed outcomes", async () => {
    const pollRunRepository = new PollRunRepository();
    const changeEventRepository = new InMemoryChangeEventRepository();
    const enqueueForEvent = vi.fn(async () => ({ enqueued: 1 }));
    const pollTarget = vi
      .fn()
      .mockResolvedValueOnce({ didChange: false })
      .mockResolvedValueOnce({
         didChange: true,
         changeEventCandidate: {
           targetId: 5,
           handleNormalized: "example",
           sourceUrl: "https://x.com/example",
           detectedAt: "2026-02-25T01:00:00.000Z",
           beforeFingerprint: "fp-before",
           afterFingerprint: "fp-after",
           changeTags: ["content"],
           previousEventId: null,
           previousEventPath: null,
           diff: {
             beforeFingerprint: "fp-before",
             afterFingerprint: "fp-after",
             reasons: ["text.updated"],
             added: [],
             removed: [],
             updated: ["tweet-1"],
           },
           evidence: {
             mode: "screenshot" as const,
             collectorVersion: "capture@1.0.0",
             eventFolderPath: null,
             eventMetadataPath: null,
             artifacts: [
               {
                 mode: "screenshot" as const,
                 key: "targets/5/events/evt-1/screenshot.png",
                 relativePath: null,
                 hash: "sha256:test",
                 mimeType: "image/png",
               },
             ],
             captureFailures: [],
           },
         },
       });

    createPollWorker({
      connection: { host: "redis" },
      pollRunRepository,
      pollTarget,
      changeEventRepository,
      alertDispatcher: {
        enqueueForEvent,
      },
      now: () => new Date("2026-02-25T01:10:00.000Z"),
    });

    expect(workerCtor).toHaveBeenCalledWith(
      "target-polling",
      expect.objectContaining({ connection: { host: "redis" } }),
    );

    await workerProcessor?.({
      data: { targetId: 5 },
      attemptsMade: 0,
      opts: { attempts: 3 },
    });

    expect(enqueueForEvent).not.toHaveBeenCalled();
    expect(changeEventRepository.listTimeline()).toHaveLength(0);

    await workerProcessor?.({
      data: { targetId: 5 },
      attemptsMade: 0,
      opts: { attempts: 3 },
    });

    expect(enqueueForEvent).toHaveBeenCalledTimes(1);
    expect(enqueueForEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        targetId: 5,
        afterFingerprint: "fp-after",
      }),
    );

    expect(changeEventRepository.listTimeline()).toHaveLength(1);
  });
});
