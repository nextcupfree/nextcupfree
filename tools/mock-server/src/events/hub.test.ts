import { describe, expect, it } from "vitest";
import { Hub, type HubEvent } from "./hub.ts";

describe("Hub", () => {
  it("delivers live events to subscribers of the channel only", () => {
    const hub = new Hub();
    const a: HubEvent[] = [];
    const b: HubEvent[] = [];
    hub.subscribe("register:a", undefined, { send: (e) => a.push(e), close: () => {} });
    hub.subscribe("register:b", undefined, { send: (e) => b.push(e), close: () => {} });
    hub.publish("register:a", "scan.created", { n: 1 });
    expect(a.map((e) => e.type)).toEqual(["scan.created"]);
    expect(b).toEqual([]);
  });

  it("replays events after Last-Event-ID without the seen one", () => {
    const hub = new Hub();
    hub.publish("guest:g", "accrual.created", { n: 1 });
    hub.publish("guest:g", "accrual.created", { n: 2 });
    hub.publish("guest:g", "accrual.created", { n: 3 });
    const got: HubEvent[] = [];
    hub.subscribe("guest:g", "1", { send: (e) => got.push(e), close: () => {} });
    expect(got.map((e) => e.data)).toEqual([{ n: 2 }, { n: 3 }]);
    expect(Number(got[1]?.id)).toBeGreaterThan(Number(got[0]?.id));
  });

  it("closes open streams on reset", () => {
    const hub = new Hub();
    let closed = 0;
    hub.subscribe("register:a", undefined, { send: () => {}, close: () => closed++ });
    hub.reset();
    expect(closed).toBe(1);
  });
});
