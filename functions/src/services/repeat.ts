/**
 * Repeat pickups: the same weeknights every week, booked and charged to a saved card
 * around noon (Eastern) the day before each pickup night.
 *
 * The owner turns the feature on from the app (settings/features.repeatPickups). Until then
 * customers can't set it up and the daily run does nothing.
 *
 * Setup is two steps so the card is never charged without the customer's own authorization:
 *   1. startRepeatSetup: a Stripe SetupIntent for an off-session card (the customer enters it).
 *   2. saveRepeatPlan: checks that SetupIntent succeeded for this customer, then stores the plan
 *      with the exact consent text they agreed to.
 */
import { CAPACITY, PAYMENTS, REPEAT, SCHEDULE, TERMS, repeatConsentText } from "../config";
import { addDays, easternNow, isIsoDate, weekdayOf } from "../dates";
import { AppError } from "../domain/errors";
import type { Booking, RepeatPlan } from "../domain/types";
import { priceFor } from "../pricing";
import { assertPropertyServed, isKnownLocation, loadLabel, validateStop } from "./booking";
import type { Caller, Ctx } from "./context";
import { ensureStripeCustomer } from "./customers";
import { requireCurrentRegistrationTerms } from "./terms";
import { onPaymentSucceeded } from "./webhook";

const bad = (msg: string, reason?: string) => new AppError("invalid-argument", msg, reason);

async function requireEnabled(ctx: Ctx): Promise<void> {
  if (!(await ctx.store.repeatPickupsEnabled())) {
    throw new AppError("failed-precondition", "Repeat pickups aren't available yet.", "repeat-off");
  }
}

function validateWeekdays(raw: unknown): number[] {
  if (!Array.isArray(raw) || raw.length === 0) throw bad("Choose at least one night.");
  const days = [...new Set(raw)];
  if (!days.every((d) => typeof d === "number" && (SCHEDULE.serviceWeekdays as readonly number[]).includes(d))) {
    throw bad("Repeat pickups run Monday to Friday nights.");
  }
  return (days as number[]).sort((a, b) => a - b);
}

/** Step 1: start collecting a card that can be charged while the customer isn't there. */
export async function startRepeatSetup(ctx: Ctx, caller: Caller): Promise<{ clientSecret: string }> {
  await requireEnabled(ctx);
  await requireCurrentRegistrationTerms(ctx, caller.uid);
  const customerId = await ensureStripeCustomer(ctx, caller);
  // One SetupIntent per attempt; the timestamp keeps a retry after a failed card from reusing it.
  const si = await ctx.gateway.createSetupIntent(
    customerId,
    { uid: caller.uid, purpose: "repeat" },
    `repeat-setup-${caller.uid}-${ctx.now().getTime()}`,
    "off_session",
  );
  return { clientSecret: si.clientSecret };
}

export interface SaveRepeatPlanResult {
  plan: RepeatPlan;
}

/**
 * Step 2 (or an edit). With setupIntentId: a new card and a fresh consent. Without it: changes
 * nights, bags or details on an existing plan and keeps its card. A price change needs a new consent.
 */
