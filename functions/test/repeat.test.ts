import { describe, expect, it } from "vitest";
import { CAPACITY, REPEAT, TERMS } from "../src/config";
import { createBookingPayment } from "../src/services/booking";
import { pauseRepeatPlan, resumeRepeatPlan, runRepeatPickups, saveRepeatPlan, setRepeatSkip, startRepeatSetup, stopRepeatPlan } from "../src/services/repeat";
import { sendRepeatDeclined } from "../src/services/emails";
import { bookingRequest, setup } from "./fakes";

const MON_11AM = new Date("2026-11-23T16:00:00Z"); // Mon Nov 23, 11:00 AM Eastern
const TUE = "2026-11-24";

function planRequest(overrides: Record<string, unknown> = {}) {
  return {
    propertyId: "sample-commons",
    buildingLabel: "Building B",
    unitLabel: "207",
    bagCount: 1,
    weekdays: [2, 4],
    contact: { name: "Test Resident", phone: "555-010-0100" },
    acceptedServiceTermsVersion: TERMS.serviceTermsVersion,
    acceptedPlacementPolicy: true,
    consentVersion: REPEAT.consentVersion,
    ...overrides,
  };
}

async function withPlan(overrides: Record<string, unknown> = {}, card = "pm_good") {
  const t = setup(MON_11AM);
  const { clientSecret } = await startRepeatSetup(t.ctx, t.resident);
  const setupIntentId = clientSecret.replace(/_secret$/, "");
  t.gateway.completeSetup(setupIntentId, { id: card, customerId: null, type: "card", brand: "visa", last4: "4242" });
  const { plan } = await saveRepeatPlan(t.ctx, t.resident, planRequest({ setupIntentId, ...overrides }));
  return { ...t, plan, setupIntentId };
}

describe("repeat pickups: setup", () => {
  it("is off until the owner turns it on", async () => {
    const { ctx, store, resident } = setup(MON_11AM);
    store.repeatOn = false;
    await expect(startRepeatSetup(ctx, resident)).rejects.toMatchObject({ reason: "repeat-off" });
    expect((await runRepeatPickups(ctx)).date).toBeNull();
  });

  it("saves a card for charges without the customer present, and records the exact consent", async () => {
    const { store, gateway, plan, setupIntentId } = await withPlan();
    expect(gateway.setupIntents.get(setupIntentId)!.usage).toBe("off_session");
    expect(plan).toMatchObject({ status: "active", weekdays: [2, 4], bagCount: 1, paymentMethodId: "pm_good", card: { last4: "4242" } });
    expect(plan.consent.text).toContain("$8.00 per pickup");
    const rec = store.acceptances.find((a) => a.documentType === "repeat_pickups")!;
    expect(rec).toMatchObject({ documentVersion: REPEAT.consentVersion, statement: plan.consent.text });
  });

  it("refuses a card setup that didn't finish or belongs to someone else", async () => {
    const t = setup(MON_11AM);
    const { clientSecret } = await startRepeatSetup(t.ctx, t.resident);
    const id = clientSecret.replace(/_secret$/, "");
    await expect(saveRepeatPlan(t.ctx, t.resident, planRequest({ setupIntentId: id }))).rejects.toMatchObject({ reason: "setup-incomplete" });
    t.gateway.completeSetup(id, { id: "pm_x", customerId: null, type: "card" });
    t.gateway.setupIntents.get(id)!.metadata.uid = "someone_else";
    await expect(saveRepeatPlan(t.ctx, t.resident, planRequest({ setupIntentId: id }))).rejects.toMatchObject({ code: "permission-denied" });
  });

  it("needs the authorization, weeknights only, and a card", async () => {
    const t = setup(MON_11AM);
    await expect(saveRepeatPlan(t.ctx, t.resident, planRequest())).rejects.toMatchObject({ reason: "card-required" });
    await expect(saveRepeatPlan(t.ctx, t.resident, planRequest({ weekdays: [6] }))).rejects.toMatchObject({ code: "invalid-argument" });
    const { ctx, resident, store } = await withPlan();
    // Changing bags changes the price, so it needs a fresh authorization.
    await expect(saveRepeatPlan(ctx, resident, planRequest({ bagCount: 2, consentVersion: undefined }))).rejects.toMatchObject({ reason: "repeat-consent-required" });
    // Changing nights only keeps the card and the consent on file.
    const { plan } = await saveRepeatPlan(ctx, resident, planRequest({ weekdays: [1, 3, 5], consentVersion: undefined }));
    expect(plan.weekdays).toEqual([1, 3, 5]);
    expect(store.acceptances.filter((a) => a.documentType === "repeat_pickups")).toHaveLength(1);
  });
});

