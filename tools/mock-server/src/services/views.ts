// Protocol shapes of stored records, filtered for the viewer.
import type { App } from "../app.ts";
import { visibleAttrs, type Viewer } from "../models/attrs.ts";
import { statusOf } from "../models/card-import.ts";
import { expiresAt } from "../models/expiry.ts";
import { brandingFeature, effectivePlan, hasFeature, paidPeriodOf, trialOf } from "../models/plan.ts";
import type {
  Attrs,
  BroadcastRec,
  BusinessRec,
  CardImportRec,
  CustomRec,
  CustomerRec,
  ImageRec,
  LocationRec,
  OperationRec,
  PlanPaymentRec,
  ProgramRec,
  RedemptionRec,
  RegisterRec,
  S,
  ScanRec,
  SegmentRec,
  StaffRec,
} from "../store/store.ts";

const iso = (ms: number) => new Date(ms).toISOString();

function withAttrs<T extends object>(obj: T, attrs: Attrs, viewer: Viewer): T & { attrs?: Attrs } {
  const visible = visibleAttrs(attrs, viewer);
  return Object.keys(visible).length ? { ...obj, attrs: visible } : obj;
}

function optional<T extends object>(obj: T, extra: Record<string, unknown>): T {
  const out: Record<string, unknown> = { ...(obj as Record<string, unknown>) };
  for (const [k, v] of Object.entries(extra)) if (v !== undefined) out[k] = v;
  return out as T;
}

/** Push-ready: a working Push subscription on any device of the guest and a Marketing consent of this business. */
export function isPushReady(app: App, customer: CustomerRec): boolean {
  if (!customer.consent) return false;
  return app.store.devicesOfGuest(customer.guestId).some((d) => d.push !== undefined);
}

export function hasPushSubscription(app: App, customer: CustomerRec): boolean {
  return app.store.devicesOfGuest(customer.guestId).some((d) => d.push !== undefined);
}

function balances(c: CustomerRec): S["Balances"] {
  return structuredClone(c.balances);
}

/** `balanceExpiresAt` of a Customer: only counters with `expireAfterDays` and a balance above 0. */
function balanceExpiries(app: App, c: CustomerRec): { balanceExpiresAt?: S["BalanceExpiries"] } {
  const out: S["BalanceExpiries"] = {};
  for (const [programId, counters] of Object.entries(c.balances)) {
    const program = app.store.programs.get(programId);
    if (!program) continue;
    for (const [counter, balance] of Object.entries(counters)) {
      const config = program.counters[counter];
      const at = config && expiresAt(config, balance, c.balanceChangedAt[programId]?.[counter]);
      if (at !== undefined) (out[programId] ??= {})[counter] = iso(at);
    }
  }
  return Object.keys(out).length ? { balanceExpiresAt: out } : {};
}

/** Customer as the guest sees it. */
export function guestCustomer(app: App, c: CustomerRec): S["Customer"] {
  return withAttrs(
    { id: c.id, marker: c.marker, pushReady: isPushReady(app, c), balances: balances(c), ...balanceExpiries(app, c), lastSeenAt: iso(c.lastSeenAt) },
    c.attrs,
    "guest",
  );
}

/** Customer as staff see it (`CustomerEntity`). Register events use the Cashier view. */
export function staffCustomer(app: App, c: CustomerRec, viewer: Viewer = "cashier"): S["CustomerEntity"] {
  return withAttrs(
    {
      id: c.id,
      marker: c.marker,
      pushReady: isPushReady(app, c),
      balances: balances(c),
      ...balanceExpiries(app, c),
      lastSeenAt: iso(c.lastSeenAt),
      marketingConsent: c.consent !== undefined,
      createdAt: iso(c.createdAt),
    },
    c.attrs,
    viewer,
  );
}

/** The business as the guest sees it: the logo only when the effective plan has branding. */
export function publicBusiness(b: BusinessRec, now: number): S["PublicBusiness"] {
  const branding = hasFeature(effectivePlan(b, now), brandingFeature);
  return withAttrs(optional({ id: b.id, name: b.name, branding }, { logoImageId: branding ? b.logoImageId : undefined }), b.attrs, "guest");
}

