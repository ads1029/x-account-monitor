export type AlertChannel = "webhook";

export type AlertSubscriptionDTO = {
  id: number;
  destinationId: string;
  channel: AlertChannel;
  destination: {
    url: string;
    secret: string | null;
  };
  isEnabled: boolean;
  createdAt: string;
  updatedAt: string;
  disabledAt: string | null;
};

export type CreateAlertSubscriptionInput = {
  channel: AlertChannel;
  destination: {
    url: string;
    secret?: string | null;
  };
};

type PersistedAlertSubscription = {
  id: number;
  destinationId: string;
  channel: AlertChannel;
  destination: {
    url: string;
    secret: string | null;
  };
  isEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
  disabledAt: Date | null;
};

export class AlertSubscriptionRepository {
  private readonly rows: PersistedAlertSubscription[] = [];
  private nextId = 1;

  createSubscription(input: CreateAlertSubscriptionInput): AlertSubscriptionDTO {
    const now = new Date();
    const id = this.nextId;
    const row: PersistedAlertSubscription = {
      id,
      destinationId: `dest-${id}`,
      channel: input.channel,
      destination: {
        url: input.destination.url,
        secret: input.destination.secret ?? null,
      },
      isEnabled: true,
      createdAt: now,
      updatedAt: now,
      disabledAt: null,
    };

    this.nextId += 1;
    this.rows.push(row);
    return this.toDTO(row);
  }

  listSubscriptions(options?: { enabledOnly?: boolean }): AlertSubscriptionDTO[] {
    return this.rows
      .filter((row) => (options?.enabledOnly ? row.isEnabled : true))
      .sort((left, right) => left.id - right.id)
      .map((row) => this.toDTO(row));
  }

  getSubscriptionById(id: number): AlertSubscriptionDTO | null {
    const row = this.rows.find((candidate) => candidate.id === id);
    return row ? this.toDTO(row) : null;
  }

  setSubscriptionEnabled(id: number, enabled: boolean): AlertSubscriptionDTO | null {
    const row = this.rows.find((candidate) => candidate.id === id);
    if (!row) {
      return null;
    }

    row.isEnabled = enabled;
    row.updatedAt = new Date();
    row.disabledAt = enabled ? null : row.updatedAt;

    return this.toDTO(row);
  }

  private toDTO(row: PersistedAlertSubscription): AlertSubscriptionDTO {
    return {
      id: row.id,
      destinationId: row.destinationId,
      channel: row.channel,
      destination: {
        url: row.destination.url,
        secret: row.destination.secret,
      },
      isEnabled: row.isEnabled,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      disabledAt: row.disabledAt?.toISOString() ?? null,
    };
  }
}