export async function saveRepeatPlan(ctx: Ctx, caller: Caller, raw: unknown): Promise<SaveRepeatPlanResult> {
  await requireEnabled(ctx);
  await requireCurrentRegistrationTerms(ctx, caller.uid);
  const r = (raw ?? {}) as Record<string, unknown>;
  const stop = validateStop(r);
  if (stop.moveOut) throw bad("A move-out cleanout is a one-time pickup. Book it from Book a pickup.");
  const weekdays = validateWeekdays(r.weekdays);
  const property = await ctx.store.getProperty(stop.propertyId);
  assertPropertyServed(property);
  const price = priceFor(stop.bagCount, undefined, stop.boxes);

  if (r.acceptedServiceTermsVersion !== TERMS.serviceTermsVersion) {
    throw new AppError("failed-precondition", "Agree to the service terms, cancellation policy, and refund policy to continue.", "service-terms-required");
  }
  if (r.acceptedPlacementPolicy !== true) {
    throw new AppError("failed-precondition", "Agree to the trash placement rules to continue.", "placement-policy-required");
  }

  const nowIso = ctx.now().toISOString();
  const existing = await ctx.store.getRepeatPlan(caller.uid);
  const live = ctx.gateway.livemode;

  let card: Pick<RepeatPlan, "paymentMethodId" | "stripeCustomerId" | "livemode" | "card">;
  const setupIntentId = typeof r.setupIntentId === "string" ? r.setupIntentId : "";
  if (setupIntentId) {
    const customerId = await ensureStripeCustomer(ctx, caller);
    const si = await ctx.gateway.retrieveSetupIntent(setupIntentId);
    if (si.status !== "succeeded" || !si.paymentMethodId) throw new AppError("failed-precondition", "Your card wasn't saved. Try entering it again.", "setup-incomplete");
    if (si.customerId !== customerId || si.metadata.uid !== caller.uid || si.metadata.purpose !== "repeat" || si.usage !== "off_session") {
      throw new AppError("permission-denied", "That card setup doesn't belong to this account.");
    }
    const pm = await ctx.gateway.retrievePaymentMethod(si.paymentMethodId);
    card = { paymentMethodId: pm.id, stripeCustomerId: customerId, livemode: live, card: { brand: pm.brand, last4: pm.last4 } };
  } else if (existing && existing.livemode === live) {
    card = { paymentMethodId: existing.paymentMethodId, stripeCustomerId: existing.stripeCustomerId, livemode: existing.livemode, card: existing.card };
  } else {
    throw new AppError("failed-precondition", "Add a card for repeat pickups.", "card-required");
  }

  // The customer must agree to the exact wording at today's price. A new card or a new price
  // always needs it; a plain edit (nights, notes) keeps the consent already on file.
  const priceChanged = !existing || existing.bagCount !== stop.bagCount || !!existing.boxes !== stop.boxes;
  const needsConsent = !!setupIntentId || priceChanged || existing?.consent.version !== REPEAT.consentVersion;
  let consent = existing?.consent;
  if (needsConsent) {
    if (r.consentVersion !== REPEAT.consentVersion) {
      throw new AppError("failed-precondition", "Agree to the repeat pickup authorization to continue.", "repeat-consent-required");
    }
    consent = { version: REPEAT.consentVersion, text: repeatConsentText(price.totalCents), acceptedAt: nowIso };
    await ctx.store.recordTermsAcceptance(
      { uid: caller.uid, documentType: "repeat_pickups", documentVersion: REPEAT.consentVersion, acceptedAt: nowIso, statement: consent.text },
      `${caller.uid}_repeat_${ctx.now().getTime()}`,
    );
  }

  const plan: RepeatPlan = {
    uid: caller.uid,
    // A new card turns a paused plan back on; otherwise an edit keeps the current status.
    status: setupIntentId || !existing ? "active" : existing.status,
    ...(existing && !setupIntentId && existing.pausedReason ? { pausedReason: existing.pausedReason } : {}),
    weekdays,
    propertyId: property.id,
    buildingLabel: stop.buildingLabel ?? "",
    unitLabel: stop.unitLabel,
    bagCount: stop.bagCount,
    ...(stop.boxes ? { boxes: true } : {}),
    ...(stop.instructions ? { instructions: stop.instructions } : {}),
    contact: stop.contact,
    ...card,
    serviceTermsVersion: TERMS.serviceTermsVersion,
    skipDates: (existing?.skipDates ?? []).filter((d) => d >= easternNow(ctx.now()).date),
    ...(existing?.holds?.length ? { holds: existing.holds.filter((h) => h.to >= easternNow(ctx.now()).date) } : {}),
    consecutiveFailures: setupIntentId ? 0 : existing?.consecutiveFailures ?? 0,
    consent: consent!,
    ...(existing?.lastRun ? { lastRun: existing.lastRun } : {}),
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
  };
  await ctx.store.putRepeatPlan(plan);
  await ctx.store.audit({ at: nowIso, actor: caller.uid, action: existing ? "repeat-plan-updated" : "repeat-plan-created", detail: { weekdays, bagCount: stop.bagCount, newCard: !!setupIntentId } });
  return { plan };
}

