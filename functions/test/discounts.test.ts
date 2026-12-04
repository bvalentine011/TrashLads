import { describe, expect, it } from "vitest";
import { priceFor } from "../src/pricing";
import { createBookingPayment } from "../src/services/booking";
import { normalizeCode, previewDiscount } from "../src/services/discounts";
import { cancelBooking } from "../src/services/refunds";
import { handleWebhookEvent } from "../src/services/webhook";
import { receiptEmail } from "../src/emails/templates";
import { addUser, bookingRequest, event, setup } from "./fakes";

function withCodes() {
  const s = setup();
  s.store.discounts.set("WELCOME30", { code: "WELCOME30", description: "30% off your first pickup", percentOff: 30, newCustomersOnly: true, active: true, redemptions: 0 });
  s.store.discounts.set("FIVEOFF", { code: "FIVEOFF", amountOffCents: 500, newCustomersOnly: false, active: true, maxRedemptions: 1, redemptions: 0 });
  s.store.discounts.set("OLDCODE", { code: "OLDCODE", percentOff: 10, newCustomersOnly: false, active: true, expiresOn: "2026-11-01" });
  s.store.discounts.set("PAUSED", { code: "PAUSED", percentOff: 10, newCustomersOnly: false, active: false });
  return s;
}

async function pay(s: ReturnType<typeof setup>, bookingId: string) {
  const pi = s.store.bookings.get(bookingId)!.paymentIntentId!;
  s.gateway.pay(pi);
  await handleWebhookEvent(s.ctx, event("payment_intent.succeeded", { id: pi }));
}

describe("discount pricing", () => {
  it("takes 30% off: $11 → $7.70, $14 → $9.80, $17 → $11.90", () => {
    const d = { code: "WELCOME30", percentOff: 30 };
    expect([1, 2, 3].map((n) => priceFor(n, d).totalCents)).toEqual([770, 980, 1190]);
    expect(priceFor(2, d)).toMatchObject({ subtotalCents: 1400, discountCode: "WELCOME30", discountCents: 420, totalCents: 980 });
  });

  it("never discounts below Stripe's 50-cent minimum", () => {
    expect(priceFor(1, { code: "BIG", amountOffCents: 5000 }).totalCents).toBe(50);
    expect(priceFor(1, { code: "ALL", percentOff: 100 }).totalCents).toBe(50);
  });

  it("cleans up what people type", () => {
    expect(normalizeCode(" welcome30 ")).toBe("WELCOME30");
    expect(normalizeCode("x")).toBeNull();
    expect(normalizeCode("hi there!")).toBeNull();
  });
});

describe("discount codes at checkout", () => {
  it("charges the new customer the discounted total and counts the use", async () => {
    const s = withCodes();
    const preview = await previewDiscount(s.ctx, s.resident, { code: "welcome30", bagCount: 2 });
    expect(preview.price.totalCents).toBe(980);
    const { bookingId, price } = await createBookingPayment(s.ctx, s.resident, { ...bookingRequest(), discountCode: "welcome30" });
    expect(price.totalCents).toBe(980);
    const pi = s.store.bookings.get(bookingId)!.paymentIntentId!;
    expect(s.gateway.intents.get(pi)!.amount).toBe(980);
    await pay(s, bookingId);
    expect(s.store.bookings.get(bookingId)!.status).toBe("confirmed");
    expect(s.store.discounts.get("WELCOME30")!.redemptions).toBe(1);
  });

  it("new-customer codes don't work after a paid pickup, and every code works once per customer", async () => {
    const s = withCodes();
    const first = await createBookingPayment(s.ctx, s.resident, bookingRequest());
    await pay(s, first.bookingId);
    await expect(previewDiscount(s.ctx, s.resident, { code: "WELCOME30", bagCount: 1 })).rejects.toMatchObject({ reason: "code-new-customers-only" });

    const b = await createBookingPayment(s.ctx, s.resident, { ...bookingRequest({ clientRequestId: "second-checkout-0001", serviceDate: "2026-11-25" }), discountCode: "FIVEOFF" });
    expect(b.price.totalCents).toBe(1400 - 500);
    await expect(createBookingPayment(s.ctx, s.resident, { ...bookingRequest({ clientRequestId: "third-checkout-00001", serviceDate: "2026-11-30" }), discountCode: "FIVEOFF" })).rejects.toMatchObject({ reason: "code-already-used" });
  });

  it("a refunded first pickup still counts as having paid", async () => {
    const s = withCodes();
    const a = await createBookingPayment(s.ctx, s.resident, { ...bookingRequest(), discountCode: "WELCOME30" });
    await pay(s, a.bookingId);
    await cancelBooking(s.ctx, s.resident, a.bookingId);
    // Canceled and refunded, but they did pay once, so a first-pickup code no longer applies.
    await expect(previewDiscount(s.ctx, s.resident, { code: "WELCOME30", bagCount: 1 })).rejects.toMatchObject({ reason: "code-new-customers-only" });
  });

  it("rejects unknown, paused, expired and used-up codes", async () => {
    const s = withCodes();
    await expect(previewDiscount(s.ctx, s.resident, { code: "NOPE", bagCount: 1 })).rejects.toMatchObject({ reason: "code-invalid" });
    await expect(previewDiscount(s.ctx, s.resident, { code: "PAUSED", bagCount: 1 })).rejects.toMatchObject({ reason: "code-paused" });
    await expect(previewDiscount(s.ctx, s.resident, { code: "OLDCODE", bagCount: 1 })).rejects.toMatchObject({ reason: "code-expired" });
    s.store.discounts.get("FIVEOFF")!.redemptions = 1;
    const other = addUser(s.store, "u_other", true);
    await expect(previewDiscount(s.ctx, other, { code: "FIVEOFF", bagCount: 1 })).rejects.toMatchObject({ reason: "code-used-up" });
  });

  it("shows the discount on the receipt", () => {
    const e = receiptEmail({ bookingId: "abcdef1234", serviceDate: "2026-12-03", price: { baseFeeCents: 800, perBagCents: 300, bagCount: 2, taxCents: 0, totalCents: 980, discountCode: "WELCOME30", discountCents: 420 } });
    expect(e.text).toContain("Discount (WELCOME30): -$4.20");
    expect(e.text).toContain("Total paid: $9.80");
  });
});
