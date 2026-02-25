import type { ChangeEvent } from "../../evidence/changeEvent.js";

export class WebhookDeliveryError extends Error {
  code: string;
  status?: number;

  constructor(code: string, message: string, status?: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

type WebhookChannelOptions = {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

export type WebhookChannelDeliverInput = {
  event: ChangeEvent;
  destinationUrl: string;
  dedupeKey: string;
};

export type WebhookChannel = {
  deliver: (input: WebhookChannelDeliverInput) => Promise<void>;
};

const DEFAULT_TIMEOUT_MS = 10_000;

export function createWebhookChannel(options: WebhookChannelOptions = {}): WebhookChannel {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchImpl = options.fetchImpl ?? fetch;

  return {
    async deliver(input) {
      let response: Response;

      try {
        response = await fetchImpl(input.destinationUrl, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-alert-dedupe-key": input.dedupeKey,
          },
          body: JSON.stringify({
            event: input.event,
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        const maybeError = error as { name?: unknown; message?: unknown };
        if (maybeError?.name === "TimeoutError") {
          throw new WebhookDeliveryError("WEBHOOK_TIMEOUT", "Webhook delivery timed out");
        }

        throw new WebhookDeliveryError(
          "WEBHOOK_TRANSPORT_ERROR",
          typeof maybeError?.message === "string"
            ? maybeError.message
            : "Webhook delivery transport error",
        );
      }

      if (response.ok) {
        return;
      }

      throw new WebhookDeliveryError(
        `WEBHOOK_HTTP_${response.status}`,
        `Webhook endpoint returned HTTP ${response.status}`,
        response.status,
      );
    },
  };
}
