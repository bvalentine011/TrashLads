import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { defineSecret } from "firebase-functions/params";
import { HttpsError, onCall, onRequest, type CallableRequest } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { onDocumentCreated, onDocumentUpdated } from "firebase-functions/v2/firestore";
import { logger, setGlobalOptions } from "firebase-functions/v2";
import Stripe from "stripe";
import { FirestoreStore } from "./adapters/firestoreStore";
import { assertKeyAllowed } from "./adapters/liveModeGuard";
import { StripeGateway } from "./adapters/stripeGateway";
import { resendSender } from "./adapters/resend";
import { sendConfirmationIfNewlyConfirmed, sendPickedUpIfNewlyCompleted, sendPickupMovedIfMoved, sendWelcome, type EmailDeps } from "./services/emails";
import type { Booking } from "./domain/types";
import { ROLES } from "./config";
import { AppError } from "./domain/errors";
import { createBookingPayment, expireHolds } from "./services/booking";
import type { Caller, Ctx } from "./services/context";
import { cancelBooking, ownerRefund, requestRefundException, reviewRefundRequest } from "./services/refunds";
import { createSaveCardSetup, listSavedCards, preparePaymentElement, removeSavedCard } from "./services/savedMethods";
import { acceptRegistrationTerms } from "./services/terms";
import { handleWebhookEvent } from "./services/webhook";
import { rescheduleMyBooking } from "./services/reschedule";
import { deleteMyAccount as deleteAccount } from "./services/account";
import { ownerSetBookingStatus, ownerStartRoute, purgeExpiredPhotos } from "./services/ownerRoute";

const STRIPE_SECRET_KEY = defineSecret("STRIPE_SECRET_KEY");
const STRIPE_WEBHOOK_SECRET = defineSecret("STRIPE_WEBHOOK_SECRET");
const secrets = [STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET];
/** Resend API key for welcome and confirmation emails. Emails are skipped until it is set. */
const RESEND_API_KEY = defineSecret("RESEND_API_KEY");
const region = "us-east1";
/**
 * App Check blocks calls that don't come from your real website. It's on unless
 * ENFORCE_APP_CHECK=false is set in functions/.env, which is only allowed in test mode:
 * the live-mode guard refuses a live Stripe key while it's off.
 */
const enforceAppCheck = process.env.ENFORCE_APP_CHECK !== "false";
/**
 * The owner chose (Nov 27, 2026) to keep binporters.com's "Domain restricted sharing"
 * policy and not grant allUsers. Functions deploy private, and the Deploy workflow turns
 * off Cloud Run's invoker check (--no-invoker-iam-check) so the website and Stripe can
 * reach them. Each function still checks its caller: callables verify the user's sign-in,
 * the webhook verifies Stripe's signature.
 */
const invoker = "private";

/**
 * Small, capped instances. New Google Cloud projects have a low CPU allowance per region,
 * and Trash Lads' traffic needs a fraction of one CPU. This also keeps the bill near zero.
 */
setGlobalOptions({ region, memory: "256MiB", cpu: "gcf_gen1", maxInstances: 3 });

initializeApp();
const db = getFirestore();
db.settings({ ignoreUndefinedProperties: true });

let cached: { ctx: Ctx; stripe: Stripe } | null = null;
/** Built on first use, so deploys don't need the secret and a live key is checked before any call. */
function context(): { ctx: Ctx; stripe: Stripe } {
  if (cached) return cached;
  const key = STRIPE_SECRET_KEY.value();
  const livemode = assertKeyAllowed(key, process.env);
  const stripe = new Stripe(key, { maxNetworkRetries: 2, appInfo: { name: "Trash Lad" } });
  cached = { stripe, ctx: { store: new FirestoreStore(db), gateway: new StripeGateway(stripe, livemode), now: () => new Date() } };
  return cached;
}

