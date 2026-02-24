import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import Fastify from "fastify";
import { describe, expect, it } from "vitest";

import { registerTargetRoutes } from "../../api/routes/targets.js";
import { TargetRepository, TargetRepositoryError } from "../targetRepository.js";

describe("schema invariants", () => {
  it("defines table constraints in migration", () => {
    const migrationPath = resolve(
      process.cwd(),
      "src/db/migrations/0001_monitor_targets.sql",
    );
    const sql = readFileSync(migrationPath, "utf8");

    expect(sql).toContain("CREATE TABLE monitor_targets");
    expect(sql).toContain(
      "CHECK (poll_interval_minutes BETWEEN 3 AND 5)",
    );
    expect(sql).toContain("UNIQUE (handle_normalized)");
  });

  it("rejects poll intervals outside 3-5 range", () => {
    const repository = new TargetRepository();

    expect(() =>
      repository.createTarget({
        handle: "ExampleOne",
        handleNormalized: "exampleone",
        pollIntervalMinutes: 2,
      }),
    ).toThrowError(TargetRepositoryError);

    expect(() =>
      repository.createTarget({
        handle: "ExampleTwo",
        handleNormalized: "exampletwo",
        pollIntervalMinutes: 6,
      }),
    ).toThrowError(TargetRepositoryError);
  });

  it("rejects duplicate normalized handles", () => {
    const repository = new TargetRepository();

    repository.createTarget({
      handle: "CaseTest",
      handleNormalized: "casetest",
      pollIntervalMinutes: 3,
    });

    expect(() =>
      repository.createTarget({
        handle: "casetest",
        handleNormalized: "casetest",
        pollIntervalMinutes: 5,
      }),
    ).toThrowError(TargetRepositoryError);
  });

  it("persists evidence mode with screenshot default", () => {
    const repository = new TargetRepository();

    const defaultMode = repository.createTarget({
      handle: "DefaultMode",
      handleNormalized: "defaultmode",
      pollIntervalMinutes: 3,
    });

    const archiveMode = repository.createTarget({
      handle: "ArchiveMode",
      handleNormalized: "archivemode",
      pollIntervalMinutes: 3,
      evidenceMode: "full-page-archive",
    });

    expect(defaultMode.evidenceMode).toBe("screenshot");
    expect(archiveMode.evidenceMode).toBe("full-page-archive");
  });
});

describe("create and list targets", () => {
  it("creates a target and returns it in list response", async () => {
    const repository = new TargetRepository();
    const app = Fastify();

    await registerTargetRoutes(app, { targetRepository: repository });

    const createResponse = await app.inject({
      method: "POST",
      url: "/targets",
      payload: {
        handle: "Monitor_One",
        pollIntervalMinutes: 4,
      },
    });

    expect(createResponse.statusCode).toBe(201);

    const listResponse = await app.inject({
      method: "GET",
      url: "/targets",
    });

    expect(listResponse.statusCode).toBe(200);

    const listBody = listResponse.json();
    expect(listBody.targets).toHaveLength(1);
    expect(listBody.targets[0]).toMatchObject({
      handle: "Monitor_One",
      handleNormalized: "monitor_one",
      evidenceMode: "screenshot",
      pollIntervalMinutes: 4,
      isEnabled: true,
    });

    await app.close();
  });

  it("rejects poll intervals outside 3-5 at API boundary", async () => {
    const repository = new TargetRepository();
    const app = Fastify();

    await registerTargetRoutes(app, { targetRepository: repository });

    const createResponse = await app.inject({
      method: "POST",
      url: "/targets",
      payload: {
        handle: "MonitorTwo",
        pollIntervalMinutes: 2,
      },
    });

    expect(createResponse.statusCode).toBe(400);

    const listResponse = await app.inject({
      method: "GET",
      url: "/targets",
    });

    expect(listResponse.statusCode).toBe(200);
    expect(listResponse.json().targets).toHaveLength(0);

    await app.close();
  });

  it("rejects duplicate handles using lowercase normalization", async () => {
    const repository = new TargetRepository();
    const app = Fastify();

    await registerTargetRoutes(app, { targetRepository: repository });

    const firstCreate = await app.inject({
      method: "POST",
      url: "/targets",
      payload: {
        handle: "CaseTarget",
        pollIntervalMinutes: 3,
      },
    });

    expect(firstCreate.statusCode).toBe(201);

    const secondCreate = await app.inject({
      method: "POST",
      url: "/targets",
      payload: {
        handle: "casetarget",
        pollIntervalMinutes: 5,
      },
    });

    expect(secondCreate.statusCode).toBe(409);
    expect(secondCreate.json()).toMatchObject({
      code: "TARGET_EXISTS",
    });

    const listResponse = await app.inject({
      method: "GET",
      url: "/targets",
    });

    expect(listResponse.statusCode).toBe(200);
    expect(listResponse.json().targets).toHaveLength(1);

    await app.close();
  });

  it("accepts and returns full-page archive evidence mode", async () => {
    const repository = new TargetRepository();
    const app = Fastify();

    await registerTargetRoutes(app, { targetRepository: repository });

    const createResponse = await app.inject({
      method: "POST",
      url: "/targets",
      payload: {
        handle: "ArchiveTarget",
        pollIntervalMinutes: 4,
        evidenceMode: "full-page-archive",
      },
    });

    expect(createResponse.statusCode).toBe(201);
    expect(createResponse.json().target.evidenceMode).toBe("full-page-archive");

    const listResponse = await app.inject({
      method: "GET",
      url: "/targets",
    });

    expect(listResponse.statusCode).toBe(200);
    expect(listResponse.json().targets[0].evidenceMode).toBe("full-page-archive");

    await app.close();
  });
});
