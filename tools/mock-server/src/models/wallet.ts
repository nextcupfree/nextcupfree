// Wallet passes (docs/protocol.md «Карты в Wallet», ADR-0016): what a pass shows, in each locale,
// rendered as Apple `pass.json` and as a Google loyalty class and object.
import type { Locale } from "./locale.ts";

/** Length of a Pass code; a Guest code is 12. */
export const passCodeLength = 26;
/** An Apple download link works for 10 minutes. */
export const appleLinkTtlMs = 10 * 60 * 1000;
/** Apple shows a pass near at most 10 places. */
export const maxPassLocations = 10;
/** Voided passes and their device registrations are deleted after 30 days. */
export const voidedPassTtlMs = 30 * 24 * 60 * 60 * 1000;

/** The service color (`theme_color` of the guest app). */
const serviceHex = "#6B3E26";
const passCodeRe = new RegExp(`^[abcdefghjkmnpqrstuvwxyz23456789]{${passCodeLength}}$`);

export type Coordinates = { lat: number; lng: number };

export function isPassCode(code: string): boolean {
  return passCodeRe.test(code);
}

/** Latitude −90…90, longitude −180…180 (the server's check, not the schema's). */
export function coordinatesInRange(c: Coordinates): boolean {
  return Number.isFinite(c.lat) && Number.isFinite(c.lng) && c.lat >= -90 && c.lat <= 90 && c.lng >= -180 && c.lng <= 180;
}

export type Rgb = { r: number; g: number; b: number };

/** `#rrggbb` or `#rgb`; anything else is not a color. */
export function rgbOf(hex: string): Rgb | undefined {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return undefined;
  const h = m[1] ?? "";
  const full = h.length === 3 ? [...h].map((c) => c + c).join("") : h;
  return { r: parseInt(full.slice(0, 2), 16), g: parseInt(full.slice(2, 4), 16), b: parseInt(full.slice(4, 6), 16) };
}

