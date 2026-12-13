import { describe, expect, it } from "vitest";
import { createBookingPayment } from "../src/services/booking";
import { ownerSetBookingStatus, ownerStartRoute, purgeExpiredPhotos } from "../src/services/ownerRoute";
import { handleWebhookEvent } from "../src/services/webhook";
import { addUser, bookingRequest, event, setup } from "./fakes";

/** A small fake JPEG: the right header bytes, padded to a realistic size. */
const jpeg = (size = 5000) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(size - 6, 7), Buffer.from([0xff, 0xd9])]);
const PHOTO = `data:image/jpeg;base64,${jpeg().toString("base64")}`;

async function night() {
  const s = setup();
  const ids: string[] = [];
  for (const [uid, unit] of [["u_a", "203"], ["u_b", "204"], ["u_c", "207"]] as const) {
    const who = uid === "u_a" ? s.resident : addUser(s.store, uid, true);
    const res = await createBookingPayment(s.ctx, who, bookingRequest({ unitLabel: unit }));
    ids.push(res.bookingId);
  }
  // Pay the first two; the third stays unpaid.
  for (const id of ids.slice(0, 2)) {
    const pi = s.store.bookings.get(id)!.paymentIntentId!;
    s.gateway.pay(pi);
    await handleWebhookEvent(s.ctx, event("payment_intent.succeeded", { id: pi }));
  }
  return { ...s, ids };
}

describe("owner route actions", () => {
  it("starts the route for confirmed pickups only", async () => {
    const { ctx, store, owner, ids } = await night();
    expect(await ownerStartRoute(ctx, owner, { serviceDate: "2026-11-24" })).toEqual({ started: 2 });
    expect(ids.map((id) => store.bookings.get(id)!.status)).toEqual(["in_progress", "in_progress", "pending_payment"]);
  });

  it("completes, marks missed with a note, and undoes", async () => {
    const { ctx, store, owner, ids } = await night();
    await ownerSetBookingStatus(ctx, owner, { bookingId: ids[0], status: "completed", photo: PHOTO });
    expect(store.bookings.get(ids[0])!.completedAt).toBeTruthy();
    await expect(ownerSetBookingStatus(ctx, owner, { bookingId: ids[1], status: "missed" })).rejects.toThrow(/note/);
    await ownerSetBookingStatus(ctx, owner, { bookingId: ids[1], status: "missed", note: "Bags not out at 9 PM" });
    expect(store.bookings.get(ids[1])).toMatchObject({ status: "missed", ownerNote: "Bags not out at 9 PM" });
    await ownerSetBookingStatus(ctx, owner, { bookingId: ids[0], status: "confirmed" });
    expect(store.bookings.get(ids[0])!.status).toBe("confirmed");
  });

  it("can't put an unpaid booking on the route or skip states", async () => {
    const { ctx, owner, ids } = await night();
    await expect(ownerSetBookingStatus(ctx, owner, { bookingId: ids[2], status: "completed", photo: PHOTO })).rejects.toThrow(/pending payment/);
    await expect(ownerSetBookingStatus(ctx, owner, { bookingId: ids[0], status: "pending_payment" })).rejects.toThrow(/can't be set/);
  });

  it("requires a photo to complete a stop", async () => {
    const { ctx, store, owner, ids } = await night();
    await expect(ownerSetBookingStatus(ctx, owner, { bookingId: ids[0], status: "completed" })).rejects.toThrow(/Take a photo/);
    await expect(ownerSetBookingStatus(ctx, owner, { bookingId: ids[0], status: "completed", photo: "bm90IGEgcGhvdG8=" })).rejects.toThrow(/empty/);
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(5000)]).toString("base64");
    await expect(ownerSetBookingStatus(ctx, owner, { bookingId: ids[0], status: "completed", photo: png })).rejects.toThrow(/couldn't be read/);
    await expect(ownerSetBookingStatus(ctx, owner, { bookingId: ids[0], status: "completed", photo: jpeg(900_000).toString("base64") })).rejects.toThrow(/too large/);
    expect(store.bookings.get(ids[0])!.status).toBe("confirmed");
    expect(store.photos.size).toBe(0);
  });

  it("saves the photo for that customer and records it on the booking", async () => {
    const { ctx, store, owner, ids } = await night();
    const b = await ownerSetBookingStatus(ctx, owner, { bookingId: ids[1], status: "completed", photo: PHOTO });
    const saved = store.photos.get(ids[1])!;
    expect(saved.uid).toBe(store.bookings.get(ids[1])!.uid);
    expect(saved.jpeg.equals(jpeg())).toBe(true);
    expect(b.photo).toMatchObject({ bytes: 5000 });
    expect(Date.parse(b.photo!.expiresAt) - Date.parse(b.photo!.takenAt)).toBe(30 * 86_400_000);
    // Missed stops don't need a photo.
    await expect(ownerSetBookingStatus(ctx, owner, { bookingId: ids[0], status: "missed", note: "Gate locked" })).resolves.toMatchObject({ status: "missed" });
  });

  it("deletes photos after 30 days", async () => {
    const { ctx, store, owner, ids } = await night();
    await ownerSetBookingStatus(ctx, owner, { bookingId: ids[0], status: "completed", photo: PHOTO });
    expect(await purgeExpiredPhotos(ctx)).toBe(0);
    const later = { ...ctx, now: () => new Date(ctx.now().getTime() + 31 * 86_400_000) };
    expect(await purgeExpiredPhotos(later)).toBe(1);
    expect(store.photos.size).toBe(0);
  });

  it("frees the slot when the owner cancels", async () => {
    const { ctx, store, owner, ids } = await night();
    await ownerSetBookingStatus(ctx, owner, { bookingId: ids[0], status: "canceled" });
    expect(store.nights.get("2026-11-24")!.stops).toBe(2);
  });

  it("is owner-only", async () => {
    const { ctx, resident, ids } = await night();
    await expect(ownerSetBookingStatus(ctx, resident, { bookingId: ids[0], status: "completed" })).rejects.toMatchObject({ code: "permission-denied" });
    await expect(ownerStartRoute(ctx, resident, { serviceDate: "2026-11-24" })).rejects.toMatchObject({ code: "permission-denied" });
  });
});

describe("owner cancels a pickup", () => {
  it("records who canceled and refunds in full when asked", async () => {
    const { ctx, store, gateway, owner, ids } = await night();
    const b = await ownerSetBookingStatus(ctx, owner, { bookingId: ids[0], status: "canceled", refund: true });
    expect(b.canceledBy).toBe("owner");
    expect(b.canceledAt).toBeTruthy();
    expect(gateway.refunds).toHaveLength(1);
    expect(gateway.refunds[0].amount).toBe(store.bookings.get(ids[0])!.price.totalCents);
    expect(store.actions()).toContain("owner-refund");
  });

  it("can cancel without refunding", async () => {
    const { ctx, gateway, owner, ids } = await night();
    const b = await ownerSetBookingStatus(ctx, owner, { bookingId: ids[1], status: "canceled" });
    expect(b.status).toBe("canceled");
    expect(gateway.refunds).toHaveLength(0);
  });
});
