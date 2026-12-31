import type { CreatePaymentIntentInput, GatewayPaymentIntent, GatewayPaymentMethod, OffSessionChargeInput, PaymentGateway, PropertyContact, PickupPhoto, Store, TermsAcceptance } from "../src/domain/ports";
import { ACTIVE_STATUSES, type AuditEntry, type DiscountCode, type Booking, type BookingStatus, type Property, type RefundRequest, type RepeatPlan, type Review, type UserRecord } from "../src/domain/types";
import { AppError } from "../src/domain/errors";
import { assertMoveOutRoom, type CapacityLimits } from "../src/domain/capacity";
import type { Caller, Ctx } from "../src/services/context";
import { TERMS } from "../src/config";

const clone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

/** Same contract as FirestoreStore. JS is single-threaded, so each method is atomic. */
export class MemoryStore implements Store {
  users = new Map<string, UserRecord>();
  properties = new Map<string, Property>();
  bookings = new Map<string, Booking>();
  nights = new Map<string, { stops: number; bags: number }>();
  unitNights = new Map<string, string>();
  refunds = new Map<string, RefundRequest>();
  refundLedger = new Set<string>();
  events = new Map<string, { status: "processing" | "done"; claimedAt: string }>();
  auditLog: AuditEntry[] = [];
  photos = new Map<string, PickupPhoto>();
  discounts = new Map<string, DiscountCode>();
  acceptances: (TermsAcceptance & { id?: string })[] = [];

  private unitKey(b: Booking) {
    return `${b.serviceDate}|${b.propertyId}|${(b.buildingLabel || "-").toUpperCase()}|${b.unitLabel.toUpperCase()}|${b.uid}`;
  }

  closedNights: Record<string, string> = {};
  repeatOn = true;
  visits = new Map<string, { date: string; visitors: number; returning: number; sources: Record<string, number>; devices?: Record<string, number> }>();
  async countVisit(date: string, source: string, returning: boolean, device?: "phone" | "computer") {
    const v: { date: string; visitors: number; returning: number; sources: Record<string, number>; devices?: Record<string, number> } = this.visits.get(date) ?? { date, visitors: 0, returning: 0, sources: {} };
    if (device) v.devices = { ...(v.devices ?? {}), [device]: (v.devices?.[device] ?? 0) + 1 };
    v.visitors++;
    if (returning) v.returning++;
    v.sources[source] = (v.sources[source] ?? 0) + 1;
    this.visits.set(date, v);
  }
  async uncountVisit(date: string, source: string, returning: boolean) {
    const v = this.visits.get(date);
    if (!v) return;
    v.visitors = Math.max(0, v.visitors - 1);
    if (returning) v.returning = Math.max(0, v.returning - 1);
    v.sources[source] = Math.max(0, (v.sources[source] ?? 0) - 1);
  }
  async listVisitDays(n: number) { return [...this.visits.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, n).map(clone); }
  contacts = new Map<string, PropertyContact>();
  async listBookingsBetween(from: string, to: string) { return [...this.bookings.values()].filter((b) => b.serviceDate >= from && b.serviceDate <= to).map(clone); }
  async getPropertyContact(id: string) { return clone(this.contacts.get(id) ?? null); }
  async markPropertyReportSent(id: string, month: string, at: string) {
    const c = this.contacts.get(id) ?? {};
    this.contacts.set(id, { ...c, reportsSent: { ...(c.reportsSent ?? {}), [month]: at } });
  }
  repeatPlans = new Map<string, RepeatPlan>();
  async repeatPickupsEnabled() { return this.repeatOn; }
  async getRepeatPlan(uid: string) { return clone(this.repeatPlans.get(uid) ?? null); }
  async putRepeatPlan(p: RepeatPlan) { this.repeatPlans.set(p.uid, clone(p)); }
  async patchRepeatPlan(uid: string, patch: Partial<RepeatPlan>) {
    const p = this.repeatPlans.get(uid);
    if (p) this.repeatPlans.set(uid, { ...p, ...clone(patch) });
  }
  async deleteRepeatPlan(uid: string) { this.repeatPlans.delete(uid); }
  async listActiveRepeatPlans() { return [...this.repeatPlans.values()].filter((p) => p.status === "active").map(clone); }
  async ownerClosedNights() { return { ...this.closedNights }; }
  async getUser(uid: string) { return clone(this.users.get(uid) ?? null); }
  async recordTermsAcceptance(rec: TermsAcceptance, id?: string) {
    if (id && this.acceptances.some((a) => a.id === id)) return;
    this.acceptances.push({ ...rec, id });
  }
  async setRegistrationTerms(uid: string, version: string, acceptedAt: string) {
    const u = this.users.get(uid)!;
    u.registrationTerms = { version, acceptedAt };
  }
  async setStripeCustomerIdIfMissing(uid: string, id: string, live = false) {
    const u = this.users.get(uid)!;
    const field = live ? "stripeCustomerIdLive" : "stripeCustomerId";
    if (!u[field]) u[field] = id;
    return u[field]!;
  }
  async getProperty(id: string) { return clone(this.properties.get(id) ?? null); }

