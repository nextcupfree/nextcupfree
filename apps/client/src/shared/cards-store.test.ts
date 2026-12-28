import { describe, expect, it } from "vitest";
import { business, card, cardsState, customer, docsProgram } from "../test-utils.tsx";
import { cardsReducer, initialCardsState, timedReducer } from "./cards-store.tsx";
import type { Redemption } from "./types.ts";

describe("cardsReducer", () => {
  it("loads cards keyed by business", () => {
    const state = cardsReducer(initialCardsState, { type: "loaded", cards: [card()] });
    expect(state.status).toBe("ready");
    expect(Object.keys(state.cards)).toEqual(["bus_1"]);
  });

  it("upserts a scan and keeps the known Marketing consent", () => {
    const before = cardsState([card({ marketingConsent: true })]);
    const after = cardsReducer(before, {
      type: "scanned",
      result: { scan: {} as never, business, customer: customer({ balances: { prg_1: { stamps: 4 } } }), programs: [docsProgram] },
    });
    expect(after.cards["bus_1"]?.marketingConsent).toBe(true);
    expect(after.cards["bus_1"]?.customer.balances["prg_1"]?.["stamps"]).toBe(4);
  });

  it("starts a new card from a scan without consent", () => {
    const after = cardsReducer(initialCardsState, { type: "scanned", result: { scan: {} as never, business, customer: customer(), programs: [docsProgram] } });
    expect(after.cards["bus_1"]?.marketingConsent).toBe(false);
  });

  it("replaces a known Customer and ignores unknown ones", () => {
    const before = cardsState([card()]);
    const updated = cardsReducer(before, { type: "customer", customer: customer({ pushReady: true }) });
    expect(updated.cards["bus_1"]?.customer.pushReady).toBe(true);
    const unknown = cardsReducer(before, { type: "customer", customer: customer({ id: "cus_x" }) });
    expect(unknown.cards).toBe(before.cards);
  });

  it("tracks the latest Redemption per Customer and clears everything on removal", () => {
    const redemption = { id: "rdm_1", customerId: "cus_1", status: "pending" } as Redemption;
    const state = cardsReducer(cardsState([card()]), { type: "redemption", redemption });
    expect(state.redemptions["cus_1"]).toBe(redemption);
    expect(cardsReducer(state, { type: "removed" })).toEqual({ ...initialCardsState, status: "ready", complete: true });
  });

  it("records the time of the last accrual per Customer until the cards are removed", () => {
    const before = cardsState([card()]);
    const after = cardsReducer(before, { type: "accrued", customerId: "cus_1", at: 1000 });
    expect(after.accruals).toEqual({ cus_1: 1000 });
    expect(cardsReducer(after, { type: "accrued", customerId: "cus_1", at: 2000 }).accruals).toEqual({ cus_1: 2000 });
    expect(cardsReducer(after, { type: "removed" }).accruals).toEqual({});
  });

  it("keeps the Survey and its pending reward through a scan", () => {
    const survey = { id: "srv_1", title: "Опрос", showAfterAccrual: true, questions: [{ id: "q", kind: "rating" as const, text: "Оценка", required: true }] };
    const surveyReward = { programId: "prg_1", counter: "stamps", amount: 1 };
    const after = cardsReducer(cardsState([card({ survey, surveyReward })]), {
      type: "scanned",
      result: { scan: {} as never, business, customer: customer(), programs: [docsProgram] },
    });
    expect(after.cards["bus_1"]?.survey).toEqual(survey);
    expect(after.cards["bus_1"]?.surveyReward).toEqual(surveyReward);
  });

  it("keeps the Partner offers of the card on a scan", () => {
    const partnerOffers = [{ partnerId: "ptn_1", business: { id: "bus_2", name: "Пекарня B", branding: false }, text: "Круассаны", hasCard: false }];
    const after = cardsReducer(cardsState([card({ partnerOffers })]), {
      type: "scanned",
      result: { scan: {} as never, business, customer: customer(), programs: [docsProgram] },
    });
    expect(after.cards["bus_1"]?.partnerOffers).toEqual(partnerOffers);
  });

  it("drops the pending Survey reward once it is given in its program", () => {
    const surveyReward = { programId: "prg_1", counter: "stamps", amount: 1 };
    const before = cardsState([card({ surveyReward })]);
    expect(cardsReducer(before, { type: "surveyRewarded", customerId: "cus_1", programId: "prg_2" }).cards["bus_1"]?.surveyReward).toEqual(surveyReward);
    expect(cardsReducer(before, { type: "surveyRewarded", customerId: "cus_x", programId: "prg_1" })).toBe(before);
    expect(cardsReducer(before, { type: "surveyRewarded", customerId: "cus_1", programId: "prg_1" }).cards["bus_1"]?.surveyReward).toBeUndefined();
  });

  describe("the guest's own attrs", () => {
    const attrs = { client: { name: "Аня" } };
    const named = () => cardsState([card({ customer: customer({ attrs }) })]);
    const nameOf = (state: ReturnType<typeof named>, businessId = "bus_1") => state.cards[businessId]?.customer.attrs?.client?.["name"];

    it("stay when an event or a scan brings the Customer without attrs", () => {
      const event = cardsReducer(named(), { type: "customer", customer: customer({ balances: { prg_1: { stamps: 4 } } }) });
      expect(nameOf(event)).toBe("Аня");
      expect(event.cards["bus_1"]?.customer.balances["prg_1"]?.["stamps"]).toBe(4);
      const scan = cardsReducer(named(), { type: "scanned", result: { scan: {} as never, business, customer: customer(), programs: [docsProgram] } });
      expect(nameOf(scan)).toBe("Аня");
    });

    it("follow attrs that did come and the full cards", () => {
      expect(nameOf(cardsReducer(named(), { type: "customer", customer: customer({ attrs: { client: { name: "Анна" } } }) }))).toBe("Анна");
      expect(nameOf(cardsReducer(named(), { type: "loaded", cards: [card()] }))).toBeUndefined();
    });

    it("are not carried to a new Customer of the same business", () => {
      const scan = cardsReducer(named(), { type: "scanned", result: { scan: {} as never, business, customer: customer({ id: "cus_new" }), programs: [docsProgram] } });
      expect(nameOf(scan)).toBeUndefined();
    });

    it("are set by the answer of a change, only on that Customer's card", () => {
      const other = card({ business: { ...business, id: "bus_2" }, customer: customer({ id: "cus_2", attrs }) });
      const before = cardsState([card({ customer: customer({ attrs }) }), other]);
      const after = cardsReducer(before, { type: "customerAttrs", customerId: "cus_1", attrs: { client: {} } });
      expect(nameOf(after)).toBeUndefined();
      expect(nameOf(after, "bus_2")).toBe("Аня");
      expect(cardsReducer(before, { type: "customerAttrs", customerId: "cus_x", attrs: {} }).cards).toBe(before.cards);
    });
  });

  describe("the time of a balance", () => {
    const before = cardsState([card(), card({ business: { ...business, id: "bus_2" }, customer: customer({ id: "cus_2" }) })], { updatedAt: { bus_1: 1, bus_2: 1 } });
    const after = (action: Parameters<typeof cardsReducer>[1]) => timedReducer(before, { action, at: 5 }).updatedAt;

    it("moves with an event of that Customer only", () => {
      expect(after({ type: "customer", customer: customer({ balances: { prg_1: { stamps: 4 } } }) })).toEqual({ bus_1: 5, bus_2: 1 });
    });

    it("moves for every loaded card", () => {
      expect(after({ type: "loaded", cards: [card()] })).toEqual({ bus_1: 5 });
    });

    it("stays when only the name changes", () => {
      expect(after({ type: "customerAttrs", customerId: "cus_1", attrs: { client: { name: "Аня" } } })).toEqual({ bus_1: 1, bus_2: 1 });
    });
  });
});
