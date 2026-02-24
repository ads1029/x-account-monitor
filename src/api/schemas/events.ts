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
  required: ["mode", "key", "hash", "mimeType"],
  properties: {
    mode: { type: "string", enum: ["screenshot", "full-page-archive"] },
    key: { type: "string" },
    hash: { type: "string" },
    mimeType: { type: "string" },
  },
} as const;

const eventEvidenceSchema = {
  type: "object",
  additionalProperties: false,
  required: ["mode", "collectorVersion", "artifacts"],
  properties: {
    mode: { type: "string", enum: ["screenshot", "full-page-archive"] },
    collectorVersion: { type: "string" },
    artifacts: {
      type: "array",
      items: eventEvidenceArtifactSchema,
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