  /** Move-out cleanouts per night (kept apart from nights so older tests' expectations stay the same). */
  moveOutNights = new Map<string, number>();
  private bumpMoveOut(b: Booking, date: string, by: number) {
    if (b.moveOut) this.moveOutNights.set(date, Math.max(0, (this.moveOutNights.get(date) ?? 0) + by));
  }
  async reserveBooking(b: Booking, limits: CapacityLimits) {
    if (this.bookings.has(b.id)) throw new AppError("already-exists", "exists");
    if (this.unitNights.has(this.unitKey(b))) throw new AppError("already-exists", "unit", "unit-already-booked");
    const n = this.nights.get(b.serviceDate) ?? { stops: 0, bags: 0 };
    if (n.stops + 1 > limits.maxStops || n.bags + b.bagCount > limits.maxBags) {
      throw new AppError("resource-exhausted", "full", "night-full");
    }
    assertMoveOutRoom(b, this.moveOutNights.get(b.serviceDate) ?? 0, limits);
    this.bumpMoveOut(b, b.serviceDate, 1);
    this.nights.set(b.serviceDate, { stops: n.stops + 1, bags: n.bags + b.bagCount });
    this.unitNights.set(this.unitKey(b), b.id);
    this.bookings.set(b.id, clone(b));
  }

  async getBooking(id: string) { return clone(this.bookings.get(id) ?? null); }
  async findBookingByPaymentIntent(pi: string) {
    return clone([...this.bookings.values()].find((b) => b.paymentIntentId === pi) ?? null);
  }

  async listBookingsForDate(d: string) { return clone([...this.bookings.values()].filter((b) => b.serviceDate === d)); }

  async getDiscountCode(code: string) {
    const d = this.discounts.get(code);
    return d ? clone(d) : null;
  }
  async countDiscountRedemption(code: string) {
    const d = this.discounts.get(code);
    if (d) d.redemptions = (d.redemptions ?? 0) + 1;
  }
  async listBookingsForUser(uid: string) {
    return clone([...this.bookings.values()].filter((b) => b.uid === uid));
  }
  reviews = new Map<string, Review>();
  async getReview(id: string) { const r = this.reviews.get(id); return r ? clone(r) : null; }
  async saveReview(r: Review) { this.reviews.set(r.id, clone(r)); }
  async eraseCustomer(uid: string, _email: string | undefined, nowIso: string) {
    let bookings = 0, photos = 0;
    for (const b of this.bookings.values()) {
      if (b.uid !== uid) continue;
      b.contact = { name: "Deleted customer", phone: "", email: "" };
      b.instructions = "";
      b.customerDeletedAt = nowIso;
      bookings++;
    }
    for (const [id, p] of this.photos) if (p.uid === uid) { this.photos.delete(id); photos++; }
    for (const [id, r] of this.reviews) if (r.uid === uid) this.reviews.delete(id);
    this.users.delete(uid);
    return { bookings, photos, emails: 0 };
  }
  async moveBooking(id: string, uid: string, newDate: string, limits: CapacityLimits, nowIso: string) {
    const b = this.bookings.get(id);
    if (!b || b.uid !== uid) throw new AppError("not-found", "Pickup not found.");
    if (b.status !== "confirmed") throw new AppError("failed-precondition", "not reschedulable", "not-reschedulable");
    if (b.serviceDate === newDate) throw new AppError("invalid-argument", "same", "same-date");
    const moved = { ...b, serviceDate: newDate };
    if (this.unitNights.has(this.unitKey(moved))) throw new AppError("already-exists", "unit", "unit-already-booked");
    const n = this.nights.get(newDate) ?? { stops: 0, bags: 0 };
    if (n.stops + 1 > limits.maxStops || n.bags + b.bagCount > limits.maxBags) throw new AppError("resource-exhausted", "full", "night-full");
    assertMoveOutRoom(b, this.moveOutNights.get(newDate) ?? 0, limits);
    this.bumpMoveOut(b, b.serviceDate, -1);
    this.bumpMoveOut(b, newDate, 1);
    const old = this.nights.get(b.serviceDate)!;
    this.nights.set(b.serviceDate, { stops: old.stops - 1, bags: old.bags - b.bagCount });
    if (this.unitNights.get(this.unitKey(b)) === b.id) this.unitNights.delete(this.unitKey(b));
    this.nights.set(newDate, { stops: n.stops + 1, bags: n.bags + b.bagCount });
    this.unitNights.set(this.unitKey(moved), b.id);
    const next: Booking = { ...moved, reschedules: [...(b.reschedules ?? []), { from: b.serviceDate, to: newDate, at: nowIso }], updatedAt: nowIso };
    this.bookings.set(id, next);
    return clone(next);
  }

