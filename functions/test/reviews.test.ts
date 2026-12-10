import { describe, expect, it } from "vitest";
import { publicName, setReviewStatus, submitReview } from "../src/services/reviews";
import { addUser, setup } from "./fakes";
import type { Booking } from "../src/domain/types";

function completedBooking(store: any, uid: string, id = "bk_rev1", status: Booking["status"] = "completed"): Booking {
  const b = {
    id, uid, propertyId: "p1", buildingLabel: "A", unitLabel: "101", locationUnverified: false, serviceDate: "2026-12-07",
    bagCount: 1, contact: { name: "Jason Brian Valentine", phone: "5550100", email: "j@example.com" },
    price: { totalCents: 1100 }, status, amountRefundedCents: 0, refundState: "none", holdExpiresAt: "", stripeCustomerId: "cus_1",
  } as unknown as Booking;
  store.bookings.set(id, b);
  return b;
}

describe("reviews", () => {
  it("shows first name and last initial only", () => {
    expect(publicName("Jason Brian Valentine")).toBe("Jason V.");
    expect(publicName("Cher")).toBe("Cher");
    expect(publicName("  ")).toBe("A Trash Lads customer");
  });

  it("lets a customer review a completed pickup; it waits for the owner", async () => {
    const { ctx, store } = setup();
    const me = addUser(store, "u_rev", true);
    completedBooking(store, "u_rev");
    const r = await submitReview(ctx, me, { bookingId: "bk_rev1", rating: 5, comment: "  Fast and friendly!  " });
    expect(r).toMatchObject({ status: "pending", rating: 5, comment: "Fast and friendly!", propertyId: "p1" });
    expect(r.displayName).toMatch(/\.$|^[^ ]+$/);
  });

  it("refuses pickups that aren't done, other people's pickups, and bad ratings", async () => {
    const { ctx, store } = setup();
    const me = addUser(store, "u_a", true);
    const other = addUser(store, "u_b", true);
    completedBooking(store, "u_a", "bk_open", "confirmed");
    completedBooking(store, "u_a", "bk_done");
    await expect(submitReview(ctx, me, { bookingId: "bk_open", rating: 4 })).rejects.toMatchObject({ reason: "not-completed" });
    await expect(submitReview(ctx, other, { bookingId: "bk_done", rating: 4 })).rejects.toMatchObject({ code: "not-found" });
    await expect(submitReview(ctx, me, { bookingId: "bk_done", rating: 6 })).rejects.toMatchObject({ reason: "bad-rating" });
    await expect(submitReview(ctx, me, { bookingId: "bk_done", rating: 3, comment: "x".repeat(601) })).rejects.toMatchObject({ reason: "too-long" });
  });

  it("only the owner approves or hides; editing sends it back for approval", async () => {
    const { ctx, store } = setup();
    const me = addUser(store, "u_c", true);
    const owner = { ...addUser(store, "u_owner", true), isOwner: true };
    completedBooking(store, "u_c", "bk_c");
    await submitReview(ctx, me, { bookingId: "bk_c", rating: 4 });
    await expect(setReviewStatus(ctx, me, { bookingId: "bk_c", status: "approved" })).rejects.toMatchObject({ code: "permission-denied" });
    expect((await setReviewStatus(ctx, owner, { bookingId: "bk_c", status: "approved" })).status).toBe("approved");
    const edited = await submitReview(ctx, me, { bookingId: "bk_c", rating: 2, comment: "Changed my mind" });
    expect(edited.status).toBe("pending");
    expect(store.reviews.get("bk_c")!.createdAt).toBe(edited.createdAt);
  });

  it("takes one general review per account, no pickup needed", async () => {
    const { ctx, store } = setup();
    const me = addUser(store, "u_gen", true);
    const r = await submitReview(ctx, me, { rating: 5, comment: "Great idea for our building" });
    expect(r).toMatchObject({ id: "general-u_gen", bookingId: "", propertyId: "", status: "pending" });
    await submitReview(ctx, me, { bookingId: "", rating: 4 });
    expect([...store.reviews.values()].filter((x) => x.uid === "u_gen")).toHaveLength(1);
  });
});
