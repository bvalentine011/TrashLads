import { describe, expect, it } from "vitest";
import { REPEAT, TERMS } from "../src/config";
import { propertyReportEmail } from "../src/emails/templates";
import { createBookingPayment } from "../src/services/booking";
import { buildPropertyReport, monthRange, ownerPropertyReport, ownerSendPropertyReport } from "../src/services/propertyReport";
import { removeRepeatHold, runRepeatPickups, saveRepeatPlan, setRepeatHold, startRepeatSetup } from "../src/services/repeat";
import { priceFor } from "../src/pricing";
import type { Booking } from "../src/domain/types";
import { addUser, bookingRequest, setup } from "./fakes";

describe("move-out cleanouts", () => {
  it("are 4 to 10 bags at the regular rates", () => {
    expect(priceFor(4, undefined, false, true).totalCents).toBe(1700);
    expect(priceFor(10, undefined, false, true).totalCents).toBe(3500);
    expect(priceFor(10, undefined, true, true).totalCents).toBe(3800);
    expect(() => priceFor(3, undefined, false, true)).toThrow(/4 to 10/);
    expect(() => priceFor(11, undefined, false, true)).toThrow(/4 to 10/);
    // Regular pickups still stop at 3 bags.
    expect(() => priceFor(4)).toThrow();
  });

  it("books and charges a move-out", async () => {
    const { ctx, store, gateway, resident } = setup();
    const res = await createBookingPayment(ctx, resident, bookingRequest({ bagCount: 8, moveOut: true }));
    const b = store.bookings.get(res.bookingId)!;
    expect(b).toMatchObject({ moveOut: true, bagCount: 8 });
    expect(b.price.totalCents).toBe(2900);
    expect([...gateway.intents.values()][0].amount).toBe(2900);
  });

  it("allows only 2 move-outs a night", async () => {
    const t = setup();
    const others = [1, 2, 3].map((i) => addUser(t.store, `u_mo${i}`, true));
    await createBookingPayment(t.ctx, others[0], bookingRequest({ bagCount: 6, moveOut: true, unitLabel: "101" }));
    await createBookingPayment(t.ctx, others[1], bookingRequest({ bagCount: 6, moveOut: true, unitLabel: "102" }));
    await expect(createBookingPayment(t.ctx, others[2], bookingRequest({ bagCount: 6, moveOut: true, unitLabel: "103" })))
      .rejects.toMatchObject({ reason: "moveout-full" });
    // Regular pickups that night are still open.
    await expect(createBookingPayment(t.ctx, others[2], bookingRequest({ bagCount: 2, unitLabel: "103" }))).resolves.toBeTruthy();
  });

  it("frees the move-out spot when one expires or is canceled", async () => {
    const t = setup();
    const [a, b, c] = [1, 2, 3].map((i) => addUser(t.store, `u_mx${i}`, true));
    const first = await createBookingPayment(t.ctx, a, bookingRequest({ bagCount: 5, moveOut: true, unitLabel: "201" }));
    await createBookingPayment(t.ctx, b, bookingRequest({ bagCount: 5, moveOut: true, unitLabel: "202" }));
    await t.store.transitionBooking(first.bookingId, ["pending_payment"], { status: "expired" });
    await expect(createBookingPayment(t.ctx, c, bookingRequest({ bagCount: 5, moveOut: true, unitLabel: "203" }))).resolves.toBeTruthy();
  });

  it("can't be a repeat pickup", async () => {
    const t = setup(new Date("2026-11-23T16:00:00Z"));
    const { clientSecret } = await startRepeatSetup(t.ctx, t.resident);
    const id = clientSecret.replace(/_secret$/, "");
    t.gateway.completeSetup(id, { id: "pm_1", customerId: null, type: "card" });
    await expect(saveRepeatPlan(t.ctx, t.resident, {
      propertyId: "sample-commons", unitLabel: "207", bagCount: 6, moveOut: true, weekdays: [2],
      contact: { name: "Test Resident", phone: "555-010-0100" }, acceptedServiceTermsVersion: TERMS.serviceTermsVersion,
      acceptedPlacementPolicy: true, consentVersion: REPEAT.consentVersion, setupIntentId: id,
    })).rejects.toThrow(/one-time/);
  });
});

