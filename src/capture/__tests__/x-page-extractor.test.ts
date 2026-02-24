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
  it("accepts dynamic-content readiness success", () => {
    const valid = makeCapture();
    expect(() => assertRenderedCaptureReady(valid)).not.toThrow();
  });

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

  it("rejects semantic-invalid captures in extractor", () => {
    const invalid = makeCapture({
      dom: {
        mainVisible: true,
        timelineVisible: true,
        semanticMarkers: [],
        posts: [],
      },
    });

    expect(() => extractXPageSnapshot(invalid)).toThrowError(RenderedCaptureError);
  });

  it("keeps stable ordering by stableId", () => {
    const capture = makeCapture({
      dom: {
        mainVisible: true,
        timelineVisible: true,
        semanticMarkers: ["[data-testid=\"tweetText\"]"],
        posts: [
          { stableId: "tweet:9", text: "z", media: [] },
          { stableId: "tweet:2", text: "a", media: [] },
          { stableId: "tweet:5", text: "m", media: [] },
        ],
      },
    });

    const snapshot = extractXPageSnapshot(capture);
    expect(snapshot.records.map((record) => record.stableId)).toEqual([
      "tweet:2",
      "tweet:5",
      "tweet:9",
    ]);
  });

  it("extracts image-only records", () => {
    const capture = makeCapture({
      dom: {
        mainVisible: true,
        timelineVisible: true,
        semanticMarkers: ["[data-testid=\"tweetText\"]"],
        posts: [
          {
            stableId: "tweet:image",
            text: "",
            media: [
              {
                kindHint: "image",
                src: "https://pbs.twimg.com/media/image-only.png?name=orig",
              },
            ],
          },
        ],
      },
    });

    const snapshot = extractXPageSnapshot(capture);
    expect(snapshot.records).toEqual([
      {
        stableId: "tweet:image",
        text: "",
        media: [
          {
            kind: "image",
            id: "pbs.twimg.com/media/image-only.png",
            src: "https://pbs.twimg.com/media/image-only.png?name=orig",
          },
        ],
      },
    ]);
  });

  it("extracts video-only records", () => {
    const capture = makeCapture({
      dom: {
        mainVisible: true,
        timelineVisible: true,
        semanticMarkers: ["[data-testid=\"tweetText\"]"],
        posts: [
          {
            stableId: "tweet:video",
            text: "",
            media: [
              {
                kindHint: "video",
                src: "https://video.twimg.com/ext_tw_video/12345/pu/vid/720x720/clip.mp4?tag=12",
              },
            ],
          },
        ],
      },
    });

    const snapshot = extractXPageSnapshot(capture);
    expect(snapshot.records).toEqual([
      {
        stableId: "tweet:video",
        text: "",
        media: [
          {
            kind: "video",
            id: "video.twimg.com/ext_tw_video/12345/pu/vid/720x720/clip.mp4",
            src: "https://video.twimg.com/ext_tw_video/12345/pu/vid/720x720/clip.mp4?tag=12",
          },
        ],
      },
    ]);
  });

  it("uses selector fallback when rendered posts are unavailable", () => {
    const capture = makeCapture({
      html: `
        <main>
          <article data-testid="tweet">
            <div data-testid="tweetText">Fallback text</div>
            <img src="https://pbs.twimg.com/media/fallback.jpg?name=small" />
          </article>
        </main>
      `,
      dom: {
        mainVisible: true,
        timelineVisible: true,
        semanticMarkers: ["[data-testid=\"tweetText\"]"],
        posts: [],
      },
    });

    const snapshot = extractXPageSnapshot(capture);

    expect(snapshot.records).toEqual([
      {
        stableId: "fallback:0",
        text: "Fallback text",
        media: [
          {
            kind: "image",
            id: "pbs.twimg.com/media/fallback.jpg",
            src: "https://pbs.twimg.com/media/fallback.jpg?name=small",
          },
        ],
      },
    ]);
  });

  it("ignores unsupported and volatile media nodes", () => {
    const capture = makeCapture({
      dom: {
        mainVisible: true,
        timelineVisible: true,
        semanticMarkers: ["[data-testid=\"tweetText\"]"],
        posts: [
          {
            stableId: "tweet:volatile",
            text: "keep this",
            media: [
              {
                kindHint: "unknown",
                src: "https://example.com/blob?id=volatile",
              },
              {
                kindHint: "image",
                src: "https://pbs.twimg.com/media/repeat.jpg?name=small",
              },
              {
                kindHint: "image",
                src: "https://pbs.twimg.com/media/repeat.jpg?name=large",
              },
            ],
          },
        ],
      },
    });

    const snapshot = extractXPageSnapshot(capture);
    expect(snapshot.records[0]?.media).toEqual([
      {
        kind: "image",
        id: "pbs.twimg.com/media/repeat.jpg",
        src: "https://pbs.twimg.com/media/repeat.jpg?name=small",
      },
    ]);
  });
});
