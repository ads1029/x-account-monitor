import { describe, expect, it } from "vitest";

import {
  getTargetStatusSchema,
  listTargetFailedChecksSchema,
} from "../../api/schemas/targets.js";

describe("schema-valid visibility responses", () => {
  it("keeps strict response schemas for status and failed checks", () => {
    expect(getTargetStatusSchema.response[200]).toMatchObject({
      additionalProperties: false,
      required: ["targetId", "lastCheckTime", "lastChangeTime", "lastError"],
    });

    expect(listTargetFailedChecksSchema.response[200]).toMatchObject({
      additionalProperties: false,
      required: ["failedChecks"],
    });
  });
});
