import type { JobSchedulerTemplateOptions } from "bullmq";

export type InProcessSchedulerJobTemplate = {
  name?: string;
  data?: {
    targetId: number;
  };
  opts?: JobSchedulerTemplateOptions;
};

export type InProcessSchedulerClient = {
  upsertJobScheduler: (
    schedulerId: string,
    repeat: { every: number },
    jobTemplate?: InProcessSchedulerJobTemplate,
  ) => Promise<void>;
  removeJobScheduler: (schedulerId: string) => Promise<void>;
  close: () => Promise<void>;
};

export type InProcessBackoffPolicy = {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs?: number;
  jitterRatio?: number;
};

type JobRunner = (input: {
  targetId: number;
  attempt: number;
  maxAttempts: number;
}) => Promise<
  | { status: "ok" }
  | { status: "retry"; error: { code: string } }
  | { status: "terminal" }
>;

type SchedulerRecord = {
  schedulerId: string;
  everyMs: number;
  jobTemplate: InProcessSchedulerJobTemplate;
  timer: NodeJS.Timeout | null;
  running: boolean;
  removed: boolean;
};

function withJitter(valueMs: number, jitterRatio: number): number {
  const jitter = valueMs * jitterRatio;
  const delta = (Math.random() * 2 - 1) * jitter;
  return Math.max(0, Math.round(valueMs + delta));
}

function computeBackoff(attempt: number, policy: InProcessBackoffPolicy): number {
  const raw = policy.baseDelayMs * 2 ** Math.max(0, attempt - 1);
  const capped = policy.maxDelayMs ? Math.min(raw, policy.maxDelayMs) : raw;
  const jitterRatio = policy.jitterRatio ?? 0.2;
  return withJitter(capped, jitterRatio);
}

export function createInProcessScheduler(options: {
  runJob: JobRunner;
  now?: () => Date;
  pollPolicy?: InProcessBackoffPolicy;
  authPolicy?: InProcessBackoffPolicy;
}): InProcessSchedulerClient {
  const now = options.now ?? (() => new Date());
  const pollPolicy: InProcessBackoffPolicy =
    options.pollPolicy ?? {
      maxAttempts: 3,
      baseDelayMs: 30_000,
      maxDelayMs: 5 * 60_000,
      jitterRatio: 0.2,
    };
  const authPolicy: InProcessBackoffPolicy =
    options.authPolicy ?? {
      maxAttempts: 5,
      baseDelayMs: 15_000,
      maxDelayMs: 5 * 60_000,
      jitterRatio: 0.2,
    };

  const byId = new Map<string, SchedulerRecord>();
  const pendingTimers = new Set<NodeJS.Timeout>();

  function clearTimer(record: SchedulerRecord) {
    if (record.timer) {
      clearTimeout(record.timer);
      pendingTimers.delete(record.timer);
      record.timer = null;
    }
  }

  function schedule(record: SchedulerRecord, delayMs: number, fn: () => void) {
    clearTimer(record);
    const timer = setTimeout(() => {
      pendingTimers.delete(timer);
      fn();
    }, delayMs);
    record.timer = timer;
    pendingTimers.add(timer);
  }

  function policyForErrorCode(code: string | undefined): InProcessBackoffPolicy {
    if (!code) {
      return pollPolicy;
    }

    if (code === "CAPTURE_AUTH_REQUIRED" || code === "CAPTURE_CHALLENGE") {
      return authPolicy;
    }

    return pollPolicy;
  }

  async function runCycle(record: SchedulerRecord, attempt: number, maxAttempts: number): Promise<void> {
    if (record.removed) {
      return;
    }

    if (record.running) {
      // Do not run concurrently; try again shortly.
      schedule(record, 1_000, () => {
        void runCycle(record, attempt, maxAttempts);
      });
      return;
    }

    const targetId = record.jobTemplate.data?.targetId;
    if (typeof targetId !== "number") {
      // Misconfigured scheduler; disable further runs.
      record.removed = true;
      clearTimer(record);
      return;
    }

    record.running = true;
    try {
      const result = await options.runJob({
        targetId,
        attempt,
        maxAttempts,
      });

      if (result.status === "retry") {
        const policy = policyForErrorCode(result.error?.code);
        const nextAttempt = attempt + 1;
        const delay = computeBackoff(nextAttempt - 1, policy);
        schedule(record, delay, () => {
          void runCycle(record, nextAttempt, policy.maxAttempts);
        });
        return;
      }

      // ok or terminal -> schedule next periodic cycle.
      schedule(record, record.everyMs, () => {
        void runCycle(record, 1, pollPolicy.maxAttempts);
      });
    } finally {
      record.running = false;
    }
  }

  return {
    async upsertJobScheduler(schedulerId, repeat, jobTemplate) {
      const existing = byId.get(schedulerId);
      const template: InProcessSchedulerJobTemplate = jobTemplate ?? {
        name: schedulerId,
        data: undefined,
      };

      if (existing) {
        existing.everyMs = repeat.every;
        existing.jobTemplate = template;
        existing.removed = false;
        schedule(existing, 0, () => {
          void runCycle(existing, 1, pollPolicy.maxAttempts);
        });
        return;
      }

      const record: SchedulerRecord = {
        schedulerId,
        everyMs: repeat.every,
        jobTemplate: template,
        timer: null,
        running: false,
        removed: false,
      };

      byId.set(schedulerId, record);
      schedule(record, 0, () => {
        void runCycle(record, 1, pollPolicy.maxAttempts);
      });
    },

    async removeJobScheduler(schedulerId) {
      const existing = byId.get(schedulerId);
      if (!existing) {
        return;
      }

      existing.removed = true;
      clearTimer(existing);
      byId.delete(schedulerId);
    },

    async close() {
      for (const record of byId.values()) {
        record.removed = true;
        clearTimer(record);
      }
      byId.clear();

      for (const timer of pendingTimers) {
        clearTimeout(timer);
      }
      pendingTimers.clear();
    },
  };
}