describe("vacation holds", () => {
  const MON_11AM = new Date("2026-11-23T16:00:00Z");
  async function plan() {
    const t = setup(MON_11AM);
    const { clientSecret } = await startRepeatSetup(t.ctx, t.resident);
    const id = clientSecret.replace(/_secret$/, "");
    t.gateway.completeSetup(id, { id: "pm_ok", customerId: null, type: "card", last4: "4242" });
    await saveRepeatPlan(t.ctx, t.resident, {
      propertyId: "sample-commons", unitLabel: "207", bagCount: 1, weekdays: [2, 4],
      contact: { name: "Test Resident", phone: "555-010-0100" }, acceptedServiceTermsVersion: TERMS.serviceTermsVersion,
      acceptedPlacementPolicy: true, consentVersion: REPEAT.consentVersion, setupIntentId: id,
    });
    return t;
  }

  it("skips every night in the hold, then picks back up", async () => {
    const t = await plan();
    await setRepeatHold(t.ctx, t.resident, { from: "2026-11-24", to: "2026-12-04" });
    expect((await runRepeatPickups(t.ctx)).skipped).toBe(1); // Tue Nov 24
    t.clock.now = new Date("2026-11-30T17:00:00Z"); // -> Tue Dec 1, still on hold
    expect((await runRepeatPickups(t.ctx)).skipped).toBe(1);
    t.clock.now = new Date("2026-12-07T17:00:00Z"); // -> Tue Dec 8, back on
    expect((await runRepeatPickups(t.ctx)).booked).toBe(1);
    expect(t.gateway.offSessionCharges).toHaveLength(1);
  });

  it("can't start on a night already being booked, and can be removed", async () => {
    const t = await plan();
    t.clock.now = new Date("2026-11-23T17:30:00Z"); // 12:30 PM Monday: Tuesday is already booked
    await expect(setRepeatHold(t.ctx, t.resident, { from: "2026-11-24", to: "2026-11-30" })).rejects.toMatchObject({ reason: "hold-too-late" });
    await setRepeatHold(t.ctx, t.resident, { from: "2026-11-25", to: "2026-11-30" });
    expect(t.store.repeatPlans.get("u_resident")!.holds).toEqual([{ from: "2026-11-25", to: "2026-11-30" }]);
    await removeRepeatHold(t.ctx, t.resident, { from: "2026-11-25", to: "2026-11-30" });
    expect(t.store.repeatPlans.get("u_resident")!.holds).toEqual([]);
  });

  it("rejects backwards dates", async () => {
    const t = await plan();
    await expect(setRepeatHold(t.ctx, t.resident, { from: "2026-12-10", to: "2026-12-01" })).rejects.toMatchObject({ code: "invalid-argument" });
  });
});

