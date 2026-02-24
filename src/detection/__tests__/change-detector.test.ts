import { describe, expect, it } from "vitest";

import {
  buildCanonicalSnapshot,
  fingerprintCanonicalSnapshot,
} from "../canonicalSnapshot.js";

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
