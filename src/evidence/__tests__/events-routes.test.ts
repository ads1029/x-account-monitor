import { describe, expect, it } from "vitest";

import {
  getEventDetailSchema,
  listEventsTimelineSchema,
} from "../../api/schemas/events.js";

describe("schema-valid event responses", () => {
  it("keeps strict event response schemas", () => {
    expect(listEventsTimelineSchema.response[200]).toMatchObject({
      additionalProperties: false,
      required: ["events"],
    });

    expect(listEventsTimelineSchema.response[200].properties.events.items).toMatchObject({
      additionalProperties: false,
      required: [
        "id",
        "targetId",
        "handleNormalized",
        "sourceUrl",
        "detectedAt",
        "beforeFingerprint",
        "afterFingerprint",
        "diff",
        "evidence",
      ],
    });

    expect(getEventDetailSchema.response[200]).toMatchObject({
      additionalProperties: false,
      required: ["event"],
    });
  });
});
