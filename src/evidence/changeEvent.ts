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
  readonly hash: string;
  readonly mimeType: string;
};

export type ChangeEvidenceBundle = {
  readonly mode: EvidenceMode;
  readonly collectorVersion: string;
  readonly artifacts: readonly ChangeEvidenceArtifactDescriptor[];
};

export type ChangeEvent = {
  readonly id: string;
  readonly targetId: number;
  readonly handleNormalized: string;
  readonly sourceUrl: string;
  readonly detectedAt: string;
  readonly beforeFingerprint: string | null;
  readonly afterFingerprint: string;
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
    },
  };
}
