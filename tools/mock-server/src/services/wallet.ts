// Wallet passes (docs/protocol.md «Карты в Wallet», ADR-0016) with simulated Apple and Google:
// the .pkpass signature is the bytes `simulated`, the Google save link opens `/_dev/wallet/google/<jwt>`,
// and pass updates are recorded for `/_test/wallet-updates` instead of being sent.
import { createHash, timingSafeEqual } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import type { App } from "../app.ts";
import { preferredLocale } from "../models/locale.ts";
import { brandingFeature, effectivePlan, hasFeature, tiersFeature } from "../models/plan.ts";
import {
  applePassJson,
  appleLinkTtlMs,
  googleClass,
  googleObject,
  isPassCode,
  passCodeLength,
  passContent,
  type PassContent,
  pickLocations,
  rgbOf,
  voidedPassTtlMs,
} from "../models/wallet.ts";
import { invalid, notFound, unauthenticated } from "../platform/errors.ts";
import { newCode, newId, newToken } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import { writeZip } from "../platform/zip.ts";
import type { CustomerRec, S, WalletPassRec, WalletUpdateRec } from "../store/store.ts";
import type { GuestCaller } from "./access.ts";
import { issueToken, peekToken } from "./tokens.ts";
import { customerTier } from "./views.ts";

const log = logger("wallet");

export const applePassType = "pass.app.nextcupfree.mock";
export const appleTeam = "MOCKTEAM00";
export const googleIssuer = "3388000000000000000";
const scanMs = 1000;
const maxUpdates = 2000;
const simulatedSignature = new TextEncoder().encode("simulated");

type Provider = S["WalletProviderId"];

function enabled(app: App, provider: Provider): boolean {
  return app.config.walletProviders.includes(provider);
}

function requireProvider(app: App, provider: Provider): void {
  if (enabled(app, provider)) return;
  log.debug("provider off", { provider });
  throw notFound("wallet provider");
}

// --- rendering ---

function publicAttr(attrs: { public?: Record<string, unknown> }, name: string): unknown {
  return attrs.public?.[name];
}

/** What the pass shows now; a pass of a Customer or Program that is gone renders voided. */
export function contentOf(app: App, pass: WalletPassRec): PassContent {
  const business = app.store.businesses.get(pass.businessId);
  const program = app.store.programs.get(pass.programId);
  const customer = app.store.customers.get(pass.customerId);
  const plan = business && effectivePlan(business, app.clock.now());
  const branded = plan !== undefined && hasFeature(plan, brandingFeature);
  const brandColor = business && publicAttr(business.attrs, "brandColor");
  const tierTitle = program && customer && plan && hasFeature(plan, tiersFeature) ? tierTitleOf(app, customer, program.id) : undefined;
  return passContent({
    locale: pass.locale,
    businessId: pass.businessId,
    businessName: business?.name ?? "",
    mechanic: program?.mechanic ?? "stamps",
    counters: program ? Object.keys(program.counters) : [],
    balances: customer?.balances[pass.programId] ?? {},
    rewards: program?.rewards ?? [],
    ...(tierTitle !== undefined ? { tierTitle } : {}),
    branded,
    ...(typeof brandColor === "string" ? { brandColor } : {}),
    code: pass.code,
    voided: pass.state === "voided" || !customer || !program,
    locations: program ? pickLocations([...app.store.locations.values()].filter((l) => l.businessId === pass.businessId), program.locationIds) : [],
    guestAppUrl: app.config.guestAppUrl,
  });
}

function tierTitleOf(app: App, customer: CustomerRec, programId: string): string | undefined {
  const program = app.store.programs.get(programId);
  const tier = program && customerTier(app, customer, program);
  if (!program?.tiers || !tier?.level) return undefined;
  const level = program.tiers.levels.find((l) => l.id === tier.level);
  const title = level?.attrs && publicAttr(level.attrs as { public?: Record<string, unknown> }, "title");
  return typeof title === "string" ? title : tier.level;
}

