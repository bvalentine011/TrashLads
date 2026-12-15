import type { PriceBreakdown } from "../pricing";

export interface TermsAcceptance {
  version: string;
  acceptedAt: string; // ISO timestamp set by the server
}

export interface UserRecord {
  uid: string;
  email?: string;
  name?: string;
  /** Test-mode Stripe Customer (accounts made before go-live). */
  stripeCustomerId?: string;
  /** Live-mode Stripe Customer. Test and live customers are separate in Stripe. */
  stripeCustomerIdLive?: string;
  registrationTerms?: TermsAcceptance;
}

export interface Property {
  id: string;
  name: string;
  /** Approved by Trash Lad for service. */
  approved: boolean;
  /** Taking new bookings right now. */
  enabled: boolean;
  /** Known buildings and units. Unknown ones are accepted but flagged for the owner. */
  buildings?: { label: string; units?: string[] }[];
}

/**
 * pending_payment: capacity held, waiting for Stripe.
 * confirmed: payment verified by webhook. The only state that puts a stop on the route.
 * payment_failed / expired: hold released, nothing charged.
 */
export type BookingStatus =
  | "pending_payment"
  | "confirmed"
  | "in_progress"
  | "completed"
  | "missed"
  | "canceled"
  | "payment_failed"
  | "expired";

/** Statuses that occupy capacity on a night. */
export const ACTIVE_STATUSES: BookingStatus[] = ["pending_payment", "confirmed", "in_progress", "completed"];

export interface Booking {
  id: string;
  uid: string;
  propertyId: string;
  buildingLabel: string;
  unitLabel: string;
  locationUnverified: boolean;
  serviceDate: string;
  bagCount: number;
  /** Up to 10 flattened cardboard boxes with this pickup. */
  boxes?: boolean;
  instructions?: string;
  contact: { name: string; phone: string; email?: string };
  price: PriceBreakdown;
  status: BookingStatus;
  serviceTerms: TermsAcceptance;
  placementPolicyAcceptedAt: string;
  saveCardConsent?: TermsAcceptance;
  stripeCustomerId: string;
  paymentIntentId?: string;
  paidAt?: string;
  /** Card used, for the receipt (brand and last 4 only). */
  paidWith?: { brand: string; last4: string; wallet?: string };
  holdExpiresAt: string;
  amountRefundedCents: number;
  refundState: "none" | "pending" | "partial" | "full";
  disputed?: boolean;
  completedAt?: string;
  /** Set when the customer deleted their account; contact details are then removed. */
  customerDeletedAt?: string;
  /** Each time the customer moved this pickup to another night. */
  reschedules?: { from: string; to: string; at: string }[];
  /** Proof-of-pickup photo, required to complete a stop. The image itself is in pickupPhotos/{bookingId}. */
  photo?: { takenAt: string; expiresAt: string; bytes: number };
  /** Set when the pickup was booked automatically from the customer's repeat pickups. */
  repeatPlanId?: string;
  /** Move-out cleanout: 4-10 tied bags (no furniture). Limited per night. */
  moveOut?: boolean;
  /** Set on a declined repeat charge that paused the customer's repeat pickups. */
  repeatPlanPaused?: boolean;
  /** When and by whom the pickup was canceled. */
  canceledAt?: string;
  canceledBy?: "customer" | "owner";
  /** Owner's note, e.g. why a pickup was missed. */
  ownerNote?: string;
  createdAt: string;
  updatedAt: string;
}

export type RefundRequestStatus = "pending_review" | "approved" | "denied" | "refunded" | "failed";

export interface RefundRequest {
  id: string;
  bookingId: string;
  uid: string;
  /** Who started it: a resident asking after the cutoff, or the owner on their own. */
  origin: "customer_exception" | "customer_cancel" | "owner";
  reason: string;
  requestedCents: number;
  approvedCents?: number;
  status: RefundRequestStatus;
  reviewedBy?: string;
  reviewNote?: string;
  stripeRefundId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditEntry {
  at: string;
  actor: string; // uid, "stripe" or "system"
  action: string;
  bookingId?: string;
  refundRequestId?: string;
  detail?: Record<string, unknown>;
}

/** discountCodes/{CODE}: managed by the owner in the app. */
export interface DiscountCode {
  code: string;
  description?: string;
  /** Exactly one of these. */
  percentOff?: number;
  amountOffCents?: number;
  /** Only for customers who haven't paid for a pickup before. */
  newCustomersOnly: boolean;
  active: boolean;
  /** Total uses allowed across all customers (paid bookings). Unlimited if missing. */
  maxRedemptions?: number;
  redemptions?: number;
  /** Last day it works (YYYY-MM-DD, Eastern). No end date if missing. */
  expiresOn?: string;
}

/** A customer's review of a completed pickup. Id = the booking id (one review per pickup). */
export type ReviewStatus = "pending" | "approved" | "hidden";
export interface Review {
  /** Booking id for a pickup review; "general-<uid>" for a general review (one per account). */
  id: string;
  /** "" for a general review from the Help page. */
  bookingId: string;
  uid: string;
  propertyId: string;
  /** Shown publicly when approved: first name and last initial, e.g. "Jason V." */
  displayName: string;
  rating: 1 | 2 | 3 | 4 | 5;
  comment: string;
  status: ReviewStatus;
  createdAt: string;
  updatedAt: string;
}

/**
 * A customer's repeat pickups: the same nights every week, booked and charged to their saved card
 * around noon the day before each pickup. One per customer; the document id is their uid.
 */
export interface RepeatPlan {
  uid: string;
  status: "active" | "paused";
  /** Why it's paused: the customer paused it, or two declined charges in a row. */
  pausedReason?: "customer" | "card_declined";
  /** Weeknights, 1 (Monday) to 5 (Friday). */
  weekdays: number[];
  propertyId: string;
  buildingLabel: string;
  unitLabel: string;
  bagCount: number;
  boxes?: boolean;
  instructions?: string;
  contact: { name: string; phone: string; email?: string };
  /** Card saved for charges without the customer present (SetupIntent with usage off_session). */
  paymentMethodId: string;
  stripeCustomerId: string;
  /** Live or test Stripe mode the card was saved in; charges only run in the same mode. */
  livemode: boolean;
  card?: { brand?: string; last4?: string };
  /** Service terms version accepted when the plan was set up (copied onto each booking). */
  serviceTermsVersion: string;
  /** Nights the customer chose to skip (YYYY-MM-DD). */
  skipDates: string[];
  /** Vacation holds: no pickups or charges from..to (inclusive). */
  holds?: { from: string; to: string }[];
  consecutiveFailures: number;
  /** The exact authorization the customer agreed to. */
  consent: { version: string; text: string; acceptedAt: string };
  lastRun?: { date: string; outcome: "booked" | "declined" | "skipped" | "full" | "unavailable"; bookingId?: string };
  createdAt: string;
  updatedAt: string;
}
