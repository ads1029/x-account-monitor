import type { FastifyInstance } from "fastify";
import path from "node:path";

import {
  getEventDetailSchema,
  listEventsTimelineSchema,
} from "../schemas/events.js";
import {
  type ChangeEventRepository,
  InMemoryChangeEventRepository,
} from "../../evidence/changeEventRepository.js";
import type { ChangeEvent } from "../../evidence/changeEvent.js";

type RegisterEventRoutesOptions = {
  changeEventRepository?: ChangeEventRepository;
};

type EventQuerystring = {
  targetId?: number;
};

type EventParams = {
  id: string;
};

function toSafeRelativePath(value: string | null): string | null {
  if (!value) {
    return null;
  }

  const normalized = value.replaceAll("\\", "/");
  const isAbsolute = path.isAbsolute(normalized) || path.win32.isAbsolute(value);
  const relative = isAbsolute ? path.relative(process.cwd(), value) : normalized;
  const normalizedRelative = relative.replaceAll("\\", "/").replace(/^\.\//, "");

  if (!normalizedRelative || normalizedRelative === ".") {
    return null;
  }

  if (normalizedRelative.startsWith("../") || normalizedRelative === "..") {
    return null;
  }

  return normalizedRelative;
}

function toSafeEvent(event: ChangeEvent): ChangeEvent {
  return {
    ...event,
    previousEventPath: toSafeRelativePath(event.previousEventPath),
    evidence: {
      ...event.evidence,
      eventFolderPath: toSafeRelativePath(event.evidence.eventFolderPath),
      eventMetadataPath: toSafeRelativePath(event.evidence.eventMetadataPath),
      artifacts: event.evidence.artifacts.map((artifact) => ({
        ...artifact,
        relativePath: toSafeRelativePath(artifact.relativePath),
      })),
    },
  };
}

export async function registerEventRoutes(
  fastify: FastifyInstance,
  options: RegisterEventRoutesOptions = {},
): Promise<void> {
  const changeEventRepository =
    options.changeEventRepository ?? new InMemoryChangeEventRepository();

  fastify.get<{ Querystring: EventQuerystring }>(
    "/events",
    { schema: listEventsTimelineSchema },
    async (request, reply) => {
      return reply.status(200).send({
        events: changeEventRepository
          .listTimeline({
            targetId:
              typeof request.query.targetId === "number"
                ? request.query.targetId
                : undefined,
          })
          .map((event) => toSafeEvent(event)),
      });
    },
  );

  fastify.get<{ Params: EventParams }>(
    "/events/:id",
    { schema: getEventDetailSchema },
    async (request, reply) => {
      const event = changeEventRepository.getById(request.params.id);
      if (!event) {
        return reply.status(404).send({
          code: "EVENT_NOT_FOUND",
          message: `Event ${request.params.id} was not found`,
        });
      }

      return reply.status(200).send({ event: toSafeEvent(event) });
    },
  );
}
