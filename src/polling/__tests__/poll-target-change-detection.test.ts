import { describe, expect, it, vi } from "vitest";

import { createPollTargetExecutor } from "../pollTarget.js";
import { InMemoryDetectionBaselineRepository } from "../../detection/baselineRepository.js";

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
    const detect = vi.fn(() => ({ didChange: false }));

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
});
