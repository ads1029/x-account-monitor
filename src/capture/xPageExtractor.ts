import {
  assertRenderedCaptureReady,
  type RenderedCapturePayload,
  type RenderedMediaCandidate,
  type RenderedPostCandidate,
} from "./renderedPageCapture.js";

type MediaKind = "image" | "video";

export type ExtractedMediaDescriptor = {
  kind: MediaKind;
  id: string;
  src: string;
};

export type ExtractedRecord = {
  stableId: string;
  text: string;
  media: ExtractedMediaDescriptor[];
};

export type XPageSnapshot = {
  url: string;
  capturedAt: string;
  records: ExtractedRecord[];
};

export const X_SELECTOR_STRATEGY = {
  postBlockPatterns: [
    /<article[^>]*data-testid="tweet"[^>]*>([\s\S]*?)<\/article>/gi,
    /<div[^>]*data-testid="cellInnerDiv"[^>]*>([\s\S]*?)<\/div>/gi,
  ],
  textPatterns: [
    /<[^>]*data-testid="tweetText"[^>]*>([\s\S]*?)<\/[^>]+>/gi,
    /<div[^>]*lang="[^"]+"[^>]*>([\s\S]*?)<\/div>/gi,
  ],
  imagePatterns: [/<img[^>]+src="([^"]+)"[^>]*>/gi],
  videoPatterns: [/<video[^>]+src="([^"]+)"[^>]*>/gi],
} as const;

function stripTags(value: string): string {
  return value.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function normalizeText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function normalizeMediaId(raw: string): string {
  if (!raw) {
    return "";
  }

  try {
    const parsed = new URL(raw);
    parsed.search = "";
    parsed.hash = "";
    return `${parsed.hostname}${parsed.pathname}`;
  } catch {
    return raw.split("?")[0]?.split("#")[0] ?? raw;
  }
}

function inferKind(media: RenderedMediaCandidate): MediaKind | null {
  if (media.kindHint === "image" || media.kindHint === "video") {
    return media.kindHint;
  }

  const src = media.src.toLowerCase();
  if (media.poster || src.includes("/video/") || src.endsWith(".mp4")) {
    return "video";
  }

  if (src.endsWith(".jpg") || src.endsWith(".jpeg") || src.endsWith(".png") || src.includes("/media/")) {
    return "image";
  }

  return null;
}

function extractMedia(media: RenderedMediaCandidate[]): ExtractedMediaDescriptor[] {
  const descriptors: ExtractedMediaDescriptor[] = [];
  const seen = new Set<string>();

  for (const item of media) {
    const kind = inferKind(item);
    if (!kind) {
      continue;
    }

    const id = normalizeMediaId(item.src);
    if (!id || seen.has(`${kind}:${id}`)) {
      continue;
    }

    seen.add(`${kind}:${id}`);
    descriptors.push({
      kind,
      id,
      src: item.src,
    });
  }

  return descriptors;
}

function regexMatches(pattern: RegExp, source: string): string[] {
  const results: string[] = [];
  for (const match of source.matchAll(pattern)) {
    if (match[1]) {
      results.push(match[1]);
    }
  }
  return results;
}

function parseFallbackPosts(html: string): RenderedPostCandidate[] {
  for (const blockPattern of X_SELECTOR_STRATEGY.postBlockPatterns) {
    const blocks = regexMatches(blockPattern, html);
    if (blocks.length === 0) {
      continue;
    }

    return blocks.map((block, index) => {
      const text = X_SELECTOR_STRATEGY.textPatterns
        .flatMap((pattern) => regexMatches(pattern, block))
        .map(stripTags)
        .find((entry) => entry.length > 0) ?? "";

      const imageMedia = X_SELECTOR_STRATEGY.imagePatterns
        .flatMap((pattern) => regexMatches(pattern, block))
        .map((src) => ({ kindHint: "image" as const, src }));
      const videoMedia = X_SELECTOR_STRATEGY.videoPatterns
        .flatMap((pattern) => regexMatches(pattern, block))
        .map((src) => ({ kindHint: "video" as const, src }));

      return {
        stableId: `fallback:${index}`,
        text,
        media: [...imageMedia, ...videoMedia],
      };
    });
  }

  return [];
}

function toExtractedRecord(post: RenderedPostCandidate, index: number): ExtractedRecord | null {
  const text = normalizeText(post.text);
  const media = extractMedia(post.media);
  if (text.length === 0 && media.length === 0) {
    return null;
  }

  return {
    stableId: post.stableId || `post:${index}`,
    text,
    media,
  };
}

export function extractXPageSnapshot(capture: RenderedCapturePayload): XPageSnapshot {
  assertRenderedCaptureReady(capture);

  const sourcePosts = capture.dom.posts.length > 0 ? capture.dom.posts : parseFallbackPosts(capture.html);
  const records = sourcePosts
    .map((post, index) => toExtractedRecord(post, index))
    .filter((record): record is ExtractedRecord => record !== null)
    .sort((left, right) => left.stableId.localeCompare(right.stableId));

  return {
    url: capture.finalUrl,
    capturedAt: capture.capturedAt,
    records,
  };
}
