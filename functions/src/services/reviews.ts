import { AppError } from "../domain/errors";
import type { Review, ReviewStatus } from "../domain/types";
import type { Caller, Ctx } from "./context";

/**
 * Reviews
 * - A customer can review a pickup once it's completed: 1 to 5 stars and an optional comment.
 * - Any signed-in customer can also leave one general review (Help page), with or without a pickup.
 * - Editing a review sends it back for approval.
 * - Nothing shows on the website until the owner approves it. The owner can hide it again.
 * - Shown publicly: stars, comment, community, and first name + last initial.
 */

export const REVIEW_COMMENT_MAX = 600;

/** "Jason Brian Valentine" → "Jason V." */
export function publicName(full: string | undefined): string {
  const parts = (full ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "A Trash Lads customer";
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

export async function submitReview(ctx: Ctx, caller: Caller, data: { bookingId?: unknown; rating?: unknown; comment?: unknown }): Promise<Review> {
  const general = data.bookingId === undefined || data.bookingId === null || data.bookingId === "";
  if (!general && typeof data.bookingId !== "string") throw new AppError("invalid-argument", "Missing pickup.");
  const b = general ? null : await ctx.store.getBooking(data.bookingId as string);
  if (!general && (!b || b.uid !== caller.uid)) throw new AppError("not-found", "Pickup not found.");
  if (b && b.status !== "completed") throw new AppError("failed-precondition", "You can review a pickup once it's done.", "not-completed");
  const rating = Number(data.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new AppError("invalid-argument", "Choose 1 to 5 stars.", "bad-rating");
  const comment = typeof data.comment === "string" ? data.comment.trim().replace(/\s+\n/g, "\n") : "";
  if (comment.length > REVIEW_COMMENT_MAX) throw new AppError("invalid-argument", `Keep your review under ${REVIEW_COMMENT_MAX} characters.`, "too-long");
  const nowIso = ctx.now().toISOString();
  const id = b ? b.id : `general-${caller.uid}`;
  const existing = await ctx.store.getReview(id);
  const user = await ctx.store.getUser(caller.uid);
  const review: Review = {
    id,
    bookingId: b ? b.id : "",
    uid: caller.uid,
    propertyId: b ? b.propertyId : "",
    displayName: publicName(user?.name || b?.contact.name),
    rating: rating as Review["rating"],
    comment,
    status: "pending",
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
  };
  await ctx.store.saveReview(review);
  await ctx.store.audit({ at: nowIso, actor: caller.uid, action: existing ? "review-updated" : "review-submitted", detail: { reviewId: id, rating } });
  return review;
}

export async function setReviewStatus(ctx: Ctx, caller: Caller, data: { bookingId?: unknown; status?: unknown }): Promise<Review> {
  if (!caller.isOwner) throw new AppError("permission-denied", "Only the owner can do this.");
  const reviewId = typeof data.bookingId === "string" ? data.bookingId : "";
  if (!reviewId) throw new AppError("invalid-argument", "Missing review.");
  const status = data.status as ReviewStatus;
  if (!["approved", "hidden", "pending"].includes(status)) throw new AppError("invalid-argument", "Unknown status.");
  const r = await ctx.store.getReview(reviewId);
  if (!r) throw new AppError("not-found", "Review not found.");
  const nowIso = ctx.now().toISOString();
  const next: Review = { ...r, status, updatedAt: nowIso };
  await ctx.store.saveReview(next);
  await ctx.store.audit({ at: nowIso, actor: caller.uid, action: `review-${status}`, detail: { bookingId: r.id } });
  return next;
}
