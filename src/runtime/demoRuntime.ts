import Fastify, { type FastifyInstance } from "fastify";

import { registerAlertRoutes } from "../api/routes/alerts.js";
import { registerEventRoutes } from "../api/routes/events.js";
import { registerTargetRoutes } from "../api/routes/targets.js";
import { createInProcessAlertDispatcher } from "../alerts/inProcessAlertDispatcher.js";
import { AlertDeliveryRepository } from "../alerts/alertDeliveryRepository.js";
import { AlertSubscriptionRepository } from "../alerts/alertSubscriptionRepository.js";
import { InMemoryChangeEventRepository } from "../evidence/changeEventRepository.js";
import { createPollTargetExecutor } from "../polling/pollTarget.js";
import { PollRunRepository } from "../polling/pollRunRepository.js";
import { TargetRepository } from "../targets/targetRepository.js";
import { TargetService } from "../targets/targetService.js";
import { createPollJobRunner } from "../polling/pollJobRunner.js";
import { createInProcessScheduler } from "../scheduler/inProcessScheduler.js";

export type DemoRuntime = {
  app: FastifyInstance;
  deps: {
    targetRepository: TargetRepository;
    targetService: TargetService;
    pollRunRepository: PollRunRepository;
    changeEventRepository: InMemoryChangeEventRepository;
    alertSubscriptionRepository: AlertSubscriptionRepository;
    alertDeliveryRepository: AlertDeliveryRepository;
  };
  start: (options?: { port?: number; host?: string }) => Promise<string>;
  close: () => Promise<void>;
};

export function createDemoRuntime(options?: {
  logger?: boolean;
  polling?: boolean;
}): DemoRuntime {
  const pollingEnabled = options?.polling ?? true;

  const targetRepository = new TargetRepository();
  const pollRunRepository = new PollRunRepository();
  const changeEventRepository = new InMemoryChangeEventRepository();
  const alertSubscriptionRepository = new AlertSubscriptionRepository();
  const alertDeliveryRepository = new AlertDeliveryRepository();

  const alertDispatcher = createInProcessAlertDispatcher({
    alertSubscriptionRepository,
    alertDeliveryRepository,
  });

  const pollTarget = createPollTargetExecutor({
    targetRepository,
    changeEventRepository,
  });

  const runPollJob = createPollJobRunner({
    pollRunRepository,
    pollTarget,
    changeEventRepository,
    alertDispatcher,
  });

  const scheduler = pollingEnabled
    ? createInProcessScheduler({
        runJob: async (input) => {
          const result = await runPollJob(input);
          if (result.status === "ok") {
            return { status: "ok" };
          }
          if (result.status === "retry") {
            return { status: "retry", error: { code: result.error.code } };
          }
          return { status: "terminal" };
        },
      })
    : null;

  const schedulerClient = scheduler
    ? {
        upsertJobScheduler: scheduler.upsertJobScheduler,
        removeJobScheduler: scheduler.removeJobScheduler,
      }
    : {
        upsertJobScheduler: async () => undefined,
        removeJobScheduler: async () => undefined,
      };

  const targetService = new TargetService({
    targetRepository,
    schedulerClient,
  });

  const app = Fastify({
    logger: options?.logger ?? true,
  });

  let listening = false;

  async function startHttpServer(input?: { port?: number; host?: string }) {
    if (!listening) {
      await registerTargetRoutes(app, {
        targetRepository,
        targetService,
        pollRunRepository,
      });
      await registerEventRoutes(app, {
        changeEventRepository,
      });
      await registerAlertRoutes(app, {
        alertSubscriptionRepository,
        alertDeliveryRepository,
      });
      listening = true;
    }

    const address = await app.listen({
      port: input?.port ?? Number(process.env.PORT ?? 3000),
      host: input?.host ?? process.env.HOST ?? "127.0.0.1",
    });

    return address;
  }

  async function close(): Promise<void> {
    await scheduler?.close();
    await alertDispatcher.close();
    await app.close();
  }

  return {
    app,
    deps: {
      targetRepository,
      targetService,
      pollRunRepository,
      changeEventRepository,
      alertSubscriptionRepository,
      alertDeliveryRepository,
    },
    start: startHttpServer,
    close,
  };
}