  async transitionBooking(id: string, from: BookingStatus[], patch: Partial<Booking>) {
    const cur = this.bookings.get(id);
    if (!cur || !from.includes(cur.status)) return null;
    const next = { ...cur, ...clone(patch) } as Booking;
    if (ACTIVE_STATUSES.includes(cur.status) && !ACTIVE_STATUSES.includes(next.status)) {
      const n = this.nights.get(cur.serviceDate)!;
      this.nights.set(cur.serviceDate, { stops: n.stops - 1, bags: n.bags - cur.bagCount });
      this.bumpMoveOut(cur, cur.serviceDate, -1);
      if (this.unitNights.get(this.unitKey(cur)) === cur.id) this.unitNights.delete(this.unitKey(cur));
    }
    this.bookings.set(id, next);
    return clone(next);
  }

  async applyRefund(bookingId: string, refundId: string, amount: number) {
    const b = this.bookings.get(bookingId);
    if (!b) return null;
    if (this.refundLedger.has(refundId)) return clone(b);
    this.refundLedger.add(refundId);
    b.amountRefundedCents = Math.min(b.price.totalCents, b.amountRefundedCents + amount);
    b.refundState = b.amountRefundedCents >= b.price.totalCents ? "full" : "partial";
    return clone(b);
  }

  async findExpiredHolds(nowIso: string, limit: number) {
    return clone([...this.bookings.values()].filter((b) => b.status === "pending_payment" && b.holdExpiresAt < nowIso).slice(0, limit));
  }

  async createRefundRequest(r: RefundRequest) {
    if (this.refunds.has(r.id)) throw new AppError("already-exists", "exists");
    this.refunds.set(r.id, clone(r));
  }
  async getRefundRequest(id: string) { return clone(this.refunds.get(id) ?? null); }
  async transitionRefundRequest(id: string, from: RefundRequest["status"][], patch: Partial<RefundRequest>) {
    const cur = this.refunds.get(id);
    if (!cur || !from.includes(cur.status)) return null;
    const next = { ...cur, ...clone(patch) };
    this.refunds.set(id, next);
    return clone(next);
  }
  async openRefundRequestFor(bookingId: string) {
    return clone([...this.refunds.values()].find((r) => r.bookingId === bookingId && (r.status === "pending_review" || r.status === "approved")) ?? null);
  }

  async claimEvent(id: string, _type: string, nowIso: string) {
    const e = this.events.get(id);
    if (e?.status === "done") return "done" as const;
    if (e?.status === "processing") return "in-progress" as const;
    this.events.set(id, { status: "processing", claimedAt: nowIso });
    return "new" as const;
  }
  async completeEvent(id: string) { this.events.get(id)!.status = "done"; }
  async releaseEvent(id: string) { this.events.delete(id); }
  async savePickupPhoto(p: PickupPhoto) { this.photos.set(p.bookingId, { ...p, jpeg: Buffer.from(p.jpeg) }); }
  async getPickupPhoto(id: string) { return this.photos.get(id) ?? null; }
  async deletePickupPhoto(id: string) { this.photos.delete(id); }
  async deleteExpiredPhotos(nowIso: string, limit: number) {
    let n = 0;
    for (const [id, p] of this.photos) if (p.expiresAt < nowIso && n < limit) { this.photos.delete(id); n++; }
    return n;
  }
  async audit(e: AuditEntry) { this.auditLog.push(clone(e)); }

  actions() { return this.auditLog.map((a) => a.action); }
}

