// Generic CRUD over core and custom (`x-*`) entities with role rights and plan quotas.
import type { App } from "../app.ts";
import { storedBirthday } from "../models/birthday.ts";
import { isSegmentField } from "../models/broadcast.ts";
import { isTimeZone } from "../models/zoned-time.ts";
import { brandingFeature, effectivePlan, hasFeature, quotaOf } from "../models/plan.ts";
import { storedHappyHours } from "../models/happy-hours.ts";
import { locationScopeChange } from "../models/location-scope.ts";
import { validateProgramConfig } from "../models/program.ts";
import { type Coordinates, coordinatesInRange } from "../models/wallet.ts";
import { Failure, featureNotInPlan, forbidden, invalid, notFound, quotaExceeded } from "../platform/errors.ts";
import { newCode, newId } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import type { Attrs, BusinessRec, S, StaffRec } from "../store/store.ts";
import { cashierSeesCustomer, type StaffCaller, worksIn } from "./access.ts";
import { initialAttrs } from "./attrs.ts";
import { cancelRecipients } from "./broadcasts.ts";
import { checkBroadcastOffer } from "./offers.ts";
import { codeBatchesOf, codeBatchView } from "./bag-codes.ts";
import { cardImportsOf, deleteCardImport } from "./card-imports.ts";
import { createPackType, packTypeView, packView, updatePackType } from "./packs.ts";
import { feedbackOf, patchFeedback } from "./feedback.ts";
import { imagesOf, removeImage } from "./images.ts";
import { planPaymentsOf, planPaymentView } from "./plan-payments.ts";
import { checkCreateFeature, createSurvey, deleteSurvey, responsesOf, responseView, surveysOf, surveyView, updateSurvey } from "./surveys.ts";
import { endPartnership, partnershipsOf, partnerView, updatePartner } from "./partners.ts";
import * as views from "./views.ts";

const log = logger("entities");

/** A stored record of any kind as the CRUD layer sees it. */
type Rec = { id: string; createdAt: number; attrs?: Attrs };

type Kind = {
  /** Records of the business, oldest first (archived ones excluded). */
  all(app: App, businessId: string): Rec[];
  view(app: App, rec: Rec, caller: StaffCaller): unknown;
  /** Whether a Cashier may read the kind at all, and a record. */
  cashierList: boolean;
  cashierReads(app: App, rec: Rec, caller: StaffCaller): boolean;
  /** Whether attrs may be changed through `PATCH .../attrs`. */
  hasAttrs: boolean;
  /** Lists newest first instead of oldest first. */
  newestFirst?: boolean;
  /** Checked before the body is validated (a plan feature is refused first). */
  beforeCreate?(app: App, caller: StaffCaller): void;
  create?(app: App, caller: StaffCaller, input: Record<string, unknown>): Rec;
  update?(app: App, caller: StaffCaller, rec: Rec, patch: Record<string, unknown>): void;
  remove?(app: App, caller: StaffCaller, rec: Rec): void;
  inputSchema?: string;
  patchSchema?: string;
};

// Stable sort: records created in the same millisecond keep insertion order.
const sortByCreated = <T extends Rec>(list: T[]): T[] => list.sort((a, b) => a.createdAt - b.createdAt);
const ofBusiness = <T extends { businessId: string }>(map: Map<string, T>, businessId: string) =>
  [...map.values()].filter((r) => r.businessId === businessId);

function quota(app: App, business: BusinessRec, name: string, used: number): void {
  const limit = quotaOf(effectivePlan(business, app.clock.now()), name);
  if (limit !== undefined && used >= limit) {
    log.warn("quota exceeded", { businessId: business.id, quota: name, limit });
    throw quotaExceeded(name, limit);
  }
}

function locationOf(app: App, businessId: string, id: unknown, field: string): string {
  const l = typeof id === "string" ? app.store.locations.get(id) : undefined;
  if (!l || l.businessId !== businessId || l.archived) throw notFound(`location (${field})`);
  return l.id;
}

function locationIdsOf(app: App, businessId: string, ids: unknown, field: string): string[] | undefined {
  if (ids === undefined) return undefined;
  if (Array.isArray(ids) && ids.length === 0) throw invalid(field, `${field} must name at least one Location; omit it for all Locations`);
  return (ids as string[]).map((id, i) => locationOf(app, businessId, id, `${field}.${i}`));
}

