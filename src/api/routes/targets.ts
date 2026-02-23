import type { FastifyInstance } from "fastify";

import { createTargetSchema, listTargetsSchema } from "../schemas/targets.js";
import { normalizeHandle, validateHandle } from "../../targets/handle.js";
import {
  TargetRepository,
  TargetRepositoryError,
} from "../../targets/targetRepository.js";
import {
  TargetNotFoundError,
  TargetService,
} from "../../targets/targetService.js";

type RegisterTargetRoutesOptions = {
  targetRepository: TargetRepository;
  targetService?: TargetService;
};

type CreateTargetBody = {
  handle: string;
  pollIntervalMinutes: number;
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
  const targetService =
    options.targetService ??
    new TargetService({ targetRepository: options.targetRepository });

  fastify.post<{ Body: CreateTargetBody }>(
    "/targets",
    { schema: createTargetSchema },
    async (request, reply) => {
      const { handle, pollIntervalMinutes } = request.body;

      if (!validateHandle(handle)) {
        return reply.status(400).send({
          code: "INVALID_HANDLE",
          message: "Handle must match ^[A-Za-z0-9_]{1,15}$",
        });
      }

      const handleNormalized = normalizeHandle(handle);

      try {
        const target = options.targetRepository.createTarget({
          handle: handle.trim(),
          handleNormalized,
          pollIntervalMinutes,
        });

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
    const targetId = Number.parseInt(request.params.id, 10);

    if (!Number.isInteger(targetId) || targetId <= 0) {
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
}
