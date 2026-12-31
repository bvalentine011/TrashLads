import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { createHash } from "node:crypto";
import { defineSecret } from "firebase-functions/params";
import { setReviewStatus, submitReview } from "./services/reviews";
import { HttpsError, onCall, onRequest, type CallableRequest } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { onDocumentCreated, onDocumentUpdated } from "firebase-functions/v2/firestore";
import { logger, setGlobalOptions } from "firebase-functions/v2";
import Stripe from "stripe";
import { FirestoreStore } from "./adapters/firestoreStore";
import { assertKeyAllowed } from "./adapters/liveModeGuard";
import { StripeGateway } from "./adapters/stripeGateway";
import { resendSender } from "./adapters/resend";
import { twilioSender } from "./adapters/twilio";
import { announceNearby, type NearbyDeps } from "./services/nearby";
import { alertCustomerPickupChange } from "./services/customerAlerts";
import { alertOwnerNewBooking } from "./services/ownerAlerts";
import { sendConfirmationIfNewlyConfirmed, sendPickedUpIfNewlyCompleted, sendPickupMovedIfMoved, sendRefundIfRefunded, sendRepeatDeclined, sendWelcome, type EmailDeps } from "./services/emails";
import { countVisit as countVisitFn, ownerUndoVisit as undoVisit, ownerVisits } from "./services/visits";
import { ownerPropertyReport, ownerSendPropertyReport as sendReport } from "./services/propertyReport";
import { pauseRepeatPlan, removeRepeatHold, resumeRepeatPlan, runRepeatPickups, saveRepeatPlan, setRepeatHold, setRepeatSkip, startRepeatSetup, stopRepeatPlan } from "./services/repeat";
import type { Booking, DiscountCode } from "./domain/types";
import { ROLES } from "./config";
import { AppError } from "./domain/errors";
import { createBookingPayment, expireHolds } from "./services/booking";
import type { Caller, Ctx } from "./services/context";
import { cancelBooking, ownerRefund, requestRefundException, reviewRefundRequest } from "./services/refunds";
import { createSaveCardSetup, listSavedCards, preparePaymentElement, removeSavedCard } from "./services/savedMethods";
import { acceptRegistrationTerms } from "./services/terms";
import { handleWebhookEvent } from "./services/webhook";
import { rescheduleMyBooking } from "./services/reschedule";
import { previewDiscount } from "./services/discounts";
import { deleteMyAccount as deleteAccount } from "./services/account";
import { ownerSetBookingStatus, ownerStartRoute, purgeExpiredPhotos } from "./services/ownerRoute";

const STRIPE_SECRET_KEY = defineSecret("STRIPE_SECRET_KEY");
const STRIPE_WEBHOOK_SECRET = defineSecret("STRIPE_WEBHOOK_SECRET");
const secrets = [STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET];
/** Resend API key for welcome and confirmation emails. Emails are skipped until it is set. */
const RESEND_API_KEY = defineSecret("RESEND_API_KEY");
/** Twilio, for "I'm in the area" texts. Texts are skipped until these are set. */
const TWILIO_ACCOUNT_SID = defineSecret("TWILIO_ACCOUNT_SID");
const TWILIO_AUTH_TOKEN = defineSecret("TWILIO_AUTH_TOKEN");
const TWILIO_FROM = defineSecret("TWILIO_FROM");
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
  const stripe = new Stripe(key, { maxNetworkRetries: 2, appInfo: { name: "Trash Lads" } });
  cached = { stripe, ctx: { store: new FirestoreStore(db), gateway: new StripeGateway(stripe, livemode), now: () => new Date() } };
  return cached;
}

function callerOf(req: CallableRequest): Caller {
  if (!req.auth) throw new HttpsError("unauthenticated", "Sign in to continue.");
  const t = req.auth.token;
  return { uid: req.auth.uid, email: t.email, name: t.name as string | undefined, isOwner: t[ROLES.ownerClaim] === true };
}

