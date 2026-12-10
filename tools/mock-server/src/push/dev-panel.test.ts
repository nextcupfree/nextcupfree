import { describe, expect, it } from "vitest";
import { tapUrl } from "./dev-panel.ts";

describe("tapUrl", () => {
  it("opens the payload URL on the guest app with the confirmation token", () => {
    expect(tapUrl("http://localhost:5173", { url: "/redemptions/rdm_1", confirmToken: "t0k" })).toBe("http://localhost:5173/redemptions/rdm_1?confirmToken=t0k");
    expect(tapUrl("http://localhost:5173", {})).toBe("http://localhost:5173/");
  });

  it("opens the card of the business for a Reminder, like the service worker", () => {
    expect(tapUrl("http://localhost:5173", { kind: "reminder.winBack", businessId: "biz_1" })).toBe("http://localhost:5173/cards/biz_1");
  });

  it("opens the card of the business for a broadcast without a link, like the service worker", () => {
    expect(tapUrl("http://localhost:5173", { kind: "broadcast", businessId: "biz_1" })).toBe("http://localhost:5173/cards/biz_1");
    expect(tapUrl("http://localhost:5173", { kind: "broadcast", businessId: "biz_1", url: "/privacy" })).toBe("http://localhost:5173/privacy");
    expect(tapUrl("http://localhost:5173", { kind: "broadcast", businessId: "biz_1", surveyId: "srv_1", url: "/privacy" })).toBe("http://localhost:5173/cards/biz_1?survey=srv_1");
  });
});
