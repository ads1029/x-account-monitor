import {
  type CanonicalPost,
  type SnapshotInput,
  buildCanonicalSnapshot,
  fingerprintCanonicalSnapshot,
} from "./canonicalSnapshot.js";
import {
  type DetectionBaseline,
  type DetectionBaselineRepository,
} from "./baselineRepository.js";

type ModalityName = "text" | "image" | "video";

type ModalityDiff = {
  changed: boolean;
  reasons: string[];
};

type DiffAccumulator = Record<ModalityName, Set<string>>;

export type DetectMeaningfulChangeInput = {
  targetId: number;
  snapshot: SnapshotInput;
  baselineRepository: DetectionBaselineRepository;
  capturedAt?: string;
  captureSucceeded?: boolean;
};

export type MeaningfulChangeResult = {
  didChange: boolean;
  reason:
    | "baseline-initialized"
    | "no-meaningful-delta"
    | "meaningful-delta"
    | "capture-invalid";
  modalities: Record<ModalityName, ModalityDiff>;
  previousFingerprint: string | null;
  currentFingerprint: string | null;
};

function emptyAccumulator(): DiffAccumulator {
  return {
    text: new Set<string>(),
    image: new Set<string>(),
    video: new Set<string>(),
  };
}

function mapByStableId(posts: CanonicalPost[]): Map<string, CanonicalPost> {
  return new Map(posts.map((post) => [post.stableId, post]));
}

function collectMediaKeys(post: CanonicalPost, kind: "image" | "video"): string[] {
  return post.media.filter((media) => media.kind === kind).map((media) => media.key);
}

function hasSetDelta(left: string[], right: string[]): boolean {
  if (left.length !== right.length) {
    return true;
  }

  const leftSet = new Set(left);
  const rightSet = new Set(right);

  if (leftSet.size !== rightSet.size) {
    return true;
  }

  for (const value of leftSet) {
    if (!rightSet.has(value)) {
      return true;
    }
  }

  return false;
}

function comparePostContent(input: {
  previous: CanonicalPost;
  current: CanonicalPost;
  accumulator: DiffAccumulator;
}): void {
  const { previous, current, accumulator } = input;

  if (previous.text !== current.text) {
    accumulator.text.add(`post:${current.stableId}`);
  }

  if (
    hasSetDelta(
      collectMediaKeys(previous, "image"),
      collectMediaKeys(current, "image"),
    )
  ) {
    accumulator.image.add(`post:${current.stableId}`);
  }

  if (
    hasSetDelta(
      collectMediaKeys(previous, "video"),
      collectMediaKeys(current, "video"),
    )
  ) {
    accumulator.video.add(`post:${current.stableId}`);
  }
}

function markPostPresenceDelta(input: {
  post: CanonicalPost;
  label: "added" | "removed";
  accumulator: DiffAccumulator;
}): void {
  const { post, label, accumulator } = input;

  if (post.text.length > 0) {
    accumulator.text.add(`${label}:${post.stableId}`);
  }

  if (post.media.some((media) => media.kind === "image")) {
    accumulator.image.add(`${label}:${post.stableId}`);
  }

  if (post.media.some((media) => media.kind === "video")) {
    accumulator.video.add(`${label}:${post.stableId}`);
  }
}

function getModalityDiffs(current: DetectionBaseline, previous: DetectionBaseline) {
  const currentPosts = mapByStableId(current.canonicalSnapshot.posts);
  const previousPosts = mapByStableId(previous.canonicalSnapshot.posts);
  const accumulator = emptyAccumulator();

  for (const [stableId, previousPost] of previousPosts) {
    const currentPost = currentPosts.get(stableId);

    if (!currentPost) {
      markPostPresenceDelta({
        post: previousPost,
        label: "removed",
        accumulator,
      });
      continue;
    }

    comparePostContent({
      previous: previousPost,
      current: currentPost,
      accumulator,
    });
  }

  for (const [stableId, currentPost] of currentPosts) {
    if (!previousPosts.has(stableId)) {
      markPostPresenceDelta({
        post: currentPost,
        label: "added",
        accumulator,
      });
    }
  }

  return {
    text: {
      changed: accumulator.text.size > 0,
      reasons: [...accumulator.text].sort(),
    },
    image: {
      changed: accumulator.image.size > 0,
      reasons: [...accumulator.image].sort(),
    },
    video: {
      changed: accumulator.video.size > 0,
      reasons: [...accumulator.video].sort(),
    },
  } satisfies Record<ModalityName, ModalityDiff>;
}

export function detectMeaningfulChange(
  input: DetectMeaningfulChangeInput,
): MeaningfulChangeResult {
  const baseline = input.baselineRepository.getBaselineForTarget(input.targetId);

  if (input.captureSucceeded === false) {
    return {
      didChange: false,
      reason: "capture-invalid",
      modalities: {
        text: { changed: false, reasons: [] },
        image: { changed: false, reasons: [] },
        video: { changed: false, reasons: [] },
      },
      previousFingerprint: baseline?.fingerprint ?? null,
      currentFingerprint: null,
    };
  }

  const canonicalSnapshot = buildCanonicalSnapshot(input.snapshot);
  const currentFingerprint = fingerprintCanonicalSnapshot(canonicalSnapshot);
  const currentBaseline: DetectionBaseline = {
    targetId: input.targetId,
    canonicalSnapshot,
    fingerprint: currentFingerprint,
    capturedAt: input.capturedAt ?? new Date().toISOString(),
  };

  if (!baseline) {
    input.baselineRepository.saveBaselineForTarget(currentBaseline);
    return {
      didChange: false,
      reason: "baseline-initialized",
      modalities: {
        text: { changed: false, reasons: [] },
        image: { changed: false, reasons: [] },
        video: { changed: false, reasons: [] },
      },
      previousFingerprint: null,
      currentFingerprint,
    };
  }

  if (baseline.fingerprint === currentFingerprint) {
    return {
      didChange: false,
      reason: "no-meaningful-delta",
      modalities: {
        text: { changed: false, reasons: [] },
        image: { changed: false, reasons: [] },
        video: { changed: false, reasons: [] },
      },
      previousFingerprint: baseline.fingerprint,
      currentFingerprint,
    };
  }

  const modalities = getModalityDiffs(currentBaseline, baseline);

  input.baselineRepository.saveBaselineForTarget(currentBaseline);

  return {
    didChange: true,
    reason: "meaningful-delta",
    modalities,
    previousFingerprint: baseline.fingerprint,
    currentFingerprint,
  };
}
