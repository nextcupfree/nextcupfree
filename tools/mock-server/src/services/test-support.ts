// /_test/*: seeding businesses and staff sessions for conformance and E2E tests.
import type { App } from "../app.ts";
import { planWith } from "../models/plan.ts";
import { storedHappyHours } from "../models/happy-hours.ts";
import { validateProgramConfig } from "../models/program.ts";
import { setCookie, staffCookie } from "../platform/cookies.ts";
import { invalid, notFound } from "../platform/errors.ts";
import { newCode, newId, newToken } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import type { S, StaffRec } from "../store/store.ts";

const log = logger("test-support");

/** The program example of docs/protocol.md. */
export function exampleProgram(): S["ProgramConfig"] {
  return {
    mechanic: "stamps",
    assetPack: "coffee-classic",
    counters: { stamps: { maxPerOperation: 3, maxPerDay: 5, cooldownMinutes: 0, welcome: 1, carryOver: false } },
    rewards: [{ id: "free-coffee", counter: "stamps", cost: 6, attrs: { public: { title: "Бесплатный кофе" } } }],
  };
}

/** Creates a business on the free plan; seeding ignores quotas. */
export function createTestBusiness(app: App, input: S["TestBusinessInput"]): S["TestBusiness"] {
  const now = app.clock.now();
  const config = input.program ?? exampleProgram();
  validateProgramConfig(config, "program.");
  const businessId = newId("biz");
  app.store.businesses.set(businessId, { id: businessId, name: input.name ?? "Test business", plan: planWith(input.plan), attrs: {}, createdAt: now });
  const locations: S["TestBusiness"]["locations"] = [];
  for (let i = 0; i < (input.locations ?? 1); i++) {
    const locationId = newId("loc");
    app.store.locations.set(locationId, { id: locationId, businessId, name: `Location ${i + 1}`, attrs: {}, createdAt: now, archived: false });
    const registerId = newId("reg");
    const registerCode = newCode(10);
    app.store.registers.set(registerId, { id: registerId, businessId, locationId, name: `Register ${i + 1}`, code: registerCode, attrs: {}, createdAt: now, archived: false });
    locations.push({ locationId, registerId, registerCode });
  }
  const programId = newId("prg");
  app.store.programs.set(programId, {
    id: programId,
    businessId,
    mechanic: config.mechanic,
    ...(config.assetPack !== undefined ? { assetPack: config.assetPack } : {}),
    counters: structuredClone(config.counters),
    rewards: structuredClone(config.rewards),
    ...(config.reminders !== undefined ? { reminders: structuredClone(config.reminders) } : {}),
    ...(config.referral !== undefined ? { referral: structuredClone(config.referral) } : {}),
    ...(config.tiers !== undefined ? { tiers: structuredClone(config.tiers) } : {}),
    ...(config.happyHours !== undefined ? { happyHours: storedHappyHours(config.happyHours) } : {}),
    ...(config.birthday !== undefined ? { birthday: structuredClone(config.birthday) } : {}),
    active: true,
    attrs: {},
    createdAt: now,
  });
  log.info("business seeded", { businessId, locations: locations.length, programId, features: input.plan?.features ?? [] });
  return { businessId, programId, locations };
}

/** Creates a staff member with a session; returns the cookie. */
export function createStaffSession(app: App, input: S["TestStaffSessionInput"], secure: boolean): { staff: StaffRec; cookie: string } {
  const business = app.store.businesses.get(input.businessId);
  if (!business) throw notFound("business");
  for (const [i, id] of (input.locationIds ?? []).entries()) {
    const l = app.store.locations.get(id);
    if (!l || l.businessId !== business.id) throw invalid(`locationIds.${i}`, "location of another business");
  }
  const staff: StaffRec = {
    id: newId("stf"),
    businessId: business.id,
    role: input.role,
    ...(input.locationIds !== undefined ? { locationIds: [...input.locationIds] } : {}),
    displayName: input.role === "owner" ? "Test owner" : "Test cashier",
    locale: "ru",
    attrs: {},
    createdAt: app.clock.now(),
    passkeys: [],
  };
  app.store.staff.set(staff.id, staff);
  return { staff, cookie: startSession(app, staff, secure) };
}

/** Opens a staff session; returns the Set-Cookie value. */
export function startSession(app: App, staff: StaffRec, secure: boolean): string {
  const token = newToken(32);
  app.store.sessions.set(token, { token, staffId: staff.id, createdAt: app.clock.now() });
  log.info("session started", { staffId: staff.id, role: staff.role });
  return setCookie(staffCookie, token, secure);
}
