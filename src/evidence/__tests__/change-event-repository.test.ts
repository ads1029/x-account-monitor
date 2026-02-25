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
    changeTags: ["content"],
    previousEventId: null,
    previousEventPath: null,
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
          relativePath: "20260224T080000Z-example-screenshot.png",
          hash: "sha256:abc123",
          mimeType: "image/png",
        },
      ],
      eventFolderPath: null,
      eventMetadataPath: null,
      captureFailures: [],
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
    expect(cloned.changeTags).toEqual(["content"]);
    expect(cloned.previousEventId).toBeNull();
    expect(cloned.previousEventPath).toBeNull();
    expect(cloned.diff.beforeFingerprint).toBe("fp-before-001");
    expect(cloned.diff.afterFingerprint).toBe("fp-after-001");
    expect(cloned.diff.reasons).toEqual(["text.updated"]);
    expect(cloned.evidence.mode).toBe("screenshot");
    expect(cloned.evidence.collectorVersion).toBe("capture@1.0.0");
    expect(cloned.evidence.artifacts).toHaveLength(1);
    expect(cloned.evidence.artifacts[0]).toEqual({
      mode: "screenshot",
      key: "targets/7/events/evt-001/screenshot.png",
      relativePath: "20260224T080000Z-example-screenshot.png",
      hash: "sha256:abc123",
      mimeType: "image/png",
    });
    expect(cloned.evidence.eventFolderPath).toBeNull();
    expect(cloned.evidence.eventMetadataPath).toBeNull();
    expect(cloned.evidence.captureFailures).toEqual([]);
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

  it("returns complete metadata and exact diff/evidence payload via getById", () => {
    const repository = new InMemoryChangeEventRepository();
    const event = createChangeEventFixture({
      id: "evt-300",
      targetId: 88,
      detectedAt: "2026-02-24T12:45:00.000Z",
      beforeFingerprint: "fp-before-300",
      afterFingerprint: "fp-after-300",
      diff: {
        beforeFingerprint: "fp-before-300",
        afterFingerprint: "fp-after-300",
        reasons: ["text.updated", "image.updated"],
        added: ["tweet-99"],
        removed: ["tweet-97"],
        updated: ["tweet-98"],
      },
      evidence: {
        mode: "full-page-archive",
        collectorVersion: "capture@1.1.0",
        artifacts: [
          {
            mode: "full-page-archive",
            key: "targets/88/events/evt-300/screenshot.png",
            relativePath: "20260224T124500Z-example-screenshot.png",
            hash: "sha256:png300",
            mimeType: "image/png",
          },
          {
            mode: "full-page-archive",
            key: "targets/88/events/evt-300/page.html",
            relativePath: "20260224T124500Z-example-page.html",
            hash: "sha256:html300",
            mimeType: "text/html",
          },
        ],
        eventFolderPath: "evidence/target-88-example/2026-02-24/20260224T124500Z-example-event-01",
        eventMetadataPath:
          "evidence/target-88-example/2026-02-24/20260224T124500Z-example-event-01/20260224T124500Z-example-event.json",
        captureFailures: [],
      },
    });

    repository.record(event);
    const detail = repository.getById("evt-300");

    expect(detail).not.toBeNull();
    expect(detail).toEqual(event);
    expect(detail?.sourceUrl).toBe("https://x.com/example");
    expect(detail?.handleNormalized).toBe("example");
    expect(detail?.detectedAt).toBe("2026-02-24T12:45:00.000Z");
    expect(detail?.evidence.artifacts[1]).toEqual({
      mode: "full-page-archive",
      key: "targets/88/events/evt-300/page.html",
      relativePath: "20260224T124500Z-example-page.html",
      hash: "sha256:html300",
      mimeType: "text/html",
    });
  });

  it("filters timeline by target id", () => {
    const repository = new InMemoryChangeEventRepository();

    repository.record(createChangeEventFixture({ id: "evt-401", targetId: 10 }));
    repository.record(
      createChangeEventFixture({
        id: "evt-402",
        targetId: 11,
        detectedAt: "2026-02-24T12:01:00.000Z",
        afterFingerprint: "fp-after-402",
        diff: {
          beforeFingerprint: "fp-before-402",
          afterFingerprint: "fp-after-402",
          reasons: ["text.updated"],
          added: ["tweet-402"],
          removed: [],
          updated: [],
        },
      }),
    );
    repository.record(
      createChangeEventFixture({
        id: "evt-403",
        targetId: 10,
        detectedAt: "2026-02-24T12:02:00.000Z",
        afterFingerprint: "fp-after-403",
        diff: {
          beforeFingerprint: "fp-before-403",
          afterFingerprint: "fp-after-403",
          reasons: ["video.updated"],
          added: ["clip-403"],
          removed: [],
          updated: ["tweet-403"],
        },
      }),
    );

    const forTarget10 = repository.listTimeline({ targetId: 10 });

    expect(forTarget10.map((event) => event.id)).toEqual(["evt-403", "evt-401"]);
  });

  it("returns null for missing event id", () => {
    const repository = new InMemoryChangeEventRepository();

    repository.record(createChangeEventFixture({ id: "evt-500" }));

    expect(repository.getById("evt-missing")).toBeNull();
  });

  it("returns latest event by target for pointer chaining", () => {
    const repository = new InMemoryChangeEventRepository();

    expect(repository.getLatestByTargetId(77)).toBeNull();

    const firstEvent = createChangeEventFixture({
      id: "evt-701",
      targetId: 77,
      detectedAt: "2026-02-24T13:00:00.000Z",
      afterFingerprint: "fp-after-701",
      diff: {
        beforeFingerprint: "fp-before-701",
        afterFingerprint: "fp-after-701",
        reasons: ["text.updated"],
        added: ["tweet-701"],
        removed: [],
        updated: [],
      },
      previousEventId: null,
      previousEventPath: null,
      evidence: {
        mode: "screenshot",
        collectorVersion: "capture@1.2.0",
        eventFolderPath: "evidence/target-77-example/2026-02-24/20260224T130000Z-example-event-01",
        eventMetadataPath:
          "evidence/target-77-example/2026-02-24/20260224T130000Z-example-event-01/20260224T130000Z-example-event.json",
        artifacts: [
          {
            mode: "screenshot",
            key: "targets/77/events/evt-701/screenshot.png",
            relativePath: "20260224T130000Z-example-screenshot.png",
            hash: "sha256:701",
            mimeType: "image/png",
          },
        ],
        captureFailures: [],
      },
    });

    const persistedFirst = repository.record(firstEvent);
    expect(persistedFirst.previousEventId).toBeNull();
    expect(persistedFirst.previousEventPath).toBeNull();

    const secondEvent = createChangeEventFixture({
      id: "evt-702",
      targetId: 77,
      detectedAt: "2026-02-24T13:05:00.000Z",
      afterFingerprint: "fp-after-702",
      diff: {
        beforeFingerprint: "fp-before-702",
        afterFingerprint: "fp-after-702",
        reasons: ["image.updated"],
        added: [],
        removed: [],
        updated: ["tweet-702"],
      },
      previousEventId: persistedFirst.id,
      previousEventPath: persistedFirst.evidence.eventMetadataPath,
      evidence: {
        mode: "screenshot",
        collectorVersion: "capture@1.2.0",
        eventFolderPath: "evidence/target-77-example/2026-02-24/20260224T130500Z-example-event-01",
        eventMetadataPath:
          "evidence/target-77-example/2026-02-24/20260224T130500Z-example-event-01/20260224T130500Z-example-event.json",
        artifacts: [
          {
            mode: "screenshot",
            key: "targets/77/events/evt-702/screenshot.png",
            relativePath: "20260224T130500Z-example-screenshot.png",
            hash: "sha256:702",
            mimeType: "image/png",
          },
        ],
        captureFailures: [],
      },
    });

    repository.record(secondEvent);
    const latest = repository.getLatestByTargetId(77);

    expect(latest?.id).toBe("evt-702");
    expect(latest?.previousEventId).toBe("evt-701");
    expect(latest?.previousEventPath).toBe(
      "evidence/target-77-example/2026-02-24/20260224T130000Z-example-event-01/20260224T130000Z-example-event.json",
    );
  });

  it("returns immutable copies without mutating stored payload", () => {
    const repository = new InMemoryChangeEventRepository();
    repository.record(createChangeEventFixture({ id: "evt-600" }));

    const detail = repository.getById("evt-600");
    if (!detail) {
      throw new Error("expected event fixture");
    }

    const mutableDetail = detail as unknown as {
      changeTags: string[];
      diff: { reasons: string[] };
      evidence: {
        artifacts: { hash: string }[];
        captureFailures: { message: string }[];
      };
    };
    mutableDetail.changeTags[0] = "tampered";
    mutableDetail.diff.reasons[0] = "tampered";
    mutableDetail.evidence.artifacts[0].hash = "sha256:tampered";
    mutableDetail.evidence.captureFailures.push({ message: "tampered" });

    const reloaded = repository.getById("evt-600");
    expect(reloaded?.changeTags).toEqual(["content"]);
    expect(reloaded?.diff.reasons[0]).toBe("text.updated");
    expect(reloaded?.evidence.artifacts[0].hash).toBe("sha256:abc123");
    expect(reloaded?.evidence.captureFailures).toEqual([]);
  });
});
