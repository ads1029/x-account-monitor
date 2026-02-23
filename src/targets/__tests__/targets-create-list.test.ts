import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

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
});