/** Applies a PATCH `locationIds` to a Program or Staff record: absent keeps, `null` = all Locations, a list replaces. */
function patchLocationIds(app: App, businessId: string, rec: { locationIds?: string[] }, patch: Record<string, unknown>, kind: string): void {
  const change = locationScopeChange(patch);
  log.debug("locations patch", { kind, result: change.kind });
  if (change.kind === "keep") return;
  if (change.kind === "all") {
    delete rec.locationIds;
    return;
  }
  rec.locationIds = change.ids.map((id, i) => locationOf(app, businessId, id, `locationIds.${i}`));
}

function registerHasHistory(app: App, registerId: string): boolean {
  for (const s of app.store.scans.values()) if (s.registerId === registerId) return true;
  for (const o of app.store.operations.values()) if (o.registerId === registerId) return true;
  for (const r of app.store.redemptions.values()) if (r.registerId === registerId) return true;
  for (const e of app.store.packEntries.values()) if (e.registerId === registerId) return true;
  return false;
}

const set = <T extends object>(rec: T, patch: Record<string, unknown>, keys: string[]) => {
  for (const k of keys) if (patch[k] !== undefined) (rec as Record<string, unknown>)[k] = patch[k];
};

/** Coordinates of a Location: latitude −90…90, longitude −180…180; `null` clears them. */
function checkCoordinates(value: unknown): void {
  if (value === undefined || value === null) return;
  if (!coordinatesInRange(value as Coordinates)) throw invalid("coordinates", "coordinates are out of range", { reason: "range" });
}

function checkTimeZone(value: unknown): void {
  if (value !== undefined && !isTimeZone(value as string)) throw invalid("timezone", "timezone must be an IANA time zone");
}

/** A Segment selects Customers: `dataset: customers` and filters on the fields of the customer list. */
function checkSegmentQuery(query: unknown): void {
  if (query === undefined) return;
  const q = query as S["Query"];
  if (q.dataset !== "customers") throw invalid("query.dataset", "a segment selects customers");
  for (const f of q.filters ?? []) {
    if (!isSegmentField(f.field)) throw invalid("query.filters", `segments cannot filter on ${f.field}`);
  }
}

/** A survey of the business named by a broadcast; NOT_FOUND otherwise. */
function surveyOf(app: App, businessId: string, id: unknown): void {
  if (id === undefined) return;
  const s = typeof id === "string" ? app.store.surveys.get(id) : undefined;
  if (!s || s.businessId !== businessId) throw notFound("survey");
}