/** The business for staff: the effective plan, the Trial and the Paid period at `now`. */
export function business(b: BusinessRec, viewer: Viewer, now: number): S["Business"] {
  const t = trialOf(b, now);
  const trial: S["Trial"] = optional({ status: t.status }, { endsAt: t.endsAt === undefined ? undefined : iso(t.endsAt) });
  const p = paidPeriodOf(b, now);
  const paidPeriod: S["PaidPeriod"] = optional({ status: p.status }, { endsAt: p.endsAt === undefined ? undefined : iso(p.endsAt) });
  return withAttrs(
    optional(
      { id: b.id, name: b.name, plan: structuredClone(effectivePlan(b, now)), trial, paidPeriod, createdAt: iso(b.createdAt) },
      { logoImageId: b.logoImageId },
    ),
    b.attrs,
    viewer,
  );
}

export const imageUrl = (id: string) => `/api/v1/images/${id}`;

export function image(i: ImageRec, viewer: Viewer): S["Image"] {
  return withAttrs(
    { id: i.id, contentType: i.contentType, bytes: i.bytes.length, width: i.width, height: i.height, url: imageUrl(i.id), createdAt: iso(i.createdAt) },
    i.attrs,
    viewer,
  );
}

export function program(p: ProgramRec, viewer: Viewer): S["Program"] {
  const rewards = p.rewards.map((r) => withAttrs({ id: r.id, counter: r.counter, cost: r.cost }, r.attrs ?? {}, viewer));
  return withAttrs(
    optional(
      { id: p.id, mechanic: p.mechanic, counters: structuredClone(p.counters), rewards, active: p.active },
      { assetPack: p.assetPack, locationIds: p.locationIds && [...p.locationIds] },
    ),
    p.attrs,
    viewer,
  );
}

/** Program as staff see it; `reminders` only for the Owner. */
export function programEntity(p: ProgramRec, viewer: Viewer): S["ProgramEntity"] {
  const entity: S["ProgramEntity"] = { ...program(p, viewer), createdAt: iso(p.createdAt) };
  if (viewer === "owner" && p.reminders !== undefined) entity.reminders = structuredClone(p.reminders);
  return withAttrs(entity, p.attrs, viewer);
}

export function location(l: LocationRec, viewer: Viewer): S["Location"] {
  return withAttrs(optional({ id: l.id, name: l.name, createdAt: iso(l.createdAt) }, { address: l.address, timezone: l.timezone }), l.attrs, viewer);
}

export function register(r: RegisterRec, viewer: Viewer): S["Register"] {
  return withAttrs({ id: r.id, locationId: r.locationId, name: r.name, code: r.code, createdAt: iso(r.createdAt) }, r.attrs, viewer);
}

/** Staff member; the email only for the Owner and the member themselves. */
export function staffMember(s: StaffRec, viewer: Viewer, self: boolean): S["StaffMember"] {
  return withAttrs(
    optional(
      { id: s.id, role: s.role, displayName: s.displayName, createdAt: iso(s.createdAt) },
      { locationIds: s.locationIds && [...s.locationIds], email: viewer === "owner" || self ? s.email : undefined },
    ),
    s.attrs,
    viewer,
  );
}

export function operation(o: OperationRec): S["Operation"] {
  return optional(
    { id: o.id, customerId: o.customerId, programId: o.programId, counter: o.counter, kind: o.kind, amount: o.amount, createdAt: iso(o.createdAt) },
    { staffId: o.staffId, registerId: o.registerId, reason: o.reason, receiptAmount: o.receiptAmount },
  );
}

export function cardImport(c: CardImportRec, now: number): S["CardImport"] {
  return optional(
    { id: c.id, programId: c.programId, counter: c.counter, amount: c.amount, status: statusOf(c, now), expiresAt: iso(c.expiresAt), createdAt: iso(c.createdAt) },
    { label: c.label, claimedAt: c.claimedAt === undefined ? undefined : iso(c.claimedAt), customerId: c.customerId },
  );
}

