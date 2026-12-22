import type {
  CustomerSummary,
  DiscountCode,
  Booking, BookingDraft, BookingStatus, NightTotals, Property, RefundRequest, SessionUser, SupportCategory, SupportRequest, SupportStatus, Unsubscribe,
} from "./types";

export interface SignUpInput {
  name: string;
  email: string;
  phone: string;
  password: string;
  /** Account terms version the person ticked at sign-up. */
  acceptedTermsVersion: string;
  /** Privacy Policy version agreed to in the sign-up dialog. */
  privacyVersion: string;
  /** Ticked "I am 18 years of age or older." */
  ageConfirmed: boolean;
}

/**
 * Everything the screens need. FirebaseSource talks to Firebase Auth, Firestore
 * and Cloud Functions; DemoSource keeps sample data in memory so the app can be
 * clicked through with no backend.
 */
export interface DataSource {
  readonly mode: "live" | "demo";

  onSession(cb: (u: SessionUser | null) => void): Unsubscribe;
  signIn(email: string, password: string): Promise<void>;
  signUp(input: SignUpInput): Promise<void>;
  signOut(): Promise<void>;
  sendPasswordReset(email: string): Promise<void>;
  acceptRegistrationTerms(version: string, ageConfirmed: boolean): Promise<void>;
  /** Permanently deletes the signed-in customer's account. Needs their password again. */
  deleteAccount(password: string): Promise<void>;
  updateProfile(patch: { name?: string; phone?: string; defaults?: SessionUser["defaults"]; emailPrefs?: SessionUser["emailPrefs"] }): Promise<void>;

  listProperties(): Promise<Property[]>;
  nightTotals(dates: string[]): Promise<Record<string, NightTotals>>;

  watchMyBookings(cb: (b: Booking[]) => void): Unsubscribe;
  watchBooking(id: string, cb: (b: Booking | null) => void): Unsubscribe;
  cancelBooking(id: string): Promise<{ canceled: boolean; reason?: string }>;
  /** Moves a paid pickup to another night, before 5 PM on its pickup day. No extra charge. */
  rescheduleBooking(id: string, serviceDate: string): Promise<void>;
  requestRefund(bookingId: string, reason: string): Promise<void>;
  watchMyRefundRequests(cb: (r: RefundRequest[]) => void): Unsubscribe;
  /** The proof-of-pickup photo as a data URL, or null once it has been deleted. Customer (own) or owner. */
  getPickupPhoto(bookingId: string): Promise<string | null>;

  createSupportRequest(input: { bookingId?: string; category: SupportCategory; message: string }): Promise<string>;
  watchMySupport(cb: (r: SupportRequest[]) => void): Unsubscribe;

  /** Demo mode only: books and "pays" without Stripe. */
  demoCheckout?(draft: BookingDraft, opts: { saveCard: boolean; discountCode?: string }): Promise<string>;
  /** Checks a code for the signed-in customer and returns the discounted price. */
  previewDiscount(code: string, bagCount: number, boxes?: boolean, moveOut?: boolean): Promise<import("../payments/api").DiscountPreview>;
  /** Owner: all discount codes. */
  ownerListDiscounts(): Promise<DiscountCode[]>;
  /** Owner: create or update a code. */
  ownerSaveDiscount(d: DiscountCode): Promise<void>;