const css = (c: Rgb) => `rgb(${c.r}, ${c.g}, ${c.b})`;
const hex = (c: Rgb) => `#${[c.r, c.g, c.b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;

export type WalletText = {
  programName: string;
  stamps: string;
  points: string;
  toReward: string;
  reward: string;
  rewardReady: string;
  tier: string;
  openCard: string;
  howTo: string;
  howToText: string;
  privacy: string;
  poweredBy: string;
  /** `{name}` is the Location. */
  near: string;
};

export const walletTexts: Record<Locale, WalletText> = {
  ru: {
    programName: "Карта лояльности",
    stamps: "Отметки",
    points: "Баллы",
    toReward: "До награды",
    reward: "Награда",
    rewardReady: "Ждёт",
    tier: "Уровень",
    openCard: "Открыть карту",
    howTo: "Как пользоваться",
    howToText: "Покажите QR-код кассиру: он начислит отметки или баллы. Награду вы подтверждаете в приложении.",
    privacy: "Конфиденциальность",
    poweredBy: "Работает на nextcupfree",
    near: "Рядом: {name}",
  },
  en: {
    programName: "Loyalty card",
    stamps: "Stamps",
    points: "Points",
    toReward: "To reward",
    reward: "Reward",
    rewardReady: "Ready",
    tier: "Tier",
    openCard: "Open card",
    howTo: "How to use",
    howToText: "Show the QR code to the cashier to collect stamps or points. You confirm rewards in the app.",
    privacy: "Privacy",
    poweredBy: "Powered by nextcupfree",
    near: "Near {name}",
  },
  kk: {
    programName: "Адалдық картасы",
    stamps: "Белгілер",
    points: "Ұпайлар",
    toReward: "Сыйлыққа дейін",
    reward: "Сыйлық",
    rewardReady: "Күтіп тұр",
    tier: "Деңгей",
    openCard: "Картаны ашу",
    howTo: "Қалай пайдалану керек",
    howToText: "QR кодты кассирге көрсетіңіз: ол белгілер немесе ұпайлар қосады. Сыйлықты қосымшада растайсыз.",
    privacy: "Құпиялылық",
    poweredBy: "nextcupfree негізінде жұмыс істейді",
    near: "Жақын жерде: {name}",
  },
  uz: {
    programName: "Sodiqlik kartasi",
    stamps: "Belgilar",
    points: "Ballar",
    toReward: "Sovgʻagacha",
    reward: "Sovgʻa",
    rewardReady: "Kutmoqda",
    tier: "Daraja",
    openCard: "Kartani ochish",
    howTo: "Qanday foydalaniladi",
    howToText: "QR kodni kassirga koʻrsating: u belgi yoki ball qoʻshadi. Sovgʻani ilovada tasdiqlaysiz.",
    privacy: "Maxfiylik",
    poweredBy: "nextcupfree asosida ishlaydi",
    near: "Yaqinda: {name}",
  },
  de: {
    programName: "Treuekarte",
    stamps: "Stempel",
    points: "Punkte",
    toReward: "Bis zur Prämie",
    reward: "Prämie",
    rewardReady: "Bereit",
    tier: "Stufe",
    openCard: "Karte öffnen",
    howTo: "So funktioniert's",
    howToText: "Zeigen Sie den QR-Code an der Kasse, um Stempel oder Punkte zu sammeln. Prämien bestätigen Sie in der App.",
    privacy: "Datenschutz",
    poweredBy: "Bereitgestellt von nextcupfree",
    near: "In der Nähe: {name}",
  },
};

export type PassLocationSource = { id: string; name: string; createdAt: number; archived: boolean; coordinates?: Coordinates };
export type PassLocation = { name: string; coordinates: Coordinates };

/** Active Locations of the Program (`locationIds`, or all) with coordinates, oldest first, at most 10. */
export function pickLocations(locations: readonly PassLocationSource[], programLocationIds: readonly string[] | undefined): PassLocation[] {
  return locations
    .filter((l) => !l.archived && l.coordinates !== undefined && (programLocationIds === undefined || programLocationIds.includes(l.id)))
    .sort((a, b) => a.createdAt - b.createdAt)
    .slice(0, maxPassLocations)
    .map((l) => ({ name: l.name, coordinates: { lat: l.coordinates?.lat ?? 0, lng: l.coordinates?.lng ?? 0 } }));
}

export type PassInput = {
  locale: Locale;
  businessId: string;
  businessName: string;
  mechanic: string;
  /** Counter ids of the Program, in config order. */
  counters: readonly string[];
  balances: Readonly<Record<string, number>>;
  rewards: readonly { counter: string; cost: number }[];
  /** Title of the Customer's tier, when the plan shows tiers and the Customer has a level. */
  tierTitle?: string;
  /** Whether the plan has `branding`. */
  branded?: boolean;
  /** `attrs.public.brandColor` of the business. */
  brandColor?: string;
  code: string;
  voided: boolean;
  locations: readonly PassLocation[];
  guestAppUrl: string;
};

export type PassField = { key: string; label: string; value: string | number };
export type PassContent = {
  voided: boolean;
  organizationName: string;
  programTitle: string;
  branded: boolean;
  background: string;
  hexBackground: string;
  foreground: string;
  counters: { counter: string; label: string; value: number }[];
  reward?: { label: string; value: string | number; ready: boolean };
  tier?: { label: string; value: string };
  code?: string;
  codeHint?: string;
  locations: { latitude: number; longitude: number; relevantText: string }[];
  back: PassField[];
};

/** Whether a Reward is affordable on the first counter with rewards, or how many units are left to the cheapest. */
function rewardLine(input: PassInput, t: WalletText): PassContent["reward"] {
  for (const counter of input.counters) {
    const costs = input.rewards.filter((r) => r.counter === counter).map((r) => r.cost);
    if (costs.length === 0) continue;
    const balance = input.balances[counter] ?? 0;
    const cheapest = Math.min(...costs);
    return balance >= cheapest ? { label: t.reward, value: t.rewardReady, ready: true } : { label: t.toReward, value: cheapest - balance, ready: false };
  }
  return undefined;
}

/** What a pass shows; a voided pass keeps only the business, the program and the back. */
export function passContent(input: PassInput): PassContent {
  const t = walletTexts[input.locale];
  const branded = input.branded === true;
  const color = (branded && input.brandColor !== undefined && rgbOf(input.brandColor)) || (rgbOf(serviceHex) as Rgb);
  const light = (0.299 * color.r + 0.587 * color.g + 0.114 * color.b) / 255 > 0.6;
  const back: PassField[] = [
    { key: "open", label: t.openCard, value: `${input.guestAppUrl}/cards/${encodeURIComponent(input.businessId)}` },
    { key: "howTo", label: t.howTo, value: t.howToText },
    { key: "privacy", label: t.privacy, value: `${input.guestAppUrl}/privacy#wallet` },
  ];
  if (!branded) back.push({ key: "service", label: "nextcupfree", value: t.poweredBy });
  const content: PassContent = {
    voided: input.voided,
    organizationName: input.businessName,
    programTitle: t.programName,
    branded,
    background: css(color),
    hexBackground: hex(color),
    foreground: light ? "rgb(0, 0, 0)" : "rgb(255, 255, 255)",
    counters: [],
    locations: [],
    back,
  };
  if (input.voided) return content;
  const label = input.mechanic === "points" ? t.points : t.stamps;
  content.counters = input.counters.map((counter) => ({ counter, label, value: input.balances[counter] ?? 0 }));
  const reward = rewardLine(input, t);
  if (reward) content.reward = reward;
  if (input.tierTitle !== undefined) content.tier = { label: t.tier, value: input.tierTitle };
  content.code = input.code;
  content.codeHint = `${input.code.slice(0, 4)}…${input.code.slice(-4)}`;
  content.locations = input.locations.map((l) => ({
    latitude: l.coordinates.lat,
    longitude: l.coordinates.lng,
    relevantText: t.near.replace("{name}", l.name),
  }));
  return content;
}