describe("repeat pickups: the noon run", () => {
  it("books and charges tomorrow at the single-pickup price, and confirms it", async () => {
    const { ctx, store, gateway } = await withPlan();
    const s = await runRepeatPickups(ctx);
    expect(s).toMatchObject({ date: TUE, booked: 1, declined: 0 });
    const b = store.bookings.get(`rp_u_resident_${TUE}`)!;
    expect(b).toMatchObject({ status: "confirmed", repeatPlanId: "u_resident", bagCount: 1, serviceDate: TUE });
    expect(b.price.totalCents).toBe(800);
    expect(gateway.offSessionCharges).toHaveLength(1);
    expect(gateway.offSessionCharges[0].input).toMatchObject({ amountCents: 800, paymentMethodId: "pm_good" });
    expect(store.nights.get(TUE)).toEqual({ stops: 1, bags: 1 });
    expect(store.repeatPlans.get("u_resident")!.lastRun).toMatchObject({ date: TUE, outcome: "booked" });
  });

  it("never charges twice when the run repeats", async () => {
    const { ctx, gateway } = await withPlan();
    await runRepeatPickups(ctx);
    await runRepeatPickups(ctx);
    expect(gateway.offSessionCharges).toHaveLength(1);
  });

  it("does nothing for nights not on the plan, holidays, or nights the owner closed", async () => {
    const a = await withPlan({ weekdays: [1, 3] });
    expect((await runRepeatPickups(a.ctx)).booked).toBe(0);
    const b = await withPlan();
    b.store.closedNights = { [TUE]: "Weather" };
    expect((await runRepeatPickups(b.ctx)).booked).toBe(0);
    expect(b.gateway.offSessionCharges).toHaveLength(0);
  });

  it("honors a skipped night, which can be set until noon the day before", async () => {
    const { ctx, store, resident, clock, gateway } = await withPlan();
    await setRepeatSkip(ctx, resident, { date: TUE });
    expect((await runRepeatPickups(ctx)).skipped).toBe(1);
    expect(gateway.offSessionCharges).toHaveLength(0);
    clock.now = new Date("2026-11-23T17:30:00Z"); // 12:30 PM: tomorrow is already handled
    await expect(setRepeatSkip(ctx, resident, { date: TUE, skip: false })).rejects.toMatchObject({ reason: "skip-too-late" });
    expect(store.repeatPlans.get("u_resident")!.skipDates).toEqual([TUE]);
  });

  it("skips quietly when they already booked that night themselves", async () => {
    const { ctx, store, resident, gateway } = await withPlan();
    await createBookingPayment(ctx, resident, bookingRequest({ serviceDate: TUE }));
    expect((await runRepeatPickups(ctx)).skipped).toBe(1);
    expect(gateway.offSessionCharges).toHaveLength(0);
    expect(store.repeatPlans.get("u_resident")!.lastRun?.outcome).toBe("skipped");
  });

  it("doesn't charge when the night is full", async () => {
    const { ctx, store, gateway } = await withPlan();
    store.nights.set(TUE, { stops: CAPACITY.maxStopsPerNight, bags: 0 });
    expect((await runRepeatPickups(ctx)).full).toBe(1);
    expect(gateway.offSessionCharges).toHaveLength(0);
  });

  it("on a decline: no booking held, plan stays on; after two in a row it pauses", async () => {
    const { ctx, store, gateway, clock } = await withPlan({}, "pm_bad");
    gateway.declineCards.add("pm_bad");
    let s = await runRepeatPickups(ctx);
    expect(s).toMatchObject({ declined: 1, paused: 0 });
    const first = store.bookings.get(`rp_u_resident_${TUE}`)!;
    expect(first.status).toBe("payment_failed");
    expect(first.repeatPlanPaused).toBeUndefined();
    expect(store.nights.get(TUE)).toEqual({ stops: 0, bags: 0 });
    expect(store.repeatPlans.get("u_resident")).toMatchObject({ status: "active", consecutiveFailures: 1 });

    clock.now = new Date("2026-11-30T17:00:00Z"); // Mon Nov 30 noon -> Tuesday's pickup (Thanksgiving week is closed)
    s = await runRepeatPickups(ctx);
    expect(s).toMatchObject({ date: "2026-12-01", declined: 1, paused: 1 });
    expect(store.bookings.get("rp_u_resident_2026-12-01")!.repeatPlanPaused).toBe(true);
    expect(store.repeatPlans.get("u_resident")).toMatchObject({ status: "paused", pausedReason: "card_declined", consecutiveFailures: 2 });
  });

  it("resets the decline count after a good charge", async () => {
    const { ctx, store } = await withPlan();
    store.repeatPlans.get("u_resident")!.consecutiveFailures = 1;
    await runRepeatPickups(ctx);
    expect(store.repeatPlans.get("u_resident")!.consecutiveFailures).toBe(0);
  });
});

