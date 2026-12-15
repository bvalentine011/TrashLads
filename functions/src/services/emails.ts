/**
 * Sends the welcome and booking-confirmation emails.
 *
 * Each email has a key (welcome:<uid>, confirmation:<bookingId>). The key is claimed in
 * Firestore before sending, so a trigger that fires twice never emails anyone twice.
 * Recipients always come from Firebase Auth, never from a field a browser can write,
 * so nobody can use Trash Lads to email an address that isn't theirs.
 */
import { WELCOME_OFFER_CODE } from "../config";
import { easternNow } from "../dates";
import type { Booking, DiscountCode } from "../domain/types";
import { propertyReportEmail, type PropertyReportInput } from "../emails/templates";
import { confirmationEmail, pickedUpEmail, pickupMovedEmail, receiptEmail, refundEmail, repeatDeclinedEmail, welcomeEmail, type EmailContent } from "../emails/templates";

export interface OutgoingEmail extends EmailContent {
  to: string;
  idempotencyKey: string;
}

export interface EmailDeps {
  /** Returns false if this key was already claimed (already sent or in progress). */
  claim(key: string, info: { to: string; kind: string }): Promise<boolean>;
  record(key: string, result: { status: "sent"; providerId: string } | { status: "failed" | "skipped"; reason: string }): Promise<void>;
  /** Null when no email provider is set up yet. */
  send: ((msg: OutgoingEmail) => Promise<{ id: string }>) | null;
  authUser(uid: string): Promise<{ email?: string; emailVerified?: boolean; name?: string } | null>;
  property(id: string): Promise<{ name?: string; placementStartMinutes?: number } | null>;
  /** The customer's email settings (Account → Notifications). Missing means on. */
  emailPrefs(uid: string): Promise<{ bookingConfirmations?: boolean; pickupPhotos?: boolean }>;
  /** The proof-of-pickup JPEG, if there is one. */
  photo(bookingId: string): Promise<Buffer | null>;
  /** A discount code from Owner → Discounts, or null. Optional so older callers still work. */
  discount?(code: string): Promise<DiscountCode | null>;
  /** For the welcome offer's expiry check. Defaults to the real time. */
  now?(): Date;
  log(msg: string, data?: Record<string, unknown>): void;
}

export type EmailOutcome = "sent" | "duplicate" | "no_recipient" | "not_configured" | "failed" | "turned_off";

async function deliver(deps: EmailDeps, key: string, kind: string, to: string | undefined, content: EmailContent): Promise<EmailOutcome> {
  if (!to) {
    deps.log("email skipped: no address", { key });
    return "no_recipient";
  }
  if (!deps.send) {
    deps.log("email skipped: RESEND_API_KEY not set", { key });
    return "not_configured";
  }
  if (!(await deps.claim(key, { to, kind }))) return "duplicate";
  try {
    const { id } = await deps.send({ ...content, to, idempotencyKey: key });
    await deps.record(key, { status: "sent", providerId: id });
    return "sent";
  } catch (err) {
    const reason = (err as Error).message.slice(0, 500);
    await deps.record(key, { status: "failed", reason });
    deps.log("email failed", { key, reason });
    return "failed";
  }
}

/** The welcome offer, if the code is set up and still usable today. */
export async function welcomeOffer(deps: Pick<EmailDeps, "discount" | "now">): Promise<{ code: string; label: string } | null> {
  if (!deps.discount) return null;
  let d: DiscountCode | null = null;
  try {
    d = await deps.discount(WELCOME_OFFER_CODE);
  } catch {
    return null;
  }
  if (!d || !d.active) return null;
  const today = easternNow(deps.now ? deps.now() : new Date()).date;
  if (d.expiresOn && d.expiresOn < today) return null;
  if (d.maxRedemptions !== undefined && (d.redemptions ?? 0) >= d.maxRedemptions) return null;
  const off = d.percentOff ? `${d.percentOff}% off` : d.amountOffCents ? `$${(d.amountOffCents / 100).toFixed(d.amountOffCents % 100 ? 2 : 0)} off` : null;
  if (!off) return null;
  return { code: d.code || WELCOME_OFFER_CODE, label: `${off} your first pickup` };
}

export async function sendWelcome(deps: EmailDeps, uid: string, profileName?: string): Promise<EmailOutcome> {
  const [user, offer] = await Promise.all([deps.authUser(uid), welcomeOffer(deps)]);
  return deliver(deps, `welcome:${uid}`, "welcome", user?.email, welcomeEmail({ name: user?.name || profileName, offer: offer ?? undefined }));
}

/** Call with the booking before and after a change. Sends only on the move into "confirmed". */
export async function sendConfirmationIfNewlyConfirmed(
  deps: EmailDeps,
  before: Pick<Booking, "status"> | undefined,
  after: Booking,
): Promise<EmailOutcome | "not_applicable"> {
  if (after.status !== "confirmed" || before?.status === "confirmed") return "not_applicable";
  const [prefs, user, property] = await Promise.all([deps.emailPrefs(after.uid), deps.authUser(after.uid), deps.property(after.propertyId)]);
  const receipt = {
    bookingId: after.id,
    serviceDate: after.serviceDate,
    price: {
      baseFeeCents: after.price.baseFeeCents, perBagCents: after.price.perBagCents, bagCount: after.price.bagCount,
      taxCents: after.price.taxCents, totalCents: after.price.totalCents,
      discountCode: after.price.discountCode, discountCents: after.price.discountCents,
      boxes: after.price.boxes, boxCents: after.price.boxCents,
    },
    paidAt: after.paidAt,
    paidWith: after.paidWith,
  };
  // Terms, Section 4: a receipt always goes out. With booking emails off, it's the receipt on its own.
  if (prefs.bookingConfirmations === false) {
    return deliver(deps, `confirmation:${after.id}`, "receipt", user?.email, receiptEmail({ ...receipt, name: after.contact?.name || user?.name }));
  }
  const content = confirmationEmail({
    ...receipt,
    name: after.contact?.name || user?.name,
    bookingId: after.id,
    serviceDate: after.serviceDate,
    propertyName: property?.name || "Your community",
    buildingLabel: after.buildingLabel,
    unitLabel: after.unitLabel,
    bagCount: after.bagCount,
    boxes: after.boxes, moveOut: after.moveOut,
    instructions: after.instructions,
    totalCents: after.price.totalCents,
    placementStartMinutes: property?.placementStartMinutes,
  });
  return deliver(deps, `confirmation:${after.id}`, "confirmation", user?.email, content);
}

