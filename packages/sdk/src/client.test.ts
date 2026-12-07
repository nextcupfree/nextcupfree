import { describe, expect, it } from "vitest";
import { createClient } from "./index.ts";
import { fakeFetch, json, sse } from "./transport/test-helpers.ts";

describe("createClient", () => {
  it("maps resources to protocol paths", async () => {
    const f = fakeFetch([
      json(200, { protocol: "0.1.0-alpha.1", supports: "x" }),
      json(200, { items: [] }),
      sse(["id: 1\nevent: scan.created\ndata: {}\n\n"]),
    ]);
    const c = createClient({ baseUrl: "http://s/api/v1", fetch: f.fetch });
    expect((await c.meta()).protocol).toBe("0.1.0-alpha.1");
    await c.registers.scans("reg_1", { since: "t" });
    for await (const ev of c.registers.events("reg_1")) {
      expect(ev.type).toBe("scan.created");
      break;
    }
    expect(f.calls.map((x) => x.url)).toEqual([
      "http://s/api/v1/meta",
      "http://s/api/v1/registers/reg_1/scans?since=t",
      "http://s/api/v1/registers/reg_1/events",
    ]);
  });
});