/** A Plan payment: `confirmationUrl` only while pending, the period only when succeeded. */
export function planPayment(p: PlanPaymentRec, confirmationUrl: string): S["PlanPayment"] {
  const at = (ms: number | undefined) => (ms === undefined ? undefined : iso(ms));
  return optional(
    { id: p.id, offerId: p.offerId, days: p.days, price: { ...p.price }, status: p.status, staffId: p.staffId, createdAt: iso(p.createdAt) },
    {
      confirmationUrl: p.status === "pending" ? confirmationUrl : undefined,
      paidFrom: at(p.paidFrom),
      paidUntil: at(p.paidUntil),
      settledAt: at(p.settledAt),
    },
  );
}

export function redemption(r: RedemptionRec): S["Redemption"] {
  return optional(
    {
      id: r.id,
      customerId: r.customerId,
      programId: r.programId,
      kind: r.kind,
      counter: r.counter,
      cost: r.cost,
      status: r.status,
      requestedAt: iso(r.requestedAt),
      expiresAt: iso(r.expiresAt),
    },
    {
      rewardId: r.rewardId,
      receiptAmount: r.receiptAmount,
      staffId: r.staffId,
      registerId: r.registerId,
      operationId: r.operationId,
      confirmedAt: r.confirmedAt && iso(r.confirmedAt),
    },
  );
}

export function segment(s: SegmentRec, viewer: Viewer): S["Segment"] {
  return withAttrs({ id: s.id, name: s.name, query: structuredClone(s.query), createdAt: iso(s.createdAt) }, s.attrs, viewer);
}

export function broadcast(b: BroadcastRec, viewer: Viewer): S["Broadcast"] {
  return withAttrs(
    optional(
      { id: b.id, title: b.title, body: b.body, segmentId: b.segmentId, status: b.status, createdAt: iso(b.createdAt) },
      { imageUrl: b.imageUrl, url: b.url, scheduledAt: b.scheduledAt, recipients: b.recipients, delivered: b.delivered },
    ),
    b.attrs,
    viewer,
  );
}

export function custom(c: CustomRec, viewer: Viewer): S["CustomEntity"] {
  return { id: c.id, attrs: visibleAttrs(c.attrs, viewer), createdAt: iso(c.createdAt), updatedAt: iso(c.updatedAt) };
}

export function scan(s: ScanRec): S["Scan"] {
  return { id: s.id, registerId: s.registerId, customerId: s.customerId, marker: s.marker, scannedAt: iso(s.scannedAt) };
}

export function feedScan(app: App, s: ScanRec, viewer: Viewer = "cashier"): S["FeedScan"] {
  const c = app.store.customers.get(s.customerId);
  if (!c) throw new Error(`scan ${s.id} has no customer`);
  return { ...scan(s), customer: staffCustomer(app, c, viewer) };
}

/** Active programs of a business that apply to a location (all locations when undefined). */
export function programsFor(app: App, businessId: string, locationId?: string): ProgramRec[] {
  return app.store
    .activePrograms(businessId)
    .filter((p) => locationId === undefined || p.locationIds === undefined || p.locationIds.includes(locationId));
}

export function card(app: App, c: CustomerRec): S["GuestCard"] {
  const b = app.store.businesses.get(c.businessId);
  if (!b) throw new Error(`customer ${c.id} has no business`);
  return {
    business: publicBusiness(b, app.clock.now()),
    customer: guestCustomer(app, c),
    programs: programsFor(app, b.id).map((p) => program(p, "guest")),
    marketingConsent: c.consent !== undefined,
  };
}

/** All cards of a guest, most recently seen first. */
export function cards(app: App, guestId: string): S["GuestCards"] {
  const list = app.store.customersOfGuest(guestId).sort((a, b) => b.lastSeenAt - a.lastSeenAt);
  return { cards: list.map((c) => card(app, c)) };
}
