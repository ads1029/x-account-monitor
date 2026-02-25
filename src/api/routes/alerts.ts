import type { FastifyInstance } from "fastify";

import {
  createAlertSubscriptionSchema,
  listAlertDeliveriesSchema,
  listAlertSubscriptionsSchema,
  setAlertSubscriptionEnabledSchema,
} from "../schemas/alerts.js";
import {
  AlertDeliveryRepository,
  type AlertDeliveryStatus,
} from "../../alerts/alertDeliveryRepository.js";
import {
  AlertSubscriptionRepository,
  type AlertChannel,
} from "../../alerts/alertSubscriptionRepository.js";

type RegisterAlertRoutesOptions = {
  alertSubscriptionRepository?: AlertSubscriptionRepository;
  alertDeliveryRepository?: AlertDeliveryRepository;
};

type CreateAlertSubscriptionBody = {
  channel: AlertChannel;
  destination: {
    url: string;
    secret?: string | null;
  };
};

type AlertSubscriptionParams = {
  id: string;
};

type SetAlertSubscriptionEnabledBody = {
  enabled: boolean;
};

type ListAlertDeliveriesQuerystring = {
  eventId?: string;
  status?: string;
};

export async function registerAlertRoutes(
  fastify: FastifyInstance,
  options: RegisterAlertRoutesOptions = {},
): Promise<void> {
  const alertSubscriptionRepository =
    options.alertSubscriptionRepository ?? new AlertSubscriptionRepository();
  const alertDeliveryRepository =
    options.alertDeliveryRepository ?? new AlertDeliveryRepository();

  fastify.post<{ Body: CreateAlertSubscriptionBody }>(
    "/alerts/subscriptions",
    { schema: createAlertSubscriptionSchema },
    async (request, reply) => {
      if (!isValidHttpUrl(request.body.destination.url)) {
        return reply.status(400).send({
          code: "INVALID_WEBHOOK_URL",
          message: "destination.url must be a valid http or https URL",
        });
      }

      const subscription = alertSubscriptionRepository.createSubscription({
        channel: request.body.channel,
        destination: {
          url: request.body.destination.url,
          secret: request.body.destination.secret,
        },
      });

      return reply.status(201).send({ subscription });
    },
  );

  fastify.get(
    "/alerts/subscriptions",
    { schema: listAlertSubscriptionsSchema },
    async (_request, reply) => {
      return reply.status(200).send({
        subscriptions: alertSubscriptionRepository.listSubscriptions(),
      });
    },
  );

  fastify.patch<{
    Params: AlertSubscriptionParams;
    Body: SetAlertSubscriptionEnabledBody;
  }>(
    "/alerts/subscriptions/:id",
    { schema: setAlertSubscriptionEnabledSchema },
    async (request, reply) => {
      const subscriptionId = parseSubscriptionId(request.params.id);
      if (!subscriptionId) {
        return reply.status(400).send({
          code: "INVALID_SUBSCRIPTION_ID",
          message: "Subscription id must be a positive integer",
        });
      }

      if (typeof request.body?.enabled !== "boolean") {
        return reply.status(400).send({
          code: "INVALID_ENABLED",
          message: "enabled must be a boolean",
        });
      }

      const subscription = alertSubscriptionRepository.setSubscriptionEnabled(
        subscriptionId,
        request.body.enabled,
      );
      if (!subscription) {
        return reply.status(404).send({
          code: "ALERT_SUBSCRIPTION_NOT_FOUND",
          message: `Alert subscription ${subscriptionId} was not found`,
        });
      }

      return reply.status(200).send({ subscription });
    },
  );

  fastify.get<{ Querystring: ListAlertDeliveriesQuerystring }>(
    "/alerts/deliveries",
    { schema: listAlertDeliveriesSchema },
    async (request, reply) => {
      const status = parseDeliveryStatus(request.query.status);
      if (request.query.status && !status) {
        return reply.status(400).send({
          code: "INVALID_DELIVERY_STATUS",
          message: "status must be one of pending, delivered, failed",
        });
      }

      return reply.status(200).send({
        deliveries: alertDeliveryRepository.listDeliveries({
          eventId: request.query.eventId,
          status: status ?? undefined,
        }),
      });
    },
  );
}

function parseSubscriptionId(rawSubscriptionId: string): number | null {
  const subscriptionId = Number.parseInt(rawSubscriptionId, 10);
  if (!Number.isInteger(subscriptionId) || subscriptionId <= 0) {
    return null;
  }

  return subscriptionId;
}

function parseDeliveryStatus(value: string | undefined): AlertDeliveryStatus | null {
  if (!value) {
    return null;
  }

  if (value === "pending" || value === "delivered" || value === "failed") {
    return value;
  }

  return null;
}

function isValidHttpUrl(value: string): boolean {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    return false;
  }

  return url.protocol === "http:" || url.protocol === "https:";
}