function callerOf(req: CallableRequest): Caller {
  if (!req.auth) throw new HttpsError("unauthenticated", "Sign in to continue.");
  const t = req.auth.token;
  return { uid: req.auth.uid, email: t.email, name: t.name as string | undefined, isOwner: t[ROLES.ownerClaim] === true };
}

/** Wraps a service so AppErrors reach the client as typed HttpsErrors and nothing else leaks. */
function callable<T>(fn: (ctx: Ctx, caller: Caller, data: any) => Promise<T>) {
  return onCall({ region, secrets, enforceAppCheck, invoker }, async (req) => {
    const caller = callerOf(req);
    try {
      return await fn(context().ctx, caller, req.data ?? {});
    } catch (err) {
      if (err instanceof AppError) throw new HttpsError(err.code, err.message, { reason: err.reason });
      if (err instanceof HttpsError) throw err;
      logger.error("callable failed", { uid: caller.uid, error: (err as Error).message });
      throw new HttpsError("internal", "Something went wrong. Try again.");
    }
  });
}

export const acceptTerms = callable((ctx, caller, data) => acceptRegistrationTerms(ctx, caller, data.version, data.ageConfirmed));
export const deleteMyAccount = callable((ctx, caller, data) => deleteAccount(ctx, caller, data));
export const getCheckoutSetup = callable((ctx, caller) => preparePaymentElement(ctx, caller));
export const startBookingPayment = callable((ctx, caller, data) => createBookingPayment(ctx, caller, data));
export const cancelMyBooking = callable((ctx, caller, data) => cancelBooking(ctx, caller, data.bookingId));
export const rescheduleMyPickup = callable((ctx, caller, data) => rescheduleMyBooking(ctx, caller, data));
export const requestRefund = callable((ctx, caller, data) => requestRefundException(ctx, caller, data));
export const ownerReviewRefund = callable((ctx, caller, data) => reviewRefundRequest(ctx, caller, data));
export const ownerIssueRefund = callable((ctx, caller, data) => ownerRefund(ctx, caller, data));
export const startSaveCard = callable((ctx, caller, data) => createSaveCardSetup(ctx, caller, data));
export const listMyCards = callable((ctx, caller) => listSavedCards(ctx, caller));
export const ownerSetStatus = callable((ctx, caller, data) => ownerSetBookingStatus(ctx, caller, data));
export const ownerStartNight = callable((ctx, caller, data) => ownerStartRoute(ctx, caller, data));
export const removeMyCard = callable((ctx, caller, data) => removeSavedCard(ctx, caller, data));

/** Stripe webhook. Point the Stripe endpoint at this function's URL. */
export const stripeWebhook = onRequest({ region, secrets, invoker }, async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).send("Method not allowed");
    return;
  }
  const { ctx, stripe } = context();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(req.rawBody, req.get("stripe-signature") ?? "", STRIPE_WEBHOOK_SECRET.value());
  } catch {
    res.status(400).send("Invalid signature");
    return;
  }
  try {
    const outcome = await handleWebhookEvent(ctx, {
      id: event.id,
      type: event.type,
      livemode: event.livemode,
      object: event.data.object as unknown as Record<string, any>,
    });
    res.status(200).json({ received: true, outcome });
  } catch (err) {
    logger.error("webhook failed", { eventId: event.id, type: event.type, error: (err as Error).message });
    // A non-2xx makes Stripe retry with backoff.
    res.status(500).send("Retry");
  }
});

/** Releases capacity held by checkouts that were never paid. */
export const releaseUnpaidHolds = onSchedule({ region, secrets, schedule: "every 5 minutes", timeZone: "America/New_York" }, async () => {
  const result = await expireHolds(context().ctx);
  if (result.expired || result.skipped) logger.info("holds released", result);
});

