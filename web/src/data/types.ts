/** Shapes shared by the Firebase and demo data sources. They mirror functions/src/domain/types.ts. */

export type BookingStatus =
  | "pending_payment"
  | "confirmed"
  | "in_progress"
  | "completed"
  | "missed"
  | "canceled"
  | "payment_failed"
  | "expired";

export interface Price {
  currency: string;
  bagCount: number;
  baseFeeCents: number;
  perBagCents: number;
  bagSubtotalCents: number;
  subtotalCents: number;
  taxCents: number;
  /** Set when a discount code was applied. */
  discountCode?: string;
  discountCents?: number;
  totalCents: number;
}

export interface Property {
  id: string;
  name: string;
  approved: boolean;
  enabled: boolean;
  /** Street address, for the owner's records and directions. */
  address?: string;
  /** Earliest time bags may go out, minutes after midnight. Defaults to 5 PM. */
  placementStartMinutes?: number;
  buildings?: { label: string; units?: string[] }[];
  /** Removed by the owner. Kept (hidden) so past bookings still show the community's name. */
  deleted?: boolean;
  deletedAt?: string;
}

export interface Booking {
  id: string;
  /** Set when booked automatically from the customer's repeat pickups. */
  repeatPlanId?: string;
  /** Move-out cleanout (4-10 bags). */
  moveOut?: boolean;
  uid: string;
  propertyId: string;
  buildingLabel: string;
  unitLabel: string;
  locationUnverified: boolean;
  serviceDate: string;
  bagCount: number;
  /** Up to 10 flattened cardboard boxes. */
  boxes?: boolean;
  instructions?: string;
  contact: { name: string; phone: string; email?: string };
  price: Price;
  status: BookingStatus;
  paidAt?: string;
  completedAt?: string;
  reschedules?: { from: string; to: string; at: string }[];
  /** Proof-of-pickup photo info; the image is loaded separately with getPickupPhoto. */
  photo?: { takenAt: string; expiresAt: string; bytes: number };
  ownerNote?: string;
  amountRefundedCents: number;
  refundState: "none" | "pending" | "partial" | "full";
  disputed?: boolean;
  createdAt: string;
  canceledAt?: string;
  canceledBy?: "customer" | "owner";
}

export type RefundRequestStatus = "pending_review" | "approved" | "denied" | "refunded" | "failed";

export interface RefundRequest {
  id: string;
  bookingId: string;
  uid: string;
  origin: "customer_exception" | "customer_cancel" | "owner";
  reason: string;
  requestedCents: number;
  approvedCents?: number;
  status: RefundRequestStatus;
  reviewNote?: string;
  createdAt: string;
}

export type SupportCategory = "missed_pickup" | "billing" | "damage" | "account" | "other";
export type SupportStatus = "open" | "in_progress" | "resolved";

export interface SupportRequest {
  id: string;
  uid: string;
  bookingId?: string;
  category: SupportCategory;
  message: string;
  contactName: string;
  contactEmail: string;
  status: SupportStatus;
  ownerNote?: string;
  createdAt: string;
}

export interface SessionUser {
  uid: string;
  email: string;
  name: string;
  phone?: string;
  isOwner: boolean;
  /** Version of the account terms this user accepted, if any. */
  registrationTermsVersion?: string;
  defaults?: { propertyId?: string; buildingLabel?: string; unitLabel?: string; instructions?: string };
  /** Account → Notifications. Each is on unless turned off. */
  emailPrefs?: EmailPrefs;
}

export interface EmailPrefs {
  bookingConfirmations: boolean;
  pickupPhotos: boolean;
  /** Offers and announcements. Off unless the customer turns it on (Privacy Policy, Section 3). */
  promotions: boolean;
  /** Texts when the Trash Lad is at their community. Off unless turned on (texting consent). */
  nearbyTexts: boolean;
}

export interface BookingDraft {
  propertyId: string;
  buildingLabel?: string;
  unitLabel: string;
  serviceDate: string;
  /** 0 only with boxes; 4-10 only for a move-out cleanout. */
  bagCount: number;
  /** Up to 10 flattened cardboard boxes. */
  boxes?: boolean;
  /** Move-out cleanout: 4-10 tied bags, no furniture. */
  moveOut?: boolean;
  instructions?: string;
  contact: { name: string; phone: string; email?: string };
  acceptedPlacementPolicy: boolean;
}

export interface NightTotals {
  stops: number;
  bags: number;
}

export type Unsubscribe = () => void;

/** Owner: one row in the customer directory. */
export interface CustomerSummary {
  uid: string;
  name: string;
  email: string;
  phone?: string;
  /** Saved pickup spot from Account, if any. */
  communityName?: string;
  buildingLabel?: string;
  unitLabel?: string;
  /** Paid bookings (confirmed, on route, completed, missed or canceled after paying). */
  bookings: number;
  lastPickupDate?: string;
}

/** Owner-managed discount code (discountCodes/{code}). */
export interface DiscountCode {
  code: string;
  description?: string;
  percentOff?: number;
  amountOffCents?: number;
  newCustomersOnly: boolean;
  active: boolean;
  maxRedemptions?: number;
  redemptions?: number;
  expiresOn?: string;
}

/** A customer's review of a completed pickup (id = booking id). Approved ones show on the Home page. */
export type ReviewStatus = "pending" | "approved" | "hidden";
export interface Review {
  /** Booking id, or "general-<uid>" for a general review from the Help page. */
  id: string;
  /** "" for a general review. */
  bookingId: string;
  uid: string;
  propertyId: string;
  /** First name and last initial, e.g. "Jason V." */
  displayName: string;
  rating: 1 | 2 | 3 | 4 | 5;
  comment: string;
  status: ReviewStatus;
  createdAt: string;
  updatedAt: string;
}

/** A customer's repeat pickups (functions/src/domain/types.ts has the full field notes). */
export interface RepeatPlan {
  uid: string;
  status: "active" | "paused";
  pausedReason?: "customer" | "card_declined";
  /** 1 (Monday) to 5 (Friday). */
  weekdays: number[];
  propertyId: string;
  buildingLabel: string;
  unitLabel: string;
  bagCount: number;
  boxes?: boolean;
  instructions?: string;
  contact: { name: string; phone: string; email?: string };
  card?: { brand?: string; last4?: string };
  skipDates: string[];
  /** Vacation holds: no pickups or charges from..to (inclusive). */
  holds?: { from: string; to: string }[];
  consecutiveFailures: number;
  consent: { version: string; text: string; acceptedAt: string };
  lastRun?: { date: string; outcome: "booked" | "declined" | "skipped" | "full" | "unavailable"; bookingId?: string };
  createdAt: string;
  updatedAt: string;
}

export interface RepeatPlanInput {
  weekdays: number[];
  propertyId: string;
  buildingLabel?: string;
  unitLabel: string;
  bagCount: number;
  boxes?: boolean;
  instructions?: string;
  contact: { name: string; phone: string; email?: string };
  acceptedServiceTermsVersion: string;
  acceptedPlacementPolicy: boolean;
  /** Present when the customer ticked the repeat authorization. */
  consentVersion?: string;
  /** Present when a new card was just entered. */
  setupIntentId?: string;
}

export interface Features {
  repeatPickups: boolean;
}

/** One day's anonymous website visits (Eastern date). */
export interface VisitDay {
  date: string;
  visitors: number;
  returning: number;
  sources: Partial<Record<import("./visits").VisitSource, number>>;
  /** Phones vs computers (counted from Dec 30, 2026). */
  devices?: { phone?: number; computer?: number };
}
