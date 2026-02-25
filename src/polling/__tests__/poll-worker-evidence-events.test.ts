import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
import { createEvidenceArtifactService } from "../../evidence/evidenceArtifactService.js";
import { createPollTargetExecutor } from "../pollTarget.js";
import { createPollWorker } from "../pollWorker.js";

const tempRoots: string[] = [];

async function createTempRoot(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "x-monitor-worker-evidence-"));
  tempRoots.push(root);
  return root;
}

function createCaptureFixture(detectedAt: string) {
  return {
    sourceUrl: "https://x.com/example",
    finalUrl: "https://x.com/example",
    capturedAt: detectedAt,
    html: "<main><article data-testid=\"tweet\">updated</article></main>",
    screenshot: {
      data: new Uint8Array([137, 80, 78, 71]),
      mimeType: "image/png" as const,
    },
    dom: {
      mainVisible: true,
      timelineVisible: true,
      semanticMarkers: ["tweetText"],
      posts: [
        {
          stableId: "tweet-1",
          text: "updated post",
          media: [],
        },
      ],
    },
  };
}

function createSnapshotFixture(detectedAt: string) {
  return {
    url: "https://x.com/example",
    capturedAt: detectedAt,
    records: [
      {
        stableId: "tweet-1",
        text: "updated post",
        media: [],
      },
    ],
  };
}

