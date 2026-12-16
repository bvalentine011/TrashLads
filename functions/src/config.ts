/**
 * Business rules for Trash Lad payments. Every value the server trusts lives
 * here, so the client can never supply its own price, capacity or terms.
 */
export const PRICING = {
  currency: "usd",
  baseFeeCents: 500,
  perBagCents: 300,
  allowedBagCounts: [1, 2, 3] as const,
  /** Up to 10 flattened cardboard boxes: +$3, like a bag. Boxes alone are $8 ($5 pickup fee + $3). */
  maxBoxes: 10,
  boxAddOnCents: 300,
  /** Move-out cleanout: tied bags only (no furniture), same $5 + $3 a bag, 4 to 10 bags. */
  moveOutMinBags: 4,
  moveOutMaxBags: 10,
  /**
   * Sales tax is not calculated yet. Set this only after deciding, with an
   * accountant, whether trash valet service is taxable where you operate.
   * Stripe Tax is the recommended way to add it (see README).
   */
  taxRateBasisPoints: 0,
} as const;

export const CAPACITY = {
  maxStopsPerNight: 300,
  maxBagsPerNight: 900, // 300 stops × up to 3 bags, so stops are the only real limit
  /** Move-out cleanouts (4-10 bags) take truck space and time, so only this many a night. Owner's choice, Dec 14 2026. */
  maxMoveOutsPerNight: 2,
} as const;

export const SCHEDULE = {
  timeZone: "America/New_York",
  /** Pickup window shown to residents. Minutes after midnight, Eastern. */
  windowStartMinutes: 18 * 60,
  windowEndMinutes: 23 * 60,
  /** Same-day bookings close at 10 PM Eastern. */
  sameDayCutoffMinutes: 22 * 60,
  /** Residents can cancel for a full refund until 5 PM Eastern on the pickup date. */
  customerCancelCutoffMinutes: 17 * 60,
  /** How far ahead residents can book. */
  bookingHorizonDays: 21,
  /** Weeknights only: Monday (1) to Friday (5). */
  serviceWeekdays: [1, 2, 3, 4, 5] as const,
  /**
   * Holidays with no service. Keep in sync with SCHEDULE in web/src/data/rules.ts.
   * 2027: Juneteenth (Sat) is observed Fri 6/18, July 4 (Sun) on Mon 7/5, New Year's 2028 (Sat) on Fri 12/31.
   * Other nights the owner closes live in Firestore: settings/closedNights.
   */
  closedDates: ["2026-11-26", "2026-11-27", "2026-12-24", "2026-12-25", "2026-12-31", "2027-01-01", "2027-01-18", "2027-05-31", "2027-06-18", "2027-07-05", "2027-09-06", "2027-11-25", "2027-11-26", "2027-12-24", "2027-12-31"] as const,
} as const;

/** Trash Lads Privacy Policy (web/src/screens/Privacy.tsx). Keep in step with PRIVACY there. */
export const PRIVACY = { version: "1.0" } as const;

export const TERMS = {
  /**
   * The Trash Lads Terms and Conditions, one document.
   * 1.0: interim page (Dec 2, 2026, accepted by testers). 1.1: the lawyer-approved nine sections
   * (with the owner's 5 PM and 30 lb changes) plus the account and pickup terms; effective Dec 2, 2026.
   * 1.2: adds flattened cardboard boxes (at a glance, Sections 14 and 15); effective Dec 3, 2026.
   * 1.3: same-day request cutoff 10 PM instead of 8 PM (Section 6); effective Dec 10, 2026.
   * 1.4: pickup fee $5 instead of $8 (bags still $3; boxes alone $5); effective Dec 10, 2026.
   * 1.5: flattened boxes always add $3, like a bag (boxes alone $8); effective Dec 10, 2026.
   * After a material change: add the new version (keep the old text in web/src/screens/Terms.tsx),
   * bump these, and customers must accept again before their next booking.
   */
  documentVersion: "1.5",
  effectiveDate: "2026-12-10",
  registrationTermsVersion: "1.5",
  serviceTermsVersion: "1.5",
  savedCardConsentVersion: "2026-11-01",
  savedCardConsentText:
    "Save this card to my Trash Lad account so I can use it for future bookings. " +
    "I can remove it at any time from my account. Trash Lad will only charge it when I book.",
} as const;

/**
 * Repeat pickups: booked and charged automatically around noon the day before each pickup night.
 * The authorization is its own consent, separate from the Terms, so turning the feature on doesn't
 * make everyone re-accept the Terms. {price} is replaced with the per-pickup price.
 * Flagged for lawyer review. Change the version whenever the text changes (web/src/data/repeat.ts too).
 */
export const REPEAT = {
  consentVersion: "2026-12-14",
  consentText:
    "I authorize Trash Lads to book my repeat pickups and charge this card around noon the day before " +
    "each pickup night ({price} per pickup at today's prices). I'll get an email for each charge. " +
    "I can skip a night before noon the day before, cancel a booked pickup free before 5 PM on the pickup day, " +
    "or stop repeat pickups at any time from My Pickups. If prices change, I'll be told before the new price applies.",
  /** Minutes after midnight Eastern: the daily run, and the cutoff for skipping tomorrow. */
  runMinutes: 12 * 60,
  /** Declined charges in a row before the plan pauses itself. */
  maxConsecutiveFailures: 2,
} as const;

export function repeatConsentText(priceCents: number): string {
  return REPEAT.consentText.replace("{price}", `$${(priceCents / 100).toFixed(2)}`);
}

export const PAYMENTS = {
  /** Unpaid bookings hold capacity for this long before they are released. */
  holdMinutes: 30,
} as const;

export const ROLES = {
  /** Firebase Auth custom claim that marks an owner account. */
  ownerClaim: "owner",
} as const;

export const SITE = {
  url: "https://trashlads.com",
  /** Business phone, shown in property reports. */
  phone: "(910) 302-7346",
} as const;

export const EMAIL = {
  /** Must be on a domain verified in Resend (trashlads.com). */
  from: "Trash Lads <hello@trashlads.com>",
  /**
   * Where replies go. Leave empty to send replies to the "from" address, which only works
   * once that mailbox exists. Set this to the business inbox you actually read.
   */
  replyTo: "hello@trashlads.com",
} as const;

export const OWNER_ALERTS = {
  /** Who gets an email for every paid booking. */
  emails: ["service@binporters.com", "bvalentine011@gmail.com"],
} as const;

export const PHOTOS = {
  /** Proof-of-pickup photos are deleted this many days after they're taken. */
  retentionDays: 30,
  /** The app shrinks photos to about 150–400 KB before upload; anything outside this range is refused. */
  minBytes: 2_000,
  maxBytes: 750_000,
} as const;

/** Code offered in the welcome email. It's only mentioned while it's active in Owner → Discounts. */
export const WELCOME_OFFER_CODE = "WELCOME30";
