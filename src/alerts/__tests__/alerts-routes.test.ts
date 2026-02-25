import { describe, expect, it } from "vitest";
import Fastify from "fastify";

import {
  createAlertSubscriptionSchema,
  listAlertDeliveriesSchema,
  listAlertSubscriptionsSchema,
  setAlertSubscriptionEnabledSchema,
} from "../../api/schemas/alerts.js";
import { registerAlertRoutes } from "../../api/routes/alerts.js";
import { AlertDeliveryRepository } from "../alertDeliveryRepository.js";
import { AlertSubscriptionRepository } from "../alertSubscriptionRepository.js";

describe("schema-valid alert responses", () => {
  it("keeps strict response schemas for subscriptions and deliveries", () => {
    expect(createAlertSubscriptionSchema.response[201]).toMatchObject({
      additionalProperties: false,
      required: ["subscription"],
    });

    expect(listAlertSubscriptionsSchema.response[200]).toMatchObject({
      additionalProperties: false,
      required: ["subscriptions"],
    });

    expect(setAlertSubscriptionEnabledSchema.response[200]).toMatchObject({
      additionalProperties: false,
      required: ["subscription"],
    });

    expect(listAlertDeliveriesSchema.response[200]).toMatchObject({
      additionalProperties: false,
      required: ["deliveries"],
    });
  });
});

describe("alert routes", () => {
  it("validates create/list/enable-disable subscriptions and returns delivery timeline", async () => {
    const alertSubscriptionRepository = new AlertSubscriptionRepository();
    const alertDeliveryRepository = new AlertDeliveryRepository();
    const app = Fastify();

    await registerAlertRoutes(app, {
      alertSubscriptionRepository,
      alertDeliveryRepository,
    });

    const createResponse = await app.inject({
      method: "POST",
      url: "/alerts/subscriptions",
      payload: {
        channel: "webhook",
        destination: {
          url: "https://alerts.example.test/inbox",
        },
      },
    });

    expect(createResponse.statusCode).toBe(201);
    expect(createResponse.json()).toMatchObject({
      subscription: {
        id: 1,
        destinationId: "dest-1",
        channel: "webhook",
        destination: {
          url: "https://alerts.example.test/inbox",
          secret: null,
        },
        isEnabled: true,
      },
    });

    const listResponse = await app.inject({
      method: "GET",
      url: "/alerts/subscriptions",
    });

    expect(listResponse.statusCode).toBe(200);
    expect(listResponse.json()).toMatchObject({
      subscriptions: [
        {
          id: 1,
          destinationId: "dest-1",
          channel: "webhook",
          isEnabled: true,
        },
      ],
    });

    const disableResponse = await app.inject({
      method: "PATCH",
      url: "/alerts/subscriptions/1",
      payload: {
        enabled: false,
      },
    });

    expect(disableResponse.statusCode).toBe(200);
    expect(disableResponse.json()).toMatchObject({
      subscription: {
        id: 1,
        isEnabled: false,
      },
    });

    alertDeliveryRepository.markPending({
      dedupeKey: "evt-1:webhook:dest-1",
      eventId: "evt-1",
      channel: "webhook",
      destinationId: "dest-1",
      destinationUrl: "https://alerts.example.test/inbox",
      attemptedAt: "2026-02-25T02:00:00.000Z",
    });
    alertDeliveryRepository.markDelivered({
      dedupeKey: "evt-1:webhook:dest-1",
      deliveredAt: "2026-02-25T02:00:03.000Z",
    });
    alertDeliveryRepository.markPending({
      dedupeKey: "evt-2:webhook:dest-1",
      eventId: "evt-2",
      channel: "webhook",
      destinationId: "dest-1",
      destinationUrl: "https://alerts.example.test/inbox",
      attemptedAt: "2026-02-25T02:05:00.000Z",
    });
    alertDeliveryRepository.recordFailure({
      dedupeKey: "evt-2:webhook:dest-1",
      failedAt: "2026-02-25T02:05:04.000Z",
      error: {
        code: "WEBHOOK_HTTP_500",
        message: "Webhook endpoint returned HTTP 500",
      },
    });

    const deliveriesResponse = await app.inject({
      method: "GET",
      url: "/alerts/deliveries?eventId=evt-1&status=delivered",
    });

    expect(deliveriesResponse.statusCode).toBe(200);
    expect(deliveriesResponse.json()).toEqual({
      deliveries: [
        expect.objectContaining({
          eventId: "evt-1",
          status: "delivered",
          destinationId: "dest-1",
        }),
      ],
    });

    const failedDeliveriesResponse = await app.inject({
      method: "GET",
      url: "/alerts/deliveries?status=failed",
    });

    expect(failedDeliveriesResponse.statusCode).toBe(200);
    expect(failedDeliveriesResponse.json()).toEqual({
      deliveries: [
        expect.objectContaining({
          eventId: "evt-2",
          status: "failed",
          error: expect.objectContaining({
            code: "WEBHOOK_HTTP_500",
          }),
        }),
      ],
    });

    await app.close();
  });

  it("returns explicit validation errors for malformed inputs", async () => {
    const app = Fastify();
    await registerAlertRoutes(app);

    const invalidUrlResponse = await app.inject({
      method: "POST",
      url: "/alerts/subscriptions",
      payload: {
        channel: "webhook",
        destination: {
          url: "not-a-url",
        },
      },
    });

    expect(invalidUrlResponse.statusCode).toBe(400);
    expect(invalidUrlResponse.json()).toEqual({
      code: "INVALID_WEBHOOK_URL",
      message: "destination.url must be a valid http or https URL",
    });

    const invalidStatusResponse = await app.inject({
      method: "GET",
      url: "/alerts/deliveries?status=unknown",
    });

    expect(invalidStatusResponse.statusCode).toBe(400);
    expect(invalidStatusResponse.json()).toEqual({
      code: "INVALID_DELIVERY_STATUS",
      message: "status must be one of pending, delivered, failed",
    });

    const invalidIdResponse = await app.inject({
      method: "PATCH",
      url: "/alerts/subscriptions/not-a-number",
      payload: {
        enabled: true,
      },
    });

    expect(invalidIdResponse.statusCode).toBe(400);
    expect(invalidIdResponse.json()).toEqual({
      code: "INVALID_SUBSCRIPTION_ID",
      message: "Subscription id must be a positive integer",
    });

    const invalidEnabledResponse = await app.inject({
      method: "PATCH",
      url: "/alerts/subscriptions/1",
      payload: {
        enabled: "yes",
      },
    });

    expect(invalidEnabledResponse.statusCode).toBe(400);
    expect(invalidEnabledResponse.json()).toEqual({
      code: "INVALID_ENABLED",
      message: "enabled must be a boolean",
    });

    await app.close();
  });
});