/** Call with the booking before and after a change. Sends only on the move into "completed", with the photo inline. */
export async function sendPickedUpIfNewlyCompleted(
  deps: EmailDeps,
  before: Pick<Booking, "status"> | undefined,
  after: Booking,
): Promise<EmailOutcome | "not_applicable"> {
  if (after.status !== "completed" || before?.status === "completed") return "not_applicable";
  if ((await deps.emailPrefs(after.uid)).pickupPhotos === false) return "turned_off";
  const [user, property, photo] = await Promise.all([deps.authUser(after.uid), deps.property(after.propertyId), deps.photo(after.id)]);
  const content = pickedUpEmail({
    name: after.contact?.name || user?.name,
    bookingId: after.id,
    serviceDate: after.serviceDate,
    propertyName: property?.name || "your community",
    buildingLabel: after.buildingLabel,
    unitLabel: after.unitLabel,
    bagCount: after.bagCount,
    boxes: after.boxes, moveOut: after.moveOut,
    completedAt: after.completedAt ?? after.updatedAt,
    photoJpeg: photo ?? undefined,
  });
  return deliver(deps, `pickedup:${after.id}`, "picked_up", user?.email, content);
}

/** Call with the booking before and after a change. Sends when a confirmed pickup moves to another night. */
export async function sendPickupMovedIfMoved(
  deps: EmailDeps,
  before: Pick<Booking, "status" | "serviceDate"> | undefined,
  after: Booking,
): Promise<EmailOutcome | "not_applicable"> {
  if (!before || before.status !== "confirmed" || after.status !== "confirmed" || before.serviceDate === after.serviceDate) return "not_applicable";
  if ((await deps.emailPrefs(after.uid)).bookingConfirmations === false) return "turned_off";
  const [user, property] = await Promise.all([deps.authUser(after.uid), deps.property(after.propertyId)]);
  const content = pickupMovedEmail({
    name: after.contact?.name || user?.name,
    bookingId: after.id,
    fromDate: before.serviceDate,
    toDate: after.serviceDate,
    propertyName: property?.name || "Your community",
    buildingLabel: after.buildingLabel,
    unitLabel: after.unitLabel,
    bagCount: after.bagCount,
    boxes: after.boxes, moveOut: after.moveOut,
    placementStartMinutes: property?.placementStartMinutes,
  });
  return deliver(deps, `moved:${after.id}:${after.reschedules?.length ?? 0}`, "pickup_moved", user?.email, content);
}

/**
 * Call with the booking before and after a change. Sends "your refund is on its way" each time
 * Stripe confirms more money went back, whoever started the refund. Always sent (it's about
 * the customer's money, so it isn't one of the optional emails).
 */
export async function sendRefundIfRefunded(
  deps: EmailDeps,
  before: Pick<Booking, "amountRefundedCents"> | undefined,
  after: Booking,
): Promise<EmailOutcome | "not_applicable"> {
  const refunded = (after.amountRefundedCents ?? 0) - (before?.amountRefundedCents ?? 0);
  if (!before || refunded <= 0 || after.customerDeletedAt) return "not_applicable";
  const user = await deps.authUser(after.uid);
  const content = refundEmail({
    name: after.contact?.name || user?.name,
    bookingId: after.id,
    serviceDate: after.serviceDate,
    refundedCents: refunded,
    totalRefundedCents: after.amountRefundedCents,
    paidCents: after.price.totalCents,
    paidWith: after.paidWith,
  });
  return deliver(deps, `refund:${after.id}:${after.amountRefundedCents}`, "refund", user?.email, content);
}

/** A repeat pickup's automatic charge was declined: tell the customer (and whether the plan paused). */
export async function sendRepeatDeclined(
  deps: EmailDeps,
  before: Pick<Booking, "status"> | undefined,
  after: Booking,
  card?: { brand?: string; last4?: string },
): Promise<EmailOutcome | "not_applicable"> {
  if (!after.repeatPlanId || after.status !== "payment_failed" || before?.status === "payment_failed" || after.customerDeletedAt) return "not_applicable";
  const user = await deps.authUser(after.uid);
  const content = repeatDeclinedEmail({
    name: after.contact?.name || user?.name,
    serviceDate: after.serviceDate,
    amountCents: after.price.totalCents,
    card,
    paused: after.repeatPlanPaused === true,
  });
  return deliver(deps, `repeat-declined:${after.id}`, "repeat_declined", user?.email, content);
}

/** Emails a community's monthly report to its property manager. sendId makes each press of Send its own email. */
export async function sendPropertyReport(deps: EmailDeps, to: string, input: PropertyReportInput, propertyId: string, month: string, sendId: string): Promise<EmailOutcome> {
  return deliver(deps, `property-report:${propertyId}:${month}:${sendId}`, "property_report", to, propertyReportEmail(input));
}
