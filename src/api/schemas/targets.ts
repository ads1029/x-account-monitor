export const createTargetSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    required: ["handle", "pollIntervalMinutes"],
    properties: {
      handle: { type: "string", minLength: 1 },
      pollIntervalMinutes: { type: "integer", minimum: 3, maximum: 5 },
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
