import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import type { ChangeEvent } from "../changeEvent.js";
import { createLocalEvidenceStore } from "../localEvidenceStore.js";

const tempRoots: string[] = [];

async function createTempRoot(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "x-monitor-evidence-"));
  tempRoots.push(root);
  return root;
}

function createEventFixture(overrides?: Partial<ChangeEvent>): ChangeEvent {
  return {
    id: "evt-001",
    targetId: 7,
    handleNormalized: "example_handle",
    sourceUrl: "https://x.com/example_handle",
    detectedAt: "2026-02-25T16:15:30.000Z",
    beforeFingerprint: "fp-before-001",
    afterFingerprint: "fp-after-001",
    changeTags: ["visual", "content"],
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
      mode: "full-page-archive",
      collectorVersion: "capture@2.0.0",
      eventFolderPath: null,
      eventMetadataPath: null,
      artifacts: [
        {
          mode: "full-page-archive",
          key: "targets/7/events/evt-001/screenshot.png",
          relativePath: null,
          hash: "sha256:old-screenshot",
          mimeType: "image/png",
        },
        {
          mode: "full-page-archive",
          key: "targets/7/events/evt-001/page.html",
          relativePath: null,
          hash: "sha256:old-page",
          mimeType: "text/html",
        },
      ],
      captureFailures: [],
    },
    ...overrides,
  };
}

afterEach(async () => {
  while (tempRoots.length > 0) {
    const root = tempRoots.pop();
    if (root) {
      await rm(root, { recursive: true, force: true });
    }
  }
});

describe("local evidence store", () => {
  it("writes deterministic target/date/event folder and canonical metadata", async () => {
    const rootDir = await createTempRoot();
    const store = createLocalEvidenceStore({ rootDir: path.join(rootDir, "evidence") });
    const event = createEventFixture();

    const persisted = await store.persistEventBundle({
      event,
      artifacts: [
        {
          type: "screenshot",
          content: new Uint8Array([137, 80, 78, 71]),
          mimeType: "image/png",
          hash: "sha256:new-screenshot",
        },
        {
          type: "page",
          content: "<html><body>snapshot</body></html>",
          mimeType: "text/html",
          hash: "sha256:new-page",
        },
      ],
    });

    expect(persisted.evidence.eventFolderPath).toBe(
      "evidence/target-7-example_handle/2026-02-25/20260225T161530Z-example_handle-event-01",
    );
    expect(persisted.evidence.eventMetadataPath).toBe(
      "evidence/target-7-example_handle/2026-02-25/20260225T161530Z-example_handle-event-01/20260225T161530Z-example_handle-event.json",
    );
    expect(persisted.evidence.captureFailures).toEqual([]);

    expect(persisted.evidence.artifacts[0]).toMatchObject({
      relativePath: "20260225T161530Z-example_handle-screenshot.png",
      hash: "sha256:new-screenshot",
    });
    expect(persisted.evidence.artifacts[1]).toMatchObject({
      relativePath: "20260225T161530Z-example_handle-page.html",
      hash: "sha256:new-page",
    });

    const metadataPath = path.join(rootDir, persisted.evidence.eventMetadataPath!);
    const metadataRaw = await readFile(metadataPath, "utf8");
    const metadata = JSON.parse(metadataRaw) as ChangeEvent;

    expect(metadata.id).toBe("evt-001");
    expect(metadata.previousEventId).toBeNull();
    expect(metadata.previousEventPath).toBeNull();
    expect(metadata.changeTags).toEqual(["visual", "content"]);
    expect(metadata.evidence.captureFailures).toEqual([]);
    expect(metadata.evidence.artifacts[0].relativePath).toBe(
      "20260225T161530Z-example_handle-screenshot.png",
    );
  });

  it("increments sequence suffix for same-minute collisions", async () => {
    const rootDir = await createTempRoot();
    const store = createLocalEvidenceStore({ rootDir: path.join(rootDir, "evidence") });
    const baseDetectedAt = "2026-02-25T16:15:45.000Z";

    const first = await store.persistEventBundle({
      event: createEventFixture({
        id: "evt-100",
        detectedAt: baseDetectedAt,
        afterFingerprint: "fp-after-100",
      }),
      artifacts: [
        {
          type: "screenshot",
          content: new Uint8Array([1, 2, 3]),
          mimeType: "image/png",
          hash: "sha256:first",
        },
      ],
    });

    const second = await store.persistEventBundle({
      event: createEventFixture({
        id: "evt-101",
        detectedAt: baseDetectedAt,
        afterFingerprint: "fp-after-101",
      }),
      artifacts: [
        {
          type: "screenshot",
          content: new Uint8Array([4, 5, 6]),
          mimeType: "image/png",
          hash: "sha256:second",
        },
      ],
    });

    expect(first.evidence.eventFolderPath).toContain("event-01");
    expect(second.evidence.eventFolderPath).toContain("event-02");

    const dateDir = path.join(rootDir, "evidence", "target-7-example_handle", "2026-02-25");
    const eventDirs = (await readdir(dateDir)).filter((name) => name.includes("event-"));
    expect(eventDirs.sort()).toEqual([
      "20260225T161545Z-example_handle-event-01",
      "20260225T161545Z-example_handle-event-02",
    ]);
  });

  it("writes via temp folder and leaves no temp bundles behind", async () => {
    const rootDir = await createTempRoot();
    const store = createLocalEvidenceStore({ rootDir: path.join(rootDir, "evidence") });

    await store.persistEventBundle({
      event: createEventFixture({ id: "evt-200", detectedAt: "2026-02-25T17:00:00.000Z" }),
      artifacts: [
        {
          type: "screenshot",
          content: new Uint8Array([9, 8, 7]),
          mimeType: "image/png",
          hash: "sha256:snapshot",
        },
      ],
    });

    const dateDir = path.join(rootDir, "evidence", "target-7-example_handle", "2026-02-25");
    const entries = await readdir(dateDir);
    expect(entries.some((name) => name.includes(".tmp-"))).toBe(false);
    expect(entries).toContain("20260225T170000Z-example_handle-event-01");
  });
});
