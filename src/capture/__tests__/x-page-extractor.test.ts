import { describe, expect, it } from "vitest";

import {
  RenderedCaptureError,
  assertRenderedCaptureReady,
  type RenderedCapturePayload,
} from "../renderedPageCapture.js";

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
});