const kinds: Record<string, Kind> = {
  business: {
    all: (app, businessId) => [...app.store.businesses.values()].filter((b) => b.id === businessId),
    view: (app, rec, c) => views.business(rec as BusinessRec, c.viewer, app.clock.now()),
    cashierList: true,
    cashierReads: () => true,
    hasAttrs: true,
    patchSchema: "BusinessPatch",
    update: (app, c, rec, patch) => {
      const logo = patch["logoImageId"];
      if (typeof logo === "string") {
        if (!hasFeature(effectivePlan(c.business, app.clock.now()), brandingFeature)) throw featureNotInPlan(brandingFeature);
        if (app.store.images.get(logo)?.businessId !== c.business.id) throw invalid("logoImageId", "logoImageId must be an image of this business");
      }
      set(rec, patch, ["name", "logoImageId"]);
      if (logo === null) delete (rec as BusinessRec).logoImageId;
    },
  },

  image: {
    all: (app, businessId) => imagesOf(app, businessId),
    view: (app, rec, c) => views.image(app.store.images.get(rec.id) ?? (rec as never), c.viewer),
    cashierList: false,
    cashierReads: () => false,
    hasAttrs: true,
    remove: (app, _c, rec) => removeImage(app, rec.id),
  },

  "card-import": {
    all: (app, businessId) => cardImportsOf(app, businessId),
    view: (app, rec) => views.cardImport(app.store.cardImports.get(rec.id) ?? (rec as never), app.clock.now()),
    cashierList: false,
    cashierReads: () => false,
    hasAttrs: false,
    remove: (app, _c, rec) => deleteCardImport(app, rec.id),
  },

  "code-batch": {
    all: (app, businessId) => codeBatchesOf(app, businessId),
    view: (app, rec) => codeBatchView(app, app.store.codeBatches.get(rec.id) ?? (rec as never)),
    cashierList: false,
    cashierReads: () => false,
    hasAttrs: false,
  },

  "pack-type": {
    all: (app, businessId) => ofBusiness(app.store.packTypes, businessId),
    view: (app, rec) => packTypeView(app.store.packTypes.get(rec.id) ?? (rec as never)),
    cashierList: true,
    cashierReads: () => true,
    hasAttrs: false,
    inputSchema: "PackTypeInput",
    patchSchema: "PackTypePatch",
    create: (app, c, input) => createPackType(app, c, input as S["PackTypeInput"]),
    update: (app, _c, rec, patch) => updatePackType(app, rec.id, patch as S["PackTypePatch"]),
    // Sold packs refer to it: turned off, not deleted.
    remove: (app, _c, rec) => updatePackType(app, rec.id, { active: false }),
  },

  // Changed only by the pack commands.
  "prepaid-pack": {
    all: (app, businessId) => ofBusiness(app.store.packs, businessId),
    view: (app, rec) => packView(app.store.packs.get(rec.id) ?? (rec as never)),
    cashierList: false,
    cashierReads: () => false,
    hasAttrs: false,
    newestFirst: true,
  },

  feedback: {
    all: (app, businessId) => feedbackOf(app, businessId),
    view: (app, rec) => views.feedback(app.store.feedback.get(rec.id) ?? (rec as never)),
    cashierList: false,
    cashierReads: () => false,
    hasAttrs: false,
    newestFirst: true,
    patchSchema: "FeedbackPatch",
    update: (app, _c, rec, patch) => patchFeedback(app, rec.id, patch as S["FeedbackPatch"]),
    remove: (app, _c, rec) => void app.store.feedback.delete(rec.id),
  },

  survey: {
    all: (app, businessId) => surveysOf(app, businessId),
    view: (app, rec) => surveyView(app, app.store.surveys.get(rec.id) ?? (rec as never)),
    cashierList: false,
    cashierReads: () => false,
    hasAttrs: false,
    newestFirst: true,
    inputSchema: "SurveyInput",
    patchSchema: "SurveyPatch",
    beforeCreate: (app, c) => checkCreateFeature(app, c),
    create: (app, c, input) => createSurvey(app, c, input as S["SurveyInput"]),
    update: (app, c, rec, patch) => updateSurvey(app, c, rec.id, patch as S["SurveyPatch"]),
    remove: (app, _c, rec) => deleteSurvey(app, rec.id),
  },

  "survey-response": {
    all: (app, businessId) => responsesOf(app, businessId),
    view: (app, rec) => responseView(app.store.surveyResponses.get(rec.id) ?? (rec as never)),
    cashierList: false,
    cashierReads: () => false,
    hasAttrs: false,
    newestFirst: true,
    remove: (app, _c, rec) => void app.store.surveyResponses.delete(rec.id),
  },

  // One Partnership, seen from the caller's business; created only by `partnerInvite.accept`.
  partner: {
    all: (app, businessId) => partnershipsOf(app, businessId),
    view: (app, rec, c) => partnerView(app, app.store.partnerships.get(rec.id) ?? (rec as never), c.business.id),
    cashierList: false,
    cashierReads: () => false,
    hasAttrs: false,
    patchSchema: "PartnerPatch",
    update: (app, c, rec, patch) => updatePartner(app, c, rec.id, patch as S["PartnerPatch"]),
    remove: (app, c, rec) => endPartnership(app, c, rec.id),
  },

  "plan-payment": {
    all: (app, businessId) => planPaymentsOf(app, businessId),
    view: (app, rec) => planPaymentView(app, app.store.planPayments.get(rec.id) ?? (rec as never)),
    cashierList: false,
    cashierReads: () => false,
    hasAttrs: false,
  },

  location: {
    all: (app, businessId) => ofBusiness(app.store.locations, businessId).filter((l) => !l.archived),
    view: (_app, rec, c) => views.location(rec as never, c.viewer),
    cashierList: true,
    cashierReads: (_app, rec, c) => worksIn(c.staff, rec.id),
    hasAttrs: true,
    inputSchema: "LocationInput",
    patchSchema: "LocationPatch",
    create: (app, c, input) => {
      checkTimeZone(input["timezone"]);
      checkCoordinates(input["coordinates"]);
      quota(app, c.business, "locations.max", app.store.activeLocations(c.business.id).length);
      const rec = {
        id: newId("loc"),
        businessId: c.business.id,
        name: input["name"] as string,
        ...(input["address"] !== undefined ? { address: input["address"] as string } : {}),
        ...(input["timezone"] !== undefined ? { timezone: input["timezone"] as string } : {}),
        ...(input["coordinates"] !== undefined ? { coordinates: { ...(input["coordinates"] as Coordinates) } } : {}),
        attrs: initialAttrs(app, c.business.id, "location", c.viewer, input["attrs"]),
        createdAt: app.clock.now(),
        archived: false,
      };
      app.store.locations.set(rec.id, rec);
      return rec;
    },
    update: (app, _c, rec, patch) => {
      checkTimeZone(patch["timezone"]);
      checkCoordinates(patch["coordinates"]);
      set(rec, patch, ["name", "address", "timezone"]);
      const loc = app.store.locations.get(rec.id);
      if (loc && patch["coordinates"] === null) delete loc.coordinates;
      else if (loc && patch["coordinates"] !== undefined) loc.coordinates = { ...(patch["coordinates"] as Coordinates) };
    },
    remove: (app, _c, rec) => {
      const registers = [...app.store.registers.values()].filter((r) => r.locationId === rec.id);
      const history = registers.some((r) => r.archived || registerHasHistory(app, r.id));
      const loc = app.store.locations.get(rec.id);
      if (history && loc) {
        loc.archived = true;
        for (const r of registers) r.archived = true;
        log.info("location archived", { id: rec.id, registers: registers.length });
        return;
      }
      for (const r of registers) app.store.registers.delete(r.id);
      app.store.locations.delete(rec.id);
    },
  },

  register: {
    all: (app, businessId) => ofBusiness(app.store.registers, businessId).filter((r) => !r.archived),
    view: (_app, rec, c) => views.register(rec as never, c.viewer),
    cashierList: true,
    cashierReads: (app, rec, c) => worksIn(c.staff, app.store.registers.get(rec.id)?.locationId ?? ""),
    hasAttrs: true,
    inputSchema: "RegisterInput",
    patchSchema: "RegisterPatch",
    create: (app, c, input) => {
      const locationId = locationOf(app, c.business.id, input["locationId"], "locationId");
      quota(app, c.business, "registers.max", app.store.activeRegisters(c.business.id).length);
      const rec = {
        id: newId("reg"),
        businessId: c.business.id,
        locationId,
        name: input["name"] as string,
        code: newCode(10),
        attrs: initialAttrs(app, c.business.id, "register", c.viewer, input["attrs"]),
        createdAt: app.clock.now(),
        archived: false,
      };
      app.store.registers.set(rec.id, rec);
      return rec;
    },
    update: (app, c, rec, patch) => {
      const r = app.store.registers.get(rec.id);
      if (!r) return;
      if (patch["locationId"] !== undefined) r.locationId = locationOf(app, c.business.id, patch["locationId"], "locationId");
      set(r, patch, ["name"]);
      if (patch["regenerateCode"] === true) {
        r.code = newCode(10);
        log.info("register code regenerated", { id: r.id });
      }
    },
    remove: (app, _c, rec) => {
      const r = app.store.registers.get(rec.id);
      if (r && registerHasHistory(app, r.id)) {
        r.archived = true;
        log.info("register archived", { id: r.id });
      } else app.store.registers.delete(rec.id);
    },
  },

  staff: {
    all: (app, businessId) => ofBusiness(app.store.staff, businessId),
    view: (_app, rec, c) => views.staffMember(rec as StaffRec, c.viewer, rec.id === c.staff.id),
    cashierList: false,
    cashierReads: (_app, rec, c) => rec.id === c.staff.id,
    hasAttrs: true,
    patchSchema: "StaffPatch",
    update: (app, c, rec, patch) => {
      const s = rec as StaffRec;
      if (s.id !== c.staff.id && patch["locale"] !== undefined) {
        log.debug("locale of another staff member refused", { viewer: c.viewer });
        throw forbidden("only the staff member changes their own locale");
      }
      if (s.id !== c.staff.id && patch["lowRatingEmails"] !== undefined) {
        log.debug("low rating emails of another staff member refused", { viewer: c.viewer });
        throw forbidden("only the Owner themselves changes their low rating emails");
      }
      if (s.id !== c.staff.id && patch["weeklyEmails"] !== undefined) {
        log.debug("weekly email of another staff member refused", { viewer: c.viewer });
        throw forbidden("only the Owner themselves changes their weekly email");
      }
      if (s.id === c.staff.id && patch["role"] !== undefined && patch["role"] !== s.role) throw invalid("role", "the Owner cannot change their own role");
      patchLocationIds(app, c.business.id, s, patch, "staff");
      set(s, patch, ["role", "displayName", "locale", "lowRatingEmails", "weeklyEmails"]);
    },
    remove: (app, c, rec) => {
      const s = rec as StaffRec;
      if (s.id === c.staff.id) throw forbidden("the Owner cannot delete themselves");
      if (s.role !== "cashier") throw forbidden("only a Cashier can be deleted");
      app.store.staff.delete(s.id);
      for (const [token, session] of app.store.sessions) if (session.staffId === s.id) app.store.sessions.delete(token);
    },
  },

  program: {
    all: (app, businessId) => ofBusiness(app.store.programs, businessId),
    view: (_app, rec, c) => views.programEntity(rec as never, c.viewer),
    cashierList: true,
    cashierReads: () => true,
    hasAttrs: true,
    inputSchema: "ProgramInput",
    patchSchema: "ProgramPatch",
    create: (app, c, input) => {
      const config = input as unknown as S["ProgramInput"];
      validateProgramConfig(config);
      const locationIds = locationIdsOf(app, c.business.id, input["locationIds"], "locationIds");
      const active = config.active !== false;
      if (active) quota(app, c.business, "programs.max", app.store.activePrograms(c.business.id).length);
      const rec = {
        id: newId("prg"),
        businessId: c.business.id,
        mechanic: config.mechanic,
        ...(config.assetPack !== undefined ? { assetPack: config.assetPack } : {}),
        counters: structuredClone(config.counters),
        rewards: structuredClone(config.rewards),
        ...(config.reminders !== undefined ? { reminders: structuredClone(config.reminders) } : {}),
        ...(config.referral !== undefined ? { referral: structuredClone(config.referral) } : {}),
        ...(config.tiers !== undefined ? { tiers: structuredClone(config.tiers) } : {}),
        ...(config.happyHours !== undefined ? { happyHours: storedHappyHours(config.happyHours) } : {}),
        ...(config.birthday !== undefined ? { birthday: storedBirthday(config.birthday) } : {}),
        active,
        ...(locationIds !== undefined ? { locationIds } : {}),
        attrs: initialAttrs(app, c.business.id, "program", c.viewer, input["attrs"]),
        createdAt: app.clock.now(),
      };
      app.store.programs.set(rec.id, rec);
      return rec;
    },
    update: (app, c, rec, patch) => {
      const p = app.store.programs.get(rec.id);
      if (!p) return;
      const counters = (patch["counters"] as S["ProgramConfig"]["counters"] | undefined) ?? p.counters;
      const rewards = (patch["rewards"] as S["Reward"][] | undefined) ?? p.rewards;
      const reminders = (patch["reminders"] as S["Reminders"] | undefined) ?? p.reminders;
      // `null` turns referrals, tiers, happy hours or the birthday bonus off; absent keeps them.
      const referral = "referral" in patch ? ((patch["referral"] as S["ReferralConfig"] | null) ?? undefined) : p.referral;
      const tiers = "tiers" in patch ? ((patch["tiers"] as S["TiersConfig"] | null) ?? undefined) : p.tiers;
      const happyHours = "happyHours" in patch ? ((patch["happyHours"] as S["HappyHoursConfig"] | null) ?? undefined) : p.happyHours;
      const birthday = "birthday" in patch ? ((patch["birthday"] as S["BirthdayConfig"] | null) ?? undefined) : p.birthday;
      validateProgramConfig({ counters, rewards, ...(reminders === undefined ? {} : { reminders }), referral, tiers, happyHours, birthday });
      if (patch["active"] === true && !p.active) quota(app, c.business, "programs.max", app.store.activePrograms(c.business.id).length);
      patchLocationIds(app, c.business.id, p, patch, "program");
      p.counters = structuredClone(counters);
      p.rewards = structuredClone(rewards);
      if (reminders !== undefined) p.reminders = structuredClone(reminders);
      if (referral === undefined) delete p.referral;
      else p.referral = structuredClone(referral);
      if (tiers === undefined) delete p.tiers;
      else p.tiers = structuredClone(tiers);
      if (happyHours === undefined) delete p.happyHours;
      else p.happyHours = storedHappyHours(happyHours);
      if (birthday === undefined) delete p.birthday;
      else p.birthday = storedBirthday(birthday);
      set(p, patch, ["mechanic", "assetPack", "active"]);
    },
    remove: (app, _c, rec) => {
      const p = app.store.programs.get(rec.id);
      if (p) p.active = false;
      log.info("program deactivated", { id: rec.id });
    },
  },

  customer: {
    all: (app, businessId) => ofBusiness(app.store.customers, businessId),
    view: (app, rec, c) => views.staffCustomer(app, rec as never, c.viewer),
    cashierList: true,
    cashierReads: (app, rec, c) => cashierSeesCustomer(app, c.staff, rec as never),
    hasAttrs: true,
  },

  segment: {
    all: (app, businessId) => ofBusiness(app.store.segments, businessId),
    view: (_app, rec, c) => views.segment(rec as never, c.viewer),
    cashierList: false,
    cashierReads: () => false,
    hasAttrs: true,
    inputSchema: "SegmentInput",
    patchSchema: "SegmentPatch",
    create: (app, c, input) => {
      checkSegmentQuery(input["query"]);
      const rec = {
        id: newId("seg"),
        businessId: c.business.id,
        name: input["name"] as string,
        query: structuredClone(input["query"]) as S["Query"],
        attrs: initialAttrs(app, c.business.id, "segment", c.viewer, input["attrs"]),
        createdAt: app.clock.now(),
      };
      app.store.segments.set(rec.id, rec);
      return rec;
    },
    update: (_app, _c, rec, patch) => {
      checkSegmentQuery(patch["query"]);
      set(rec, patch, ["name", "query"]);
    },
    remove: (app, _c, rec) => {
      for (const b of app.store.broadcasts.values()) {
        if (b.segmentId === rec.id) throw invalid("id", "a broadcast uses this segment");
      }
      app.store.segments.delete(rec.id);
    },
  },

  broadcast: {
    all: (app, businessId) => ofBusiness(app.store.broadcasts, businessId),
    view: (_app, rec, c) => views.broadcast(rec as never, c.viewer),
    cashierList: false,
    cashierReads: () => false,
    hasAttrs: true,
    inputSchema: "BroadcastInput",
    patchSchema: "BroadcastPatch",
    create: (app, c, input) => {
      const segment = app.store.segments.get(input["segmentId"] as string);
      if (!segment || segment.businessId !== c.business.id) throw notFound("segment");
      surveyOf(app, c.business.id, input["surveyId"]);
      if (input["offer"] !== undefined) checkBroadcastOffer(app, c.business.id, input["offer"] as S["BroadcastOffer"]);
      const rec = {
        id: newId("brc"),
        businessId: c.business.id,
        title: input["title"] as string,
        body: input["body"] as string,
        segmentId: segment.id,
        status: "draft" as const,
        attrs: initialAttrs(app, c.business.id, "broadcast", c.viewer, input["attrs"]),
        createdAt: app.clock.now(),
      };
      set(rec, input, ["imageUrl", "url", "scheduledAt", "surveyId", "offer"]);
      app.store.broadcasts.set(rec.id, rec);
      return rec;
    },
    update: (app, c, rec, patch) => {
      const b = app.store.broadcasts.get(rec.id);
      if (!b) return;
      if (patch["status"] !== undefined) {
        if (Object.keys(patch).length > 1) throw invalid("status", "cancel a broadcast without other changes");
        if (b.status !== "draft" && b.status !== "queued") throw invalid("status", "only a draft or queued broadcast can be cancelled");
        b.status = "cancelled";
        cancelRecipients(app, b.id);
        return;
      }
      if (b.status !== "draft") throw invalid("status", "only a draft broadcast can be changed");
      if (patch["segmentId"] !== undefined) {
        const segment = app.store.segments.get(patch["segmentId"] as string);
        if (!segment || segment.businessId !== c.business.id) throw notFound("segment");
      }
      if (patch["surveyId"] !== null) surveyOf(app, c.business.id, patch["surveyId"]);
      if (patch["offer"] !== undefined && patch["offer"] !== null) checkBroadcastOffer(app, c.business.id, patch["offer"] as S["BroadcastOffer"]);
      set(b, patch, ["title", "body", "imageUrl", "url", "segmentId", "scheduledAt", "surveyId", "offer"]);
      const cleared = (["imageUrl", "url", "scheduledAt", "surveyId", "offer"] as const).filter((k) => patch[k] === null);
      for (const k of cleared) delete b[k];
      log.debug("broadcast updated", { id: b.id, fields: Object.keys(patch), cleared });
    },
    remove: (app, _c, rec) => {
      const b = app.store.broadcasts.get(rec.id);
      if (b && b.status !== "draft") throw invalid("status", "only a draft broadcast can be deleted");
      app.store.broadcasts.delete(rec.id);
    },
  },

  operation: {
    all: (app, businessId) => ofBusiness(app.store.operations, businessId),
    view: (app, rec) => views.operation(app.store.operations.get(rec.id) ?? (rec as never)),
    cashierList: true,
    cashierReads: (app, rec, c) => {
      const customer = app.store.customers.get(app.store.operations.get(rec.id)?.customerId ?? "");
      return customer !== undefined && cashierSeesCustomer(app, c.staff, customer);
    },
    hasAttrs: false,
  },

  redemption: {
    all: (app, businessId) => ofBusiness(app.store.redemptions, businessId).map((r) => ({ ...r, createdAt: r.requestedAt })),
    view: (app, rec) => views.redemption(app.store.redemptions.get(rec.id) ?? (rec as never)),
    cashierList: true,
    cashierReads: (app, rec, c) => {
      const customer = app.store.customers.get(app.store.redemptions.get(rec.id)?.customerId ?? "");
      return customer !== undefined && cashierSeesCustomer(app, c.staff, customer);
    },
    hasAttrs: false,
  },
};

