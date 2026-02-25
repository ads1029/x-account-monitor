import { createHash } from "node:crypto";

import type { RenderedCapturePayload } from "../capture/renderedPageCapture.js";
import type {
  ChangeEvidenceArtifactDescriptor,
  ChangeEvidenceBundle,
  EvidenceMode,
} from "./changeEvent.js";

export type CreateEvidenceArtifactInput = {
  targetId: number;
  eventKey: string;
  evidenceMode: EvidenceMode;
  capture: RenderedCapturePayload;
};

export type EvidenceArtifactService = {
  captureEvidenceArtifacts(input: CreateEvidenceArtifactInput): ChangeEvidenceBundle;
};

const DEFAULT_COLLECTOR_VERSION = "capture@1.2.0";

function sha256(value: string): string {
  return `sha256:${createHash("sha256").update(value).digest("hex")}`;
}

function createArtifact(input: {
  mode: EvidenceMode;
  key: string;
  mimeType: string;
  hashInput: string;
}): ChangeEvidenceArtifactDescriptor {
  return {
    mode: input.mode,
    key: input.key,
    relativePath: null,
    mimeType: input.mimeType,
    hash: sha256(input.hashInput),
  };
}

export function createEvidenceArtifactService(options?: {
  collectorVersion?: string;
}): EvidenceArtifactService {
  const collectorVersion = options?.collectorVersion ?? DEFAULT_COLLECTOR_VERSION;

  return {
    captureEvidenceArtifacts(input) {
      const { targetId, eventKey, evidenceMode, capture } = input;
      const basePath = `targets/${targetId}/events/${eventKey}`;
      const artifacts: ChangeEvidenceArtifactDescriptor[] = [];

      if (!capture.screenshot) {
        throw new Error("Rendered capture is missing required screenshot metadata");
      }

      artifacts.push(
        createArtifact({
          mode: evidenceMode,
          key: `${basePath}/screenshot.png`,
          mimeType: capture.screenshot.mimeType,
          hashInput: [
            capture.finalUrl,
            capture.capturedAt,
            String(capture.screenshot.data.byteLength),
            capture.html.length.toString(),
          ].join("|"),
        }),
      );

      if (evidenceMode === "full-page-archive") {
        artifacts.push(
          createArtifact({
            mode: evidenceMode,
            key: `${basePath}/page.html`,
            mimeType: "text/html",
            hashInput: capture.html,
          }),
        );
      }

      return {
        mode: evidenceMode,
        collectorVersion,
        eventFolderPath: null,
        eventMetadataPath: null,
        artifacts,
        captureFailures: [],
      };
    },
  };
}