interface FakeIntent extends GatewayPaymentIntent { setupFutureUsage: boolean; createParams: CreatePaymentIntentInput }

/** Stripe stand-in. Honors idempotency keys and refuses over-refunds, like Stripe does. */
export class FakeGateway implements PaymentGateway {
  livemode = false;
  intents = new Map<string, FakeIntent>();
  refunds: { id: string; paymentIntentId: string; amount: number; metadata: Record<string, string> }[] = [];
  methods = new Map<string, GatewayPaymentMethod & { allowRedisplay: boolean }>();
  customers: string[] = [];
  private idem = new Map<string, unknown>();
  private seq = 0;
  failNextPaymentIntent = false;

  private once<T>(key: string, make: () => T): T {
    const k = `${this.livemode ? "live" : "test"}:${key}`; // Stripe keeps idempotency keys per mode
    if (!this.idem.has(k)) this.idem.set(k, make());
    return this.idem.get(k) as T;
  }

  async createCustomer(_i: { uid: string }, key: string) {
    return this.once(key, () => {
      const id = `cus_${++this.seq}`;
      this.customers.push(id);
      return id;
    });
  }
  async createCustomerSession(customerId: string) { return `cuss_secret_${customerId}`; }

  async createPaymentIntent(input: CreatePaymentIntentInput, key: string) {
    if (this.failNextPaymentIntent) {
      this.failNextPaymentIntent = false;
      throw new Error("Stripe unavailable");
    }
    const pi = this.once(key, () => {
      const id = `pi_${++this.seq}`;
      const intent: FakeIntent = {
        id, clientSecret: `${id}_secret`, status: "requires_payment_method", amount: input.amountCents, amountReceived: 0,
        currency: input.currency, customerId: input.customerId, livemode: false, metadata: input.metadata,
        paymentMethodId: null, latestChargeId: null, setupFutureUsage: input.saveForFutureOnSession, createParams: input,
      };
      this.intents.set(id, intent);
      return intent;
    });
    return clone(pi);
  }
  async retrievePaymentIntent(id: string) {
    const pi = this.intents.get(id);
    if (!pi) throw new Error(`No such payment_intent: ${id}`);
    return clone(pi);
  }
  async cancelPaymentIntent(id: string) {
    const pi = this.intents.get(id)!;
    if (pi.status === "succeeded") throw new Error("You cannot cancel a succeeded PaymentIntent");
    pi.status = "canceled";
  }
  /** Test helper: what Stripe does when the resident pays. */
  pay(id: string, opts: { amount?: number; pm?: string } = {}) {
    const pi = this.intents.get(id)!;
    pi.status = "succeeded";
    pi.amountReceived = opts.amount ?? pi.amount;
    pi.paymentMethodId = opts.pm ?? `pm_${++this.seq}`;
    pi.card = { brand: "visa", last4: "4242" };
    if (!this.methods.has(pi.paymentMethodId)) {
      this.methods.set(pi.paymentMethodId, { id: pi.paymentMethodId, customerId: pi.customerId, type: "card", brand: "visa", last4: "4242", allowRedisplay: false });
    }
    return pi;
  }
  async createRefund(input: { paymentIntentId: string; amountCents: number; metadata: Record<string, string> }, key: string) {
    return this.once(key, () => {
      const pi = this.intents.get(input.paymentIntentId)!;
      const already = this.refunds.filter((r) => r.paymentIntentId === pi.id).reduce((s, r) => s + r.amount, 0);
      if (already + input.amountCents > pi.amountReceived) throw new Error("Refund exceeds charge");
      const r = { id: `re_${++this.seq}`, paymentIntentId: pi.id, amount: input.amountCents, metadata: input.metadata };
      this.refunds.push(r);
      return { id: r.id, status: "pending", amount: r.amount };
    });
  }
  setupIntents = new Map<string, { id: string; status: string; customerId: string | null; paymentMethodId: string | null; usage: string; metadata: Record<string, string> }>();
  async createSetupIntent(c: string, m: Record<string, string>, key: string, usage: "on_session" | "off_session" = "on_session") {
    return this.once(key, () => {
      const id = `seti_${++this.seq}`;
      this.setupIntents.set(id, { id, status: "requires_payment_method", customerId: c, paymentMethodId: null, usage, metadata: m });
      return { id, clientSecret: `${id}_secret` };
    });
  }
  async retrieveSetupIntent(id: string) {
    const si = this.setupIntents.get(id);
    if (!si) throw new Error("No such setup_intent");
    return clone(si);
  }
  /** Test helper: the customer finished entering a card for this SetupIntent. */
  completeSetup(id: string, pm: GatewayPaymentMethod) {
    const si = this.setupIntents.get(id)!;
    this.methods.set(pm.id, { ...pm, customerId: si.customerId, allowRedisplay: false });
    Object.assign(si, { status: "succeeded", paymentMethodId: pm.id });
  }
  /** Cards (by id) that the bank will decline off-session. */
  declineCards = new Set<string>();
  offSessionCharges: { key: string; input: OffSessionChargeInput }[] = [];
  async chargeSavedCard(input: OffSessionChargeInput, key: string) {
    return this.once(key, () => {
      this.offSessionCharges.push({ key, input });
      const id = `pi_${++this.seq}`;
      const declined = this.declineCards.has(input.paymentMethodId);
      this.intents.set(id, {
        id, clientSecret: null, status: declined ? "requires_payment_method" : "succeeded", amount: input.amountCents,
        amountReceived: declined ? 0 : input.amountCents, currency: input.currency, customerId: input.customerId, livemode: this.livemode,
        metadata: input.metadata, paymentMethodId: input.paymentMethodId, latestChargeId: declined ? null : `ch_${id}`,
        setupFutureUsage: false, createParams: input as unknown as CreatePaymentIntentInput,
      });
      return declined ? { id, status: "failed" as const, message: "Your card was declined." } : { id, status: "succeeded" as const };
    });
  }
  async retrievePaymentMethod(id: string) {
    const m = this.methods.get(id);
    if (!m) throw new Error("No such payment method");
    return clone(m);
  }
  async listCardPaymentMethods(customerId: string, opts: { all?: boolean } = {}) {
    return [...this.methods.values()].filter((m) => m.customerId === customerId && (opts.all || m.allowRedisplay)).map(clone);
  }
  async allowRedisplay(id: string) {
    const m = this.methods.get(id);
    if (m) m.allowRedisplay = true;
  }
  async detachPaymentMethod(id: string) {
    const m = this.methods.get(id)!;
    m.customerId = null;
  }
}

