import type { FastifyInstance } from "fastify";

import {
  createTargetSchema,
  getTargetStatusSchema,
  listTargetFailedChecksSchema,
  listTargetsSchema,
} from "../schemas/targets.js";
import { normalizeHandle, validateHandle } from "../../targets/handle.js";
import {
  type EvidenceMode,
  TargetRepository,
  TargetRepositoryError,
} from "../../targets/targetRepository.js";
import {
  TargetNotFoundError,
  TargetService,
} from "../../targets/targetService.js";
import {
  PollStatusService,
  PollStatusTargetNotFoundError,
} from "../../polling/pollStatusService.js";
import { PollRunRepository } from "../../polling/pollRunRepository.js";

type RegisterTargetRoutesOptions = {
  targetRepository: TargetRepository;
  targetService?: TargetService;
  pollRunRepository?: PollRunRepository;
  pollStatusService?: PollStatusService;
};

type CreateTargetBody = {
  handle: string;
  pollIntervalMinutes: number;
  evidenceMode?: EvidenceMode;
};

type SetTargetEnabledParams = {
  id: string;
};

type SetTargetEnabledBody = {
  enabled: boolean;
};

export async function registerTargetRoutes(
  fastify: FastifyInstance,
  options: RegisterTargetRoutesOptions,
): Promise<void> {
  const pollRunRepository = options.pollRunRepository ?? new PollRunRepository();
  const pollStatusService =
    options.pollStatusService ??
    new PollStatusService({
      targetRepository: options.targetRepository,
      pollRunRepository,
    });

  const targetServiceProvided = Boolean(options.targetService);
  const targetService =
    options.targetService ??
    new TargetService({ targetRepository: options.targetRepository });

  fastify.post<{ Body: CreateTargetBody }>(
    "/targets",
    { schema: createTargetSchema },
    async (request, reply) => {
      const { handle, pollIntervalMinutes, evidenceMode } = request.body;

      if (!validateHandle(handle)) {
        return reply.status(400).send({
          code: "INVALID_HANDLE",
          message: "Handle must match ^[A-Za-z0-9_]{1,15}$",
        });
      }

      const handleNormalized = normalizeHandle(handle);

      try {
        const created = options.targetRepository.createTarget({
          handle: handle.trim(),
          handleNormalized,
          pollIntervalMinutes,
          evidenceMode,
        });

        // Best-effort scheduler sync: only when a runtime-injected TargetService exists.
        // This keeps unit tests hermetic (no Redis dependency) while allowing the
        // runnable runtime to opt-in to scheduling on create.
        let target = created;
        if (targetServiceProvided) {
          try {
            target = await targetService.setTargetEnabled(created.id, true);
          } catch {
            // ignore
          }
        }

        return reply.status(201).send({ target });
      } catch (error) {
        if (
          error instanceof TargetRepositoryError &&
          error.code === "DUPLICATE_HANDLE"
        ) {
          return reply.status(409).send({
            code: "TARGET_EXISTS",
            message: "A target with this handle already exists",
          });
        }

        if (
          error instanceof TargetRepositoryError &&
          error.code === "INVALID_POLL_INTERVAL"
        ) {
          return reply.status(400).send({
            code: "INVALID_POLL_INTERVAL",
            message: "pollIntervalMinutes must be between 3 and 5",
          });
        }

        throw error;
      }
    },
  );

  fastify.get(
    "/targets",
    { schema: listTargetsSchema },
    async (_request, reply) => {
      return reply.status(200).send({
        targets: options.targetRepository.listTargets(),
      });
    },
  );

  fastify.patch<{
    Params: SetTargetEnabledParams;
    Body: SetTargetEnabledBody;
  }>("/targets/:id/enabled", async (request, reply) => {
    const targetId = parseTargetId(request.params.id);

    if (!targetId) {
      return reply.status(400).send({
        code: "INVALID_TARGET_ID",
        message: "Target id must be a positive integer",
      });
    }

    if (typeof request.body?.enabled !== "boolean") {
      return reply.status(400).send({
        code: "INVALID_ENABLED",
        message: "enabled must be a boolean",
      });
    }

    try {
      const target = await targetService.setTargetEnabled(
        targetId,
        request.body.enabled,
      );

      return reply.status(200).send({ target });
    } catch (error) {
      if (error instanceof TargetNotFoundError) {
        return reply.status(404).send({
          code: "TARGET_NOT_FOUND",
          message: error.message,
        });
      }

      throw error;
    }
  });

  fastify.get<{ Params: SetTargetEnabledParams }>(
    "/targets/:id/status",
    { schema: getTargetStatusSchema },
    async (request, reply) => {
      const targetId = parseTargetId(request.params.id);
      if (!targetId) {
        return reply.status(400).send({
          code: "INVALID_TARGET_ID",
          message: "Target id must be a positive integer",
        });
      }

      try {
        return reply.status(200).send(pollStatusService.getTargetStatus(targetId));
      } catch (error) {
        if (error instanceof PollStatusTargetNotFoundError) {
          return reply.status(404).send({
            code: "TARGET_NOT_FOUND",
            message: error.message,
          });
        }

        throw error;
      }
    },
  );

  fastify.get<{ Params: SetTargetEnabledParams }>(
    "/targets/:id/failed-checks",
    { schema: listTargetFailedChecksSchema },
    async (request, reply) => {
      const targetId = parseTargetId(request.params.id);
      if (!targetId) {
        return reply.status(400).send({
          code: "INVALID_TARGET_ID",
          message: "Target id must be a positive integer",
        });
      }

      const target = options.targetRepository.getTargetById(targetId);
      if (!target) {
        return reply.status(404).send({
          code: "TARGET_NOT_FOUND",
          message: `Target ${targetId} was not found`,
        });
      }

      const failedChecks = pollRunRepository
        .listFailedRunsForTarget(targetId)
        .map((run) => ({
          runId: run.id,
          attemptsMade: run.attemptsMade,
          error: run.error ?? {
            code: "UNKNOWN_ERROR",
            message: "Unknown poll failure",
            at: run.finishedAt,
          },
          startedAt: run.startedAt,
          finishedAt: run.finishedAt,
        }));

      return reply.status(200).send({ failedChecks });
    },
  );
}

function parseTargetId(rawTargetId: string): number | null {
  const targetId = Number.parseInt(rawTargetId, 10);

  if (!Number.isInteger(targetId) || targetId <= 0) {
    return null;
  }

  return targetId;
}