describe("property report", () => {
  const b = (o: Partial<Booking>): Booking => ({
    id: Math.random().toString(36).slice(2), uid: "u", propertyId: "p1", buildingLabel: "", unitLabel: "101", serviceDate: "2026-12-01",
    bagCount: 1, status: "completed", price: { totalCents: 800 }, ...o,
  }) as Booking;

  it("counts pickups, bags, homes and misses for one community and month", () => {
    const r = buildPropertyReport("p1", "Rock Quarry Landing", "2026-12", [
      b({ unitLabel: "101", bagCount: 2, photo: { takenAt: "", expiresAt: "", bytes: 1 } }),
      b({ unitLabel: "101", serviceDate: "2026-12-02", boxes: true }),
      b({ unitLabel: "205", serviceDate: "2026-12-02", bagCount: 8, moveOut: true }),
      b({ unitLabel: "300", status: "missed", serviceDate: "2026-12-03", ownerNote: "Bags weren't out" }),
      b({ unitLabel: "400", status: "canceled" }),
      b({ propertyId: "other", unitLabel: "999" }),
    ], "2026-12-31T00:00:00Z");
    expect(r).toMatchObject({
      monthLabel: "December 2026", pickupsCompleted: 3, bagsCollected: 11, boxPickups: 1, moveOutCleanouts: 1,
      nightsServiced: 2, homesServed: 2, returningHomes: 1, photosTaken: 1, completionRate: 75,
      missed: [{ date: "2026-12-03", note: "Bags weren't out" }],
    });
  });

  it("has month bounds and leaves out names, units and money", () => {
    expect(monthRange("2027-02")).toMatchObject({ from: "2027-02-01", to: "2027-02-28" });
    const e = propertyReportEmail({
      propertyName: "Rock Quarry Landing", monthLabel: "December 2026", managerName: "Dana Smith", pickupsCompleted: 3, bagsCollected: 11,
      boxPickups: 1, moveOutCleanouts: 1, nightsServiced: 2, homesServed: 2, returningHomes: 1, photosTaken: 1,
      missed: [], completionRate: 100, phone: "(910) 302-7346",
    });
    expect(e.subject).toBe("Trash Lads at Rock Quarry Landing: December 2026");
    expect(e.text).toContain("Hi Dana,");
    expect(e.text).toContain("Bags taken to the dumpster: 11");
    expect(e.text).not.toMatch(/\$|101|205/);
  });

  it("is owner-only, and sending needs the manager's email", async () => {
    const t = setup();
    await expect(ownerPropertyReport(t.ctx, t.resident, { propertyId: "sample-commons", month: "2026-11" })).rejects.toMatchObject({ code: "permission-denied" });
    const sent: { to: string; subject: string }[] = [];
    const deps = {
      claim: async () => true, record: async () => {}, log: () => {},
      send: async (m: { to: string; subject: string }) => { sent.push(m); return { id: "e1" }; },
    } as never;
    await expect(ownerSendPropertyReport(t.ctx, t.owner, { propertyId: "sample-commons", month: "2026-11" }, deps)).rejects.toMatchObject({ reason: "no-manager-email" });
    t.store.contacts.set("sample-commons", { managerName: "Dana", managerEmail: "dana@example.com" });
    const r = await ownerSendPropertyReport(t.ctx, t.owner, { propertyId: "sample-commons", month: "2026-11" }, deps);
    expect(r.sentTo).toBe("dana@example.com");
    expect(sent[0].to).toBe("dana@example.com");
    expect(t.store.contacts.get("sample-commons")!.reportsSent?.["2026-11"]).toBeTruthy();
  });
});

describe("visit counter", () => {
  it("counts anonymous visits per Eastern day by source, and only the owner reads them", async () => {
    const { countVisit, ownerVisits } = await import("../src/services/visits");
    const t = setup(new Date("2026-12-17T03:30:00Z")); // 10:30 PM Dec 16 Eastern
    const phone = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36";
    const pc = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36";
    await countVisit(t.ctx, { source: "flyer" }, phone);
    await countVisit(t.ctx, { source: "direct", returning: true }, pc);
    await countVisit(t.ctx, { source: "<script>" }, phone);
    // Robots aren't people: not counted.
    expect((await countVisit(t.ctx, { source: "direct" }, "Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)")).counted).toBe(false);
    expect((await countVisit(t.ctx, { source: "direct" }, "PayMeMerchantBot/1.0 (+https://bot.payme.io)")).counted).toBe(false);
    expect((await countVisit(t.ctx, { source: "direct" }, "")).counted).toBe(false);
    const days = (await ownerVisits(t.ctx, t.owner, {})).days;
    expect(days).toEqual([{ date: "2026-12-16", visitors: 3, returning: 1, sources: { flyer: 1, direct: 1, other: 1 }, devices: { phone: 2, computer: 1 } }]);
    await expect(ownerVisits(t.ctx, t.resident, {})).rejects.toMatchObject({ code: "permission-denied" });
    // The owner's own device, counted before they signed in, comes back off.
    const { ownerUndoVisit } = await import("../src/services/visits");
    await ownerUndoVisit(t.ctx, t.owner, { source: "flyer", date: "2026-12-16" });
    expect((await ownerVisits(t.ctx, t.owner, {})).days[0]).toMatchObject({ visitors: 2, sources: { flyer: 0 } });
    await expect(ownerUndoVisit(t.ctx, t.resident, { source: "direct" })).rejects.toMatchObject({ code: "permission-denied" });
  });
});
