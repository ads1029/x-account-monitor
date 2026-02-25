import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { createEvidenceArtifactService } from "../evidenceArtifactService.js";

const tempRoots: string[] = [];

async function createTempRoot(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "x-monitor-artifacts-"));
  tempRoots.push(root);
  return root;
}

function createCaptureFixture(overrides?: { screenshot?: { data: Uint8Array; mimeType: "image/png" } }) {
  return {
    sourceUrl: "https://x.com/example",
    finalUrl: "https://x.com/example",
    capturedAt: "2026-02-25T18:10:00.000Z",
    html: "<main><article data-testid=\"tweet\">updated</article></main>",
    screenshot: {
      data: new Uint8Array([137, 80, 78, 71]),
      mimeType: "image/png" as const,
    },
    dom: {
      mainVisible: true,
      timelineVisible: true,
      semanticMarkers: ["tweetText"],
      posts: [
        {
          stableId: "tweet-1",
          text: "updated post",
          media: [],
        },
      ],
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

describe("evidence artifact service", () => {
  it("persists screenshot and html artifacts by default", async () => {
    const rootDir = await createTempRoot();
    const service = createEvidenceArtifactService({ rootDir: path.join(rootDir, "evidence") });

    const evidence = await service.captureEvidenceArtifacts({
      targetId: 7,
      eventKey: "evt-701",
      evidenceMode: "screenshot",
      capture: createCaptureFixture(),
      eventContext: {
        id: "evt-701",
        handleNormalized: "example",
        afterFingerprint: "fp-after-701",
        changeTags: ["visual", "content"],
      },
    });

    expect(evidence.eventFolderPath).toContain("evidence/target-7-example/2026-02-25");
    expect(evidence.captureFailures).toEqual([]);
    expect(evidence.artifacts).toHaveLength(2);

    const screenshot = evidence.artifacts.find((artifact) => artifact.mimeType === "image/png");
    const page = evidence.artifacts.find((artifact) => artifact.mimeType === "text/html");

    expect(screenshot?.relativePath).toMatch(/screenshot\.png$/);
    expect(page?.relativePath).toMatch(/page\.html$/);

    const folderPath = path.join(rootDir, evidence.eventFolderPath!);
    const files = await readdir(folderPath);
    expect(files.some((file) => file.endsWith("-screenshot.png"))).toBe(true);
    expect(files.some((file) => file.endsWith("-page.html"))).toBe(true);
    expect(files.some((file) => file.endsWith("-event.json"))).toBe(true);
  });

  it("keeps html evidence and records screenshot capture failure", async () => {
    const rootDir = await createTempRoot();
    const service = createEvidenceArtifactService({ rootDir: path.join(rootDir, "evidence") });

    const capture = createCaptureFixture();
    const evidence = await service.captureEvidenceArtifacts({
      targetId: 8,
      eventKey: "evt-801",
      evidenceMode: "full-page-archive",
      capture: {
        ...capture,
        screenshot: undefined,
      },
      eventContext: {
        id: "evt-801",
        handleNormalized: "example",
        afterFingerprint: "fp-after-801",
        changeTags: ["content"],
      },
    });

    expect(evidence.eventFolderPath).toContain("evidence/target-8-example/2026-02-25");
    expect(evidence.captureFailures).toEqual([
      {
        artifactType: "screenshot",
        code: "CAPTURE_MISSING",
        message: "Rendered capture is missing screenshot data",
      },
    ]);

    const screenshot = evidence.artifacts.find((artifact) => artifact.mimeType === "image/png");
    const page = evidence.artifacts.find((artifact) => artifact.mimeType === "text/html");

    expect(screenshot?.relativePath).toBeNull();
    expect(page?.relativePath).toMatch(/page\.html$/);

    const metadataPath = path.join(rootDir, evidence.eventMetadataPath!);
    const metadataRaw = await readFile(metadataPath, "utf8");
    expect(metadataRaw).toContain("CAPTURE_MISSING");

    const folderPath = path.join(rootDir, evidence.eventFolderPath!);
    const files = await readdir(folderPath);
    expect(files.some((file) => file.endsWith("-page.html"))).toBe(true);
    expect(files.some((file) => file.endsWith("-screenshot.png"))).toBe(false);
  });
});
