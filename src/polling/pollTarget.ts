import { createHash } from "node:crypto";

import { captureRenderedPage, type RenderedCapturePayload } from "../capture/renderedPageCapture.js";
import { extractXPageSnapshot, type XPageSnapshot } from "../capture/xPageExtractor.js";
import {
  detectMeaningfulChange,
  type DetectMeaningfulChangeInput,
  type MeaningfulChangeResult,
} from "../detection/changeDetector.js";
import {
  InMemoryDetectionBaselineRepository,
  type DetectionBaselineRepository,
} from "../detection/baselineRepository.js";
import type { PollTargetExecutor } from "./pollWorker.js";
import { TargetNotFoundError } from "../targets/targetService.js";
import {
  createEvidenceArtifactService,
  type EvidenceArtifactService,
} from "../evidence/evidenceArtifactService.js";
import type { ChangeEvent, EvidenceMode } from "../evidence/changeEvent.js";
import type { ChangeEventRepository } from "../evidence/changeEventRepository.js";

type TargetLookup = {
  getTargetById(targetId: number): {
    id: number;
    handle: string;
    handleNormalized: string;
    evidenceMode?: EvidenceMode;
  } | null;
};

type ChangeEventCandidate = Omit<ChangeEvent, "id">;

type CreatePollTargetExecutorOptions = {
  targetRepository: TargetLookup;
  baselineRepository?: DetectionBaselineRepository;
  capture?: (profileUrl: string) => Promise<RenderedCapturePayload>;
  extract?: (payload: RenderedCapturePayload) => XPageSnapshot;
  detect?: (input: DetectMeaningfulChangeInput) => MeaningfulChangeResult;
  profileUrlForHandle?: (handleNormalized: string) => string;
  evidenceArtifactService?: EvidenceArtifactService;
  changeEventRepository?: Pick<ChangeEventRepository, "getLatestByTargetId">;
};

const defaultProfileUrlForHandle = (handleNormalized: string) => `https://x.com/${handleNormalized}`;

function flattenReasons(changeResult: MeaningfulChangeResult): string[] {
  return (["text", "image", "video"] as const)
    .filter((modality) => changeResult.modalities[modality].changed)
    .map((modality) => `${modality}.updated`);
}

function collectChangeSets(changeResult: MeaningfulChangeResult): {
  added: string[];
  removed: string[];
  updated: string[];
} {
  const added = new Set<string>();
  const removed = new Set<string>();
  const updated = new Set<string>();

  for (const modality of ["text", "image", "video"] as const) {
    for (const reason of changeResult.modalities[modality].reasons) {
      const [kind, value] = reason.split(":", 2);
      if (!value) {
        continue;
      }

      if (kind === "added") {
        added.add(value);
      } else if (kind === "removed") {
        removed.add(value);
      } else if (kind === "post") {
        updated.add(value);
      }
    }
  }

  return {
    added: [...added].sort(),
    removed: [...removed].sort(),
    updated: [...updated].sort(),
  };
}

function collectChangeTags(changeResult: MeaningfulChangeResult): string[] {
  const tags = new Set<string>();

  if (changeResult.modalities.text.changed) {
    tags.add("content");
  }
  if (changeResult.modalities.image.changed || changeResult.modalities.video.changed) {
    tags.add("visual");
  }
  if (changeResult.didChange) {
    tags.add("structural");
  }

  return [...tags];
}

function createEventKey(changeResult: MeaningfulChangeResult): string {
  const after = changeResult.currentFingerprint ?? "unknown-after";
  const stamp = Date.now().toString(36);
  return `${after.slice(0, 16)}-${stamp}`;
}

function createEventId(candidate: Omit<ChangeEvent, "id">): string {
  const seed = [
    candidate.targetId.toString(),
    candidate.detectedAt,
    candidate.afterFingerprint,
    candidate.beforeFingerprint ?? "none",
  ].join(":");
  return `evt-${createHash("sha256").update(seed).digest("hex").slice(0, 16)}`;
}

