import { describe, expect, it, vi } from "vitest";

import { createPollTargetExecutor } from "../pollTarget.js";
import { InMemoryDetectionBaselineRepository } from "../../detection/baselineRepository.js";

function createRenderedCaptureFixture(capturedAt: string) {
  return {
    sourceUrl: "https://x.com/example",
    finalUrl: "https://x.com/example",
    capturedAt,
    html: "<main></main>",
    screenshot: {
      data: new Uint8Array([1, 2, 3]),
      mimeType: "image/png" as const,
    },
    dom: {
      mainVisible: true,
      timelineVisible: true,
      semanticMarkers: ["article"],
      posts: [],
    },
  };
}

function createExtractedSnapshot(input: {
  capturedAt: string;
  text?: string;
  imageSrc?: string;
  videoSrc?: string;
}) {
  const media = [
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
  ].filter((entry): entry is { kind: "image" | "video"; id: string; src: string } => Boolean(entry));

  return {
    url: "https://x.com/example",
    capturedAt: input.capturedAt,
    records: [
      {
        stableId: "tweet-1",
        text: input.text ?? "base post",
        media,
      },
    ],
  };
}

describe("poll target change detection", () => {
  it("bootstraps baseline without emitting change", async () => {
    const capture = vi.fn(async () => ({}) as never);
    const extract = vi.fn(() => ({
      url: "https://x.com/example",
      capturedAt: "2026-02-24T00:00:00.000Z",
      records: [
        {
          stableId: "tweet-1",
          text: "hello",
          media: [],
        },
      ],
    }));
    const detect = vi.fn(() => ({
      didChange: false,
      reason: "baseline-initialized" as const,
      modalities: {
        text: { changed: false, reasons: [] },
        image: { changed: false, reasons: [] },
        video: { changed: false, reasons: [] },
      },
      previousFingerprint: null,
      currentFingerprint: "fp-initial",
    }));

    const targetRepository = {
      getTargetById(targetId: number) {
        if (targetId !== 42) {
          return null;
        }

        return {
          id: 42,
          handle: "Example",
          handleNormalized: "example",
        };
      },
    };

    const baselineRepository = new InMemoryDetectionBaselineRepository();
    const pollTarget = createPollTargetExecutor({
      targetRepository,
      baselineRepository,
      capture,
      extract,
      detect,
    });

    await expect(pollTarget(42)).resolves.toEqual({ didChange: false });
    expect(capture).toHaveBeenCalledWith("https://x.com/example");
    expect(extract).toHaveBeenCalledTimes(1);
    expect(detect).toHaveBeenCalledWith(
      expect.objectContaining({
        targetId: 42,
        baselineRepository,
        capturedAt: "2026-02-24T00:00:00.000Z",
      }),
    );
  });

  it("detects modality deltas through pollTarget", async () => {
    const snapshots = [
      createExtractedSnapshot({
        capturedAt: "2026-02-24T00:00:00.000Z",
        text: "base post",
        imageSrc: "https://cdn.x.com/media/base.jpg",
      }),
      createExtractedSnapshot({
        capturedAt: "2026-02-24T00:01:00.000Z",
        text: "base post",
        imageSrc: "https://cdn.x.com/media/base.jpg",
      }),
      createExtractedSnapshot({
        capturedAt: "2026-02-24T00:02:00.000Z",
        text: "updated post text",
        imageSrc: "https://cdn.x.com/media/base.jpg",
      }),
      createExtractedSnapshot({
        capturedAt: "2026-02-24T00:03:00.000Z",
        text: "updated post text",
        imageSrc: "https://cdn.x.com/media/changed.jpg",
      }),
      createExtractedSnapshot({
        capturedAt: "2026-02-24T00:04:00.000Z",
        text: "updated post text",
        imageSrc: "https://cdn.x.com/media/changed.jpg",
        videoSrc: "https://video.x.com/clip/new.mp4",
      }),
    ];

    const capture = vi
      .fn()
      .mockResolvedValue(createRenderedCaptureFixture("2026-02-24T00:00:00.000Z") as never);
    const extract = vi.fn(() => {
      const next = snapshots.shift();
      if (!next) {
        throw new Error("test snapshot fixture exhausted");
      }
      return next;
    });

    const pollTarget = createPollTargetExecutor({
      targetRepository: {
        getTargetById: () => ({
          id: 7,
          handle: "Example",
          handleNormalized: "example",
        }),
      },
      baselineRepository: new InMemoryDetectionBaselineRepository(),
      capture,
      extract,
    });

    await expect(pollTarget(7)).resolves.toEqual({ didChange: false });
    await expect(pollTarget(7)).resolves.toEqual({ didChange: false });
    await expect(pollTarget(7)).resolves.toMatchObject({ didChange: true });
    await expect(pollTarget(7)).resolves.toMatchObject({ didChange: true });
    await expect(pollTarget(7)).resolves.toMatchObject({ didChange: true });
  });

  it("updates baseline only after successful comparisons", async () => {
    const extract = vi
      .fn()
      .mockReturnValueOnce(
        createExtractedSnapshot({
          capturedAt: "2026-02-24T00:00:00.000Z",
          text: "base post",
          imageSrc: "https://cdn.x.com/media/base.jpg",
        }),
      )
      .mockReturnValueOnce(
        createExtractedSnapshot({
          capturedAt: "2026-02-24T00:02:00.000Z",
          text: "new post",
          imageSrc: "https://cdn.x.com/media/base.jpg",
        }),
      )
      .mockReturnValueOnce(
        createExtractedSnapshot({
          capturedAt: "2026-02-24T00:03:00.000Z",
          text: "new post",
          imageSrc: "https://cdn.x.com/media/base.jpg",
        }),
      );

    const capture = vi
      .fn()
      .mockResolvedValueOnce(
        createRenderedCaptureFixture("2026-02-24T00:00:00.000Z") as never,
      )
      .mockRejectedValueOnce(new Error("capture crashed"))
      .mockResolvedValueOnce(
        createRenderedCaptureFixture("2026-02-24T00:03:00.000Z") as never,
      )
      .mockResolvedValueOnce(
        createRenderedCaptureFixture("2026-02-24T00:04:00.000Z") as never,
      );

    const pollTarget = createPollTargetExecutor({
      targetRepository: {
        getTargetById: () => ({
          id: 11,
          handle: "Example",
          handleNormalized: "example",
        }),
      },
      baselineRepository: new InMemoryDetectionBaselineRepository(),
      capture,
      extract,
    });

    await expect(pollTarget(11)).resolves.toEqual({ didChange: false });
    await expect(pollTarget(11)).rejects.toThrow("capture crashed");
    await expect(pollTarget(11)).resolves.toMatchObject({ didChange: true });
    await expect(pollTarget(11)).resolves.toEqual({ didChange: false });
  });
});
