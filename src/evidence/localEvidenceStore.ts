import { mkdir, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import {
  cloneChangeEvent,
  type ChangeCaptureFailureRecord,
  type ChangeEvent,
} from "./changeEvent.js";

type EvidenceArtifactType = "screenshot" | "page";

export type LocalEvidenceArtifactInput = {
  type: EvidenceArtifactType;
  content: string | Uint8Array;
  mimeType: string;
  hash: string;
};

export type PersistLocalEvidenceInput = {
  event: ChangeEvent;
  artifacts: readonly LocalEvidenceArtifactInput[];
};

export type LocalEvidenceStore = {
  persistEventBundle(input: PersistLocalEvidenceInput): Promise<ChangeEvent>;
};

function toSafeSegment(value: string): string {
  const lowered = value.trim().toLowerCase();
  const normalized = lowered.replace(/[^a-z0-9_-]+/g, "-").replace(/-+/g, "-");
  return normalized.replace(/^-|-$/g, "") || "target";
}

function toStamp(detectedAt: string): string {
  return detectedAt.replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function toDateSegment(detectedAt: string): string {
  return detectedAt.slice(0, 10);
}

function extensionFor(artifactType: EvidenceArtifactType): "png" | "html" {
  return artifactType === "screenshot" ? "png" : "html";
}

function fileNameForArtifact(input: {
  stamp: string;
  targetSegment: string;
  type: EvidenceArtifactType;
}): string {
  return `${input.stamp}-${input.targetSegment}-${input.type}.${extensionFor(input.type)}`;
}

async function nextSequenceForMinute(dateDir: string, prefix: string): Promise<string> {
  const entries = await readdir(dateDir, { withFileTypes: true }).catch(() => []);
  const used = new Set<number>();

  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith(prefix)) {
      continue;
    }

    const suffix = entry.name.slice(prefix.length);
    const value = Number.parseInt(suffix, 10);
    if (Number.isFinite(value) && value >= 1) {
      used.add(value);
    }
  }

  let next = 1;
  while (used.has(next)) {
    next += 1;
  }

  return String(next).padStart(2, "0");
}

export function createLocalEvidenceStore(options?: { rootDir?: string }): LocalEvidenceStore {
  const rootDir = options?.rootDir ?? path.join(process.cwd(), "evidence");
  const rootName = path.basename(rootDir);

  function toStoreRelative(absolutePath: string): string {
    const relativeToRoot = path.relative(rootDir, absolutePath).split(path.sep).join("/");
    return [rootName, relativeToRoot].filter(Boolean).join("/");
  }

  return {
    async persistEventBundle(input) {
      const event = cloneChangeEvent(input.event);
      const safeHandle = toSafeSegment(event.handleNormalized);
      const targetFolder = `target-${event.targetId}-${safeHandle}`;
      const dateSegment = toDateSegment(event.detectedAt);
      const stamp = toStamp(event.detectedAt);
      const dateDir = path.join(rootDir, targetFolder, dateSegment);
      const eventPrefix = `${stamp}-${safeHandle}-event-`;

      await mkdir(dateDir, { recursive: true });

      let finalizedDir: string | null = null;
      let metadataPath: string | null = null;
      let persistedEvidence = event.evidence;
      let attempts = 0;

      while (!finalizedDir) {
        attempts += 1;
        const sequence = await nextSequenceForMinute(dateDir, eventPrefix);
        const folderName = `${eventPrefix}${sequence}`;
        const tmpDir = path.join(dateDir, `${folderName}.tmp-${process.pid}-${attempts}`);
        const finalDir = path.join(dateDir, folderName);
        const captureFailures: ChangeCaptureFailureRecord[] = [];

        await mkdir(tmpDir, { recursive: true });

        try {
          const artifacts = event.evidence.artifacts.map((artifact) => ({ ...artifact }));

          for (const writable of input.artifacts) {
            const fileName = fileNameForArtifact({
              stamp,
              targetSegment: safeHandle,
              type: writable.type,
            });
            const outputPath = path.join(tmpDir, fileName);

            try {
              await writeFile(outputPath, writable.content);
              const artifactIndex = artifacts.findIndex(
                (artifact) => artifact.mimeType === writable.mimeType,
              );
              if (artifactIndex >= 0) {
                artifacts[artifactIndex] = {
                  ...artifacts[artifactIndex],
                  hash: writable.hash,
                  relativePath: fileName,
                };
              }
            } catch (error) {
              const message = error instanceof Error ? error.message : String(error);
              captureFailures.push({
                artifactType: writable.type,
                code: "WRITE_FAILED",
                message,
              });
            }
          }

          const eventFileName = `${stamp}-${safeHandle}-event.json`;
          const eventFilePath = path.join(tmpDir, eventFileName);
          const nextEvent: ChangeEvent = {
            ...event,
            evidence: {
              ...persistedEvidence,
              eventFolderPath: toStoreRelative(finalDir),
              eventMetadataPath: toStoreRelative(path.join(finalDir, eventFileName)),
              artifacts,
              captureFailures: [...persistedEvidence.captureFailures, ...captureFailures],
            },
          };

          await writeFile(eventFilePath, JSON.stringify(nextEvent, null, 2));
          await rename(tmpDir, finalDir);

          finalizedDir = finalDir;
          metadataPath = path.join(finalDir, eventFileName);
          persistedEvidence = nextEvent.evidence;
        } catch (error) {
          await rm(tmpDir, { recursive: true, force: true });
          const isCollision =
            Boolean(error) &&
            typeof error === "object" &&
            error !== null &&
            "code" in error &&
            (error as { code?: string }).code === "EEXIST";
          if (isCollision) {
            continue;
          }
          throw error;
        }
      }

      return {
        ...event,
        evidence: {
          ...event.evidence,
          ...persistedEvidence,
          eventFolderPath: finalizedDir ? toStoreRelative(finalizedDir) : event.evidence.eventFolderPath,
          eventMetadataPath: metadataPath ? toStoreRelative(metadataPath) : event.evidence.eventMetadataPath,
        },
      };
    },
  };
}
