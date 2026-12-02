import { describe, expect, it } from "vitest";
import { createBookingPayment } from "../src/services/booking";
import { deleteMyAccount } from "../src/services/account";
import { cancelBooking } from "../src/services/refunds";
import { handleWebhookEvent } from "../src/services/webhook";
import { bookingRequest, event, setup } from "./fakes";

async function paid() {
  const s = setup();
  const { bookingId } = await createBookingPayment(s.ctx, s.resident, bookingRequest({ instructions: "Gate code 4412" }));
  const pi = s.store.bookings.get(bookingId)!.paymentIntentId!;
  s.gateway.pay(pi);
  await handleWebhookEvent(s.ctx, event("payment_intent.succeeded", { id: pi }));
  return { ...s, bookingId };
}

describe("account deletion (Privacy Policy, Section 10)", () => {
  it("needs an explicit confirmation", async () => {
    const { ctx, resident } = setup();
    await expect(deleteMyAccount(ctx, resident, {})).rejects.toThrow(/Confirm/);
  });

  it("won't delete while a pickup is still coming", async () => {
    const { ctx, store, resident, bookingId } = await paid();
    await expect(deleteMyAccount(ctx, resident, { confirm: "DELETE" })).rejects.toMatchObject({ reason: "open-pickups" });
    expect(store.users.has("u_resident")).toBe(true);
    await cancelBooking(ctx, resident, bookingId);
    await expect(deleteMyAccount(ctx, resident, { confirm: "DELETE" })).resolves.toMatchObject({ deleted: true });
  });

  it("removes the profile and saved cards, anonymizes bookings, keeps terms records", async () => {
    const { ctx, store, gateway, resident, bookingId } = await paid();
    await cancelBooking(ctx, resident, bookingId);
    const customerId = store.users.get("u_resident")!.stripeCustomerId!;
    const pm = [...gateway.methods.values()].find((m) => m.customerId === customerId);
    expect(pm).toBeTruthy();
    store.acceptances.push({ uid: "u_resident", documentType: "terms_and_conditions", documentVersion: "1.1", acceptedAt: "x", statement: "s" });

    const res = await deleteMyAccount(ctx, resident, { confirm: "DELETE" });
    expect(res).toMatchObject({ deleted: true, bookings: 1, cardsRemoved: 1 });
    expect(store.users.has("u_resident")).toBe(false);
    const b = store.bookings.get(bookingId)!;
    expect(b.contact).toEqual({ name: "Deleted customer", phone: "", email: "" });
    expect(b.instructions).toBe("");
    expect(b.price.totalCents).toBeGreaterThan(0); // payment record kept
    expect(gateway.methods.get(pm!.id)?.customerId ?? null).toBeNull();
    expect(store.acceptances.some((a) => a.uid === "u_resident")).toBe(true);
    expect(store.auditLog.some((a) => a.action === "customer-deleted-account")).toBe(true);
  });

  it("can't be used on the owner account", async () => {
    const { ctx, owner } = setup();
    await expect(deleteMyAccount(ctx, owner, { confirm: "DELETE" })).rejects.toThrow(/owner/);
  });
});