/** Firestore + Auth + Resend wiring for the email service. */
function emailDeps(): EmailDeps {
  const log = db.collection("emailLog");
  return {
    async claim(key, info) {
      try {
        await log.doc(key.replace(/\//g, "_")).create({ ...info, status: "sending", createdAt: FieldValue.serverTimestamp() });
        return true;
      } catch (err) {
        if ((err as { code?: number }).code === 6) return false; // ALREADY_EXISTS
        throw err;
      }
    },
    async record(key, result) {
      await log.doc(key.replace(/\//g, "_")).set({ ...result, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    },
    send: resendSender(RESEND_API_KEY.value()),
    async authUser(uid) {
      try {
        const u = await getAuth().getUser(uid);
        return { email: u.email, emailVerified: u.emailVerified, name: u.displayName };
      } catch (err) {
        logger.error("couldn't read the account for an email", { uid, error: (err as Error).message });
        return null;
      }
    },
    async property(id) {
      const snap = await db.collection("properties").doc(id).get();
      return snap.exists ? (snap.data() as { name?: string; placementStartMinutes?: number }) : null;
    },
    async emailPrefs(uid) {
      const snap = await db.collection("users").doc(uid).get();
      const p = snap.get("emailPrefs");
      return p && typeof p === "object" ? p : {};
    },
    async photo(bookingId) {
      const p = await new FirestoreStore(db).getPickupPhoto(bookingId);
      return p?.jpeg ?? null;
    },
    log: (msg, data) => logger.info(msg, data),
  };
}

/** Welcome email, sent once when a new account's profile is created at sign-up. */
export const welcomeEmail = onDocumentCreated(
  { document: "users/{uid}", region, secrets: [RESEND_API_KEY] },
  async (event) => {
    const outcome = await sendWelcome(emailDeps(), event.params.uid, event.data?.get("name"));
    logger.info("welcome email", { uid: event.params.uid, outcome });
  },
);

/** Confirmation email, sent once when the Stripe webhook marks a booking as paid. */
export const bookingConfirmedEmail = onDocumentUpdated(
  { document: "bookings/{bookingId}", region, secrets: [RESEND_API_KEY] },
  async (event) => {
    const before = event.data?.before.data() as Booking | undefined;
    const after = event.data?.after.data() as Booking | undefined;
    if (!after || after.status !== "confirmed" || before?.status === "confirmed") return;
    const outcome = await sendConfirmationIfNewlyConfirmed(emailDeps(), before, { ...after, id: event.params.bookingId });
    logger.info("confirmation email", { bookingId: event.params.bookingId, outcome });
  },
);

/** "Picked up" email with the proof-of-pickup photo, sent once when a stop is completed. */
export const pickupCompletedEmail = onDocumentUpdated(
  { document: "bookings/{bookingId}", region, secrets: [RESEND_API_KEY] },
  async (event) => {
    const before = event.data?.before.data() as Booking | undefined;
    const after = event.data?.after.data() as Booking | undefined;
    if (!after || after.status !== "completed" || before?.status === "completed") return;
    const outcome = await sendPickedUpIfNewlyCompleted(emailDeps(), before, { ...after, id: event.params.bookingId });
    logger.info("picked-up email", { bookingId: event.params.bookingId, outcome });
  },
);

/** "Your pickup moved" email, sent each time a customer reschedules a paid pickup. */
export const pickupMovedEmail = onDocumentUpdated(
  { document: "bookings/{bookingId}", region, secrets: [RESEND_API_KEY] },
  async (event) => {
    const before = event.data?.before.data() as Booking | undefined;
    const after = event.data?.after.data() as Booking | undefined;
    if (!before || !after || before.serviceDate === after.serviceDate || after.status !== "confirmed") return;
    const outcome = await sendPickupMovedIfMoved(emailDeps(), before, { ...after, id: event.params.bookingId });
    logger.info("pickup-moved email", { bookingId: event.params.bookingId, outcome });
  },
);

/** Deletes proof-of-pickup photos once they're past their retention period. */
export const purgeOldPhotos = onSchedule({ region, secrets, schedule: "every day 04:00", timeZone: "America/New_York" }, async () => {
  const deleted = await purgeExpiredPhotos(context().ctx);
  if (deleted) logger.info("expired pickup photos deleted", { deleted });
});