export const MONDAY_NOON_ET = new Date("2026-11-23T17:00:00Z"); // Mon Nov 23, 12:00 PM Eastern

export function setup(now = MONDAY_NOON_ET) {
  const store = new MemoryStore();
  const gateway = new FakeGateway();
  const clock = { now };
  const ctx: Ctx = { store, gateway, now: () => clock.now };
  store.properties.set("sample-commons", {
    id: "sample-commons", name: "Sample Commons", approved: true, enabled: true,
    buildings: [{ label: "Building B", units: ["203", "204", "207"] }],
  });
  store.properties.set("placeholder-pointe", { id: "placeholder-pointe", name: "Placeholder Pointe", approved: false, enabled: false });
  const resident = addUser(store, "u_resident", true);
  const owner: Caller = { uid: "u_owner", isOwner: true };
  store.users.set("u_owner", { uid: "u_owner", registrationTerms: { version: TERMS.registrationTermsVersion, acceptedAt: now.toISOString() } });
  return { store, gateway, ctx, clock, resident, owner };
}

export function addUser(store: MemoryStore, uid: string, acceptedTerms: boolean): Caller {
  store.users.set(uid, {
    uid, email: `${uid}@example.com`, name: "Test Resident",
    registrationTerms: acceptedTerms ? { version: TERMS.registrationTermsVersion, acceptedAt: "2026-11-01T00:00:00Z" } : undefined,
  });
  return { uid, email: `${uid}@example.com`, isOwner: false };
}

let reqSeq = 0;
export function bookingRequest(overrides: Record<string, unknown> = {}) {
  return {
    clientRequestId: `req_test_${++reqSeq}_abcdef`,
    propertyId: "sample-commons",
    buildingLabel: "Building B",
    unitLabel: "207",
    serviceDate: "2026-11-24",
    bagCount: 2,
    contact: { name: "Test Resident", phone: "(555) 010-0100", email: "t@example.com" },
    acceptedServiceTermsVersion: TERMS.serviceTermsVersion,
    acceptedPlacementPolicy: true,
    ...overrides,
  };
}

export function event(type: string, object: Record<string, any>, id = `evt_${Math.random().toString(36).slice(2)}`) {
  return { id, type, livemode: false, object };
}
