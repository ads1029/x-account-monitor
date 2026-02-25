import { describe, expect, it } from "vitest";
import Fastify from "fastify";
import path from "node:path";

import {
  getEventDetailSchema,
  listEventsTimelineSchema,
} from "../../api/schemas/events.js";
import { registerEventRoutes } from "../../api/routes/events.js";
import {
  InMemoryChangeEventRepository,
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
        "changeTags",
        "previousEventId",
        "previousEventPath",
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

  it("filters timeline by targetId query", async () => {
    const changeEventRepository = new InMemoryChangeEventRepository();
    const app = Fastify();
    await registerEventRoutes(app, { changeEventRepository });

    changeEventRepository.record(
      createEvent({ id: "evt-7", targetId: 7, detectedAt: "2026-02-24T00:03:00.000Z" }),
    );
    changeEventRepository.record(
      createEvent({ id: "evt-11", targetId: 11, detectedAt: "2026-02-24T00:04:00.000Z" }),
    );

    const timelineResponse = await app.inject({
      method: "GET",
      url: "/events?targetId=7",
    });

    expect(timelineResponse.statusCode).toBe(200);
    expect(timelineResponse.json()).toEqual({
      events: [
        expect.objectContaining({
          id: "evt-7",
          targetId: 7,
        }),
      ],
    });

    await app.close();
  });

  it("keeps stable tie-break ordering on equal detectedAt", async () => {
    const changeEventRepository = new InMemoryChangeEventRepository();
    const app = Fastify();
    await registerEventRoutes(app, { changeEventRepository });

    changeEventRepository.record(
      createEvent({
        id: "evt-2",
        targetId: 5,
        detectedAt: "2026-02-24T00:00:00.000Z",
        afterFingerprint: "fp-after-2",
      }),
    );
    changeEventRepository.record(
      createEvent({
        id: "evt-10",
        targetId: 5,
        detectedAt: "2026-02-24T00:00:00.000Z",
        afterFingerprint: "fp-after-10",
      }),
    );

    const timelineResponse = await app.inject({ method: "GET", url: "/events" });
    expect(timelineResponse.statusCode).toBe(200);
    expect(timelineResponse.json()).toMatchObject({
      events: [{ id: "evt-10" }, { id: "evt-2" }],
    });

    await app.close();
  });

  it("returns 404 for unknown event ids", async () => {
    const changeEventRepository = new InMemoryChangeEventRepository();
    const app = Fastify();
    await registerEventRoutes(app, { changeEventRepository });

    const detailResponse = await app.inject({
      method: "GET",
      url: "/events/evt-missing",
    });

    expect(detailResponse.statusCode).toBe(404);
    expect(detailResponse.json()).toEqual({
      code: "EVENT_NOT_FOUND",
      message: "Event evt-missing was not found",
    });

    await app.close();
  });

  it("returns exact event detail metadata and diff fields", async () => {
    const changeEventRepository = new InMemoryChangeEventRepository();
    const app = Fastify();
    await registerEventRoutes(app, { changeEventRepository });

    const event = createEvent({
      id: "evt-detail",
      targetId: 42,
      handleNormalized: "trace-target",
      sourceUrl: "https://x.com/trace-target",
      detectedAt: "2026-02-24T01:02:03.456Z",
      beforeFingerprint: null,
      afterFingerprint: "fp-after-detail",
      diff: {
        beforeFingerprint: null,
        afterFingerprint: "fp-after-detail",
        reasons: ["timeline.video.updated", "timeline.text.updated"],
        added: ["tweet:100"],
        removed: ["tweet:99"],
        updated: ["video:200"],
      },
      evidence: {
        mode: "full-page-archive",
        collectorVersion: "collector@2.0.0",
        artifacts: [
          {
            mode: "full-page-archive",
            key: "events/evt-detail/page.html",
            relativePath: "evidence/target-42/2026-02-24/evt-detail/page.html",
            hash: "sha256-page",
            mimeType: "text/html",
          },
          {
            mode: "full-page-archive",
            key: "events/evt-detail/page.png",
            relativePath: "evidence/target-42/2026-02-24/evt-detail/page.png",
            hash: "sha256-image",
            mimeType: "image/png",
          },
        ],
        eventFolderPath: "evidence/target-42/2026-02-24/evt-detail",
        eventMetadataPath: "evidence/target-42/2026-02-24/evt-detail/event.json",
        captureFailures: [],
      },
      changeTags: ["visual", "content"],
      previousEventId: "evt-prev",
      previousEventPath: "evidence/target-42/2026-02-23/evt-prev",
    });

    changeEventRepository.record(event);

    const detailResponse = await app.inject({
      method: "GET",
      url: "/events/evt-detail",
    });

    expect(detailResponse.statusCode).toBe(200);
    expect(detailResponse.json()).toEqual({ event });

    await app.close();
  });

  it("exposes only safe relative local evidence paths", async () => {
    const changeEventRepository = new InMemoryChangeEventRepository();
    const app = Fastify();
    await registerEventRoutes(app, { changeEventRepository });

    const event = createEvent({
      id: "evt-relative-safe",
      targetId: 7,
      previousEventPath: path.join(
        process.cwd(),
        "evidence/target-7/2026-02-24/evt-prev",
      ),
      evidence: {
        mode: "full-page-archive",
        collectorVersion: "collector@2.0.0",
        eventFolderPath: path.join(
          process.cwd(),
          "evidence/target-7/2026-02-24/evt-relative-safe",
        ),
        eventMetadataPath: path.join(
          process.cwd(),
          "evidence/target-7/2026-02-24/evt-relative-safe/event.json",
        ),
        artifacts: [
          {
            mode: "full-page-archive",
            key: "events/evt-relative-safe/page.html",
            relativePath: path.join(
              process.cwd(),
              "evidence/target-7/2026-02-24/evt-relative-safe/page.html",
            ),
            hash: "sha256-page",
            mimeType: "text/html",
          },
          {
            mode: "full-page-archive",
            key: "events/evt-relative-safe/page.png",
            relativePath: "/private/tmp/host-only/page.png",
            hash: "sha256-image",
            mimeType: "image/png",
          },
        ],
        captureFailures: [],
      },
    });

    changeEventRepository.record(event);

    const timelineResponse = await app.inject({ method: "GET", url: "/events" });
    expect(timelineResponse.statusCode).toBe(200);
    const timelineEvent = timelineResponse.json().events[0];

    expect(timelineEvent.previousEventPath).toBe("evidence/target-7/2026-02-24/evt-prev");
    expect(timelineEvent.evidence.eventFolderPath).toBe(
      "evidence/target-7/2026-02-24/evt-relative-safe",
    );
    expect(timelineEvent.evidence.eventMetadataPath).toBe(
      "evidence/target-7/2026-02-24/evt-relative-safe/event.json",
    );
    expect(timelineEvent.evidence.artifacts[0].relativePath).toBe(
      "evidence/target-7/2026-02-24/evt-relative-safe/page.html",
    );
    expect(timelineEvent.evidence.artifacts[1].relativePath).toBeNull();

    const detailResponse = await app.inject({
      method: "GET",
      url: "/events/evt-relative-safe",
    });
    expect(detailResponse.statusCode).toBe(200);
    expect(detailResponse.json().event.evidence.artifacts[1].relativePath).toBeNull();

    await app.close();
  });

  it("preserves previous-event pointer and capture failures in timeline and detail", async () => {
    const changeEventRepository = new InMemoryChangeEventRepository();
    const app = Fastify();
    await registerEventRoutes(app, { changeEventRepository });

    const event = createEvent({
      id: "evt-partial-capture",
      targetId: 18,
      previousEventId: "evt-partial-capture-prev",
      previousEventPath: "evidence/target-18/2026-02-24/evt-partial-capture-prev",
      changeTags: ["visual", "content"],
      evidence: {
        mode: "full-page-archive",
        collectorVersion: "capture@1.2.0",
        eventFolderPath: "evidence/target-18/2026-02-24/evt-partial-capture",
        eventMetadataPath: "evidence/target-18/2026-02-24/evt-partial-capture/event.json",
        artifacts: [
          {
            mode: "full-page-archive",
            key: "targets/18/events/evt-partial-capture/screenshot.png",
            relativePath: "evidence/target-18/2026-02-24/evt-partial-capture/screenshot.png",
            hash: "sha256:artifact-1",
            mimeType: "image/png",
          },
        ],
        captureFailures: [
          {
            artifactType: "page",
            code: "WRITE_FAILED",
            message: "Disk full while writing HTML snapshot",
          },
        ],
      },
    });

    changeEventRepository.record(event);

    const timelineResponse = await app.inject({ method: "GET", url: "/events" });
    expect(timelineResponse.statusCode).toBe(200);
    expect(timelineResponse.json()).toEqual({ events: [event] });

    const detailResponse = await app.inject({
      method: "GET",
      url: "/events/evt-partial-capture",
    });
    expect(detailResponse.statusCode).toBe(200);
    expect(detailResponse.json()).toEqual({ event });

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
    changeTags: overrides.changeTags ?? ["visual"],
    previousEventId: overrides.previousEventId ?? null,
    previousEventPath: overrides.previousEventPath ?? null,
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
      eventFolderPath: overrides.evidence?.eventFolderPath ?? "evidence/target-1/2026-02-24/evt-default",
      eventMetadataPath:
        overrides.evidence?.eventMetadataPath ??
        "evidence/target-1/2026-02-24/evt-default/event.json",
      artifacts: overrides.evidence?.artifacts ?? [
        {
          mode: "screenshot",
          key: "events/evt-default.png",
          relativePath: "evidence/target-1/2026-02-24/evt-default/screenshot.png",
          hash: "sha256-default",
          mimeType: "image/png",
        },
      ],
      captureFailures: overrides.evidence?.captureFailures ?? [],
    },
  };
}