function customKind(kind: string): Kind {
  return {
    all: (app, businessId) => ofBusiness(app.store.custom, businessId).filter((r) => r.kind === kind),
    view: (app, rec, c) => views.custom(app.store.custom.get(rec.id) ?? (rec as never), c.viewer),
    cashierList: true,
    cashierReads: () => true,
    hasAttrs: true,
    inputSchema: "CustomEntityInput",
    create: (app, c, input) => {
      const now = app.clock.now();
      const rec = { id: newId("x"), businessId: c.business.id, kind, attrs: initialAttrs(app, c.business.id, kind, c.viewer, input["attrs"]), createdAt: now, updatedAt: now };
      app.store.custom.set(rec.id, rec);
      return rec;
    },
    remove: (app, _c, rec) => void app.store.custom.delete(rec.id),
  };
}

export function kindOf(kind: string): Kind {
  const k = kind.startsWith("x-") ? customKind(kind) : kinds[kind];
  if (!k) throw invalid("kind", `unknown kind ${kind}`);
  return k;
}

function assertCashierList(k: Kind, caller: StaffCaller, kind: string): void {
  if (caller.viewer === "cashier" && !k.cashierList) throw forbidden(`a Cashier may not list ${kind}`);
}

/** One record of the caller's business that the caller may read. */
export function findEntity(app: App, caller: StaffCaller, kind: string, id: string): { k: Kind; rec: Rec } {
  const k = kindOf(kind);
  const rec = k.all(app, caller.business.id).find((r) => r.id === id);
  if (!rec) throw notFound(kind);
  if (caller.viewer === "cashier" && !k.cashierReads(app, rec, caller)) throw forbidden(`a Cashier may not read this ${kind}`);
  return { k, rec };
}

