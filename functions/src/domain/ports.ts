import type { CapacityLimits } from "./capacity";
import type { AuditEntry, Booking, BookingStatus, DiscountCode, Property, RefundRequest, RepeatPlan, UserRecord, Review } from "./types";

/**
 * Persistence the services need. The Firestore adapter implements every method
 * that says "atomic" inside one transaction; the in-memory test store does the same.
 */
export interface Store {
  getUser(uid: string): Promise<UserRecord | null>;
  /** Nights the owner closed from the app (date → reason). Holidays are in config. */
  ownerClosedNights(): Promise<Record<string, string>>;
  /** Owner switch in Firestore settings/features. */
  repeatPickupsEnabled(): Promise<boolean>;
  /** Adds one anonymous visit to a day's counters (visitStats/{date}). */
  countVisit(date: string, source: string, returning: boolean, device?: "phone" | "computer"): Promise<void>;
  /** Takes one visit back off a day (never below zero). */
  uncountVisit(date: string, source: string, returning: boolean): Promise<void>;
  /** The latest n days of visit counters, newest first. */
  listVisitDays(n: number): Promise<import("../services/visits").VisitDay[]>;
  /** Bookings with a service date from..to (YYYY-MM-DD, inclusive). */
  listBookingsBetween(from: string, to: string): Promise<Booking[]>;
  /** Owner-only contact for a community's property manager (propertyContacts/{id}). */
  getPropertyContact(propertyId: string): Promise<PropertyContact | null>;
  markPropertyReportSent(propertyId: string, month: string, atIso: string): Promise<void>;
  getRepeatPlan(uid: string): Promise<RepeatPlan | null>;
  putRepeatPlan(plan: RepeatPlan): Promise<void>;
  patchRepeatPlan(uid: string, patch: Partial<RepeatPlan>): Promise<void>;
  deleteRepeatPlan(uid: string): Promise<void>;
  listActiveRepeatPlans(): Promise<RepeatPlan[]>;
  setRegistrationTerms(uid: string, version: string, acceptedAt: string): Promise<void>;
  /**
   * Appends to the permanent acceptance history. Never updates or deletes. With an `id`,
   * a retry of the same acceptance is ignored instead of recorded twice.
   */
  recordTermsAcceptance(rec: TermsAcceptance, id?: string): Promise<void>;
  /** Atomic: saves the id only if the user has none yet; returns the id that ended up stored. */
  setStripeCustomerIdIfMissing(uid: string, customerId: string, live?: boolean): Promise<string>;

  getProperty(id: string): Promise<Property | null>;

  /**
   * Atomic: checks the night's stop and bag capacity and that this unit has no
   * other active booking that night, then writes the booking and the night totals.
   * Throws AppError("resource-exhausted") when full, ("already-exists") on a duplicate.
   */
  reserveBooking(booking: Booking, limits: CapacityLimits): Promise<void>;

  getBooking(id: string): Promise<Booking | null>;
  findBookingByPaymentIntent(paymentIntentId: string): Promise<Booking | null>;
  listBookingsForDate(serviceDate: string): Promise<Booking[]>;

  /**
   * Atomic: applies the patch only if the booking's status is one of `from`.
   * Releases the booking's capacity when it moves to a status that doesn't hold any.
   * Returns the updated booking, or null if the status didn't match (no change made).
   */
  transitionBooking(
    id: string,
    from: BookingStatus[],
    patch: Partial<Booking> & { status?: BookingStatus },
  ): Promise<Booking | null>;

  /** Atomic: adds to the refunded amount and recomputes refundState. Ignores a refund id it has already counted. */
  applyRefund(bookingId: string, stripeRefundId: string, amountCents: number): Promise<Booking | null>;

  findExpiredHolds(nowIso: string, limit: number): Promise<Booking[]>;

  createRefundRequest(r: RefundRequest): Promise<void>;
  getRefundRequest(id: string): Promise<RefundRequest | null>;
  /** Atomic: applies the patch only if the request's status is one of `from`. */
  transitionRefundRequest(
    id: string,
    from: RefundRequest["status"][],
    patch: Partial<RefundRequest>,
  ): Promise<RefundRequest | null>;
  openRefundRequestFor(bookingId: string): Promise<RefundRequest | null>;

  /**
   * Webhook idempotency. claim() atomically records the event id:
   * "new" means process it now; "done" means it was already processed;
   * "in-progress" means another delivery is handling it right now.
   */
  claimEvent(eventId: string, type: string, nowIso: string): Promise<"new" | "done" | "in-progress">;
  completeEvent(eventId: string, nowIso: string): Promise<void>;
  /** Lets Stripe's retry process the event again after a failure. */
  releaseEvent(eventId: string): Promise<void>;

