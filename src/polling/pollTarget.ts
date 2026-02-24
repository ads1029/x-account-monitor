import { captureRenderedPage, type RenderedCapturePayload } from "../capture/renderedPageCapture.js";
import { extractXPageSnapshot, type XPageSnapshot } from "../capture/xPageExtractor.js";
import {
  detectMeaningfulChange,
  type DetectMeaningfulChangeInput,
} from "../detection/changeDetector.js";
import {
  InMemoryDetectionBaselineRepository,
  type DetectionBaselineRepository,
} from "../detection/baselineRepository.js";
import type { PollTargetExecutor } from "./pollWorker.js";
import { TargetNotFoundError } from "../targets/targetService.js";

type TargetLookup = {
  getTargetById(targetId: number): {
    id: number;
    handle: string;
    handleNormalized: string;
  } | null;
};

type CreatePollTargetExecutorOptions = {
  targetRepository: TargetLookup;
  baselineRepository?: DetectionBaselineRepository;
  capture?: (profileUrl: string) => Promise<RenderedCapturePayload>;
  extract?: (payload: RenderedCapturePayload) => XPageSnapshot;
  detect?: (input: DetectMeaningfulChangeInput) => { didChange: boolean };
  profileUrlForHandle?: (handleNormalized: string) => string;
};

const defaultProfileUrlForHandle = (handleNormalized: string) => `https://x.com/${handleNormalized}`;

export function createPollTargetExecutor(options: CreatePollTargetExecutorOptions): PollTargetExecutor {
  const baselineRepository =
    options.baselineRepository ?? new InMemoryDetectionBaselineRepository();
  const capture = options.capture ?? captureRenderedPage;
  const extract = options.extract ?? extractXPageSnapshot;
  const detect = options.detect ?? detectMeaningfulChange;
  const profileUrlForHandle = options.profileUrlForHandle ?? defaultProfileUrlForHandle;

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

    return {
      didChange: changeResult.didChange,
    };
  };
}