export function listEntities(app: App, caller: StaffCaller, kind: string): unknown[] {
  const k = kindOf(kind);
  assertCashierList(k, caller, kind);
  const sorted = sortByCreated(k.all(app, caller.business.id));
  if (k.newestFirst) sorted.reverse();
  const recs = sorted.filter((r) => caller.viewer === "owner" || k.cashierReads(app, r, caller));
  log.debug("list", { kind, count: recs.length, viewer: caller.viewer });
  return recs.map((r) => k.view(app, r, caller));
}

export function getEntity(app: App, caller: StaffCaller, kind: string, id: string): unknown {
  const { k, rec } = findEntity(app, caller, kind, id);
  return k.view(app, rec, caller);
}

function requireOwner(caller: StaffCaller, action: string): void {
  if (caller.viewer !== "owner") throw forbidden(`only the Owner may ${action}`);
}

export function createEntity(app: App, caller: StaffCaller, kind: string, body: unknown): unknown {
  requireOwner(caller, "create entities");
  const k = kindOf(kind);
  if (!k.create || !k.inputSchema) throw forbidden(`${kind} cannot be created through CRUD`);
  k.beforeCreate?.(app, caller);
  if (body === undefined) throw invalid("body", "request body is required");
  app.contract.validate(k.inputSchema, body);
  const rec = k.create(app, caller, body as Record<string, unknown>);
  log.info("created", { kind, id: rec.id });
  return k.view(app, rec, caller);
}

