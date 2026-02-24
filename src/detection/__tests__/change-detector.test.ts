import { describe, expect, it } from "vitest";

import {
  buildCanonicalSnapshot,
  type SnapshotInput,
  fingerprintCanonicalSnapshot,
} from "../canonicalSnapshot.js";
import { InMemoryDetectionBaselineRepository } from "../baselineRepository.js";
import { detectMeaningfulChange } from "../changeDetector.js";

function createBaselineSnapshot(): SnapshotInput {
  return {
    handle: "example_user",
    posts: [
      {
        stableId: "tweet-1",
        text: "first post",
        media: [
          {
            kind: "image",
            src: "https://cdn.example.com/photo-1.jpg",
          },
        ],
      },
      {
        stableId: "tweet-2",
        text: "video update",
        media: [
          {
            kind: "video",
            src: "https://video.example.com/clip-1.mp4",
            posterSrc: "https://video.example.com/clip-1.jpg",
            durationSeconds: 12,
          },
        ],
      },
    ],
  };
}

describe("canonical snapshot", () => {
  it("canonical fingerprint stays stable", () => {
    const first = buildCanonicalSnapshot({
      handle: " @ExampleUser ",
      posts: [
        {
          stableId: "tweet-2",
          text: "  hello   world  ",
          media: [
            {
              kind: "image",
              src: "https://cdn.example.com/asset-b.jpg?utm_source=feed",
              width: 1920,
              height: 1080,
            },
          ],
        },
        {
          stableId: "tweet-1",
          text: "video update",
          media: [
            {
              kind: "video",
              src: "https://video.example.com/clip.mp4?cache_bust=1234",
              posterSrc: "https://video.example.com/clip.jpg?size=small",
              durationSeconds: 18,
            },
          ],
        },
      ],
    });

    const second = buildCanonicalSnapshot({
      handle: "exampleuser",
      posts: [
        {
          stableId: "tweet-1",
          text: "video update",
          media: [
            {
              kind: "video",
              src: "https://video.example.com/clip.mp4?cache_bust=9999",
              posterSrc: "https://video.example.com/clip.jpg?size=large",
              durationSeconds: 18,
            },
          ],
        },
        {
          stableId: "tweet-2",
          text: "hello world",
          media: [
            {
              kind: "image",
              src: "https://cdn.example.com/asset-b.jpg?x=1&y=2",
              width: 1920,
              height: 1080,
            },
          ],
        },
      ],
    });

    expect(first).toEqual(second);
    expect(fingerprintCanonicalSnapshot(first)).toBe(
      fingerprintCanonicalSnapshot(second),
    );
  });
});