  // Owner
  watchNight(date: string, cb: (b: Booking[]) => void): Unsubscribe;
  /** Owner: every booking with a pickup date from `from` to `to` (inclusive). */
  watchRange(from: string, to: string, cb: (b: Booking[]) => void): Unsubscribe;
  ownerSetStatus(bookingId: string, status: BookingStatus, note?: string): Promise<void>;
  /** Cancel a paid pickup; with refund, whatever's left is refunded in full. */
  ownerCancel(bookingId: string, refund: boolean): Promise<void>;
  /** Owner: every canceled booking and every booking with a refund. */
  watchCanceledAndRefunded(cb: (b: Booking[]) => void): Unsubscribe;
  /** Completes a stop. A photo (JPEG data URL) is required. */
  ownerCompleteWithPhoto(bookingId: string, photoDataUrl: string): Promise<void>;
  ownerStartNight(date: string): Promise<number>;
  watchRefundQueue(cb: (r: RefundRequest[]) => void): Unsubscribe;
  ownerReviewRefund(id: string, decision: "approve" | "deny", amountCents?: number, note?: string): Promise<void>;
  ownerRefund(bookingId: string, reason: string, amountCents?: number): Promise<void>;
  watchSupportQueue(cb: (r: SupportRequest[]) => void): Unsubscribe;
  /** "I'm in the area" alerts on this device. */
  pushStatus(): Promise<import("./push").PushStatus>;
  enablePush(): Promise<void>;
  disablePush(): Promise<void>;
  /** Owner: tell everyone signed up at a community that you're there (push + text). */
  ownerAnnounceNearby(propertyId: string): Promise<NearbyResult>;
  /** Owner: everyone who has signed up (except owners), A–Z by name, with booking counts. */
  ownerListCustomers(): Promise<CustomerSummary[]>;
  /** Owner: every community, including paused ones, sorted by name. */
  ownerListProperties(): Promise<Property[]>;
  /** Owner: add a community (no id) or update one. Returns its id. */
  ownerSaveProperty(p: PropertyInput): Promise<string>;
  /** Nights the owner closed from the app (date → reason). Anyone can read them. */
  watchClosedNights(cb: (nights: Record<string, string>) => void): Unsubscribe;
  /** Owner: close a night (with a reason), or reopen it with reason null. */
  ownerSetClosedNight(date: string, reason: string | null): Promise<void>;
  /** Removes a community from the owner's list and the booking page. Refused while it has upcoming pickups. */
  ownerDeleteProperty(id: string): Promise<void>;

  // Visit counter
  countVisit(source: import("./visits").VisitSource, returning: boolean): Promise<void>;
  ownerVisits(days: number): Promise<import("./types").VisitDay[]>;
  ownerUndoVisit(date: string, source: import("./visits").VisitSource, returning: boolean): Promise<void>;

  // Property manager reports
  ownerGetPropertyContact(propertyId: string): Promise<{ name?: string; email?: string } | null>;
  ownerSavePropertyContact(propertyId: string, c: { name?: string; email?: string }): Promise<void>;
  ownerPropertyReport(propertyId: string, month: string): Promise<import("./propertyReport").PropertyReportResult>;
  ownerSendPropertyReport(propertyId: string, month: string): Promise<{ sentTo: string; sentAt: string }>;

  // Repeat pickups
  /** Owner switches (settings/features). Anyone can read them. */
  watchFeatures(cb: (f: import("./types").Features) => void): Unsubscribe;
  ownerSetFeature(name: keyof import("./types").Features, on: boolean): Promise<void>;
  watchMyRepeatPlan(cb: (p: import("./types").RepeatPlan | null) => void): Unsubscribe;
  /** Owner: every customer's repeat pickups (for the Repeat tag on the route). */
  watchRepeatPlans(cb: (p: import("./types").RepeatPlan[]) => void): Unsubscribe;
  /** Starts collecting a card for repeat pickups. "demo" in demo mode (no Stripe). */
  repeatStartSetup(): Promise<{ clientSecret: string }>;
  repeatSave(input: import("./types").RepeatPlanInput): Promise<void>;
  repeatPause(): Promise<void>;
  repeatResume(): Promise<void>;
  repeatStop(): Promise<void>;
  repeatSkip(date: string, skip: boolean): Promise<void>;
  repeatHold(from: string, to: string): Promise<void>;
  repeatRemoveHold(from: string, to: string): Promise<void>;
  ownerUpdateSupport(id: string, status: SupportStatus, note?: string): Promise<void>;
  getBooking(id: string): Promise<Booking | null>;

  // Reviews
  /** Approved reviews, newest first (public, for the Home page). */
  listPublicReviews(): Promise<import("./types").Review[]>;
  /** The signed-in customer's own reviews. */
  watchMyReviews(cb: (r: import("./types").Review[]) => void): Unsubscribe;
  /** Rate a completed pickup (bookingId) or leave a general review (null): 1–5 stars, optional comment. Waits for the owner's approval. */
  submitReview(bookingId: string | null, rating: number, comment: string): Promise<void>;
  /** Owner: every review, newest first. */
  watchReviews(cb: (r: import("./types").Review[]) => void): Unsubscribe;
  /** Owner: show a review on the website, or hide it. */
  ownerSetReview(bookingId: string, status: import("./types").ReviewStatus): Promise<void>;
}

export interface PropertyInput {
  id?: string;
  name: string;
  /** Street address, like "1200 Cassia Ln, Raleigh, NC 27607". Optional. */
  address?: string;
  placementStartMinutes: number;
  enabled: boolean;
}

export interface NearbyResult {
  community: string;
  people: number;
  devices: number;
  pushSent: number;
  pushFailed: number;
  textsWanted: number;
  textsSent: number;
  textsFailed: number;
  textsReady: boolean;
}