/** Fields a Cashier may change: only `locale`, only of themselves (docs/protocol.md «Языки»). */
const cashierPatchable: Record<string, readonly string[]> = { staff: ["locale"] };

export function updateEntity(app: App, caller: StaffCaller, kind: string, id: string, body: unknown): unknown {
  if (caller.viewer !== "owner") {
    const allowed = cashierPatchable[kind] ?? [];
    const fields = body !== null && typeof body === "object" && !Array.isArray(body) ? Object.keys(body) : undefined;
    if (fields === undefined || fields.length === 0 || fields.some((f) => !allowed.includes(f))) requireOwner(caller, "change entities");
  }
  const k = kindOf(kind);
  if (!k.update || !k.patchSchema) throw forbidden(`${kind} has no core fields to change`);
  if (body === undefined) throw invalid("body", "request body is required");
  app.contract.validate(k.patchSchema, body);
  const { rec } = findEntity(app, caller, kind, id);
  k.update(app, caller, rec, body as Record<string, unknown>);
  log.info("updated", { kind, id, fields: Object.keys(body as object) });
  return k.view(app, findEntity(app, caller, kind, id).rec, caller);
}

export function deleteEntity(app: App, caller: StaffCaller, kind: string, id: string): void {
  requireOwner(caller, "delete entities");
  const k = kindOf(kind);
  if (!k.remove) throw forbidden(`${kind} cannot be deleted through CRUD`);
  const { rec } = findEntity(app, caller, kind, id);
  k.remove(app, caller, rec);
  log.info("deleted", { kind, id });
}

/** The live attrs object of a record (the redemption list copies records, so look it up again). */
export function attrsOf(app: App, kind: string, id: string): { attrs: Attrs; touch: () => void } {
  if (kind.startsWith("x-")) {
    const rec = app.store.custom.get(id);
    if (!rec) throw notFound(kind);
    return { attrs: rec.attrs, touch: () => (rec.updatedAt = app.clock.now()) };
  }
  const maps: Record<string, Map<string, { attrs: Attrs }>> = {
    business: app.store.businesses,
    location: app.store.locations,
    register: app.store.registers,
    staff: app.store.staff,
    program: app.store.programs,
    customer: app.store.customers,
    segment: app.store.segments,
    broadcast: app.store.broadcasts,
    image: app.store.images,
  };
  const rec = maps[kind]?.get(id);
  if (!rec) throw new Failure("FORBIDDEN", `${kind} has no attrs`);
  return { attrs: rec.attrs, touch: () => {} };
}