describe("repeat pickups: pause, resume, stop", () => {
  it("paused plans aren't charged; resuming clears the pause", async () => {
    const { ctx, store, resident, gateway } = await withPlan();
    await pauseRepeatPlan(ctx, resident);
    expect((await runRepeatPickups(ctx)).booked).toBe(0);
    await resumeRepeatPlan(ctx, resident);
    expect(store.repeatPlans.get("u_resident")).toMatchObject({ status: "active", consecutiveFailures: 0 });
    expect((await runRepeatPickups(ctx)).booked).toBe(1);
    expect(gateway.offSessionCharges).toHaveLength(1);
  });

  it("stopping removes the plan and the repeat card", async () => {
    const { ctx, store, resident, gateway } = await withPlan();
    expect(gateway.methods.get("pm_good")!.customerId).not.toBeNull();
    await stopRepeatPlan(ctx, resident);
    expect(store.repeatPlans.has("u_resident")).toBe(false);
    expect(gateway.methods.get("pm_good")!.customerId).toBeNull();
  });
});

describe("repeat pickups: decline email", () => {
  it("says the pickup isn't booked, and when the plan paused", async () => {
    const sent: { subject: string; text: string }[] = [];
    const deps = {
      claim: async () => true, record: async () => {}, send: async (m: { subject: string; text: string }) => { sent.push(m); return { id: "e1" }; },
      authUser: async () => ({ email: "t@example.com" }), property: async () => null, emailPrefs: async () => ({}), photo: async () => null, log: () => {},
    };
    const booking = { id: "rp_x", uid: "u", repeatPlanId: "u", status: "payment_failed", serviceDate: TUE, price: { totalCents: 800 }, contact: { name: "Dana Smith" } } as never;
    expect(await sendRepeatDeclined(deps as never, { status: "pending_payment" }, booking, { brand: "visa", last4: "4242" })).toBe("sent");
    expect(sent[0].subject).toContain("isn't booked");
    expect(sent[0].text).toContain("Visa ending in 4242");
    await sendRepeatDeclined(deps as never, { status: "pending_payment" }, { ...(booking as object), id: "rp_y", repeatPlanPaused: true } as never);
    expect(sent[1].subject).toContain("paused");
  });
});
