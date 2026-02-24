import type { FastifyInstance } from "fastify";

import {
  getEventDetailSchema,
  listEventsTimelineSchema,
} from "../schemas/events.js";
import {
  type ChangeEventRepository,
  InMemoryChangeEventRepository,
} from "../../evidence/changeEventRepository.js";

type RegisterEventRoutesOptions = {
  changeEventRepository?: ChangeEventRepository;
};

type EventQuerystring = {
  targetId?: number;
};

type EventParams = {
  id: string;
};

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
        events: changeEventRepository.listTimeline({
          targetId:
            typeof request.query.targetId === "number"
              ? request.query.targetId
              : undefined,
        }),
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

      return reply.status(200).send({ event });
    },
  );
}
