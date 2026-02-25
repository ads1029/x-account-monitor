import type { AlertChannel } from "./alertSubscriptionRepository.js";

export type AlertDeliveryStatus = "pending" | "delivered" | "failed";

export type AlertDeliveryError = {
  code: string;
  message: string;
  at: string;
};

export type AlertDeliveryRecord = {
  id: number;
  eventId: string;
  channel: AlertChannel;
  destinationId: string;
  destinationUrl: string;
  dedupeKey: string;
  attemptsMade: number;
  status: AlertDeliveryStatus;
  lastAttemptAt: string;
  deliveredAt: string | null;
  error: AlertDeliveryError | null;
};

export type ListAlertDeliveriesFilter = {
  eventId?: string;
  status?: AlertDeliveryStatus;
};

type PersistedAlertDeliveryRecord = {
  id: number;
  eventId: string;
  channel: AlertChannel;
  destinationId: string;
  destinationUrl: string;
  dedupeKey: string;
  attemptsMade: number;
  status: AlertDeliveryStatus;
  lastAttemptAt: Date;
  deliveredAt: Date | null;
  error: {
    code: string;
    message: string;
    at: Date;
  } | null;
};

type MarkPendingInput = {
  dedupeKey: string;
  eventId: string;
  channel: AlertChannel;
  destinationId: string;
  destinationUrl: string;
  attemptedAt: string;
};

type MarkDeliveredInput = {
  dedupeKey: string;
  deliveredAt: string;
};

type RecordFailureInput = {
  dedupeKey: string;
  failedAt: string;
  error: {
    code: string;
    message: string;
  };
};

export class AlertDeliveryRepository {
  private readonly byDedupeKey = new Map<string, PersistedAlertDeliveryRecord>();
  private readonly rows: PersistedAlertDeliveryRecord[] = [];
  private nextId = 1;

  markPending(input: MarkPendingInput): AlertDeliveryRecord {
    const attemptedAt = new Date(input.attemptedAt);
    const existing = this.byDedupeKey.get(input.dedupeKey);
    if (existing) {
      existing.attemptsMade += 1;
      existing.status = "pending";
      existing.lastAttemptAt = attemptedAt;
      existing.error = null;
      return this.toDTO(existing);
    }

    const persisted: PersistedAlertDeliveryRecord = {
      id: this.nextId,
      eventId: input.eventId,
      channel: input.channel,
      destinationId: input.destinationId,
      destinationUrl: input.destinationUrl,
      dedupeKey: input.dedupeKey,
      attemptsMade: 1,
      status: "pending",
      lastAttemptAt: attemptedAt,
      deliveredAt: null,
      error: null,
    };

    this.nextId += 1;
    this.byDedupeKey.set(input.dedupeKey, persisted);
    this.rows.push(persisted);
    return this.toDTO(persisted);
  }

  markDelivered(input: MarkDeliveredInput): AlertDeliveryRecord | null {
    const existing = this.byDedupeKey.get(input.dedupeKey);
    if (!existing) {
      return null;
    }

    existing.status = "delivered";
    existing.deliveredAt = new Date(input.deliveredAt);
    existing.error = null;
    return this.toDTO(existing);
  }

  recordFailure(input: RecordFailureInput): AlertDeliveryRecord | null {
    const existing = this.byDedupeKey.get(input.dedupeKey);
    if (!existing) {
      return null;
    }

    existing.status = "failed";
    existing.error = {
      code: input.error.code,
      message: input.error.message,
      at: new Date(input.failedAt),
    };
    return this.toDTO(existing);
  }

  getByDedupeKey(dedupeKey: string): AlertDeliveryRecord | null {
    const existing = this.byDedupeKey.get(dedupeKey);
    return existing ? this.toDTO(existing) : null;
  }

  listDeliveries(filter: ListAlertDeliveriesFilter = {}): AlertDeliveryRecord[] {
    return this.rows
      .filter((row) => {
        if (filter.eventId && row.eventId !== filter.eventId) {
          return false;
        }

        if (filter.status && row.status !== filter.status) {
          return false;
        }

        return true;
      })
      .sort((left, right) => {
        const byAttempt = right.lastAttemptAt.getTime() - left.lastAttemptAt.getTime();
        if (byAttempt !== 0) {
          return byAttempt;
        }

        return right.id - left.id;
      })
      .map((row) => this.toDTO(row));
  }

  private toDTO(row: PersistedAlertDeliveryRecord): AlertDeliveryRecord {
    return {
      id: row.id,
      eventId: row.eventId,
      channel: row.channel,
      destinationId: row.destinationId,
      destinationUrl: row.destinationUrl,
      dedupeKey: row.dedupeKey,
      attemptsMade: row.attemptsMade,
      status: row.status,
      lastAttemptAt: row.lastAttemptAt.toISOString(),
      deliveredAt: row.deliveredAt?.toISOString() ?? null,
      error: row.error
        ? {
            code: row.error.code,
            message: row.error.message,
            at: row.error.at.toISOString(),
          }
        : null,
    };
  }
}
