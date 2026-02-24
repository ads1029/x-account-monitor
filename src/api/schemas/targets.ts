export const createTargetSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    required: ["handle", "pollIntervalMinutes"],
    properties: {
      handle: { type: "string", minLength: 1 },
      pollIntervalMinutes: { type: "integer", minimum: 3, maximum: 5 },
      evidenceMode: {
        type: "string",
        enum: ["screenshot", "full-page-archive"],
      },
    },
  },
  response: {
    201: {
      type: "object",
      additionalProperties: false,
      required: ["target"],
      properties: {
        target: {
          type: "object",
          additionalProperties: false,
          required: [
            "id",
            "handle",
            "handleNormalized",
            "evidenceMode",
            "pollIntervalMinutes",
            "isEnabled",
            "createdAt",
            "updatedAt",
            "disabledAt",
          ],
          properties: {
            id: { type: "integer" },
            handle: { type: "string" },
            handleNormalized: { type: "string" },
            evidenceMode: {
              type: "string",
              enum: ["screenshot", "full-page-archive"],
            },
            pollIntervalMinutes: { type: "integer" },
            isEnabled: { type: "boolean" },
            createdAt: { type: "string" },
            updatedAt: { type: "string" },
            disabledAt: { type: ["string", "null"] },
          },
        },
      },
    },
    400: {
      type: "object",
      additionalProperties: false,
      required: ["code", "message"],
      properties: {
        code: { type: "string" },
        message: { type: "string" },
      },
    },
    409: {
      type: "object",
      additionalProperties: false,
      required: ["code", "message"],
      properties: {
        code: { type: "string" },
        message: { type: "string" },
      },
    },
  },
} as const;

export const listTargetsSchema = {
  response: {
    200: {
      type: "object",
      additionalProperties: false,
      required: ["targets"],
      properties: {
        targets: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: [
              "id",
              "handle",
              "handleNormalized",
              "evidenceMode",
              "pollIntervalMinutes",
              "isEnabled",
              "createdAt",
              "updatedAt",
              "disabledAt",
            ],
            properties: {
              id: { type: "integer" },
              handle: { type: "string" },
              handleNormalized: { type: "string" },
              evidenceMode: {
                type: "string",
                enum: ["screenshot", "full-page-archive"],
              },
              pollIntervalMinutes: { type: "integer" },
              isEnabled: { type: "boolean" },
              createdAt: { type: "string" },
              updatedAt: { type: "string" },
              disabledAt: { type: ["string", "null"] },
            },
          },
        },
      },
    },
  },
} as const;

const targetRouteErrorSchema = {
  type: "object",
  additionalProperties: false,
  required: ["code", "message"],
  properties: {
    code: { type: "string" },
    message: { type: "string" },
  },
} as const;

export const getTargetStatusSchema = {
  response: {
    200: {
      type: "object",
      additionalProperties: false,
      required: ["targetId", "lastCheckTime", "lastChangeTime", "lastError"],
      properties: {
        targetId: { type: "integer" },
        lastCheckTime: { type: ["string", "null"] },
        lastChangeTime: { type: ["string", "null"] },
        lastError: {
          anyOf: [
            { type: "null" },
            {
              type: "object",
              additionalProperties: false,
              required: ["code", "message", "at"],
              properties: {
                code: { type: "string" },
                message: { type: "string" },
                at: { type: "string" },
              },
            },
          ],
        },
      },
    },
    400: targetRouteErrorSchema,
    404: targetRouteErrorSchema,
  },
} as const;

export const listTargetFailedChecksSchema = {
  response: {
    200: {
      type: "object",
      additionalProperties: false,
      required: ["failedChecks"],
      properties: {
        failedChecks: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: [
              "runId",
              "attemptsMade",
              "error",
              "startedAt",
              "finishedAt",
            ],
            properties: {
              runId: { type: "integer" },
              attemptsMade: { type: "integer", minimum: 1 },
              error: {
                type: "object",
                additionalProperties: false,
                required: ["code", "message", "at"],
                properties: {
                  code: { type: "string" },
                  message: { type: "string" },
                  at: { type: "string" },
                },
              },
              startedAt: { type: "string" },
              finishedAt: { type: "string" },
            },
          },
        },
      },
    },
    400: targetRouteErrorSchema,
    404: targetRouteErrorSchema,
  },
} as const;
