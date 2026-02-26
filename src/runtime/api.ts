import { createDemoRuntime } from "./demoRuntime.js";

const runtime = createDemoRuntime({
  polling: false,
  logger: true,
});

async function main() {
  const address = await runtime.start({
    port: Number(process.env.PORT ?? 3000),
    host: process.env.HOST ?? "127.0.0.1",
  });

  runtime.app.log.info(
    {
      address,
      note: "workers are not running in this mode (use dev:all)",
    },
    "api started",
  );
}

const shutdown = async (signal: string) => {
  try {
    runtime.app.log.info({ signal }, "shutting down");
    await runtime.close();
  } finally {
    process.exit(0);
  }
};

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});

await main();
