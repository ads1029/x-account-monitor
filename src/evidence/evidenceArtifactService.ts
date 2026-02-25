import { createHash } from "node:crypto";
import path from "node:path";

import type { RenderedCapturePayload } from "../capture/renderedPageCapture.js";
import type {
  ChangeCaptureFailureRecord,
  ChangeDiffSummary,
  ChangeEvidenceArtifactDescriptor,
  ChangeEvidenceBundle,
  ChangeEvent,
  EvidenceMode,
} from "./changeEvent.js";
import {
  createLocalEvidenceStore,
  type LocalEvidenceArtifactInput,
  type LocalEvidenceStore,
} from "./localEvidenceStore.js";

export type CreateEvidenceArtifactInput = {
  targetId: number;
  eventKey: string;
  evidenceMode: EvidenceMode;
  capture: RenderedCapturePayload;
  eventContext?: {
    id?: string;
    handleNormalized?: string;
    sourceUrl?: string;
    beforeFingerprint?: string | null;
    afterFingerprint?: string;
    diff?: ChangeDiffSummary;
    changeTags?: string[];
    previousEventId?: string | null;
    previousEventPath?: string | null;
  };
};

export type EvidenceArtifactService = {
  captureEvidenceArtifacts(input: CreateEvidenceArtifactInput): Promise<ChangeEvidenceBundle>;
};

const DEFAULT_COLLECTOR_VERSION = "capture@1.2.0";

function sha256(value: string | Uint8Array): string {
  return `sha256:${createHash("sha256").update(value).digest("hex")}`;
}

function createArtifact(input: {
  mode: EvidenceMode;
  key: string;
  mimeType: string;
  hashInput: string | Uint8Array;
}): ChangeEvidenceArtifactDescriptor {
  return {
    mode: input.mode,
    key: input.key,
    relativePath: null,
    mimeType: input.mimeType,
    hash: sha256(input.hashInput),
  };
}

function createDefaultDiff(afterFingerprint: string): ChangeDiffSummary {
  return {
    beforeFingerprint: null,
    afterFingerprint,
    reasons: ["content.updated"],
    added: [],
    removed: [],
    updated: [],
  };
}

function toWorkingEvent(input: {
  targetId: number;
  eventKey: string;
  capture: RenderedCapturePayload;
  evidence: ChangeEvidenceBundle;
  eventContext?: CreateEvidenceArtifactInput["eventContext"];
}): ChangeEvent {
  const fallbackAfter = input.eventContext?.afterFingerprint ?? input.eventKey;
  return {
    id: input.eventContext?.id ?? `evt-local-${input.eventKey}`,
    targetId: input.targetId,
    handleNormalized: input.eventContext?.handleNormalized ?? `target-${input.targetId}`,
    sourceUrl: input.eventContext?.sourceUrl ?? input.capture.finalUrl,
    detectedAt: input.capture.capturedAt,
    beforeFingerprint: input.eventContext?.beforeFingerprint ?? null,
    afterFingerprint: fallbackAfter,
    changeTags: input.eventContext?.changeTags ?? ["content"],
    previousEventId: input.eventContext?.previousEventId ?? null,
    previousEventPath: input.eventContext?.previousEventPath ?? null,
    diff: input.eventContext?.diff ?? createDefaultDiff(fallbackAfter),
    evidence: input.evidence,
  };
}

export function createEvidenceArtifactService(options?: {
  collectorVersion?: string;
  rootDir?: string;
  localEvidenceStore?: LocalEvidenceStore;
}): EvidenceArtifactService {
  const collectorVersion = options?.collectorVersion ?? DEFAULT_COLLECTOR_VERSION;
  const localEvidenceStore =
    options?.localEvidenceStore ??
    createLocalEvidenceStore({
      rootDir: options?.rootDir ?? path.join(process.cwd(), "evidence"),
    });

  return {
    async captureEvidenceArtifacts(input) {
      const { targetId, eventKey, evidenceMode, capture } = input;
      const basePath = `targets/${targetId}/events/${eventKey}`;
      const artifacts: ChangeEvidenceArtifactDescriptor[] = [];
      const writableArtifacts: LocalEvidenceArtifactInput[] = [];
      const captureFailures: ChangeCaptureFailureRecord[] = [];

      artifacts.push(
        createArtifact({
          mode: evidenceMode,
          key: `${basePath}/page.html`,
          mimeType: "text/html",
          hashInput: capture.html,
        }),
      );
      writableArtifacts.push({
        type: "page",
        content: capture.html,
        mimeType: "text/html",
        hash: sha256(capture.html),
      });

      if (capture.screenshot) {
        artifacts.unshift(
          createArtifact({
            mode: evidenceMode,
            key: `${basePath}/screenshot.png`,
            mimeType: capture.screenshot.mimeType,
            hashInput: capture.screenshot.data,
          }),
        );
        writableArtifacts.unshift({
          type: "screenshot",
          content: capture.screenshot.data,
          mimeType: capture.screenshot.mimeType,
          hash: sha256(capture.screenshot.data),
        });
      } else {
        artifacts.unshift(
          createArtifact({
            mode: evidenceMode,
            key: `${basePath}/screenshot.png`,
            mimeType: "image/png",
            hashInput: "",
          }),
        );
        captureFailures.push({
          artifactType: "screenshot",
          code: "CAPTURE_MISSING",
          message: "Rendered capture is missing screenshot data",
        });
      }

      const seedEvidence: ChangeEvidenceBundle = {
        mode: evidenceMode,
        collectorVersion,
        eventFolderPath: null,
        eventMetadataPath: null,
        artifacts,
        captureFailures,
      };

      const persisted = await localEvidenceStore.persistEventBundle({
        event: toWorkingEvent({
          targetId,
          eventKey,
          capture,
          evidence: seedEvidence,
          eventContext: input.eventContext,
        }),
        artifacts: writableArtifacts,
      });

      return persisted.evidence;
    },
  };
}