async function ownPlan(ctx: Ctx, caller: Caller): Promise<RepeatPlan> {
  const plan = await ctx.store.getRepeatPlan(caller.uid);
  if (!plan) throw new AppError("not-found", "You don't have repeat pickups set up.");
  return plan;
}

export async function pauseRepeatPlan(ctx: Ctx, caller: Caller): Promise<void> {
  await ownPlan(ctx, caller);
  const at = ctx.now().toISOString();
  await ctx.store.patchRepeatPlan(caller.uid, { status: "paused", pausedReason: "customer", updatedAt: at });
  await ctx.store.audit({ at, actor: caller.uid, action: "repeat-plan-paused" });
}

export async function resumeRepeatPlan(ctx: Ctx, caller: Caller): Promise<void> {
  await requireEnabled(ctx);
  const plan = await ownPlan(ctx, caller);
  if (plan.livemode !== ctx.gateway.livemode) throw new AppError("failed-precondition", "Add your card again to turn repeat pickups back on.", "card-required");
  const at = ctx.now().toISOString();
  // Clearing the decline count gives the same card one more try; a new card is the usual fix.
  await ctx.store.patchRepeatPlan(caller.uid, { status: "active", pausedReason: undefined, consecutiveFailures: 0, updatedAt: at });
  await ctx.store.audit({ at, actor: caller.uid, action: "repeat-plan-resumed" });
}

/** Stops repeat pickups. Pickups already booked stay booked (cancel them from My Pickups). */
export async function stopRepeatPlan(ctx: Ctx, caller: Caller): Promise<void> {
  const plan = await ownPlan(ctx, caller);
  await ctx.store.deleteRepeatPlan(caller.uid);
  try {
    await ctx.gateway.detachPaymentMethod(plan.paymentMethodId);
  } catch {
    // Already removed in Stripe, or the other mode's card: nothing more to do.
  }
  await ctx.store.audit({ at: ctx.now().toISOString(), actor: caller.uid, action: "repeat-plan-stopped" });
}

/** The first night a skip can still change: tomorrow only until noon today. */
export function firstChangeableDate(now: Date): string {
  const t = easternNow(now);
  return addDays(t.date, t.minutes < REPEAT.runMinutes ? 1 : 2);
}

export async function setRepeatSkip(ctx: Ctx, caller: Caller, raw: unknown): Promise<{ skipDates: string[] }> {
  const r = (raw ?? {}) as Record<string, unknown>;
  if (!isIsoDate(r.date)) throw bad("Choose a night.");
  const date = r.date;
  const skip = r.skip !== false;
  const plan = await ownPlan(ctx, caller);
  if (date < firstChangeableDate(ctx.now())) {
    throw new AppError("failed-precondition", "That night is already booked. Cancel it from My Pickups instead.", "skip-too-late");
  }
  if (date > addDays(easternNow(ctx.now()).date, 60)) throw bad("Choose a night in the next two months.");
  const today = easternNow(ctx.now()).date;
  const set = new Set(plan.skipDates.filter((d) => d >= today));
  if (skip) set.add(date);
  else set.delete(date);
  const skipDates = [...set].sort();
  await ctx.store.patchRepeatPlan(caller.uid, { skipDates, updatedAt: ctx.now().toISOString() });
  return { skipDates };
}

export function onHold(plan: Pick<RepeatPlan, "holds">, date: string): boolean {
  return (plan.holds ?? []).some((h) => h.from <= date && date <= h.to);
}

const MAX_HOLDS = 5;