describe("meaningful change detector", () => {
  it("suppresses no-meaningful-delta runs", () => {
    const baselineRepository = new InMemoryDetectionBaselineRepository();
    const targetId = 42;

    const initialResult = detectMeaningfulChange({
      targetId,
      baselineRepository,
      snapshot: {
        handle: "example_user",
        posts: [
          {
            stableId: "tweet-1",
            text: "first post",
            media: [
              {
                kind: "image",
                src: "https://cdn.example.com/photo.jpg?cache=1",
              },
            ],
          },
        ],
      },
      capturedAt: "2026-02-24T00:00:00.000Z",
    });

    expect(initialResult.didChange).toBe(false);
    expect(initialResult.reason).toBe("baseline-initialized");

    const rerunResult = detectMeaningfulChange({
      targetId,
      baselineRepository,
      snapshot: {
        handle: "@EXAMPLE_USER",
        posts: [
          {
            stableId: "tweet-1",
            text: "  first post  ",
            media: [
              {
                kind: "image",
                src: "https://cdn.example.com/photo.jpg?cache=999",
              },
            ],
          },
        ],
      },
      capturedAt: "2026-02-24T00:01:00.000Z",
    });

    expect(rerunResult).toMatchObject({
      didChange: false,
      reason: "no-meaningful-delta",
      modalities: {
        text: { changed: false },
        image: { changed: false },
        video: { changed: false },
      },
    });

    const baselineAfterNoDelta = baselineRepository.getBaselineForTarget(targetId);
    expect(baselineAfterNoDelta?.capturedAt).toBe("2026-02-24T00:00:00.000Z");

    const invalidCaptureResult = detectMeaningfulChange({
      targetId,
      baselineRepository,
      snapshot: {
        handle: "example_user",
        posts: [],
      },
      captureSucceeded: false,
      capturedAt: "2026-02-24T00:02:00.000Z",
    });

    expect(invalidCaptureResult).toMatchObject({
      didChange: false,
      reason: "capture-invalid",
    });

    const baselineAfterInvalid = baselineRepository.getBaselineForTarget(targetId);
    expect(baselineAfterInvalid?.capturedAt).toBe("2026-02-24T00:00:00.000Z");
  });

  it("detects text-only deltas", () => {
    const baselineRepository = new InMemoryDetectionBaselineRepository();
    const targetId = 7;

    detectMeaningfulChange({
      targetId,
      baselineRepository,
      snapshot: createBaselineSnapshot(),
      capturedAt: "2026-02-24T00:00:00.000Z",
    });

    const result = detectMeaningfulChange({
      targetId,
      baselineRepository,
      snapshot: {
        ...createBaselineSnapshot(),
        posts: [
          {
            stableId: "tweet-1",
            text: "first post edited",
            media: [
              {
                kind: "image",
                src: "https://cdn.example.com/photo-1.jpg?utm=123",
              },
            ],
          },
          createBaselineSnapshot().posts[1],
        ],
      },
      capturedAt: "2026-02-24T00:01:00.000Z",
    });

    expect(result.didChange).toBe(true);
    expect(result.reason).toBe("meaningful-delta");
    expect(result.modalities.text.changed).toBe(true);
    expect(result.modalities.image.changed).toBe(false);
    expect(result.modalities.video.changed).toBe(false);
  });

  it("detects image-only deltas", () => {
    const baselineRepository = new InMemoryDetectionBaselineRepository();
    const targetId = 8;

    detectMeaningfulChange({
      targetId,
      baselineRepository,
      snapshot: createBaselineSnapshot(),
      capturedAt: "2026-02-24T00:00:00.000Z",
    });

    const result = detectMeaningfulChange({
      targetId,
      baselineRepository,
      snapshot: {
        ...createBaselineSnapshot(),
        posts: [
          {
            stableId: "tweet-1",
            text: "first post",
            media: [
              {
                kind: "image",
                src: "https://cdn.example.com/photo-2.jpg",
              },
            ],
          },
          createBaselineSnapshot().posts[1],
        ],
      },
      capturedAt: "2026-02-24T00:01:00.000Z",
    });

    expect(result.didChange).toBe(true);
    expect(result.modalities.text.changed).toBe(false);
    expect(result.modalities.image.changed).toBe(true);
    expect(result.modalities.video.changed).toBe(false);
  });

  it("detects video-only deltas", () => {
    const baselineRepository = new InMemoryDetectionBaselineRepository();
    const targetId = 9;

    detectMeaningfulChange({
      targetId,
      baselineRepository,
      snapshot: createBaselineSnapshot(),
      capturedAt: "2026-02-24T00:00:00.000Z",
    });

    const result = detectMeaningfulChange({
      targetId,
      baselineRepository,
      snapshot: {
        ...createBaselineSnapshot(),
        posts: [
          createBaselineSnapshot().posts[0],
          {
            stableId: "tweet-2",
            text: "video update",
            media: [
              {
                kind: "video",
                src: "https://video.example.com/clip-2.mp4",
                posterSrc: "https://video.example.com/clip-2.jpg",
                durationSeconds: 12,
              },
            ],
          },
        ],
      },
      capturedAt: "2026-02-24T00:01:00.000Z",
    });

    expect(result.didChange).toBe(true);
    expect(result.modalities.text.changed).toBe(false);
    expect(result.modalities.image.changed).toBe(false);
    expect(result.modalities.video.changed).toBe(true);
  });

  it("detects mixed-modality updates", () => {
    const baselineRepository = new InMemoryDetectionBaselineRepository();
    const targetId = 10;

    detectMeaningfulChange({
      targetId,
      baselineRepository,
      snapshot: createBaselineSnapshot(),
      capturedAt: "2026-02-24T00:00:00.000Z",
    });

    const result = detectMeaningfulChange({
      targetId,
      baselineRepository,
      snapshot: {
        ...createBaselineSnapshot(),
        posts: [
          {
            stableId: "tweet-1",
            text: "first post rewritten",
            media: [
              {
                kind: "image",
                src: "https://cdn.example.com/photo-2.jpg",
              },
            ],
          },
          {
            stableId: "tweet-2",
            text: "video update",
            media: [
              {
                kind: "video",
                src: "https://video.example.com/clip-2.mp4",
                posterSrc: "https://video.example.com/clip-2.jpg",
                durationSeconds: 15,
              },
            ],
          },
        ],
      },
      capturedAt: "2026-02-24T00:01:00.000Z",
    });

    expect(result.didChange).toBe(true);
    expect(result.modalities.text.changed).toBe(true);
    expect(result.modalities.image.changed).toBe(true);
    expect(result.modalities.video.changed).toBe(true);
  });

  it("ignores volatile fields when content is unchanged", () => {
    const baselineRepository = new InMemoryDetectionBaselineRepository();
    const targetId = 11;

    detectMeaningfulChange({
      targetId,
      baselineRepository,
      snapshot: createBaselineSnapshot(),
      capturedAt: "2026-02-24T00:00:00.000Z",
    });

    const result = detectMeaningfulChange({
      targetId,
      baselineRepository,
      snapshot: {
        handle: "@EXAMPLE_USER",
        posts: [
          {
            stableId: "tweet-2",
            text: "   video update  ",
            media: [
              {
                kind: "video",
                src: "https://video.example.com/clip-1.mp4?cache=999",
                posterSrc: "https://video.example.com/clip-1.jpg?cache=999",
                durationSeconds: 12,
              },
            ],
          },
          {
            stableId: "tweet-1",
            text: " first post ",
            media: [
              {
                kind: "image",
                src: "https://cdn.example.com/photo-1.jpg?ts=1234",
              },
            ],
          },
        ],
      },
      capturedAt: "2026-02-24T00:01:00.000Z",
    });

    expect(result.didChange).toBe(false);
    expect(result.reason).toBe("no-meaningful-delta");
    expect(result.modalities).toEqual({
      text: { changed: false, reasons: [] },
      image: { changed: false, reasons: [] },
      video: { changed: false, reasons: [] },
    });
  });
});
