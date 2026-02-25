export type EvidenceMode = "screenshot" | "full-page-archive";

export type ChangeDiffSummary = {
  readonly beforeFingerprint: string | null;
  readonly afterFingerprint: string;
  readonly reasons: readonly string[];
  readonly added: readonly string[];
  readonly removed: readonly string[];
  readonly updated: readonly string[];
};

export type ChangeEvidenceArtifactDescriptor = {
  readonly mode: EvidenceMode;
  readonly key: string;
  readonly relativePath: string | null;
  readonly hash: string;
  readonly mimeType: string;
};

export type ChangeCaptureFailureRecord = {
  readonly artifactType: "screenshot" | "page" | "event";
  readonly code: string;
  readonly message: string;
};

export type ChangeEvidenceBundle = {
  readonly mode: EvidenceMode;
  readonly collectorVersion: string;
  readonly eventFolderPath: string | null;
  readonly eventMetadataPath: string | null;
  readonly artifacts: readonly ChangeEvidenceArtifactDescriptor[];
  readonly captureFailures: readonly ChangeCaptureFailureRecord[];
};

export type ChangeEvent = {
  readonly id: string;
  readonly targetId: number;
  readonly handleNormalized: string;
  readonly sourceUrl: string;
  readonly detectedAt: string;
  readonly beforeFingerprint: string | null;
  readonly afterFingerprint: string;
  readonly changeTags: readonly string[];
  readonly previousEventId: string | null;
  readonly previousEventPath: string | null;
  readonly diff: ChangeDiffSummary;
  readonly evidence: ChangeEvidenceBundle;
};

export function cloneChangeEvent(event: ChangeEvent): ChangeEvent {
  return {
    ...event,
    diff: {
      ...event.diff,
      reasons: [...event.diff.reasons],
      added: [...event.diff.added],
      removed: [...event.diff.removed],
      updated: [...event.diff.updated],
    },
    evidence: {
      ...event.evidence,
      artifacts: event.evidence.artifacts.map((artifact) => ({ ...artifact })),
      captureFailures: event.evidence.captureFailures.map((failure) => ({ ...failure })),
    },
    changeTags: [...event.changeTags],
  };
}