export type AppleIds = {
  passTypeIdentifier: string;
  teamIdentifier: string;
  serialNumber: string;
  authenticationToken: string;
  webServiceURL: string;
};

/** Apple `pass.json` of a store card. */
export function applePassJson(c: PassContent, ids: AppleIds): Record<string, unknown> {
  const storeCard: Record<string, unknown> = {
    primaryFields: c.counters.map((f) => ({ key: `balance.${f.counter}`, label: f.label, value: f.value, changeMessage: `${f.label}: %@` })),
    backFields: c.back.map((f) => ({ ...f })),
  };
  if (c.tier) storeCard["headerFields"] = [{ key: "tier", label: c.tier.label, value: c.tier.value }];
  if (c.reward) storeCard["secondaryFields"] = [{ key: "reward", label: c.reward.label, value: c.reward.value }];
  const json: Record<string, unknown> = {
    formatVersion: 1,
    ...ids,
    organizationName: c.organizationName,
    description: `${c.organizationName} — ${c.programTitle}`,
    logoText: c.organizationName,
    backgroundColor: c.background,
    foregroundColor: c.foreground,
    labelColor: c.foreground,
    sharingProhibited: true,
    storeCard,
  };
  if (c.voided) json["voided"] = true;
  if (c.code !== undefined) json["barcodes"] = [{ format: "PKBarcodeFormatQR", message: c.code, messageEncoding: "iso-8859-1", altText: c.codeHint }];
  if (c.locations.length > 0) json["locations"] = c.locations.map((l) => ({ ...l }));
  return json;
}

/** Google loyalty class: one per business and Program. */
export function googleClass(c: PassContent, ids: { classId: string; logoUri: string }): Record<string, unknown> {
  return {
    id: ids.classId,
    issuerName: c.organizationName,
    programName: c.programTitle,
    programLogo: { sourceUri: { uri: ids.logoUri } },
    hexBackgroundColor: c.hexBackground,
    reviewStatus: "UNDER_REVIEW",
    multipleDevicesAndHoldersAllowedStatus: "ONE_USER_ALL_DEVICES",
  };
}

/** Google loyalty object of one pass; a voided one is only its ids and `INACTIVE`. */
export function googleObject(c: PassContent, ids: { objectId: string; classId: string }): Record<string, unknown> {
  if (c.voided) return { id: ids.objectId, classId: ids.classId, state: "INACTIVE" };
  const [first, second] = c.counters;
  const points = (f: { label: string; value: number }) => ({ label: f.label, balance: { int: f.value } });
  const texts = [c.reward && { id: "reward", header: c.reward.label, body: String(c.reward.value) }, c.tier && { id: "tier", header: c.tier.label, body: c.tier.value }];
  return {
    id: ids.objectId,
    classId: ids.classId,
    state: "ACTIVE",
    barcode: { type: "QR_CODE", value: c.code, alternateText: c.codeHint },
    ...(first ? { loyaltyPoints: points(first) } : {}),
    ...(second ? { secondaryLoyaltyPoints: points(second) } : {}),
    textModulesData: texts.filter((x) => x !== undefined),
    linksModuleData: { uris: c.back.filter((f) => f.key === "open" || f.key === "privacy").map((f) => ({ id: f.key, uri: f.value, description: f.label })) },
    hexBackgroundColor: c.hexBackground,
  };
}
