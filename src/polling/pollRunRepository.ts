export type PollRunOutcome = "success" | "failed";

export type PollRunErrorDTO = {
  code: string;
  message: string;
  at: string;
};

export type PollRunDTO = {
  id: number;
  targetId: number;
  startedAt: string;
  finishedAt: string;
  outcome: PollRunOutcome;
  attemptsMade: number;
  didChange: boolean;
  lastChangeTime: string | null;
  error: PollRunErrorDTO | null;
};

export type RecordSuccessfulRunInput = {
  targetId: number;
  startedAt: string;
  finishedAt: string;
  attemptsMade: number;
  didChange: boolean;
};

export type RecordFailedRunInput = {
  targetId: number;
  startedAt: string;
  finishedAt: string;
  attemptsMade: number;
  error: {
    code: string;
    message: string;
    at: string;
  };
};

type PersistedPollRun = {
  id: number;
  targetId: number;
  startedAt: Date;
  finishedAt: Date;
  outcome: PollRunOutcome;
  attemptsMade: number;
  didChange: boolean;
  lastChangeTime: Date | null;
  error: {
    code: string;
    message: string;
    at: Date;
  } | null;
};

export class PollRunRepository {
  private readonly runs: PersistedPollRun[] = [];
  private readonly latestChangeAtByTarget = new Map<number, Date>();
  private nextId = 1;

  recordSuccessfulRun(input: RecordSuccessfulRunInput): PollRunDTO {
    const startedAt = new Date(input.startedAt);
    const finishedAt = new Date(input.finishedAt);

    const previousLastChange = this.latestChangeAtByTarget.get(input.targetId) ?? null;
    const currentLastChange = input.didChange ? finishedAt : previousLastChange;

    if (input.didChange) {
      this.latestChangeAtByTarget.set(input.targetId, finishedAt);
    }

    const run: PersistedPollRun = {
      id: this.nextId,
      targetId: input.targetId,
      startedAt,
      finishedAt,
      outcome: "success",
      attemptsMade: input.attemptsMade,
      didChange: input.didChange,
      lastChangeTime: currentLastChange,
      error: null,
    };

    this.nextId += 1;
    this.runs.push(run);

    return this.toDTO(run);
  }

  recordFailedRun(input: RecordFailedRunInput): PollRunDTO {
    const run: PersistedPollRun = {
      id: this.nextId,
      targetId: input.targetId,
      startedAt: new Date(input.startedAt),
      finishedAt: new Date(input.finishedAt),
      outcome: "failed",
      attemptsMade: input.attemptsMade,
      didChange: false,
      lastChangeTime: this.latestChangeAtByTarget.get(input.targetId) ?? null,
      error: {
        code: input.error.code,
        message: input.error.message,
        at: new Date(input.error.at),
      },
    };

    this.nextId += 1;
    this.runs.push(run);

    return this.toDTO(run);
  }

  getLatestRunForTarget(targetId: number): PollRunDTO | null {
    const latest = this.runs
      .filter((run) => run.targetId === targetId)
      .sort((left, right) => {
        const timeDelta = right.finishedAt.getTime() - left.finishedAt.getTime();
        if (timeDelta !== 0) {
          return timeDelta;
        }

        return right.id - left.id;
      })[0];

    if (!latest) {
      return null;
    }

    return this.toDTO(latest);
  }

  listFailedRunsForTarget(targetId: number): PollRunDTO[] {
    return this.runs
      .filter((run) => run.targetId === targetId && run.outcome === "failed")
      .sort((left, right) => {
        const timeDelta = right.finishedAt.getTime() - left.finishedAt.getTime();
        if (timeDelta !== 0) {
          return timeDelta;
        }

        return right.id - left.id;
      })
      .map((run) => this.toDTO(run));
  }

  private toDTO(run: PersistedPollRun): PollRunDTO {
    return {
      id: run.id,
      targetId: run.targetId,
      startedAt: run.startedAt.toISOString(),
      finishedAt: run.finishedAt.toISOString(),
      outcome: run.outcome,
      attemptsMade: run.attemptsMade,
      didChange: run.didChange,
      lastChangeTime: run.lastChangeTime?.toISOString() ?? null,
      error: run.error
        ? {
            code: run.error.code,
            message: run.error.message,
            at: run.error.at.toISOString(),
          }
        : null,
    };
  }
}
