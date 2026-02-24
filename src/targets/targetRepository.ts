export type TargetDTO = {
  id: number;
  handle: string;
  handleNormalized: string;
  evidenceMode: EvidenceMode;
  pollIntervalMinutes: number;
  isEnabled: boolean;
  createdAt: string;
  updatedAt: string;
  disabledAt: string | null;
};

export type EvidenceMode = "screenshot" | "full-page-archive";

export type CreateTargetInput = {
  handle: string;
  handleNormalized: string;
  pollIntervalMinutes: number;
  evidenceMode?: EvidenceMode;
};

export class TargetRepositoryError extends Error {
  code: "DUPLICATE_HANDLE" | "INVALID_POLL_INTERVAL" | "TARGET_NOT_FOUND";

  constructor(
    code: "DUPLICATE_HANDLE" | "INVALID_POLL_INTERVAL" | "TARGET_NOT_FOUND",
  ) {
    super(code);
    this.code = code;
  }
}

type PersistedTarget = {
  id: number;
  handle: string;
  handleNormalized: string;
  evidenceMode: EvidenceMode;
  pollIntervalMinutes: number;
  isEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
  disabledAt: Date | null;
};

export class TargetRepository {
  private readonly rows: PersistedTarget[] = [];
  private nextId = 1;

  createTarget(input: CreateTargetInput): TargetDTO {
    if (input.pollIntervalMinutes < 3 || input.pollIntervalMinutes > 5) {
      throw new TargetRepositoryError("INVALID_POLL_INTERVAL");
    }

    const isDuplicate = this.rows.some(
      (row) => row.handleNormalized === input.handleNormalized,
    );

    if (isDuplicate) {
      throw new TargetRepositoryError("DUPLICATE_HANDLE");
    }

    const now = new Date();
    const row: PersistedTarget = {
      id: this.nextId,
      handle: input.handle,
      handleNormalized: input.handleNormalized,
      evidenceMode: input.evidenceMode ?? "screenshot",
      pollIntervalMinutes: input.pollIntervalMinutes,
      isEnabled: true,
      createdAt: now,
      updatedAt: now,
      disabledAt: null,
    };

    this.nextId += 1;
    this.rows.push(row);

    return this.toDTO(row);
  }

  listTargets(): TargetDTO[] {
    return this.rows
      .slice()
      .sort((left, right) => left.id - right.id)
      .map((row) => this.toDTO(row));
  }

  getTargetById(targetId: number): TargetDTO | null {
    const row = this.rows.find((target) => target.id === targetId);
    if (!row) {
      return null;
    }

    return this.toDTO(row);
  }

  listEnabledTargets(): TargetDTO[] {
    return this.rows
      .filter((row) => row.isEnabled)
      .sort((left, right) => left.id - right.id)
      .map((row) => this.toDTO(row));
  }

  updateTargetEnabled(targetId: number, enabled: boolean): TargetDTO {
    const row = this.rows.find((target) => target.id === targetId);

    if (!row) {
      throw new TargetRepositoryError("TARGET_NOT_FOUND");
    }

    row.isEnabled = enabled;
    row.updatedAt = new Date();
    row.disabledAt = enabled ? null : row.updatedAt;

    return this.toDTO(row);
  }

  private toDTO(row: PersistedTarget): TargetDTO {
    return {
      id: row.id,
      handle: row.handle,
      handleNormalized: row.handleNormalized,
      evidenceMode: row.evidenceMode,
      pollIntervalMinutes: row.pollIntervalMinutes,
      isEnabled: row.isEnabled,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      disabledAt: row.disabledAt?.toISOString() ?? null,
    };
  }
}