/** Wraps a service so AppErrors reach the client as typed HttpsErrors and nothing else leaks. */
function callable<T>(fn: (ctx: Ctx, caller: Caller, data: any) => Promise<T>, extraSecrets: typeof secrets = []) {
  return onCall({ region, secrets: [...secrets, ...extraSecrets], enforceAppCheck, invoker }, async (req) => {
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

export const acceptTerms = callable((ctx, caller, data) => acceptRegistrationTerms(ctx, caller, data.version, data.ageConfirmed, data.privacyVersion));
export const deleteMyAccount = callable((ctx, caller, data) => deleteAccount(ctx, caller, data));
export const getCheckoutSetup = callable((ctx, caller) => preparePaymentElement(ctx, caller));
export const startBookingPayment = callable((ctx, caller, data) => createBookingPayment(ctx, caller, data));
// Repeat pickups (off until the owner turns them on in the app).
export const repeatStartSetup = callable((ctx, caller) => startRepeatSetup(ctx, caller));
export const repeatSave = callable((ctx, caller, data) => saveRepeatPlan(ctx, caller, data));
export const repeatPause = callable((ctx, caller) => pauseRepeatPlan(ctx, caller));
export const repeatResume = callable((ctx, caller) => resumeRepeatPlan(ctx, caller));
export const repeatStop = callable((ctx, caller) => stopRepeatPlan(ctx, caller));
export const repeatSkip = callable((ctx, caller, data) => setRepeatSkip(ctx, caller, data));
/** Anonymous visit counter. No sign-in needed; App Check keeps out bots and scripts. */
export const countVisit = onCall({ region, secrets, enforceAppCheck, invoker }, async (req) => {
  try {
    return await countVisitFn(context().ctx, req.data ?? {}, String(req.rawRequest?.get("user-agent") ?? ""));
  } catch (err) {
    logger.error("countVisit failed", { error: (err as Error).message });
    throw new HttpsError("internal", "Something went wrong.");
  }
});
/**
 * Visit counter, sent from the page with navigator.sendBeacon to trashlads.com/api/visit (same site,
 * through a Hosting rewrite), so it still arrives when someone closes the page right away. Anonymous counts
 * only; requests from other sites are ignored.
 */
export const visitBeacon = onRequest({ region, secrets, invoker, memory: "256MiB", maxInstances: 5 }, async (req, res) => {
  res.set("Cache-Control", "no-store");
  const origin = String(req.get("origin") ?? "");
  const host = String(req.get("x-forwarded-host") ?? req.get("host") ?? "");
  const okSite = (s: string) => /^(https:\/\/)?(www\.)?trashlads\.com$|^(https:\/\/)?trash-lads-4391d\.(web\.app|firebaseapp\.com)$/.test(s);
  if (req.method !== "POST" || (origin && !okSite(origin)) || (!origin && !okSite(host))) {
    res.status(204).end();
    return;
  }
  try {
    const raw = typeof req.body === "string" ? req.body : req.rawBody?.toString("utf8") ?? "";
    const body = raw.length <= 200 ? (JSON.parse(raw || "{}") as unknown) : {};
    await countVisitFn(context().ctx, body, String(req.get("user-agent") ?? ""));
  } catch (err) {
    logger.warn("visit not counted", { error: (err as Error).message });
  }
  res.status(204).end();
});
export const ownerGetVisits = callable((ctx, caller, data) => ownerVisits(ctx, caller, data));
export const ownerUndoVisit = callable((ctx, caller, data) => undoVisit(ctx, caller, data));
export const ownerGetPropertyReport = callable((ctx, caller, data) => ownerPropertyReport(ctx, caller, data));
export const ownerSendPropertyReport = callable((ctx, caller, data) => sendReport(ctx, caller, data, emailDeps()), [RESEND_API_KEY]);
export const repeatHold = callable((ctx, caller, data) => setRepeatHold(ctx, caller, data));
export const repeatRemoveHold = callable((ctx, caller, data) => removeRepeatHold(ctx, caller, data));
export const cancelMyBooking = callable((ctx, caller, data) => cancelBooking(ctx, caller, data.bookingId));
export const previewDiscountCode = callable((ctx, caller, data) => previewDiscount(ctx, caller, data));
export const rescheduleMyPickup = callable((ctx, caller, data) => rescheduleMyBooking(ctx, caller, data));
export const requestRefund = callable((ctx, caller, data) => requestRefundException(ctx, caller, data));
export const ownerReviewRefund = callable((ctx, caller, data) => reviewRefundRequest(ctx, caller, data));
export const ownerIssueRefund = callable((ctx, caller, data) => ownerRefund(ctx, caller, data));
export const startSaveCard = callable((ctx, caller, data) => createSaveCardSetup(ctx, caller, data));
export const listMyCards = callable((ctx, caller) => listSavedCards(ctx, caller));
export const ownerSetStatus = callable((ctx, caller, data) => ownerSetBookingStatus(ctx, caller, data));
export const ownerStartNight = callable((ctx, caller, data) => ownerStartRoute(ctx, caller, data));
export const removeMyCard = callable((ctx, caller, data) => removeSavedCard(ctx, caller, data));
export const reviewMyPickup = callable((ctx, caller, data) => submitReview(ctx, caller, data));
export const ownerSetReview = callable((ctx, caller, data) => setReviewStatus(ctx, caller, data));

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

/** Books and charges tomorrow's repeat pickups at noon Eastern. Does nothing while the feature is off. */
export const bookRepeatPickups = onSchedule({ region, secrets, schedule: "every day 12:00", timeZone: "America/New_York", timeoutSeconds: 540 }, async () => {
  const summary = await runRepeatPickups(context().ctx);
  if (summary.date) logger.info("repeat pickups", { ...summary });
});

/** "Card declined" email when a repeat pickup's automatic charge fails. */
export const repeatDeclinedEmail = onDocumentUpdated(
  { document: "bookings/{bookingId}", region, secrets: [RESEND_API_KEY] },
  async (event) => {
    const before = event.data?.before.data() as Booking | undefined;
    const after = event.data?.after.data() as Booking | undefined;
    if (!after?.repeatPlanId || after.status !== "payment_failed" || before?.status === "payment_failed") return;
    const plan = await db.collection("repeatPlans").doc(after.uid).get();
    const outcome = await sendRepeatDeclined(emailDeps(), before, { ...after, id: event.params.bookingId }, plan.get("card") ?? undefined);
    logger.info("repeat declined email", { bookingId: event.params.bookingId, outcome });
  },
);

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
    async discount(code) {
      const s = await db.collection("discountCodes").doc(code).get();
      return s.exists ? ({ code: s.id, ...s.data() } as DiscountCode) : null;
    },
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

/** "Your refund is on its way" email, sent each time Stripe confirms a refund on a booking. */
export const refundSentEmail = onDocumentUpdated(
  { document: "bookings/{bookingId}", region, secrets: [RESEND_API_KEY] },
  async (event) => {
    const before = event.data?.before.data() as Booking | undefined;
    const after = event.data?.after.data() as Booking | undefined;
    if (!before || !after || (after.amountRefundedCents ?? 0) <= (before.amountRefundedCents ?? 0)) return;
    const outcome = await sendRefundIfRefunded(emailDeps(), before, { ...after, id: event.params.bookingId });
    logger.info("refund email", { bookingId: event.params.bookingId, outcome });
  },
);

/** Deletes proof-of-pickup photos once they're past their retention period. */
export const purgeOldPhotos = onSchedule({ region, secrets, schedule: "every day 04:00", timeZone: "America/New_York" }, async () => {
  const deleted = await purgeExpiredPhotos(context().ctx);
  if (deleted) logger.info("expired pickup photos deleted", { deleted });
});

// ---------- "I'm in the area": push notifications and texts ----------

/** Sends a data-only web push (shown by /sw.js) and reports tokens that no longer work. */
async function pushTo(tokens: string[], msg: { title: string; body: string; link: string }) {
  let sent = 0, failed = 0;
  const dead: string[] = [];
  for (let i = 0; i < tokens.length; i += 500) {
    const chunk = tokens.slice(i, i + 500);
    const res = await getMessaging().sendEachForMulticast({
      tokens: chunk,
      data: { title: msg.title, body: msg.body, link: msg.link },
      webpush: { headers: { Urgency: "high", TTL: "3600" } },
    });
    sent += res.successCount;
    failed += res.failureCount;
    res.responses.forEach((r, j) => {
      const code = r.error?.code ?? "";
      if (r.error) logger.warn("push failed", { code, error: r.error.message.slice(0, 300) });
      if (code.includes("registration-token-not-registered") || code.includes("invalid-registration-token") || code.includes("invalid-argument")) dead.push(chunk[j]);
    });
  }
  return { sent, failed, deadTokens: dead };
}

async function removeTokens(tokens: string[]) {
  const batch = db.batch();
  tokens.forEach((t) => batch.delete(db.collection("pushTokens").doc(tokenId(t))));
  await batch.commit();
}

const tokenId = (token: string) => createHash("sha256").update(token).digest("hex").slice(0, 40);

/** A customer turned on notifications on this device. */
export const savePushToken = callable(async (_ctx, caller, data) => {
  const token = data.token;
  if (typeof token !== "string" || token.length < 20 || token.length > 4096) throw new AppError("invalid-argument", "That device couldn't be registered.");
  await db.collection("pushTokens").doc(tokenId(token)).set({
    token, uid: caller.uid, owner: caller.isOwner, createdAt: FieldValue.serverTimestamp(),
    userAgent: typeof data.userAgent === "string" ? data.userAgent.slice(0, 300) : "",
  });
  return { saved: true };
});

/** A customer turned notifications off on this device. */
export const removePushToken = callable(async (_ctx, caller, data) => {
  if (typeof data.token !== "string") return { removed: false };
  const ref = db.collection("pushTokens").doc(tokenId(data.token));
  const snap = await ref.get();
  if (snap.exists && snap.get("uid") === caller.uid) await ref.delete();
  return { removed: true };
});

function nearbyDeps(): NearbyDeps {
  return {
    now: () => new Date(),
    async property(id) {
      const s = await db.collection("properties").doc(id).get();
      return s.exists ? { name: String(s.get("name")), enabled: s.get("enabled") === true && s.get("approved") === true } : null;
    },
    async recipients(propertyId) {
      const [saved, booked] = await Promise.all([
        db.collection("users").where("defaultPropertyId", "==", propertyId).get(),
        db.collection("bookings").where("propertyId", "==", propertyId).select("uid").get(),
      ]);
      const users = new Map(saved.docs.map((d) => [d.id, d.data()]));
      const more = [...new Set(booked.docs.map((d) => String(d.get("uid"))))].filter((u) => !users.has(u));
      for (let i = 0; i < more.length; i += 100) {
        const snaps = await db.getAll(...more.slice(i, i + 100).map((u) => db.collection("users").doc(u)));
        for (const s of snaps) if (s.exists) users.set(s.id, s.data()!);
      }
      return [...users.entries()].map(([uid, u]) => ({ uid, phone: u.phone, nearbyTexts: u.emailPrefs?.nearbyTexts === true }));
    },
    async pushTokens(uids) {
      const out: string[] = [];
      for (let i = 0; i < uids.length; i += 30) {
        const q = await db.collection("pushTokens").where("uid", "in", uids.slice(i, i + 30)).get();
        q.docs.forEach((d) => out.push(String(d.get("token"))));
      }
      return out;
    },
    sendPush: pushTo,
    removePushTokens: removeTokens,
    sendText: twilioSender(TWILIO_ACCOUNT_SID.value(), TWILIO_AUTH_TOKEN.value(), TWILIO_FROM.value()),
    async lastAnnouncedAt(propertyId) {
      const s = await db.collection("nearbyLast").doc(propertyId).get();
      return s.exists ? String(s.get("at")) : null;
    },
    async recordAnnouncement(rec) {
      await db.collection("nearbyAnnouncements").add(rec);
      await db.collection("nearbyLast").doc(String(rec.propertyId)).set({ at: rec.at });
    },
  };
}

/** Owner: "I'm in the area" for one community. */
export const ownerAnnounceNearby = onCall(
  { region, secrets: [TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM], enforceAppCheck, invoker, timeoutSeconds: 120 },
  async (req) => {
    const caller = callerOf(req);
    try {
      const result = await announceNearby(nearbyDeps(), caller, (req.data ?? {}) as { propertyId?: unknown });
      logger.info("nearby announcement", result);
      return result;
    } catch (err) {
      if (err instanceof AppError) throw new HttpsError(err.code, err.message, { reason: err.reason });
      logger.error("nearby announcement failed", { error: (err as Error).message });
      throw new HttpsError("internal", "Something went wrong. Try again.");
    }
  },
);

/** Owner: an email and a phone notification for every newly paid booking. */
export const ownerNewBookingAlert = onDocumentUpdated(
  { document: "bookings/{bookingId}", region, secrets: [RESEND_API_KEY] },
  async (event) => {
    const before = event.data?.before.data() as Booking | undefined;
    const after = event.data?.after.data() as Booking | undefined;
    if (!after || after.status !== "confirmed" || before?.status === "confirmed") return;
    const result = await alertOwnerNewBooking(
      {
        email: emailDeps(),
        async ownerPushTokens() {
          const q = await db.collection("pushTokens").where("owner", "==", true).get();
          return q.docs.map((d) => String(d.get("token")));
        },
        sendPush: pushTo,
        removePushTokens: removeTokens,
      },
      before,
      { ...after, id: event.params.bookingId },
    );
    logger.info("owner new-booking alert", { bookingId: event.params.bookingId, ...result });
  },
);

/** Customer: a phone notification when their pickup is done, missed, or refunded. */
export const customerPickupAlert = onDocumentUpdated(
  { document: "bookings/{bookingId}", region },
  async (event) => {
    const before = event.data?.before.data() as Booking | undefined;
    const after = event.data?.after.data() as Booking | undefined;
    if (!after) return;
    const result = await alertCustomerPickupChange(
      {
        async pushTokens(uid) {
          const q = await db.collection("pushTokens").where("uid", "==", uid).get();
          return q.docs.map((d) => String(d.get("token")));
        },
        sendPush: pushTo,
        removePushTokens: removeTokens,
      },
      before,
      after,
    );
    if (result.reason !== "no_change") logger.info("customer pickup alert", { bookingId: event.params.bookingId, ...result });
  },
);
