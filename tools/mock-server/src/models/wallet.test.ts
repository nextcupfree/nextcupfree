import { describe, expect, it } from "vitest";
import { locales } from "./locale.ts";
import {
  applePassJson,
  coordinatesInRange,
  googleClass,
  googleObject,
  isPassCode,
  maxPassLocations,
  passContent,
  type PassInput,
  pickLocations,
  rgbOf,
  walletTexts,
} from "./wallet.ts";

const base: PassInput = {
  locale: "ru",
  businessId: "biz_1",
  businessName: "Кофейня",
  mechanic: "stamps",
  counters: ["stamps"],
  balances: { stamps: 4 },
  rewards: [{ counter: "stamps", cost: 6 }],
  code: "abcdefghjkmnpqrstuvwxyz234",
  voided: false,
  locations: [],
  guestAppUrl: "https://app.example",
};
const appleIds = {
  passTypeIdentifier: "pass.example",
  teamIdentifier: "TEAM",
  serialNumber: "wps_1",
  authenticationToken: "t".repeat(32),
  webServiceURL: "https://app.example/api/v1/wallet/apple",
};
type Field = { key: string; label?: string; value: unknown; changeMessage?: string };
type Json = { storeCard: Record<string, Field[] | undefined>; [k: string]: unknown };
const fields = (json: Json, kind: string) => json.storeCard[kind] ?? [];

describe("passContent", () => {
  it("shows Stamps, how many are left to a Reward and the code hint", () => {
    const c = passContent(base);
    expect(c.counters).toEqual([{ counter: "stamps", label: "Отметки", value: 4 }]);
    expect(c.reward).toEqual({ label: "До награды", value: 2, ready: false });
    expect(c.codeHint).toBe("abcd…z234");
    expect(c.background).toBe("rgb(107, 62, 38)");
    expect(c.back.some((f) => f.value === "Работает на nextcupfree")).toBe(true);
  });

  it("says a Reward is waiting and labels Points, with the tier", () => {
    const c = passContent({ ...base, mechanic: "points", counters: ["points"], balances: { points: 700 }, rewards: [{ counter: "points", cost: 500 }], tierTitle: "Золото" });
    expect(c.counters[0]).toMatchObject({ label: "Баллы", value: 700 });
    expect(c.reward).toEqual({ label: "Награда", value: "Ждёт", ready: true });
    expect(c.tier).toEqual({ label: "Уровень", value: "Золото" });
  });

  it("shows zero for a counter without operations and no reward line without rewards", () => {
    const c = passContent({ ...base, balances: {}, rewards: [] });
    expect(c.counters[0]?.value).toBe(0);
    expect(c.reward).toBeUndefined();
  });

  it("uses the brand color only when branded", () => {
    expect(passContent({ ...base, branded: true, brandColor: "#112233" })).toMatchObject({ background: "rgb(17, 34, 51)", hexBackground: "#112233" });
    expect(passContent({ ...base, branded: false, brandColor: "#112233" }).background).toBe("rgb(107, 62, 38)");
    const branded = passContent({ ...base, branded: true });
    expect(branded.back.some((f) => f.value === "Работает на nextcupfree")).toBe(false);
    expect(passContent({ ...base, branded: true, brandColor: "#fafafa" }).foreground).toBe("rgb(0, 0, 0)");
  });

  it("drops the code and balances of a voided pass", () => {
    const c = passContent({ ...base, voided: true });
    expect(c.voided).toBe(true);
    expect(c.code).toBeUndefined();
    expect(c.counters).toEqual([]);
    expect(c.reward).toBeUndefined();
  });

  it("names the Location nearby", () => {
    const c = passContent({ ...base, locations: [{ name: "Арбат", coordinates: { lat: 55.75, lng: 37.59 } }] });
    expect(c.locations).toEqual([{ latitude: 55.75, longitude: 37.59, relevantText: "Рядом: Арбат" }]);
  });
});

describe("walletTexts", () => {
  it("has every text in five locales, each locale different", () => {
    const keys = Object.keys(walletTexts.ru);
    for (const l of locales) {
      expect(Object.keys(walletTexts[l]).sort()).toEqual([...keys].sort());
      for (const k of keys) expect(walletTexts[l][k as keyof typeof walletTexts.ru].trim()).not.toBe("");
      expect(walletTexts[l].near).toContain("{name}");
    }
    expect(new Set(locales.map((l) => walletTexts[l].stamps)).size).toBe(locales.length);
  });
});