const classFingerprint = (c: PassContent) => JSON.stringify([c.organizationName, c.programTitle, c.hexBackground, c.branded]);
const googleClassId = (pass: WalletPassRec) => `${googleIssuer}.${pass.businessId}_${pass.programId}`;
const googleObjectId = (pass: WalletPassRec) => `${googleIssuer}.${pass.id}`;

/** A 1×1 PNG of a color: the icon and logo of a pass without a usable logo. */
function solidPng(css: string): Uint8Array {
  const { r, g, b } = rgbOf(css) ?? { r: 107, g: 62, b: 38 };
  const chunk = (type: string, data: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, "ascii");
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
    return Buffer.concat([head, data, crc]);
  };
  const ihdr = Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
  const idat = deflateSync(Buffer.from([0, r, g, b]));
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return new Uint8Array(Buffer.concat([signature, chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", Buffer.alloc(0))]));
}

/** The .pkpass of an Apple pass: pass.json, images, manifest.json and the simulated signature. */
export function pkpass(app: App, pass: WalletPassRec): Uint8Array {
  const content = contentOf(app, pass);
  const json = applePassJson(content, {
    passTypeIdentifier: applePassType,
    teamIdentifier: appleTeam,
    serialNumber: pass.id,
    authenticationToken: pass.authToken,
    webServiceURL: `${app.config.guestAppUrl}/api/v1/wallet/apple`,
  });
  const business = app.store.businesses.get(pass.businessId);
  const logo = content.branded && business?.logoImageId ? app.store.images.get(business.logoImageId) : undefined;
  const icon = solidPng(content.hexBackground);
  const files = [
    { name: "pass.json", bytes: new TextEncoder().encode(JSON.stringify(json)) },
    { name: "icon.png", bytes: icon },
    { name: "icon@2x.png", bytes: icon },
    { name: "logo.png", bytes: logo?.contentType === "image/png" ? logo.bytes : icon },
  ];
  const manifest = Object.fromEntries(files.map((f) => [f.name, createHash("sha1").update(f.bytes).digest("hex")]));
  return writeZip([...files, { name: "manifest.json", bytes: new TextEncoder().encode(JSON.stringify(manifest)) }, { name: "signature", bytes: simulatedSignature }]);
}

const b64 = (v: unknown) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");

/** The Google save JWT of a pass (signature simulated) and the simulated save page that takes it. */
function googleSaveUrl(app: App, pass: WalletPassRec): string {
  const content = contentOf(app, pass);
  const classId = googleClassId(pass);
  const claims = {
    iss: "wallet@mock.nextcupfree.local",
    aud: "google",
    typ: "savetowallet",
    iat: Math.floor(app.clock.now() / 1000),
    origins: [app.config.guestAppUrl],
    payload: {
      loyaltyClasses: [googleClass(content, { classId, logoUri: `${app.config.guestAppUrl}/icons/icon-192.png` })],
      loyaltyObjects: [googleObject(content, { objectId: googleObjectId(pass), classId })],
    },
  };
  const jwt = `${b64({ alg: "RS256", typ: "JWT" })}.${b64(claims)}.${b64("simulated")}`;
  return `${app.baseUrl}/_dev/wallet/google/${jwt}`;
}

/** Claims of a save JWT from the simulated save page, if it parses. */
export function saveJwtClaims(jwt: string): { payload?: { loyaltyClasses?: Record<string, unknown>[]; loyaltyObjects?: Record<string, unknown>[] } } | undefined {
  const [, claims] = jwt.split(".");
  if (!claims) return undefined;
  try {
    return JSON.parse(Buffer.from(claims, "base64url").toString("utf8")) as ReturnType<typeof saveJwtClaims>;
  } catch {
    return undefined;
  }
}

/** Marks the pass of a Google object id saved (the simulated save page). */
export function markGoogleSaved(app: App, objectId: string): boolean {
  const pass = app.store.walletPasses.get(objectId.slice(googleIssuer.length + 1));
  if (!pass || pass.provider !== "google" || googleObjectId(pass) !== objectId || pass.state !== "active") return false;
  pass.saved = true;
  log.debug("google pass saved", { passId: pass.id });
  return true;
}

// --- guest API ---

function newPassCode(app: App): string {
  const used = new Set([...app.store.walletPasses.values()].map((p) => p.code));
  for (;;) {
    const code = newCode(passCodeLength);
    if (!used.has(code)) return code;
  }
}

function linkOf(app: App, pass: WalletPassRec): S["WalletPassLink"] {
  if (pass.provider === "google") return { provider: "google", url: googleSaveUrl(app, pass) };
  const token = issueToken(app, "wallet-apple", appleLinkTtlMs, { passId: pass.id });
  return { provider: "apple", url: `/api/v1/wallet/apple/download/${token.token}`, expiresAt: new Date(token.expiresAt).toISOString() };
}

/** `POST /guest/customers/{id}/wallet-passes`: the pass of the Customer, Program and provider, created once. */
export function addWalletPass(app: App, caller: GuestCaller, customerId: string, input: S["WalletPassInput"], acceptLanguage: string | undefined): S["WalletPassLink"] {
  requireProvider(app, input.provider);
  const customer = app.store.customers.get(customerId);
  if (!customer || customer.guestId !== caller.guest.id) {
    log.debug("refused", { reason: "customer" });
    throw notFound("customer");
  }
  const program = app.store.programs.get(input.programId);
  if (!program || program.businessId !== customer.businessId || !program.active) {
    log.debug("refused", { reason: "programId" });
    throw invalid("programId", "programId must be an active program of the customer's business");
  }
  app.limiters.wallet.hit(caller.device.id, app.clock.now());
  const existing = activePassOf(app, customer.id, program.id, input.provider);
  if (existing) {
    log.debug("existing pass", { passId: existing.id, provider: existing.provider });
    return linkOf(app, existing);
  }
  const now = app.clock.now();
  const pass: WalletPassRec = {
    id: newId("wps"),
    provider: input.provider,
    businessId: customer.businessId,
    customerId: customer.id,
    programId: program.id,
    code: newPassCode(app),
    authToken: newToken(24),
    locale: preferredLocale(acceptLanguage),
    state: "active",
    fingerprint: "",
    classFingerprint: "",
    rewardReady: false,
    createdAt: now,
    updatedAt: now,
  };
  const content = contentOf(app, pass);
  pass.fingerprint = JSON.stringify(content);
  pass.classFingerprint = classFingerprint(content);
  pass.rewardReady = content.reward?.ready === true;
  app.store.walletPasses.set(pass.id, pass);
  log.info("pass created", { passId: pass.id, provider: pass.provider, customerId: customer.id, locale: pass.locale });
  return linkOf(app, pass);
}

function activePassOf(app: App, customerId: string, programId: string, provider: Provider): WalletPassRec | undefined {
  for (const p of app.store.walletPasses.values()) {
    if (p.customerId === customerId && p.programId === programId && p.provider === provider && p.state === "active") return p;
  }
  return undefined;
}

/** `GET /wallet/apple/download/{token}`: the .pkpass while the link is live and the pass active. */
export function downloadApplePass(app: App, token: string): Uint8Array {
  requireProvider(app, "apple");
  const rec = peekToken(app, token, ["wallet-apple"]);
  const pass = rec && app.store.walletPasses.get(rec.data["passId"] ?? "");
  if (!pass || pass.state !== "active") {
    log.debug("download refused", { known: rec !== undefined });
    throw notFound("wallet pass");
  }
  return pkpass(app, pass);
}

/** The Customer of a live Pass code in a business (register lookup), if any. */
export function customerByPassCode(app: App, code: string, businessId: string): CustomerRec | undefined {
  if (!isPassCode(code)) return undefined;
  for (const p of app.store.walletPasses.values()) {
    if (p.code !== code) continue;
    if (p.state !== "active" || p.businessId !== businessId) {
      log.debug("pass code refused", { reason: p.state !== "active" ? "voided" : "business" });
      return undefined;
    }
    return app.store.customers.get(p.customerId);
  }
  log.debug("pass code refused", { reason: "unknown" });
  return undefined;
}

// --- lifecycle ---

/** Voids every pass of the Customers (the guest is gone); the scanner sends the voided versions. */
export function voidPassesOf(app: App, customerIds: ReadonlySet<string>): void {
  let n = 0;
  for (const p of app.store.walletPasses.values()) {
    if (!customerIds.has(p.customerId) || p.state === "voided") continue;
    p.state = "voided";
    p.voidedAt = app.clock.now();
    n++;
  }
  if (n > 0) log.info("passes voided", { passes: n });
}

/** Merge: passes of `fromId` go to `toId`; one that clashes with a pass `toId` already has is voided. */
export function moveWalletPasses(app: App, fromId: string, toId: string): void {
  for (const p of app.store.walletPasses.values()) {
    if (p.customerId !== fromId) continue;
    const clash = p.state === "active" && activePassOf(app, toId, p.programId, p.provider) !== undefined;
    p.customerId = toId;
    if (clash) {
      p.state = "voided";
      p.voidedAt = app.clock.now();
    }
    log.info("pass moved", { passId: p.id, voided: clash });
  }
}

function record(app: App, u: WalletUpdateRec): void {
  app.store.walletUpdates.unshift(u);
  if (app.store.walletUpdates.length > maxUpdates) app.store.walletUpdates.length = maxUpdates;
}

/**
 * Renders every pass and, when its content changed, bumps `updatedAt` and records what the server
 * would send: an Apple push per registered device, a Google object update (with a notification when
 * a Reward became available) and a class update when the class changed. Deletes voided passes after 30 days.
 */
export function syncWalletPasses(app: App): void {
  const now = app.clock.now();
  const classesSent = new Set<string>();
  for (const pass of [...app.store.walletPasses.values()]) {
    if (pass.state === "voided" && pass.voidedAt !== undefined && now - pass.voidedAt > voidedPassTtlMs) {
      app.store.walletPasses.delete(pass.id);
      for (const [k, r] of app.store.appleRegistrations) if (r.passId === pass.id) app.store.appleRegistrations.delete(k);
      log.info("voided pass deleted", { passId: pass.id });
      continue;
    }
    const content = contentOf(app, pass);
    const fingerprint = JSON.stringify(content);
    if (fingerprint === pass.fingerprint) continue;
    pass.fingerprint = fingerprint;
    pass.updatedAt = now;
    const base = {
      provider: pass.provider,
      passId: pass.id,
      customerId: pass.customerId,
      programId: pass.programId,
      state: content.voided ? ("voided" as const) : ("active" as const),
      at: now,
    };
    const balance = content.voided ? {} : { balance: Object.fromEntries(content.counters.map((c) => [c.counter, c.value])) };
    const ready = content.reward?.ready === true;
    if (pass.provider === "apple") {
      const devices = [...app.store.appleRegistrations.values()].filter((r) => r.passId === pass.id);
      for (const _ of devices) record(app, { ...base, ...balance, kind: "apns" });
      log.debug("pass marked", { passId: pass.id, provider: "apple", devices: devices.length });
    } else {
      const cls = classFingerprint(content);
      if (cls !== pass.classFingerprint && !classesSent.has(googleClassId(pass))) {
        classesSent.add(googleClassId(pass));
        record(app, { ...base, kind: "class" });
      }
      pass.classFingerprint = cls;
      const notify = ready && !pass.rewardReady;
      record(app, { ...base, ...balance, kind: "object", notify });
      log.debug("pass marked", { passId: pass.id, provider: "google", notify });
    }
    pass.rewardReady = ready;
  }
}

export function startWalletScanner(app: App): () => void {
  const timer = setInterval(() => syncWalletPasses(app), scanMs);
  timer.unref();
  return () => clearInterval(timer);
}

// --- Apple Wallet web service ---

/** The pass the device names, when the `Authorization: ApplePass <token>` header is its token. */
function authorizedPass(app: App, authorization: string | undefined, passType: string, serial: string): WalletPassRec {
  requireProvider(app, "apple");
  const token = /^ApplePass (\S+)$/.exec(authorization ?? "")?.[1] ?? "";
  const pass = app.store.walletPasses.get(serial);
  const same = pass !== undefined && pass.authToken.length === token.length && timingSafeEqual(Buffer.from(pass.authToken), Buffer.from(token));
  if (!pass || pass.provider !== "apple" || passType !== applePassType || !same) {
    log.debug("apple auth refused", { known: pass !== undefined });
    throw unauthenticated("invalid pass authorization");
  }
  return pass;
}

export function registerAppleDevice(app: App, authorization: string | undefined, device: string, passType: string, serial: string, pushToken: string): 200 | 201 {
  const pass = authorizedPass(app, authorization, passType, serial);
  const key = `${device}:${pass.id}`;
  const existing = app.store.appleRegistrations.get(key);
  if (existing) {
    existing.pushToken = pushToken;
    log.debug("apple device registered again", { passId: pass.id });
    return 200;
  }
  app.store.appleRegistrations.set(key, { device, passId: pass.id, pushToken, createdAt: app.clock.now() });
  log.info("apple device registered", { passId: pass.id });
  return 201;
}

export function unregisterAppleDevice(app: App, authorization: string | undefined, device: string, passType: string, serial: string): void {
  const pass = authorizedPass(app, authorization, passType, serial);
  const removed = app.store.appleRegistrations.delete(`${device}:${pass.id}`);
  log.info("apple device unregistered", { passId: pass.id, removed });
}

/** Serial numbers of the device's passes changed after the tag; undefined when none (204). */
export function appleSerials(app: App, device: string, passType: string, since: string | undefined): S["ApplePassSerials"] | undefined {
  requireProvider(app, "apple");
  syncWalletPasses(app);
  const after = since !== undefined && /^\d+$/.test(since) ? Number(since) : -1;
  const passes = [...app.store.appleRegistrations.values()]
    .filter((r) => r.device === device && passType === applePassType)
    .map((r) => app.store.walletPasses.get(r.passId))
    .filter((p): p is WalletPassRec => p !== undefined);
  const changed = passes.filter((p) => p.updatedAt > after);
  log.debug("apple serials", { passes: passes.length, changed: changed.length });
  if (changed.length === 0) return undefined;
  return { serialNumbers: changed.map((p) => p.id), lastUpdated: String(Math.max(...passes.map((p) => p.updatedAt))) };
}

/** The current .pkpass with its Last-Modified, or 304 when `If-Modified-Since` is not older. */
export function applePassVersion(
  app: App,
  authorization: string | undefined,
  passType: string,
  serial: string,
  ifModifiedSince: string | undefined,
): { status: 200; bytes: Uint8Array; lastModified: string } | { status: 304 } {
  const pass = authorizedPass(app, authorization, passType, serial);
  syncWalletPasses(app);
  const modified = Math.floor(pass.updatedAt / 1000) * 1000;
  const since = ifModifiedSince === undefined ? Number.NaN : Date.parse(ifModifiedSince);
  if (!Number.isNaN(since) && since >= modified) return { status: 304 };
  return { status: 200, bytes: pkpass(app, pass), lastModified: new Date(modified).toUTCString() };
}

/** Device logs: counted, never stored or written out. */
export function countAppleLog(app: App, logs: readonly string[]): void {
  requireProvider(app, "apple");
  log.debug("apple device log", { entries: logs.length });
}

/** `/_test/wallet-updates`, newest first. */
export function walletUpdates(app: App, customerId: string | undefined): S["TestWalletUpdates"] {
  syncWalletPasses(app);
  const items = app.store.walletUpdates
    .filter((u) => customerId === undefined || u.customerId === customerId)
    .map((u) => ({ ...u, ...(u.balance ? { balance: { ...u.balance } } : {}), at: new Date(u.at).toISOString() }));
  return { items };
}
