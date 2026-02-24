import { describe, expect, it } from "vitest";
import Fastify from "fastify";

import {
  getEventDetailSchema,
  listEventsTimelineSchema,
} from "../../api/schemas/events.js";
import { registerEventRoutes } from "../../api/routes/events.js";
import {
  InMemoryChangeEventRepository,
  type ChangeEventRepository,
} from "../changeEventRepository.js";
import type { ChangeEvent } from "../changeEvent.js";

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

describe("event routes", () => {
  it("returns chronological timeline and event detail", async () => {
    const changeEventRepository = new InMemoryChangeEventRepository();
    const app = Fastify();
    await registerEventRoutes(app, { changeEventRepository });

    const olderEvent = createEvent({
      id: "evt-older",
      targetId: 7,
      detectedAt: "2026-02-24T00:00:00.000Z",
    });
    const newerEvent = createEvent({
      id: "evt-newer",
      targetId: 7,
      detectedAt: "2026-02-24T00:05:00.000Z",
      beforeFingerprint: "fp-before-2",
      afterFingerprint: "fp-after-2",
    });

    changeEventRepository.record(olderEvent);
    changeEventRepository.record(newerEvent);

    const timelineResponse = await app.inject({ method: "GET", url: "/events" });
    expect(timelineResponse.statusCode).toBe(200);
    expect(timelineResponse.json()).toMatchObject({
      events: [
        { id: "evt-newer", targetId: 7, detectedAt: "2026-02-24T00:05:00.000Z" },
        { id: "evt-older", targetId: 7, detectedAt: "2026-02-24T00:00:00.000Z" },
      ],
    });

    const detailResponse = await app.inject({
      method: "GET",
      url: "/events/evt-newer",
    });
    expect(detailResponse.statusCode).toBe(200);
    expect(detailResponse.json()).toEqual({ event: newerEvent });

    await app.close();
  });
});

function createEvent(overrides: Partial<ChangeEvent>): ChangeEvent {
  return {
    id: overrides.id ?? "evt-default",
    targetId: overrides.targetId ?? 1,
    handleNormalized: overrides.handleNormalized ?? "targethandle",
    sourceUrl: overrides.sourceUrl ?? "https://x.com/targethandle",
    detectedAt: overrides.detectedAt ?? "2026-02-24T00:00:00.000Z",
    beforeFingerprint: overrides.beforeFingerprint ?? "fp-before",
    afterFingerprint: overrides.afterFingerprint ?? "fp-after",
    diff: {
      beforeFingerprint: overrides.diff?.beforeFingerprint ?? "fp-before",
      afterFingerprint: overrides.diff?.afterFingerprint ?? "fp-after",
      reasons: overrides.diff?.reasons ?? ["text.updated"],
      added: overrides.diff?.added ?? ["tweet:1"],
      removed: overrides.diff?.removed ?? [],
      updated: overrides.diff?.updated ?? [],
    },
    evidence: {
      mode: overrides.evidence?.mode ?? "screenshot",
      collectorVersion: overrides.evidence?.collectorVersion ?? "collector@1.0.0",
      artifacts: overrides.evidence?.artifacts ?? [
        {
          mode: "screenshot",
          key: "events/evt-default.png",
          hash: "sha256-default",
          mimeType: "image/png",
        },
      ],
    },
  };
}