  /**
   * Moves a confirmed booking to another night in one transaction: frees its spot on the old night
   * and takes one on the new night (if there's room and the account hasn't booked that unit then).
   */
  moveBooking(bookingId: string, uid: string, newDate: string, limits: CapacityLimits, nowIso: string): Promise<Booking>;
  getDiscountCode(code: string): Promise<DiscountCode | null>;
  /** Adds one paid use to a code. */
  countDiscountRedemption(code: string): Promise<void>;
  /** Bookings for one customer (all statuses). */
  listBookingsForUser(uid: string): Promise<Booking[]>;
  /**
   * Account deletion (Privacy Policy, Section 10): deletes the profile, pickup photos and email
   * log entries, and anonymizes the contact details on bookings, which are kept as service and
   * financial records. Terms acceptance records are kept.
   */
  eraseCustomer(uid: string, email: string | undefined, nowIso: string): Promise<{ bookings: number; photos: number; emails: number }>;
  /** Proof-of-pickup photos, one per booking (a retake replaces it). */
  savePickupPhoto(photo: PickupPhoto): Promise<void>;
  getPickupPhoto(bookingId: string): Promise<PickupPhoto | null>;
  deletePickupPhoto(bookingId: string): Promise<void>;
  /** Reviews: one per booking (id = booking id). Customers can't write them directly. */
  getReview(bookingId: string): Promise<Review | null>;
  saveReview(r: Review): Promise<void>;
  /** Deletes up to `limit` photos whose expiresAt is before now; returns how many. */
  deleteExpiredPhotos(nowIso: string, limit: number): Promise<number>;

  audit(entry: AuditEntry): Promise<void>;
}

export interface PickupPhoto {
  bookingId: string;
  /** The customer's uid, so security rules let them (and the owner) read it. */
  uid: string;
  jpeg: Buffer;
  takenAt: string;
  expiresAt: string;
  takenBy: string;
}

export interface CreatePaymentIntentInput {
  amountCents: number;
  currency: string;
  customerId: string;
  /** Set only with the resident's explicit consent to save the card. */
  saveForFutureOnSession: boolean;
  /** Pay with a card the resident saved earlier. Must belong to `customerId`. */
  paymentMethodId?: string;
  description: string;
  metadata: Record<string, string>;
}

export interface PropertyContact {
  managerName?: string;
  managerEmail?: string;
  /** month (YYYY-MM) → when the report was last emailed */
  reportsSent?: Record<string, string>;
}

export interface OffSessionChargeInput {
  amountCents: number;
  currency: string;
  customerId: string;
  paymentMethodId: string;
  description: string;
  metadata: Record<string, string>;
}

export interface GatewayPaymentIntent {
  id: string;
  clientSecret: string | null;
  status: string;
  amount: number;
  amountReceived: number;
  currency: string;
  customerId: string | null;
  livemode: boolean;
  metadata: Record<string, string>;
  paymentMethodId: string | null;
  latestChargeId: string | null;
  /** Card brand and last 4, for receipts. Set when the payment method is known. */
  card?: { brand: string; last4: string; wallet?: string };
}

export interface GatewayPaymentMethod {
  id: string;
  customerId: string | null;
  type: string;
  brand?: string;
  last4?: string;
  expMonth?: number;
  expYear?: number;
  wallet?: string | null;
}

/** The Stripe calls the services make. The Stripe adapter implements it; tests use a fake. */
export interface PaymentGateway {
  readonly livemode: boolean;
  createCustomer(input: { uid: string; email?: string; name?: string }, idempotencyKey: string): Promise<string>;
  createCustomerSession(customerId: string): Promise<string>;
  createPaymentIntent(input: CreatePaymentIntentInput, idempotencyKey: string): Promise<GatewayPaymentIntent>;
  retrievePaymentIntent(id: string): Promise<GatewayPaymentIntent>;
  cancelPaymentIntent(id: string): Promise<void>;
  createRefund(
    input: { paymentIntentId: string; amountCents: number; metadata: Record<string, string> },
    idempotencyKey: string,
  ): Promise<{ id: string; status: string; amount: number }>;
  createSetupIntent(
    customerId: string,
    metadata: Record<string, string>,
    idempotencyKey: string,
    usage?: "on_session" | "off_session",
  ): Promise<{ id: string; clientSecret: string }>;
  retrieveSetupIntent(id: string): Promise<{ id: string; status: string; customerId: string | null; paymentMethodId: string | null; usage: string; metadata: Record<string, string> }>;
  /**
   * Charges a saved card without the customer present (repeat pickups). Card declines and
   * cards that need the customer to authenticate come back as status "failed", not thrown.
   */
  chargeSavedCard(input: OffSessionChargeInput, idempotencyKey: string): Promise<{ id: string | null; status: "succeeded" | "processing" | "failed"; message?: string }>;
  retrievePaymentMethod(id: string): Promise<GatewayPaymentMethod>;
  /** Saved cards the customer agreed to keep; with `all`, every card attached to the customer. */
  listCardPaymentMethods(customerId: string, opts?: { all?: boolean }): Promise<GatewayPaymentMethod[]>;
  /** Marks a saved method so the Payment Element shows it at future checkouts. */
  allowRedisplay(paymentMethodId: string): Promise<void>;
  detachPaymentMethod(id: string): Promise<void>;
}

export interface TermsAcceptance {
  uid: string;
  /** "terms_and_conditions" at sign-up; "service_terms" (service, cancellation and refund policy) at checkout. */
  documentType: "terms_and_conditions" | "service_terms" | "privacy_policy" | "repeat_pickups";
  documentVersion: string;
  acceptedAt: string;
  /** The booking, for checkout acceptances. */
  orderId?: string;
  /** The exact checkbox wording the customer agreed to. */
  statement: string;
  /** Sign-up: the customer confirmed they're 18 or older. */
  ageConfirmed?: boolean;
}
