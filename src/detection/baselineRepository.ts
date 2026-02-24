import {
  type CanonicalSnapshot,
  type SnapshotInput,
  buildCanonicalSnapshot,
  fingerprintCanonicalSnapshot,
} from "./canonicalSnapshot.js";

export type DetectionBaseline = {
  targetId: number;
  canonicalSnapshot: CanonicalSnapshot;
  fingerprint: string;
  capturedAt: string;
};

export type DetectionBaselineRepository = {
  getBaselineForTarget(targetId: number): DetectionBaseline | undefined;
  saveBaselineForTarget(baseline: DetectionBaseline): void;
};

function cloneBaseline(baseline: DetectionBaseline): DetectionBaseline {
  return {
    ...baseline,
    canonicalSnapshot: structuredClone(baseline.canonicalSnapshot),
  };
}

export class InMemoryDetectionBaselineRepository implements DetectionBaselineRepository {
  private readonly byTargetId = new Map<number, DetectionBaseline>();

  getBaselineForTarget(targetId: number): DetectionBaseline | undefined {
    const baseline = this.byTargetId.get(targetId);
    return baseline ? cloneBaseline(baseline) : undefined;
  }

  saveBaselineForTarget(baseline: DetectionBaseline): void {
    this.byTargetId.set(baseline.targetId, cloneBaseline(baseline));
  }
}

export function createDetectionBaselineFromSnapshot(input: {
  targetId: number;
  snapshot: SnapshotInput;
  capturedAt: string;
}): DetectionBaseline {
  const canonicalSnapshot = buildCanonicalSnapshot(input.snapshot);

  return {
    targetId: input.targetId,
    canonicalSnapshot,
    fingerprint: fingerprintCanonicalSnapshot(canonicalSnapshot),
    capturedAt: input.capturedAt,
  };
}