/** Vacation hold: no repeat pickups (and no charges) from..to, inclusive. */
export async function setRepeatHold(ctx: Ctx, caller: Caller, raw: unknown): Promise<{ holds: { from: string; to: string }[] }> {
  const r = (raw ?? {}) as Record<string, unknown>;
  if (!isIsoDate(r.from) || !isIsoDate(r.to)) throw bad("Choose the first and last night you'll be away.");
  const from = r.from;
  const to = r.to;
  if (to < from) throw bad("The last night has to be on or after the first.");
  if (from < firstChangeableDate(ctx.now())) {
    throw new AppError("failed-precondition", "Holds start after tomorrow's pickup is booked (noon). For tomorrow, cancel the pickup from My Pickups.", "hold-too-late");
  }
  const today = easternNow(ctx.now()).date;
  if (to > addDays(today, 120)) throw bad("Holds can go up to four months ahead.");
  const plan = await ownPlan(ctx, caller);
  const holds = (plan.holds ?? []).filter((h) => h.to >= today);
  if (holds.length >= MAX_HOLDS) throw bad("You can have up to 5 holds. Remove one first.");
  holds.push({ from, to });
  holds.sort((a, b) => a.from.localeCompare(b.from));
  await ctx.store.patchRepeatPlan(caller.uid, { holds, updatedAt: ctx.now().toISOString() });
  await ctx.store.audit({ at: ctx.now().toISOString(), actor: caller.uid, action: "repeat-hold-added", detail: { from, to } });
  return { holds };
}

export async function removeRepeatHold(ctx: Ctx, caller: Caller, raw: unknown): Promise<{ holds: { from: string; to: string }[] }> {
  const r = (raw ?? {}) as Record<string, unknown>;
  const plan = await ownPlan(ctx, caller);
  const today = easternNow(ctx.now()).date;
  const holds = (plan.holds ?? []).filter((h) => h.to >= today && !(h.from === r.from && h.to === r.to));
  await ctx.store.patchRepeatPlan(caller.uid, { holds, updatedAt: ctx.now().toISOString() });
  return { holds };
}

// ---------------------------------------------------------------------------------------------
// The daily run

export interface RepeatRunSummary {
  date: string | null;
  booked: number;
  declined: number;
  paused: number;
  skipped: number;
  full: number;
  unavailable: number;
  errors: number;
}

/**
 * Books and charges tomorrow's repeat pickups. Safe to run more than once: each night's booking
 * id and Stripe idempotency key are fixed, so a rerun never double-books or double-charges.
 */
export async function runRepeatPickups(ctx: Ctx): Promise<RepeatRunSummary> {
  const now = ctx.now();
  const summary: RepeatRunSummary = { date: null, booked: 0, declined: 0, paused: 0, skipped: 0, full: 0, unavailable: 0, errors: 0 };
  if (!(await ctx.store.repeatPickupsEnabled())) return summary;

  const date = addDays(easternNow(now).date, 1);
  summary.date = date;
  const weekday = weekdayOf(date);
  if (!(SCHEDULE.serviceWeekdays as readonly number[]).includes(weekday)) return summary;
  if ((SCHEDULE.closedDates as readonly string[]).includes(date)) return summary;
  if ((await ctx.store.ownerClosedNights())[date]) return summary;

  const plans = (await ctx.store.listActiveRepeatPlans()).filter((p) => p.weekdays.includes(weekday));
  for (const plan of plans) {
    try {
      const outcome = await runOne(ctx, plan, date);
      summary[outcome]++;
      if (outcome === "declined" && plan.consecutiveFailures + 1 >= REPEAT.maxConsecutiveFailures) summary.paused++;
    } catch (err) {
      summary.errors++;
      await ctx.store.audit({ at: ctx.now().toISOString(), actor: "system", action: "repeat-run-error", detail: { uid: plan.uid, date, error: (err as Error).message.slice(0, 300) } });
    }
  }
  return summary;
}

type RunOutcome = "booked" | "declined" | "skipped" | "full" | "unavailable";

