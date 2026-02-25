const alertRouteErrorSchema = {
  type: "object",
  additionalProperties: false,
  required: ["code", "message"],
  properties: {
    code: { type: "string" },
    message: { type: "string" },
  },
} as const;

const alertSubscriptionSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "id",
    "destinationId",
    "channel",
    "destination",
    "isEnabled",
    "createdAt",
    "updatedAt",
    "disabledAt",
  ],
  properties: {
    id: { type: "integer" },
    destinationId: { type: "string" },
    channel: { type: "string", enum: ["webhook"] },
    destination: {
      type: "object",
      additionalProperties: false,
      required: ["url", "secret"],
      properties: {
        url: { type: "string" },
        secret: { type: ["string", "null"] },
      },
    },
    isEnabled: { type: "boolean" },
    createdAt: { type: "string" },
    updatedAt: { type: "string" },
    disabledAt: { type: ["string", "null"] },
  },
} as const;

const alertDeliverySchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "id",
    "eventId",
    "channel",
    "destinationId",
    "destinationUrl",
    "dedupeKey",
    "attemptsMade",
    "status",
    "lastAttemptAt",
    "deliveredAt",
    "error",
  ],
  properties: {
    id: { type: "integer" },
    eventId: { type: "string" },
    channel: { type: "string", enum: ["webhook"] },
    destinationId: { type: "string" },
    destinationUrl: { type: "string" },
    dedupeKey: { type: "string" },
    attemptsMade: { type: "integer", minimum: 1 },
    status: { type: "string", enum: ["pending", "delivered", "failed"] },
    lastAttemptAt: { type: "string" },
    deliveredAt: { type: ["string", "null"] },
    error: {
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
} as const;

export const createAlertSubscriptionSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    required: ["channel", "destination"],
    properties: {
      channel: { type: "string", enum: ["webhook"] },
      destination: {
        type: "object",
        additionalProperties: false,
        required: ["url"],
        properties: {
          url: { type: "string" },
          secret: { type: ["string", "null"] },
        },
      },
    },
  },
  response: {
    201: {
      type: "object",
      additionalProperties: false,
      required: ["subscription"],
      properties: {
        subscription: alertSubscriptionSchema,
      },
    },
    400: alertRouteErrorSchema,
  },
} as const;

export const listAlertSubscriptionsSchema = {
  response: {
    200: {
      type: "object",
      additionalProperties: false,
      required: ["subscriptions"],
      properties: {
        subscriptions: {
          type: "array",
          items: alertSubscriptionSchema,
        },
      },
    },
  },
} as const;

export const setAlertSubscriptionEnabledSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    required: ["enabled"],
    properties: {
      enabled: {},
    },
  },
  response: {
    200: {
      type: "object",
      additionalProperties: false,
      required: ["subscription"],
      properties: {
        subscription: alertSubscriptionSchema,
      },
    },
    400: alertRouteErrorSchema,
    404: alertRouteErrorSchema,
  },
} as const;

export const listAlertDeliveriesSchema = {
  querystring: {
    type: "object",
    additionalProperties: false,
    properties: {
      eventId: { type: "string" },
      status: { type: "string" },
    },
  },
  response: {
    200: {
      type: "object",
      additionalProperties: false,
      required: ["deliveries"],
      properties: {
        deliveries: {
          type: "array",
          items: alertDeliverySchema,
        },
      },
    },
    400: alertRouteErrorSchema,
  },
} as const;
