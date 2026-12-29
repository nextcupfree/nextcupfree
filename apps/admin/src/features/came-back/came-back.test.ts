import { describe, expect, it } from "vitest";
import { countCameBack, type Message, type Receipt, type Scan } from "./came-back.ts";

const minute = 60_000;
const day = 24 * 60 * minute;
const sent = Date.parse("2026-12-01T09:00:00Z");
const now = Date.parse("2026-12-29T12:00:00Z");

const broadcast = (at = sent, customerId = "cus_1", broadcastId = "brc_1"): Message => ({ customerId, kind: "broadcast", broadcastId, at });
const reminder = (kind: string, at = sent, customerId = "cus_1"): Message => ({ customerId, kind, broadcastId: null, at });
const scan = (at: number, customerId = "cus_1"): Scan => ({ customerId, at });
const receipt = (at: number, amount: number, customerId = "cus_1"): Receipt => ({ customerId, at, amount });
const count = (messages: Message[], scans: Scan[], receipts: Receipt[] = [], timeZone = "UTC") => countCameBack({ messages, scans, receipts }, { timeZone, now });

describe("countCameBack", () => {
  it("is empty without messages", () => {
    expect(count([], [scan(sent)])).toEqual({ rows: [], cameBack: 0, away: 0, receipts: 0 });
  });

  it("counts a visit up to exactly 7 days after the message", () => {
    expect(count([broadcast()], [scan(sent + 7 * day)]).rows[0]).toMatchObject({ sent: 1, came: 1 });
    expect(count([broadcast()], [scan(sent + 7 * day + 1)]).rows[0]).toMatchObject({ sent: 1, came: 0 });
  });

  it("calls a guest away after 14 days without a Scan", () => {
    const visit = scan(sent + day);
    expect(count([broadcast()], [scan(sent - 14 * day), visit])).toMatchObject({ cameBack: 1, away: 1, rows: [{ came: 1, away: 1, cameBack: 1 }] });
    expect(count([broadcast()], [scan(sent - 14 * day + 1), visit])).toMatchObject({ cameBack: 0, away: 0, rows: [{ came: 1, away: 0, cameBack: 0 }] });
  });

  it("calls a guest without an earlier Scan away", () => {
    expect(count([broadcast()], [scan(sent + day)])).toMatchObject({ away: 1, cameBack: 1 });
  });

  it("does not count a Scan before the message as a visit", () => {
    expect(count([broadcast()], [scan(sent - minute)]).rows[0]).toMatchObject({ came: 0, away: 0 });
  });

  it("gives a visit to the later of two messages", () => {
    const { rows, cameBack } = count([broadcast(sent), reminder("reminder.rewardWaiting", sent + 3 * day)], [scan(sent - 20 * day), scan(sent + 4 * day)]);
    expect(rows.find((r) => r.kind === "broadcast")).toMatchObject({ sent: 1, came: 0, away: 1, cameBack: 0 });
    expect(rows.find((r) => r.kind === "reminder.rewardWaiting")).toMatchObject({ sent: 1, came: 1, away: 1, cameBack: 1 });
    expect(cameBack).toBe(1);
  });

  it("gives each message its own visit when the guest came between them", () => {
    const { rows } = count([broadcast(sent), broadcast(sent + 3 * day, "cus_1", "brc_2")], [scan(sent + day), scan(sent + 4 * day)]);
    expect(rows.find((r) => r.broadcastId === "brc_1")).toMatchObject({ came: 1, cameBack: 1 });
    expect(rows.find((r) => r.broadcastId === "brc_2")).toMatchObject({ came: 1, away: 0, cameBack: 0 });
  });

  it("always treats a win-back Reminder as sent to an absent guest", () => {
    const scans = [scan(sent - 7 * day), scan(sent + day)];
    expect(count([reminder("reminder.winBack")], scans)).toMatchObject({ cameBack: 1, away: 1 });
    expect(count([reminder("reminder.almostThere")], scans)).toMatchObject({ cameBack: 0, away: 0 });
  });

  it("marks a row that still waits for visits", () => {
    expect(count([broadcast(now - 7 * day)], []).rows[0]?.counting).toBe(false);
    expect(count([broadcast(now - 7 * day), broadcast(now - 7 * day + 1, "cus_2")], []).rows[0]?.counting).toBe(true);
  });

  it("adds the receipts of guests who came back, only from the local day of the visit", () => {
    const visit = Date.parse("2026-12-02T20:30:00Z"); // 23:30 in Moscow
    const receipts = [receipt(visit + 5 * minute, 50_000), receipt(visit + 10 * minute, 10_000), receipt(visit + 40 * minute, 7_000), receipt(visit, 900, "cus_2")];
    expect(count([broadcast()], [scan(visit)], receipts, "Europe/Moscow")).toMatchObject({ receipts: 60_000, rows: [{ receipts: 60_000 }] });
    // A regular's receipt does not count.
    expect(count([broadcast()], [scan(sent - day), scan(visit)], receipts, "Europe/Moscow").receipts).toBe(0);
  });

  it("counts a guest once in the totals, however many times they came back", () => {
    const later = sent + 20 * day;
    const result = count([broadcast(sent), broadcast(later, "cus_1", "brc_2"), broadcast(sent, "cus_2")], [scan(sent + day), scan(later + day)]);
    expect(result).toMatchObject({ cameBack: 1, away: 2 });
  });

  it("has a row per Broadcast and per Reminder kind, the latest sent first", () => {
    const { rows } = count(
      [reminder("reminder.winBack", sent), broadcast(sent + day), reminder("reminder.winBack", sent + 2 * day, "cus_2"), broadcast(sent + 3 * day, "cus_2", "brc_2")],
      [],
    );
    expect(rows.map((r) => [r.broadcastId ?? r.kind, r.sent, r.lastSentAt])).toEqual([
      ["brc_2", 1, sent + 3 * day],
      ["reminder.winBack", 2, sent + 2 * day],
      ["brc_1", 1, sent + day],
    ]);
  });
});
