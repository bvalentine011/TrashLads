import type { Firestore, Transaction } from "firebase-admin/firestore";
import { FieldValue } from "firebase-admin/firestore";
import { AppError } from "../domain/errors";
import { assertMoveOutRoom, type CapacityLimits } from "../domain/capacity";
import type { PickupPhoto, PropertyContact, Store, TermsAcceptance } from "../domain/ports";
import { ACTIVE_STATUSES, type AuditEntry, type Booking, type DiscountCode, type BookingStatus, type Property, type RefundRequest, type RepeatPlan, type Review, type UserRecord } from "../domain/types";

/**
 * Collections
 *   users/{uid}                     profile, stripeCustomerId, registrationTerms (server-written only)
 *   properties/{id}                 approved communities
 *   bookings/{id}                   one per checkout
 *   nights/{yyyy-mm-dd}             { stops, bags } totals that enforce capacity
 *   unitNights/{date__prop__bldg__unit__uid}   one active booking per account, unit and night
 *   refundRequests/{id}
 *   webhookEvents/{stripeEventId}   idempotency ledger
 *   termsAcceptances/{auto}         permanent history of terms acceptances (server-only, append-only)
 *   pickupPhotos/{bookingId}        proof-of-pickup JPEG (readable by that customer and the owner)
 *   auditLog/{auto}
 */
const STALE_CLAIM_MS = 5 * 60_000;

/**
 * One active booking per account, per unit, per night: stops someone paying twice for the same pickup.
 * Different accounts (roommates, family, neighbors) can each book the same unit on the same night.
 */
function unitKey(b: Pick<Booking, "uid" | "serviceDate" | "propertyId" | "buildingLabel" | "unitLabel">): string {
  const clean = (s: string) => s.toUpperCase().replace(/[^A-Z0-9-]/g, "_");
  return `${b.serviceDate}__${b.propertyId}__${clean(b.buildingLabel || "-")}__${clean(b.unitLabel)}__${b.uid}`;
}

const holdsCapacity = (s: BookingStatus) => ACTIVE_STATUSES.includes(s);

export class FirestoreStore implements Store {
  constructor(private readonly db: Firestore) {}

  private users = () => this.db.collection("users");
  private bookings = () => this.db.collection("bookings");
  private nights = () => this.db.collection("nights");
  private unitNights = () => this.db.collection("unitNights");
  private refunds = () => this.db.collection("refundRequests");
  private events = () => this.db.collection("webhookEvents");

  async ownerClosedNights(): Promise<Record<string, string>> {
    const s = await this.db.collection("settings").doc("closedNights").get();
    const nights = s.get("nights");
    return nights && typeof nights === "object" ? (nights as Record<string, string>) : {};
  }

  async listBookingsBetween(from: string, to: string): Promise<Booking[]> {
    const q = await this.bookings().where("serviceDate", ">=", from).where("serviceDate", "<=", to).get();
    return q.docs.map((d) => d.data() as Booking);
  }

  async getPropertyContact(propertyId: string): Promise<PropertyContact | null> {
    const s = await this.db.collection("propertyContacts").doc(propertyId).get();
    return s.exists ? (s.data() as PropertyContact) : null;
  }

  async markPropertyReportSent(propertyId: string, month: string, atIso: string): Promise<void> {
    await this.db.collection("propertyContacts").doc(propertyId).set({ reportsSent: { [month]: atIso } }, { merge: true });
  }

  async countVisit(date: string, source: string, returning: boolean, device?: "phone" | "computer"): Promise<void> {
    await this.db.collection("visitStats").doc(date).set(
      {
        date, visitors: FieldValue.increment(1), ...(returning ? { returning: FieldValue.increment(1) } : {}),
        sources: { [source]: FieldValue.increment(1) }, ...(device ? { devices: { [device]: FieldValue.increment(1) } } : {}),
      },
      { merge: true },
    );
  }

