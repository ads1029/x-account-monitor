import { describe, expect, it } from "vitest";

import { cloneChangeEvent, type ChangeEvent } from "../changeEvent.js";
import { InMemoryChangeEventRepository } from "../changeEventRepository.js";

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

describe("in-memory change event repository", () => {
  it("orders timeline newest first with deterministic tie-break", () => {
    const repository = new InMemoryChangeEventRepository();

    repository.record(
      createChangeEventFixture({
        id: "evt-100",
        detectedAt: "2026-02-24T09:58:00.000Z",
      }),
    );
    repository.record(
      createChangeEventFixture({
        id: "evt-102",
        detectedAt: "2026-02-24T10:00:00.000Z",
        afterFingerprint: "fp-after-102",
        diff: {
          beforeFingerprint: "fp-before-102",
          afterFingerprint: "fp-after-102",
          reasons: ["image.updated"],
          added: [],
          removed: [],
          updated: ["tweet-7"],
        },
      }),
    );
    repository.record(
      createChangeEventFixture({
        id: "evt-101",
        detectedAt: "2026-02-24T10:00:00.000Z",
        afterFingerprint: "fp-after-101",
        diff: {
          beforeFingerprint: "fp-before-101",
          afterFingerprint: "fp-after-101",
          reasons: ["text.updated"],
          added: ["tweet-9"],
          removed: [],
          updated: ["tweet-1"],
        },
      }),
    );

    const timeline = repository.listTimeline();
    expect(timeline.map((event) => event.id)).toEqual(["evt-102", "evt-101", "evt-100"]);
  });

  it("prevents duplicate writes for retry candidate key", () => {
    const repository = new InMemoryChangeEventRepository();
    const first = createChangeEventFixture({
      id: "evt-200",
      detectedAt: "2026-02-24T11:00:12.000Z",
      afterFingerprint: "fp-after-200",
      diff: {
        beforeFingerprint: "fp-before-200",
        afterFingerprint: "fp-after-200",
        reasons: ["video.updated"],
        added: ["clip-7"],
        removed: [],
        updated: [],
      },
    });
    const duplicateCandidate = createChangeEventFixture({
      id: "evt-201",
      detectedAt: "2026-02-24T11:00:58.000Z",
      afterFingerprint: "fp-after-200",
      diff: {
        beforeFingerprint: "fp-before-200",
        afterFingerprint: "fp-after-200",
        reasons: ["video.updated"],
        added: ["clip-7"],
        removed: [],
        updated: [],
      },
    });

    const written = repository.record(first);
    const duplicate = repository.record(duplicateCandidate);

    expect(written.id).toBe("evt-200");
    expect(duplicate.id).toBe("evt-200");
    expect(repository.listTimeline()).toHaveLength(1);
  });
});
