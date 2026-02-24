import { createHash } from "node:crypto";

export type SnapshotMediaInput = {
  kind: "image" | "video";
  src?: string | null;
  posterSrc?: string | null;
  thumbSrc?: string | null;
  width?: number | null;
  height?: number | null;
  durationSeconds?: number | null;
};

export type SnapshotPostInput = {
  stableId?: string | null;
  text?: string | null;
  media?: SnapshotMediaInput[] | null;
};

export type SnapshotInput = {
  handle: string;
  posts: SnapshotPostInput[];
};

export type CanonicalMediaDescriptor = {
  kind: "image" | "video";
  key: string;
  src: string | null;
  posterSrc: string | null;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
};

export type CanonicalPost = {
  stableId: string;
  text: string;
  media: CanonicalMediaDescriptor[];
};

export type CanonicalSnapshot = {
  handle: string;
  posts: CanonicalPost[];
};

function normalizeText(value: string | null | undefined): string {
  if (!value) {
    return "";
  }

  return value.replace(/\s+/g, " ").trim();
}

function normalizeUrl(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  try {
    const parsed = new URL(value);
    parsed.search = "";
    parsed.hash = "";
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    const [withoutHash] = value.split("#", 1);
    const [withoutQuery] = withoutHash.split("?", 1);
    const normalized = withoutQuery.trim();
    return normalized.length > 0 ? normalized : null;
  }
}

function normalizeNumber(value: number | null | undefined): number | null {
  return Number.isFinite(value) ? Number(value) : null;
}

function stableSerialize(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableSerialize(item)).join(",")}]`;
  }

  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([left], [right]) => left.localeCompare(right));

    return `{${entries
      .map(([key, item]) => `${JSON.stringify(key)}:${stableSerialize(item)}`)
      .join(",")}}`;
  }

  return JSON.stringify(value);
}

function derivePostStableId(text: string, media: CanonicalMediaDescriptor[]): string {
  const signature = stableSerialize({ text, media });
  const hash = createHash("sha256").update(signature).digest("hex");
  return `derived-${hash.slice(0, 16)}`;
}

function normalizeMediaEntry(media: SnapshotMediaInput): CanonicalMediaDescriptor {
  const src = normalizeUrl(media.src);
  const posterSrc = normalizeUrl(media.posterSrc ?? media.thumbSrc);

  const key =
    media.kind === "video"
      ? [src ?? "", posterSrc ?? ""].join("|")
      : src ?? posterSrc ?? "";

  return {
    kind: media.kind,
    key,
    src,
    posterSrc,
    width: normalizeNumber(media.width),
    height: normalizeNumber(media.height),
    durationSeconds: media.kind === "video" ? normalizeNumber(media.durationSeconds) : null,
  };
}

export function buildCanonicalSnapshot(input: SnapshotInput): CanonicalSnapshot {
  const posts = input.posts.map((post) => {
    const text = normalizeText(post.text);
    const media = (post.media ?? [])
      .map((entry) => normalizeMediaEntry(entry))
      .sort((left, right) => {
        if (left.kind !== right.kind) {
          return left.kind.localeCompare(right.kind);
        }

        if (left.key !== right.key) {
          return left.key.localeCompare(right.key);
        }

        return (left.src ?? "").localeCompare(right.src ?? "");
      });

    const providedStableId = normalizeText(post.stableId ?? undefined).toLowerCase();

    return {
      stableId: providedStableId || derivePostStableId(text, media),
      text,
      media,
    };
  });

  return {
    handle: normalizeText(input.handle).replace(/^@+/, "").toLowerCase(),
    posts: posts.sort((left, right) => {
      if (left.stableId !== right.stableId) {
        return left.stableId.localeCompare(right.stableId);
      }

      if (left.text !== right.text) {
        return left.text.localeCompare(right.text);
      }

      return stableSerialize(left.media).localeCompare(stableSerialize(right.media));
    }),
  };
}

export function fingerprintCanonicalSnapshot(snapshot: CanonicalSnapshot): string {
  const serialized = stableSerialize(snapshot);
  return createHash("sha256").update(serialized).digest("hex");
}