async function runOne(ctx: Ctx, plan: RepeatPlan, date: string): Promise<RunOutcome> {
  const nowIso = ctx.now().toISOString();
  const mark = async (outcome: RunOutcome, bookingId?: string, extra: Partial<RepeatPlan> = {}) => {
    await ctx.store.patchRepeatPlan(plan.uid, { ...extra, lastRun: { date, outcome, ...(bookingId ? { bookingId } : {}) }, updatedAt: nowIso });
    return outcome;
  };

  if (plan.skipDates.includes(date) || onHold(plan, date)) return mark("skipped");
  if (plan.livemode !== ctx.gateway.livemode) return mark("unavailable");

  const property = await ctx.store.getProperty(plan.propertyId);
  if (!property || !property.approved || !property.enabled) return mark("unavailable");

  const bookingId = `rp_${plan.uid}_${date}`;
  const prior = await ctx.store.getBooking(bookingId);
  if (prior) {
    // A rerun: the earlier run already handled this night.
    return prior.status === "payment_failed" ? "declined" : prior.status === "pending_payment" || prior.status === "confirmed" ? "booked" : "skipped";
  }

  const price = priceFor(plan.bagCount, undefined, plan.boxes === true);
  const booking: Booking = {
    id: bookingId,
    uid: plan.uid,
    propertyId: property.id,
    buildingLabel: plan.buildingLabel,
    unitLabel: plan.unitLabel,
    locationUnverified: !isKnownLocation(property, plan.buildingLabel || undefined, plan.unitLabel),
    serviceDate: date,
    bagCount: plan.bagCount,
    ...(plan.boxes ? { boxes: true } : {}),
    instructions: plan.instructions,
    contact: plan.contact,
    price,
    status: "pending_payment",
    serviceTerms: { version: plan.serviceTermsVersion, acceptedAt: plan.consent.acceptedAt },
    placementPolicyAcceptedAt: plan.consent.acceptedAt,
    stripeCustomerId: plan.stripeCustomerId,
    holdExpiresAt: new Date(ctx.now().getTime() + PAYMENTS.holdMinutes * 60_000).toISOString(),
    amountRefundedCents: 0,
    refundState: "none",
    repeatPlanId: plan.uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  try {
    await ctx.store.reserveBooking(booking, { maxStops: CAPACITY.maxStopsPerNight, maxBags: CAPACITY.maxBagsPerNight });
  } catch (err) {
    if (err instanceof AppError && err.code === "resource-exhausted") return mark("full");
    // They already booked that night themselves.
    if (err instanceof AppError && err.code === "already-exists") return mark("skipped");
    throw err;
  }

  let charge;
  try {
    charge = await ctx.gateway.chargeSavedCard(
      {
        amountCents: price.totalCents,
        currency: price.currency,
        customerId: plan.stripeCustomerId,
        paymentMethodId: plan.paymentMethodId,
        description: `Trash Lads repeat pickup ${date}, ${loadLabel(plan.bagCount, plan.boxes)}`,
        metadata: { bookingId, uid: plan.uid, serviceDate: date, bagCount: String(plan.bagCount), boxes: plan.boxes ? "yes" : "no", repeat: "yes" },
      },
      `rp-${bookingId}`,
    );
  } catch (err) {
    // Stripe itself failed (not a decline): free the night so tomorrow's capacity isn't stuck.
    await ctx.store.transitionBooking(bookingId, ["pending_payment"], { status: "expired", updatedAt: ctx.now().toISOString() });
    throw err;
  }

  if (charge.status === "failed") {
    const failures = plan.consecutiveFailures + 1;
    const pause = failures >= REPEAT.maxConsecutiveFailures;
    // The status change frees the night and sends the "card declined" email (repeatDeclinedEmail trigger).
    await ctx.store.transitionBooking(bookingId, ["pending_payment"], {
      status: "payment_failed",
      ...(charge.id ? { paymentIntentId: charge.id } : {}),
      ...(pause ? { repeatPlanPaused: true } : {}),
      updatedAt: ctx.now().toISOString(),
    });
    await ctx.store.audit({ at: nowIso, actor: "system", action: "repeat-charge-declined", bookingId, detail: { message: charge.message, failures, paused: pause } });
    return mark("declined", bookingId, { consecutiveFailures: failures, ...(pause ? { status: "paused" as const, pausedReason: "card_declined" as const } : {}) });
  }

  if (charge.id) {
    await ctx.store.transitionBooking(bookingId, ["pending_payment"], { paymentIntentId: charge.id, updatedAt: ctx.now().toISOString() });
    // Confirm now (sends the usual confirmation email). The webhook does the same; whichever is first wins.
    if (charge.status === "succeeded") await onPaymentSucceeded(ctx, charge.id);
  }
  await ctx.store.audit({ at: nowIso, actor: "system", action: "repeat-booked", bookingId, detail: { amount: price.totalCents, paymentIntentId: charge.id } });
  return mark("booked", bookingId, { consecutiveFailures: 0 });
}