describe("pickLocations", () => {
  const loc = (id: string, createdAt: number, coordinates?: { lat: number; lng: number }, archived = false) => ({
    id,
    name: id,
    createdAt,
    archived,
    ...(coordinates ? { coordinates } : {}),
  });
  const at = { lat: 1, lng: 2 };

  it("keeps active Locations of the Program with coordinates, oldest first, at most 10", () => {
    const list = [loc("c", 3, at), loc("a", 1, at), loc("none", 2), loc("old", 0, at, true)];
    for (let i = 0; i < 12; i++) list.push(loc(`n${i}`, 10 + i, at));
    const picked = pickLocations(list, undefined);
    expect(picked).toHaveLength(maxPassLocations);
    expect(picked.slice(0, 3).map((l) => l.name)).toEqual(["a", "c", "n0"]);
    expect(pickLocations(list, ["c", "none"]).map((l) => l.name)).toEqual(["c"]);
  });
});

describe("checks", () => {
  it("knows the coordinate ranges", () => {
    expect(coordinatesInRange({ lat: -90, lng: 180 })).toBe(true);
    expect(coordinatesInRange({ lat: 90.01, lng: 0 })).toBe(false);
    expect(coordinatesInRange({ lat: 0, lng: -180.01 })).toBe(false);
    expect(coordinatesInRange({ lat: Number.NaN, lng: 0 })).toBe(false);
  });

  it("knows a Pass code from a Guest code", () => {
    expect(isPassCode(base.code)).toBe(true);
    expect(isPassCode("abcdefghjkmn")).toBe(false);
    expect(isPassCode("ABCDEFGHJKMNPQRSTUVWXYZ234")).toBe(false);
    expect(isPassCode("abcdefghjkmnpqrstuvwxyz231")).toBe(false);
  });

  it("parses brand colors", () => {
    expect(rgbOf("#112233")).toEqual({ r: 17, g: 34, b: 51 });
    expect(rgbOf("#abc")).toEqual({ r: 170, g: 187, b: 204 });
    expect(rgbOf("red")).toBeUndefined();
  });
});

describe("applePassJson", () => {
  it("writes the stable fields", () => {
    const json = applePassJson(passContent({ ...base, locations: [{ name: "A", coordinates: { lat: 1, lng: 2 } }] }), appleIds) as Json;
    expect(json).toMatchObject({ formatVersion: 1, organizationName: "Кофейня", serialNumber: "wps_1", backgroundColor: "rgb(107, 62, 38)" });
    expect(fields(json, "primaryFields")[0]).toMatchObject({ key: "balance.stamps", value: 4, changeMessage: "Отметки: %@" });
    expect(json["barcodes"]).toEqual([{ format: "PKBarcodeFormatQR", message: base.code, messageEncoding: "iso-8859-1", altText: "abcd…z234" }]);
    expect(json["locations"]).toEqual([{ latitude: 1, longitude: 2, relevantText: "Рядом: A" }]);
    expect(json["voided"]).toBeUndefined();
  });

  it("writes a voided pass without the code and balances", () => {
    const json = applePassJson(passContent({ ...base, voided: true }), appleIds) as Json;
    expect(json["voided"]).toBe(true);
    expect(json["barcodes"]).toBeUndefined();
    expect(fields(json, "primaryFields").some((f) => f.key.startsWith("balance."))).toBe(false);
  });
});

describe("Google objects", () => {
  it("writes the balance, the code and the state", () => {
    const c = passContent({ ...base, counters: ["stamps", "coffee"], balances: { stamps: 4, coffee: 1 } });
    const object = googleObject(c, { objectId: "3388.wps_1", classId: "3388.cls" });
    expect(object).toMatchObject({
      id: "3388.wps_1",
      classId: "3388.cls",
      state: "ACTIVE",
      barcode: { type: "QR_CODE", value: base.code },
      loyaltyPoints: { balance: { int: 4 } },
      secondaryLoyaltyPoints: { balance: { int: 1 } },
    });
    expect(googleObject(passContent({ ...base, voided: true }), { objectId: "3388.wps_1", classId: "3388.cls" })).toEqual({
      id: "3388.wps_1",
      classId: "3388.cls",
      state: "INACTIVE",
    });
    expect(googleClass(c, { classId: "3388.cls", logoUri: "https://app.example/icon.png" })).toMatchObject({ id: "3388.cls", issuerName: "Кофейня" });
  });
});