async function toChangeEventCandidate(input: {
  targetId: number;
  targetHandle: string;
  evidenceMode: EvidenceMode;
  renderedCapture: RenderedCapturePayload;
  changeResult: MeaningfulChangeResult;
  evidenceArtifactService: EvidenceArtifactService;
  changeEventRepository?: Pick<ChangeEventRepository, "getLatestByTargetId">;
}): Promise<ChangeEventCandidate | null> {
  const {
    targetId,
    targetHandle,
    evidenceMode,
    renderedCapture,
    changeResult,
    evidenceArtifactService,
    changeEventRepository,
  } = input;
  if (!changeResult.didChange || !changeResult.currentFingerprint) {
    return null;
  }

  const eventKey = createEventKey(changeResult);
  const changeSets = collectChangeSets(changeResult);
  const previousEvent = changeEventRepository?.getLatestByTargetId(targetId) ?? null;

  const candidateWithoutEvidence: ChangeEventCandidate = {
    targetId,
    handleNormalized: targetHandle,
    sourceUrl: renderedCapture.finalUrl,
    detectedAt: renderedCapture.capturedAt,
    beforeFingerprint: changeResult.previousFingerprint,
    afterFingerprint: changeResult.currentFingerprint,
    changeTags: collectChangeTags(changeResult),
    previousEventId: previousEvent?.id ?? null,
    previousEventPath: previousEvent?.evidence.eventMetadataPath ?? null,
    diff: {
      beforeFingerprint: changeResult.previousFingerprint,
      afterFingerprint: changeResult.currentFingerprint,
      reasons: flattenReasons(changeResult),
      added: changeSets.added,
      removed: changeSets.removed,
      updated: changeSets.updated,
    },
    evidence: {
      mode: evidenceMode,
      collectorVersion: "capture@1.2.0",
      eventFolderPath: null,
      eventMetadataPath: null,
      artifacts: [],
      captureFailures: [],
    },
  };
  const candidateId = createEventId(candidateWithoutEvidence);
  const evidence = await evidenceArtifactService.captureEvidenceArtifacts({
    targetId,
    eventKey,
    evidenceMode,
    capture: renderedCapture,
    eventContext: {
      id: candidateId,
      handleNormalized: targetHandle,
      sourceUrl: renderedCapture.finalUrl,
      beforeFingerprint: changeResult.previousFingerprint,
      afterFingerprint: changeResult.currentFingerprint,
      diff: candidateWithoutEvidence.diff,
      changeTags: [...candidateWithoutEvidence.changeTags],
      previousEventId: candidateWithoutEvidence.previousEventId,
      previousEventPath: candidateWithoutEvidence.previousEventPath,
    },
  });

  return {
    ...candidateWithoutEvidence,
    evidence,
  };
}

export function createPollTargetExecutor(options: CreatePollTargetExecutorOptions): PollTargetExecutor {
  const baselineRepository =
    options.baselineRepository ?? new InMemoryDetectionBaselineRepository();
  const capture = options.capture ?? captureRenderedPage;
  const extract = options.extract ?? extractXPageSnapshot;
  const detect = options.detect ?? detectMeaningfulChange;
  const profileUrlForHandle = options.profileUrlForHandle ?? defaultProfileUrlForHandle;
  const evidenceArtifactService = options.evidenceArtifactService ?? createEvidenceArtifactService();

  return async (targetId) => {
    const target = options.targetRepository.getTargetById(targetId);

    if (!target) {
      throw new TargetNotFoundError(targetId);
    }

    const renderedCapture = await capture(profileUrlForHandle(target.handleNormalized));
    const snapshot = extract(renderedCapture);
    const changeResult = detect({
      targetId,
      baselineRepository,
      capturedAt: snapshot.capturedAt,
      snapshot: {
        handle: target.handleNormalized,
        posts: snapshot.records.map((record) => ({
          stableId: record.stableId,
          text: record.text,
          media: record.media.map((media) => ({
            kind: media.kind,
            src: media.src,
          })),
        })),
      },
    });

    const changeEventCandidate = await toChangeEventCandidate({
      targetId,
      targetHandle: target.handleNormalized,
      evidenceMode: target.evidenceMode ?? "screenshot",
      renderedCapture,
      changeResult,
      evidenceArtifactService,
      changeEventRepository: options.changeEventRepository,
    });

    return {
      didChange: changeResult.didChange,
      ...(changeEventCandidate ? { changeEventCandidate } : {}),
    };
  };
}
