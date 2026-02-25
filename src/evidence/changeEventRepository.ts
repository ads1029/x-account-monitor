import { cloneChangeEvent, type ChangeEvent } from "./changeEvent.js";

export type ChangeEventTimelineFilter = {
  targetId?: number;
};

export type ChangeEventRepository = {
  record(event: ChangeEvent): ChangeEvent;
  listTimeline(filter?: ChangeEventTimelineFilter): ChangeEvent[];
  getById(id: string): ChangeEvent | null;
  getLatestByTargetId(targetId: number): ChangeEvent | null;
};

function compareEvents(left: ChangeEvent, right: ChangeEvent): number {
  const byDetectedAt = Date.parse(left.detectedAt) - Date.parse(right.detectedAt);
  if (byDetectedAt !== 0) {
    return byDetectedAt;
  }

  return left.id.localeCompare(right.id, "en", {
    numeric: true,
    sensitivity: "base",
  });
}

function toBucketIsoMinute(detectedAt: string): string {
  const detectedAtDate = new Date(detectedAt);
  detectedAtDate.setUTCSeconds(0, 0);
  return detectedAtDate.toISOString();
}

function toCandidateKey(event: ChangeEvent): string {
  return `${event.targetId}:${event.afterFingerprint}:${toBucketIsoMinute(event.detectedAt)}`;
}

export class InMemoryChangeEventRepository implements ChangeEventRepository {
  private readonly events: ChangeEvent[] = [];
  private readonly byId = new Map<string, ChangeEvent>();
  private readonly idByCandidateKey = new Map<string, string>();
  private readonly latestByTargetId = new Map<number, ChangeEvent>();

  record(event: ChangeEvent): ChangeEvent {
    const existingById = this.byId.get(event.id);
    if (existingById) {
      return cloneChangeEvent(existingById);
    }

    const candidateKey = toCandidateKey(event);
    const existingId = this.idByCandidateKey.get(candidateKey);
    if (existingId) {
      const existing = this.byId.get(existingId);
      if (existing) {
        return cloneChangeEvent(existing);
      }

      this.idByCandidateKey.delete(candidateKey);
    }

    const persisted = cloneChangeEvent(event);
    this.byId.set(event.id, persisted);
    this.idByCandidateKey.set(candidateKey, event.id);
    this.events.push(persisted);

    const latest = this.latestByTargetId.get(event.targetId);
    if (!latest || compareEvents(latest, persisted) <= 0) {
      this.latestByTargetId.set(event.targetId, persisted);
    }

    return cloneChangeEvent(persisted);
  }

  listTimeline(filter?: ChangeEventTimelineFilter): ChangeEvent[] {
    return this.events
      .filter((event) => {
        if (typeof filter?.targetId === "number") {
          return event.targetId === filter.targetId;
        }

        return true;
      })
      .sort((left, right) => {
        const byDetectedAt = Date.parse(right.detectedAt) - Date.parse(left.detectedAt);
        if (byDetectedAt !== 0) {
          return byDetectedAt;
        }

        return right.id.localeCompare(left.id, "en", {
          numeric: true,
          sensitivity: "base",
        });
      })
      .map((event) => cloneChangeEvent(event));
  }

  getById(id: string): ChangeEvent | null {
    const event = this.byId.get(id);
    return event ? cloneChangeEvent(event) : null;
  }

  getLatestByTargetId(targetId: number): ChangeEvent | null {
    const event = this.latestByTargetId.get(targetId);
    return event ? cloneChangeEvent(event) : null;
  }
}
