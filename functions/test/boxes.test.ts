import { describe, expect, it } from "vitest";
import { priceFor } from "../src/pricing";
import { createBookingPayment } from "../src/services/booking";
import { handleWebhookEvent } from "../src/services/webhook";
import { confirmationEmail, ownerBookingLine, pickedUpEmail, receiptEmail } from "../src/emails/templates";
import { bookingRequest, event, setup } from "./fakes";

describe("flattened cardboard boxes", () => {
  it("adds $3 like a bag: $8 on its own, +$3 with bags", () => {
    expect(priceFor(0, undefined, true)).toMatchObject({ bagCount: 0, boxes: true, boxCents: 300, totalCents: 800 });
    expect(priceFor(1, undefined, true)).toMatchObject({ boxes: true, boxCents: 300, totalCents: 1100 });
    expect(priceFor(3, undefined, true).totalCents).toBe(1700);
    expect(priceFor(2).totalCents).toBe(1100);
    expect(priceFor(2).boxes).toBeUndefined();
  });

  it("needs bags or boxes, and no more than 3 bags", () => {
    expect(() => priceFor(0)).toThrow(/add boxes/);
    expect(() => priceFor(4, undefined, true)).toThrow();
  });

  it("works with discounts: WELCOME30 on boxes only is $5.60", () => {
    expect(priceFor(0, { code: "WELCOME30", percentOff: 30 }, true).totalCents).toBe(560);
  });

  it("books and charges a boxes-only pickup, counting it as a stop with no bags", async () => {
    const s = setup();
    const { bookingId, price } = await createBookingPayment(s.ctx, s.resident, { ...bookingRequest(), bagCount: 0, boxes: true });
    expect(price.totalCents).toBe(800);
    const b = s.store.bookings.get(bookingId)!;
    expect(b).toMatchObject({ bagCount: 0, boxes: true });
    expect(s.gateway.intents.get(b.paymentIntentId!)!.amount).toBe(800);
    expect(s.store.nights.get(b.serviceDate)).toEqual({ stops: 1, bags: 0 });
    s.gateway.pay(b.paymentIntentId!);
    await handleWebhookEvent(s.ctx, event("payment_intent.succeeded", { id: b.paymentIntentId! }));
    expect(s.store.bookings.get(bookingId)!.status).toBe("confirmed");
  });

  it("rejects a non-true/false boxes value and zero bags without boxes", async () => {
    const s = setup();
    await expect(createBookingPayment(s.ctx, s.resident, { ...bookingRequest(), boxes: "yes" })).rejects.toThrow(/boxes/);
    await expect(createBookingPayment(s.ctx, s.resident, { ...bookingRequest(), bagCount: 0 })).rejects.toThrow();
  });

  it("shows boxes in emails and receipts", () => {
    const base = { bookingId: "abcdef1234", serviceDate: "2026-12-03", propertyName: "Cassia Lane", buildingLabel: "", unitLabel: "212", totalCents: 1400 };
    expect(confirmationEmail({ ...base, name: "Sam", bagCount: 1, boxes: true }).text).toContain("Picking up: 1 bag + up to 10 flattened boxes");
    expect(pickedUpEmail({ ...base, name: "Sam", bagCount: 0, boxes: true, completedAt: "2026-12-04T01:00:00Z" }).text).toContain("We picked up your flattened boxes");
    expect(ownerBookingLine({ ...base, bagCount: 2, boxes: true, customerName: "Sam" })).toBe("Cassia Lane, Unit 212, 2 bags + boxes, Thu, Dec 3, $14.00");
    const r = receiptEmail({ bookingId: "abcdef1234", serviceDate: "2026-12-03", price: { baseFeeCents: 800, perBagCents: 300, bagCount: 0, taxCents: 0, totalCents: 800, boxes: true, boxCents: 0 } });
    expect(r.text).toContain("Flattened boxes (up to 10): Included");
    expect(r.text).not.toContain("Bags (");
  });
});
