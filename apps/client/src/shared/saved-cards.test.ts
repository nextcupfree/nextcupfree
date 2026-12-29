import { describe, expect, it } from "vitest";
import { business, card, customer, docsProgram } from "../test-utils.tsx";
import { readSavedCards, savedCardsKey, toSavedCard, writeSavedCards } from "./saved-cards.ts";

const save = (value: unknown) => localStorage.setItem(savedCardsKey, typeof value === "string" ? value : JSON.stringify(value));

describe("saved cards", () => {
  it("come back as they were saved", () => {
    const tiers = { prg_1: { level: null, value: 3 } };
    const saved = toSavedCard(card({ customer: customer({ tiers, balanceExpiresAt: { prg_1: { stamps: "2027-01-01T00:00:00Z" } } }) }), 1000);
    writeSavedCards({ bus_1: saved });
    expect(readSavedCards()).toEqual({ bus_1: saved });
    expect(saved.customer.balances).toEqual({ prg_1: { stamps: 3 } });
  });

  it("hold nothing personal", () => {
    const full = card({
      business: { ...business, branding: true, logoImageId: "img_1", attrs: { public: { brandColor: "#123456", promoText: "Promo" } } },
      customer: customer({ pushReady: true, attrs: { client: { name: "Аня" } }, birthdayBonus: { prg_1: "available" } as never }),
      marketingConsent: true,
      birthday: { month: 3, day: 14 } as never,
      survey: { id: "srv_1", title: "Опрос", showAfterAccrual: true, questions: [] },
      partnerOffers: [{ partnerId: "ptn_1", business: { id: "bus_2", name: "Пекарня B", branding: false }, text: "Круассаны", hasCard: false }],
    });
    writeSavedCards({ bus_1: toSavedCard(full, 1000) });
    const [saved] = (JSON.parse(localStorage.getItem(savedCardsKey) ?? "") as { cards: Record<string, object>[] }).cards;
    expect(Object.keys(saved ?? {}).sort()).toEqual(["business", "customer", "programs", "updatedAt"]);
    expect(Object.keys(saved?.["customer"] ?? {}).sort()).toEqual(["balances", "id", "lastSeenAt", "marker"]);
    expect(saved?.["business"]).toEqual({ id: "bus_1", name: "Кофейня A", branding: true, logoImageId: "img_1", attrs: { public: { brandColor: "#123456" } } });
  });

  it("keep what is left of Prepaid packs, without the price and closed ones", () => {
    const pack = { id: "ppk_1", title: "10 кофе", units: 10, left: 7, price: { amount: 160000, currency: "RUB" as const }, status: "active" as const, createdAt: "2026-12-29T10:00:00Z" };
    const saved = toSavedCard(card({ customer: customer({ packs: [pack, { ...pack, id: "ppk_2", left: 0, status: "used" }] }) }), 1000);
    expect(saved.customer.packs).toEqual([{ id: "ppk_1", title: "10 кофе", units: 10, left: 7 }]);
    writeSavedCards({ bus_1: saved });
    expect(readSavedCards()).toEqual({ bus_1: saved });
    save({ version: 1, cards: [{ ...saved, customer: { ...saved.customer, packs: "x" } }] });
    expect(readSavedCards()).toEqual({});
  });

  it("leave out fields of a Program and a tier that the card does not show", () => {
    const shown = {
      ...docsProgram,
      tiers: { basis: "receipts" as const, periodDays: 90, levels: [{ id: "gold", threshold: 100, bonusPercent: 10 }] },
      happyHours: { windows: [], timeZone: "Europe/Moscow" },
    };
    const program = {
      ...shown,
      locationIds: ["loc_1"],
      birthday: { windowDays: 3, text: "Торт" },
      attrs: { public: { assetImages: { reward: "img_2" }, note: "x" }, client: { note: "x" } },
      futureField: "x",
    };
    const tier = { level: "gold", value: 150, next: { level: "top", threshold: 200 } };
    const saved = toSavedCard(card({ programs: [program], customer: customer({ tiers: { prg_1: { ...tier, futureField: "x" } as never } }) }), 1000);
    expect(saved.programs).toEqual([{ ...shown, attrs: { public: { assetImages: { reward: "img_2" } } } }]);
    expect(saved.customer.tiers).toEqual({ prg_1: tier });
  });

  it.each([
    ["nothing", undefined],
    ["broken JSON", "{"],
    ["null", "null"],
    ["another version", { version: 2, cards: [toSavedCard(card(), 1)] }],
    ["no list", { version: 1, cards: {} }],
    ["a damaged card", { version: 1, cards: [null, {}, { ...toSavedCard(card(), 1), customer: { id: "cus_1" } }, { ...toSavedCard(card(), 1), programs: [null] }] }],
  ])("are none after %s", (_name, value) => {
    if (value !== undefined) save(value);
    expect(readSavedCards()).toEqual({});
  });

  it("survive a storage that is off or full", () => {
    const fail = () => {
      throw new DOMException("denied", "SecurityError");
    };
    const off = { getItem: fail, setItem: fail, removeItem: fail };
    expect(readSavedCards(off)).toEqual({});
    expect(() => writeSavedCards({ bus_1: toSavedCard(card(), 1) }, off)).not.toThrow();
  });

  it("leave no key behind when the last card is gone", () => {
    writeSavedCards({ bus_1: toSavedCard(card(), 1) });
    writeSavedCards({});
    expect(localStorage.getItem(savedCardsKey)).toBeNull();
  });
});
