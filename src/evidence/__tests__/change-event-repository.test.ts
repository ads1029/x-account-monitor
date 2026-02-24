import { describe, expect, it } from "vitest";

import { cloneChangeEvent, type ChangeEvent } from "../changeEvent.js";

function createChangeEventFixture(overrides?: Partial<ChangeEvent>): ChangeEvent {
  return {
    id: "evt-001",
    targetId: 7,
    handleNormalized: "example",
    sourceUrl: "https://x.com/example",
    detectedAt: "2026-02-24T08:00:00.000Z",
    beforeFingerprint: "fp-before-001",
    afterFingerprint: "fp-after-001",
    diff: {
      beforeFingerprint: "fp-before-001",
      afterFingerprint: "fp-after-001",
      reasons: ["text.updated"],
      added: ["tweet-2"],
      removed: [],
      updated: ["tweet-1"],
    },
    evidence: {
      mode: "screenshot",
      collectorVersion: "capture@1.0.0",
      artifacts: [
        {
          mode: "screenshot",
          key: "targets/7/events/evt-001/screenshot.png",
          hash: "sha256:abc123",
          mimeType: "image/png",
        },
      ],
    },
    ...overrides,
  };
}

describe("change event contract", () => {
  it("requires trace metadata envelope", () => {
    const event = createChangeEventFixture();
    const cloned = cloneChangeEvent(event);

    expect(cloned).toEqual(event);
    expect(cloned.id).toBe("evt-001");
    expect(cloned.targetId).toBe(7);
    expect(cloned.handleNormalized).toBe("example");
    expect(cloned.sourceUrl).toBe("https://x.com/example");
    expect(cloned.detectedAt).toBe("2026-02-24T08:00:00.000Z");
    expect(cloned.beforeFingerprint).toBe("fp-before-001");
    expect(cloned.afterFingerprint).toBe("fp-after-001");
    expect(cloned.diff.beforeFingerprint).toBe("fp-before-001");
    expect(cloned.diff.afterFingerprint).toBe("fp-after-001");
    expect(cloned.diff.reasons).toEqual(["text.updated"]);
    expect(cloned.evidence.mode).toBe("screenshot");
    expect(cloned.evidence.collectorVersion).toBe("capture@1.0.0");
    expect(cloned.evidence.artifacts).toHaveLength(1);
    expect(cloned.evidence.artifacts[0]).toEqual({
      mode: "screenshot",
      key: "targets/7/events/evt-001/screenshot.png",
      hash: "sha256:abc123",
      mimeType: "image/png",
    });
  });
});
