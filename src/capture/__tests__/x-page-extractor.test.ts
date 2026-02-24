import { describe, expect, it } from "vitest";

import {
  RenderedCaptureError,
  assertRenderedCaptureReady,
  type RenderedCapturePayload,
} from "../renderedPageCapture.js";
import { extractXPageSnapshot } from "../xPageExtractor.js";

function makeCapture(overrides?: Partial<RenderedCapturePayload>): RenderedCapturePayload {
  return {
    sourceUrl: "https://x.com/example",
    finalUrl: "https://x.com/example",
    capturedAt: "2026-02-24T00:00:00.000Z",
    html: "<main></main>",
    dom: {
      mainVisible: true,
      timelineVisible: true,
      semanticMarkers: ["[data-testid=\"tweetText\"]"],
      posts: [
        {
          stableId: "tweet:1",
          text: "hello",
          media: [],
        },
      ],
    },
    ...overrides,
  };
}

describe("rendered capture guards", () => {
  it("guards invalid rendered captures", () => {
    const invalid = makeCapture({
      dom: {
        mainVisible: true,
        timelineVisible: false,
        semanticMarkers: [],
        posts: [],
      },
    });

    expect(() => assertRenderedCaptureReady(invalid)).toThrowError(RenderedCaptureError);
  });

  it("extracts text image and video descriptors", () => {
    const capture = makeCapture({
      dom: {
        mainVisible: true,
        timelineVisible: true,
        semanticMarkers: ["[data-testid=\"tweetText\"]"],
        posts: [
          {
            stableId: "tweet:2",
            text: "  New launch video  ",
            media: [
              {
                kindHint: "video",
                src: "https://video.cdn.example/clip.mp4?token=volatile",
              },
            ],
          },
          {
            stableId: "tweet:1",
            text: "Product photo",
            media: [
              {
                kindHint: "image",
                src: "https://pbs.twimg.com/media/abc123.jpg?format=jpg&name=small",
              },
            ],
          },
        ],
      },
    });

    const snapshot = extractXPageSnapshot(capture);

    expect(snapshot.records).toEqual([
      {
        stableId: "tweet:1",
        text: "Product photo",
        media: [
          {
            kind: "image",
            id: "pbs.twimg.com/media/abc123.jpg",
            src: "https://pbs.twimg.com/media/abc123.jpg?format=jpg&name=small",
          },
        ],
      },
      {
        stableId: "tweet:2",
        text: "New launch video",
        media: [
          {
            kind: "video",
            id: "video.cdn.example/clip.mp4",
            src: "https://video.cdn.example/clip.mp4?token=volatile",
          },
        ],
      },
    ]);
  });
});