describe("poll worker change evidence events", () => {
  beforeEach(() => {
    workerCtor.mockReset();
    workerProcessor = null;
  });

  it("includes screenshot and archive metadata by mode", async () => {
    const rootDir = await createTempRoot();
    const changeEventRepository = new InMemoryChangeEventRepository();
    const detect = vi.fn(() => ({
      didChange: true,
      reason: "meaningful-delta" as const,
      modalities: {
        text: { changed: true, reasons: ["post:tweet-1"] },
        image: { changed: false, reasons: [] },
        video: { changed: false, reasons: [] },
      },
      previousFingerprint: "fp-before",
      currentFingerprint: "fp-after",
    }));

    const pollTarget = createPollTargetExecutor({
      targetRepository: {
        getTargetById(targetId: number) {
          return {
            id: targetId,
            handle: "Example",
            handleNormalized: `example-${targetId}`,
            evidenceMode:
              targetId === 2 ? ("full-page-archive" as const) : ("screenshot" as const),
          };
        },
      },
      capture: vi
        .fn()
        .mockResolvedValueOnce(createCaptureFixture("2026-02-24T09:00:00.000Z") as never)
        .mockResolvedValueOnce(createCaptureFixture("2026-02-24T09:01:00.000Z") as never),
      extract: vi
        .fn()
        .mockReturnValueOnce(createSnapshotFixture("2026-02-24T09:00:00.000Z"))
        .mockReturnValueOnce(createSnapshotFixture("2026-02-24T09:01:00.000Z")),
      detect,
      evidenceArtifactService: createEvidenceArtifactService({
        rootDir: path.join(rootDir, "evidence"),
      }),
      changeEventRepository,
    });

    createPollWorker({
      connection: { host: "redis" },
      pollRunRepository: {
        recordSuccessfulRun: vi.fn(),
        recordFailedRun: vi.fn(),
      } as never,
      pollTarget,
      changeEventRepository,
      now: () => new Date("2026-02-24T10:00:00.000Z"),
    });

    await workerProcessor?.({
      data: { targetId: 1 },
      attemptsMade: 0,
      opts: { attempts: 3 },
    });

    await workerProcessor?.({
      data: { targetId: 2 },
      attemptsMade: 0,
      opts: { attempts: 3 },
    });

    const timeline = changeEventRepository.listTimeline();
    expect(timeline).toHaveLength(2);

    const screenshotOnly = timeline.find((event) => event.targetId === 1);
    const fullArchive = timeline.find((event) => event.targetId === 2);

    expect(screenshotOnly?.evidence.mode).toBe("screenshot");
    expect(screenshotOnly?.evidence.eventFolderPath).toContain("evidence/target-1-example-1");
    expect(screenshotOnly?.evidence.artifacts).toHaveLength(2);
    expect(screenshotOnly?.evidence.artifacts[0]).toMatchObject({
      mode: "screenshot",
      mimeType: "image/png",
      key: expect.stringContaining("screenshot.png"),
      hash: expect.stringMatching(/^sha256:/),
      relativePath: expect.stringContaining("screenshot.png"),
    });
    expect(screenshotOnly?.evidence.artifacts[1]).toMatchObject({
      mode: "screenshot",
      mimeType: "text/html",
      key: expect.stringContaining("page.html"),
      hash: expect.stringMatching(/^sha256:/),
      relativePath: expect.stringContaining("page.html"),
    });

    expect(fullArchive?.evidence.mode).toBe("full-page-archive");
    expect(fullArchive?.evidence.artifacts).toHaveLength(2);
    expect(fullArchive?.evidence.artifacts[0]).toMatchObject({
      mode: "full-page-archive",
      mimeType: "image/png",
      key: expect.stringContaining("screenshot.png"),
      hash: expect.stringMatching(/^sha256:/),
      relativePath: expect.stringContaining("screenshot.png"),
    });
    expect(fullArchive?.evidence.artifacts[1]).toMatchObject({
      mode: "full-page-archive",
      mimeType: "text/html",
      key: expect.stringContaining("page.html"),
      hash: expect.stringMatching(/^sha256:/),
      relativePath: expect.stringContaining("page.html"),
    });

    expect(fullArchive?.previousEventId).toBe(screenshotOnly?.id);
    expect(fullArchive?.previousEventPath).toBe(screenshotOnly?.evidence.eventMetadataPath);
  });

  it("writes change events only when didChange is true", async () => {
    const changeEventRepository = new InMemoryChangeEventRepository();
    const pollTarget = vi
      .fn()
      .mockResolvedValueOnce({ didChange: false })
      .mockResolvedValueOnce({
        didChange: true,
        changeEventCandidate: {
          targetId: 3,
          handleNormalized: "example",
          sourceUrl: "https://x.com/example",
          detectedAt: "2026-02-24T10:00:00.000Z",
          beforeFingerprint: "fp-before",
          afterFingerprint: "fp-after",
          changeTags: ["content", "structural"],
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
            collectorVersion: "capture@1.2.0",
            eventFolderPath: "evidence/target-3-example/2026-02-24/20260224T100000Z-example-event-01",
            eventMetadataPath:
              "evidence/target-3-example/2026-02-24/20260224T100000Z-example-event-01/20260224T100000Z-example-event.json",
            artifacts: [
              {
                mode: "screenshot" as const,
                key: "targets/3/events/test/screenshot.png",
                relativePath: "20260224T100000Z-example-screenshot.png",
                hash: "sha256:abc",
                mimeType: "image/png",
              },
            ],
            captureFailures: [],
          },
        },
      });

    createPollWorker({
      connection: { host: "redis" },
      pollRunRepository: {
        recordSuccessfulRun: vi.fn(),
        recordFailedRun: vi.fn(),
      } as never,
      pollTarget,
      changeEventRepository,
      now: () => new Date("2026-02-24T10:10:00.000Z"),
    });

    await workerProcessor?.({
      data: { targetId: 3 },
      attemptsMade: 0,
      opts: { attempts: 3 },
    });
    await workerProcessor?.({
      data: { targetId: 3 },
      attemptsMade: 0,
      opts: { attempts: 3 },
    });

    expect(changeEventRepository.listTimeline()).toHaveLength(1);
    expect(changeEventRepository.listTimeline()[0].targetId).toBe(3);
  });
});

afterEach(async () => {
  while (tempRoots.length > 0) {
    const root = tempRoots.pop();
    if (root) {
      await rm(root, { recursive: true, force: true });
    }
  }
});
