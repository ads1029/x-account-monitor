import type { FastifyInstance } from "fastify";

import { createTargetSchema, listTargetsSchema } from "../schemas/targets.js";
import { normalizeHandle, validateHandle } from "../../targets/handle.js";
import {
  TargetRepository,
  TargetRepositoryError,
} from "../../targets/targetRepository.js";

type RegisterTargetRoutesOptions = {
  targetRepository: TargetRepository;
};

type CreateTargetBody = {
  handle: string;
  pollIntervalMinutes: number;
};

export async function registerTargetRoutes(
  fastify: FastifyInstance,
  options: RegisterTargetRoutesOptions,
): Promise<void> {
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
}
