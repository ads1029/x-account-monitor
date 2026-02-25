const routeErrorSchema = {
  type: "object",
  additionalProperties: false,
  required: ["code", "message"],
  properties: {
    code: { type: "string" },
    message: { type: "string" },
  },
} as const;

const eventDiffSchema = {
  type: "object",
  additionalProperties: false,
  required: ["beforeFingerprint", "afterFingerprint", "reasons", "added", "removed", "updated"],
  properties: {
    beforeFingerprint: { type: ["string", "null"] },
    afterFingerprint: { type: "string" },
    reasons: {
      type: "array",
      items: { type: "string" },
    },
    added: {
      type: "array",
      items: { type: "string" },
    },
    removed: {
      type: "array",
      items: { type: "string" },
    },
    updated: {
      type: "array",
      items: { type: "string" },
    },
  },
} as const;

const eventEvidenceArtifactSchema = {
  type: "object",
  additionalProperties: false,
  required: ["mode", "key", "relativePath", "hash", "mimeType"],
  properties: {
    mode: { type: "string", enum: ["screenshot", "full-page-archive"] },
    key: { type: "string" },
    relativePath: { type: ["string", "null"] },
    hash: { type: "string" },
    mimeType: { type: "string" },
  },
} as const;

const captureFailureSchema = {
  type: "object",
  additionalProperties: false,
  required: ["artifactType", "code", "message"],
  properties: {
    artifactType: { type: "string", enum: ["screenshot", "page", "event"] },
    code: { type: "string" },
    message: { type: "string" },
  },
} as const;

const eventEvidenceSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "mode",
    "collectorVersion",
    "eventFolderPath",
    "eventMetadataPath",
    "artifacts",
    "captureFailures",
  ],
  properties: {
    mode: { type: "string", enum: ["screenshot", "full-page-archive"] },
    collectorVersion: { type: "string" },
    eventFolderPath: { type: ["string", "null"] },
    eventMetadataPath: { type: ["string", "null"] },
    artifacts: {
      type: "array",
      items: eventEvidenceArtifactSchema,
    },
    captureFailures: {
      type: "array",
      items: captureFailureSchema,
    },
  },
} as const;

const eventResponseSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "id",
    "targetId",
    "handleNormalized",
    "sourceUrl",
    "detectedAt",
    "beforeFingerprint",
    "afterFingerprint",
    "changeTags",
    "previousEventId",
    "previousEventPath",
    "diff",
    "evidence",
  ],
  properties: {
    id: { type: "string" },
    targetId: { type: "integer" },
    handleNormalized: { type: "string" },
    sourceUrl: { type: "string" },
    detectedAt: { type: "string" },
    beforeFingerprint: { type: ["string", "null"] },
    afterFingerprint: { type: "string" },
    changeTags: {
      type: "array",
      items: { type: "string" },
    },
    previousEventId: { type: ["string", "null"] },
    previousEventPath: { type: ["string", "null"] },
    diff: eventDiffSchema,
    evidence: eventEvidenceSchema,
  },
} as const;

export const listEventsTimelineSchema = {
  querystring: {
    type: "object",
    additionalProperties: false,
    properties: {
      targetId: { type: "integer", minimum: 1 },
    },
  },
  response: {
    200: {
      type: "object",
      additionalProperties: false,
      required: ["events"],
      properties: {
        events: {
          type: "array",
          items: eventResponseSchema,
        },
      },
    },
    400: routeErrorSchema,
  },
} as const;

export const getEventDetailSchema = {
  response: {
    200: {
      type: "object",
      additionalProperties: false,
      required: ["event"],
      properties: {
        event: eventResponseSchema,
      },
    },
    404: routeErrorSchema,
  },
} as const;
