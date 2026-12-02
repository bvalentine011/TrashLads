import { describe, expect, it } from "vitest";
import { CAPACITY } from "../src/config";
import { createBookingPayment } from "../src/services/booking";
import { rescheduleMyBooking } from "../src/services/reschedule";
import { handleWebhookEvent } from "../src/services/webhook";
import { addUser, bookingRequest, event, setup } from "./fakes";

/** Monday Nov 23 noon ET; the booking is for Tuesday Nov 24 and gets paid. */
async function paidBooking() {
  const s = setup();
  const { bookingId } = await createBookingPayment(s.ctx, s.resident, bookingRequest());
  const pi = s.store.bookings.get(bookingId)!.paymentIntentId!;
  s.gateway.pay(pi);
  await handleWebhookEvent(s.ctx, event("payment_intent.succeeded", { id: pi }));
  return { ...s, bookingId };
}

describe("rescheduling (Terms, Section 6)", () => {
  it("moves a paid pickup to another night at no charge and moves its spot", async () => {
    const { ctx, store, resident, gateway, bookingId } = await paidBooking();
    const intentsBefore = gateway.intentCount?.() ?? null;
    const moved = await rescheduleMyBooking(ctx, resident, { bookingId, serviceDate: "2026-11-25" });
    expect(moved.serviceDate).toBe("2026-11-25");
    expect(moved.status).toBe("confirmed");
    expect(moved.price.totalCents).toBe(store.bookings.get(bookingId)!.price.totalCents);
    expect(moved.reschedules).toEqual([{ from: "2026-11-24", to: "2026-11-25", at: expect.any(String) }]);
    expect(store.nights.get("2026-11-24")).toEqual({ stops: 0, bags: 0 });
    expect(store.nights.get("2026-11-25")).toEqual({ stops: 1, bags: moved.bagCount });
    if (intentsBefore !== null) expect(gateway.intentCount!()).toBe(intentsBefore);
    expect(store.auditLog.some((a) => a.action === "customer-reschedule")).toBe(true);
  });

  it("stops after 5 PM on the pickup day and points to support", async () => {
    const { ctx, clock, resident, bookingId } = await paidBooking();
    clock.now = new Date("2026-11-24T22:01:00Z"); // 5:01 PM Eastern on the pickup day
    await expect(rescheduleMyBooking(ctx, resident, { bookingId, serviceDate: "2026-11-25" })).rejects.toMatchObject({ reason: "reschedule-cutoff-passed" });
    clock.now = new Date("2026-11-24T21:59:00Z"); // 4:59 PM
    await expect(rescheduleMyBooking(ctx, resident, { bookingId, serviceDate: "2026-11-25" })).resolves.toMatchObject({ serviceDate: "2026-11-25" });
  });

  it("only moves to nights that can be booked and have room", async () => {
    const { ctx, store, resident, bookingId } = await paidBooking();
    await expect(rescheduleMyBooking(ctx, resident, { bookingId, serviceDate: "2026-11-28" })).rejects.toMatchObject({ reason: "date-weekend" });
    await expect(rescheduleMyBooking(ctx, resident, { bookingId, serviceDate: "2026-11-24" })).rejects.toMatchObject({ reason: "same-date" });
    store.nights.set("2026-11-30", { stops: CAPACITY.maxStopsPerNight, bags: 0 });
    await expect(rescheduleMyBooking(ctx, resident, { bookingId, serviceDate: "2026-11-30" })).rejects.toMatchObject({ reason: "night-full" });
    expect(store.bookings.get(bookingId)!.serviceDate).toBe("2026-11-24");
  });

  it("only lets the customer move their own paid pickup", async () => {
    const { ctx, store, bookingId } = await paidBooking();
    const stranger = addUser(store, "u_x", true);
    await expect(rescheduleMyBooking(ctx, stranger, { bookingId, serviceDate: "2026-11-25" })).rejects.toThrow(/not found/);
    const s2 = setup();
    const { bookingId: unpaid } = await createBookingPayment(s2.ctx, s2.resident, bookingRequest());
    await expect(rescheduleMyBooking(s2.ctx, s2.resident, { bookingId: unpaid, serviceDate: "2026-11-25" })).rejects.toMatchObject({ reason: "not-reschedulable" });
  });
});

describe("receipts (Terms, Section 4)", () => {
  it("asks Stripe to email a receipt to the account email", async () => {
    const s = setup();
    const seen: { receiptEmail?: string }[] = [];
    const orig = s.gateway.createPaymentIntent.bind(s.gateway);
    s.gateway.createPaymentIntent = async (input, key) => { seen.push(input); return orig(input, key); };
    await createBookingPayment(s.ctx, s.resident, bookingRequest());
    expect(seen[0].receiptEmail).toBe("u_resident@example.com");
  });
});
