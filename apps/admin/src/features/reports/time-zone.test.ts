import { describe, expect, it } from "vitest";
import { location } from "../../test-utils.tsx";
import { reportTimeZone } from "./time-zone.ts";

describe("reportTimeZone", () => {
  it("takes the time zone of the first Location that has one", () => {
    expect(reportTimeZone([location(), location({ id: "loc_2", timezone: "Asia/Yekaterinburg" }), location({ id: "loc_3", timezone: "Europe/Moscow" })])).toBe(
      "Asia/Yekaterinburg",
    );
  });

  it("falls back to the browser time zone", () => {
    expect(reportTimeZone([location()])).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
    expect(reportTimeZone([])).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });
});