  async uncountVisit(date: string, source: string, returning: boolean): Promise<void> {
    const ref = this.db.collection("visitStats").doc(date);
    await this.db.runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (!s.exists) return;
      const v = s.data() as { visitors?: number; returning?: number; sources?: Record<string, number> };
      const dec = (n?: number) => Math.max(0, (n ?? 0) - 1);
      tx.set(ref, {
        visitors: dec(v.visitors),
        ...(returning ? { returning: dec(v.returning) } : {}),
        sources: { ...(v.sources ?? {}), [source]: dec(v.sources?.[source]) },
      }, { merge: true });
    });
  }

  async listVisitDays(n: number) {
    const q = await this.db.collection("visitStats").orderBy("date", "desc").limit(n).get();
    return q.docs.map((d) => {
      const v = d.data();
      return { date: v.date as string, visitors: (v.visitors as number) ?? 0, returning: (v.returning as number) ?? 0, sources: (v.sources as Record<string, number>) ?? {}, ...(v.devices ? { devices: v.devices as { phone?: number; computer?: number } } : {}) };
    });
  }

  async repeatPickupsEnabled(): Promise<boolean> {
    const s = await this.db.collection("settings").doc("features").get();
    return s.get("repeatPickups") === true;
  }

  async getRepeatPlan(uid: string): Promise<RepeatPlan | null> {
    const s = await this.db.collection("repeatPlans").doc(uid).get();
    return s.exists ? (s.data() as RepeatPlan) : null;
  }

  async putRepeatPlan(plan: RepeatPlan): Promise<void> {
    await this.db.collection("repeatPlans").doc(plan.uid).set(plan);
  }

  async patchRepeatPlan(uid: string, patch: Partial<RepeatPlan>): Promise<void> {
    // An undefined value means "remove this field" (e.g. pausedReason when resuming).
    const data = Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v === undefined ? FieldValue.delete() : v]));
    await this.db.collection("repeatPlans").doc(uid).set(data, { merge: true });
  }

  async deleteRepeatPlan(uid: string): Promise<void> {
    await this.db.collection("repeatPlans").doc(uid).delete();
  }

  async listActiveRepeatPlans(): Promise<RepeatPlan[]> {
    const q = await this.db.collection("repeatPlans").where("status", "==", "active").get();
    return q.docs.map((d) => d.data() as RepeatPlan);
  }

  async getUser(uid: string): Promise<UserRecord | null> {
    const s = await this.users().doc(uid).get();
    return s.exists ? ({ uid, ...s.data() } as UserRecord) : null;
  }

  async recordTermsAcceptance(rec: TermsAcceptance, id?: string): Promise<void> {
    const col = this.db.collection("termsAcceptances");
    const clean = Object.fromEntries(Object.entries(rec).filter(([, v]) => v !== undefined));
    if (!id) {
      await col.add(clean);
      return;
    }
    try {
      await col.doc(id).create(clean);
    } catch (err) {
      if ((err as { code?: number }).code !== 6) throw err; // 6 = ALREADY_EXISTS: this acceptance is already recorded
    }
  }

  async setRegistrationTerms(uid: string, version: string, acceptedAt: string): Promise<void> {
    await this.users().doc(uid).set({ registrationTerms: { version, acceptedAt } }, { merge: true });
  }

  async setStripeCustomerIdIfMissing(uid: string, customerId: string, live = false): Promise<string> {
    const field = live ? "stripeCustomerIdLive" : "stripeCustomerId";
    return this.db.runTransaction(async (tx) => {
      const ref = this.users().doc(uid);
      const snap = await tx.get(ref);
      const existing = snap.get(field) as string | undefined;
      if (existing) return existing;
      tx.set(ref, { [field]: customerId }, { merge: true });
      return customerId;
    });
  }

  async getProperty(id: string): Promise<Property | null> {
    const s = await this.db.collection("properties").doc(id).get();
    return s.exists ? ({ id, ...s.data() } as Property) : null;
  }

  async reserveBooking(booking: Booking, limits: CapacityLimits): Promise<void> {
    await this.db.runTransaction(async (tx) => {
      const nightRef = this.nights().doc(booking.serviceDate);
      const unitRef = this.unitNights().doc(unitKey(booking));
      const bookingRef = this.bookings().doc(booking.id);
      const [night, unit, existing] = await Promise.all([tx.get(nightRef), tx.get(unitRef), tx.get(bookingRef)]);
      if (existing.exists) throw new AppError("already-exists", "This checkout already exists.");
      if (unit.exists) {
        throw new AppError("already-exists", "You already have a pickup booked for this unit that night. Check My Pickups.", "unit-already-booked");
      }
      const stops = (night.get("stops") as number | undefined) ?? 0;
      const bags = (night.get("bags") as number | undefined) ?? 0;
      if (stops + 1 > limits.maxStops || bags + booking.bagCount > limits.maxBags) {
        throw new AppError("resource-exhausted", "That night is full. Choose another night.", "night-full");
      }
      const moveOuts = (night.get("moveOuts") as number | undefined) ?? 0;
      assertMoveOutRoom(booking, moveOuts, limits);
      tx.set(nightRef, { stops: stops + 1, bags: bags + booking.bagCount, ...(booking.moveOut ? { moveOuts: moveOuts + 1 } : {}), updatedAt: booking.createdAt }, { merge: true });
      tx.set(unitRef, { bookingId: booking.id, uid: booking.uid });
      tx.set(bookingRef, booking);
    });
  }

  async getBooking(id: string): Promise<Booking | null> {
    const s = await this.bookings().doc(id).get();
    return s.exists ? (s.data() as Booking) : null;
  }

  async findBookingByPaymentIntent(paymentIntentId: string): Promise<Booking | null> {
    const q = await this.bookings().where("paymentIntentId", "==", paymentIntentId).limit(1).get();
    return q.empty ? null : (q.docs[0].data() as Booking);
  }

  async listBookingsForDate(serviceDate: string): Promise<Booking[]> {
    const q = await this.bookings().where("serviceDate", "==", serviceDate).get();
    return q.docs.map((d) => d.data() as Booking);
  }

  private release(tx: Transaction, b: Booking, unitSnapBookingId: string | undefined, nightStops: number, nightBags: number, nightMoveOuts = 0): void {
    tx.set(
      this.nights().doc(b.serviceDate),
      { stops: Math.max(0, nightStops - 1), bags: Math.max(0, nightBags - b.bagCount), ...(b.moveOut ? { moveOuts: Math.max(0, nightMoveOuts - 1) } : {}) },
      { merge: true },
    );
    if (unitSnapBookingId === b.id) tx.delete(this.unitNights().doc(unitKey(b)));
  }

  async getDiscountCode(code: string): Promise<DiscountCode | null> {
    const s = await this.db.collection("discountCodes").doc(code).get();
    return s.exists ? ({ ...(s.data() as DiscountCode), code }) : null;
  }

  async countDiscountRedemption(code: string): Promise<void> {
    await this.db.collection("discountCodes").doc(code).update({ redemptions: FieldValue.increment(1) });
  }

  async listBookingsForUser(uid: string): Promise<Booking[]> {
    const q = await this.bookings().where("uid", "==", uid).get();
    return q.docs.map((d) => d.data() as Booking);
  }

  async getReview(bookingId: string) {
    const snap = await this.db.collection("reviews").doc(bookingId).get();
    return snap.exists ? (snap.data() as Review) : null;
  }

  async saveReview(r: Review) {
    await this.db.collection("reviews").doc(r.id).set(r);
  }

  async eraseCustomer(uid: string, email: string | undefined, nowIso: string) {
    const [bookings, photos, reviews, emails] = await Promise.all([
      this.bookings().where("uid", "==", uid).get(),
      this.db.collection("pickupPhotos").where("uid", "==", uid).select().get(),
      this.db.collection("reviews").where("uid", "==", uid).select().get(),
      email ? this.db.collection("emailLog").where("to", "==", email).select().get() : Promise.resolve(null),
    ]);
    const writes: ((b: FirebaseFirestore.WriteBatch) => void)[] = [];
    for (const d of bookings.docs) {
      writes.push((b) => b.update(d.ref, {
        contact: { name: "Deleted customer", phone: "", email: "" },
        instructions: "",
        customerDeletedAt: nowIso,
      }));
    }
    for (const d of photos.docs) writes.push((b) => b.delete(d.ref));
    for (const d of reviews.docs) writes.push((b) => b.delete(d.ref));
    for (const d of emails?.docs ?? []) writes.push((b) => b.delete(d.ref));
    writes.push((b) => b.delete(this.db.collection("users").doc(uid)));
    for (let i = 0; i < writes.length; i += 400) {
      const batch = this.db.batch();
      writes.slice(i, i + 400).forEach((w) => w(batch));
      await batch.commit();
    }
    return { bookings: bookings.size, photos: photos.size, emails: emails?.size ?? 0 };
  }

  async moveBooking(bookingId: string, uid: string, newDate: string, limits: CapacityLimits, nowIso: string): Promise<Booking> {
    return this.db.runTransaction(async (tx) => {
      const ref = this.bookings().doc(bookingId);
      const snap = await tx.get(ref);
      const b = snap.exists ? (snap.data() as Booking) : null;
      if (!b || b.uid !== uid) throw new AppError("not-found", "Pickup not found.");
      if (b.status !== "confirmed") throw new AppError("failed-precondition", "Only booked pickups that haven't started can be rescheduled.", "not-reschedulable");
      if (b.serviceDate === newDate) throw new AppError("invalid-argument", "Pick a different night.", "same-date");
      const moved: Booking = { ...b, serviceDate: newDate };
      const [oldNight, oldUnit, newNight, newUnit] = await Promise.all([
        tx.get(this.nights().doc(b.serviceDate)),
        tx.get(this.unitNights().doc(unitKey(b))),
        tx.get(this.nights().doc(newDate)),
        tx.get(this.unitNights().doc(unitKey(moved))),
      ]);
      if (newUnit.exists) throw new AppError("already-exists", "You already have a pickup booked for this unit that night. Check My Pickups.", "unit-already-booked");
      const stops = (newNight.get("stops") as number | undefined) ?? 0;
      const bags = (newNight.get("bags") as number | undefined) ?? 0;
      if (stops + 1 > limits.maxStops || bags + b.bagCount > limits.maxBags) {
        throw new AppError("resource-exhausted", "That night is full. Choose another night.", "night-full");
      }
      const newMoveOuts = (newNight.get("moveOuts") as number | undefined) ?? 0;
      assertMoveOutRoom(b, newMoveOuts, limits);
      this.release(tx, b, oldUnit.get("bookingId"), oldNight.get("stops") ?? 0, oldNight.get("bags") ?? 0, oldNight.get("moveOuts") ?? 0);
      tx.set(this.nights().doc(newDate), { stops: stops + 1, bags: bags + b.bagCount, ...(b.moveOut ? { moveOuts: newMoveOuts + 1 } : {}), updatedAt: nowIso }, { merge: true });
      tx.set(this.unitNights().doc(unitKey(moved)), { bookingId: b.id, uid: b.uid });
      const next: Booking = { ...moved, reschedules: [...(b.reschedules ?? []), { from: b.serviceDate, to: newDate, at: nowIso }], updatedAt: nowIso };
      tx.set(ref, next);
      return next;
    });
  }

  async transitionBooking(id: string, from: BookingStatus[], patch: Partial<Booking>): Promise<Booking | null> {
    return this.db.runTransaction(async (tx) => {
      const ref = this.bookings().doc(id);
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      const current = snap.data() as Booking;
      if (!from.includes(current.status)) return null;
      const next = { ...current, ...patch } as Booking;
      if (holdsCapacity(current.status) && !holdsCapacity(next.status)) {
        const [night, unit] = await Promise.all([tx.get(this.nights().doc(current.serviceDate)), tx.get(this.unitNights().doc(unitKey(current)))]);
        this.release(tx, current, unit.get("bookingId"), night.get("stops") ?? 0, night.get("bags") ?? 0, night.get("moveOuts") ?? 0);
      }
      tx.set(ref, next);
      return next;
    });
  }

  async applyRefund(bookingId: string, stripeRefundId: string, amountCents: number): Promise<Booking | null> {
    return this.db.runTransaction(async (tx) => {
      const ref = this.bookings().doc(bookingId);
      const ledger = ref.collection("refunds").doc(stripeRefundId);
      const [snap, seen] = await Promise.all([tx.get(ref), tx.get(ledger)]);
      if (!snap.exists) return null;
      const b = snap.data() as Booking;
      if (seen.exists) return b;
      const refunded = Math.min(b.price.totalCents, b.amountRefundedCents + amountCents);
      const next: Booking = { ...b, amountRefundedCents: refunded, refundState: refunded >= b.price.totalCents ? "full" : "partial" };
      tx.set(ledger, { amountCents });
      tx.set(ref, next);
      return next;
    });
  }

  async findExpiredHolds(nowIso: string, limit: number): Promise<Booking[]> {
    const q = await this.bookings().where("status", "==", "pending_payment").where("holdExpiresAt", "<", nowIso).limit(limit).get();
    return q.docs.map((d) => d.data() as Booking);
  }

  async createRefundRequest(r: RefundRequest): Promise<void> {
    await this.refunds().doc(r.id).create(r);
  }

  async getRefundRequest(id: string): Promise<RefundRequest | null> {
    const s = await this.refunds().doc(id).get();
    return s.exists ? (s.data() as RefundRequest) : null;
  }

  async transitionRefundRequest(id: string, from: RefundRequest["status"][], patch: Partial<RefundRequest>): Promise<RefundRequest | null> {
    return this.db.runTransaction(async (tx) => {
      const ref = this.refunds().doc(id);
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      const current = snap.data() as RefundRequest;
      if (!from.includes(current.status)) return null;
      const next = { ...current, ...patch };
      tx.set(ref, next);
      return next;
    });
  }

  async openRefundRequestFor(bookingId: string): Promise<RefundRequest | null> {
    const q = await this.refunds().where("bookingId", "==", bookingId).where("status", "in", ["pending_review", "approved"]).limit(1).get();
    return q.empty ? null : (q.docs[0].data() as RefundRequest);
  }

  async claimEvent(eventId: string, type: string, nowIso: string): Promise<"new" | "done" | "in-progress"> {
    return this.db.runTransaction(async (tx) => {
      const ref = this.events().doc(eventId);
      const snap = await tx.get(ref);
      if (snap.exists) {
        if (snap.get("status") === "done") return "done";
        const claimedAt = Date.parse(snap.get("claimedAt") as string);
        if (Date.now() - claimedAt < STALE_CLAIM_MS) return "in-progress";
      }
      tx.set(ref, { type, status: "processing", claimedAt: nowIso });
      return "new";
    });
  }

  async completeEvent(eventId: string, nowIso: string): Promise<void> {
    await this.events().doc(eventId).set({ status: "done", completedAt: nowIso }, { merge: true });
  }

  async releaseEvent(eventId: string): Promise<void> {
    await this.events().doc(eventId).delete();
  }

  async savePickupPhoto(p: PickupPhoto): Promise<void> {
    await this.db.collection("pickupPhotos").doc(p.bookingId).set({ ...p, contentType: "image/jpeg" });
  }

  async getPickupPhoto(bookingId: string): Promise<PickupPhoto | null> {
    const snap = await this.db.collection("pickupPhotos").doc(bookingId).get();
    if (!snap.exists) return null;
    const d = snap.data()!;
    return { bookingId, uid: d.uid, jpeg: Buffer.from(d.jpeg), takenAt: d.takenAt, expiresAt: d.expiresAt, takenBy: d.takenBy };
  }

  async deletePickupPhoto(bookingId: string): Promise<void> {
    await this.db.collection("pickupPhotos").doc(bookingId).delete();
  }

  async deleteExpiredPhotos(nowIso: string, limit: number): Promise<number> {
    const snap = await this.db.collection("pickupPhotos").where("expiresAt", "<", nowIso).select().limit(limit).get();
    if (snap.empty) return 0;
    const batch = this.db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    return snap.size;
  }

  async audit(entry: AuditEntry): Promise<void> {
    await this.db.collection("auditLog").add({ ...entry, serverTime: FieldValue.serverTimestamp() });
  }
}
