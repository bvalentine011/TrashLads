import { isIsoDate } from "../dates";
import { AppError } from "../domain/errors";
import type { Booking, BookingStatus } from "../domain/types";
import type { Caller, Ctx } from "./context";
import { decodePickupPhoto, photoExpiry } from "./photos";
import { ownerRefund } from "./refunds";

/**
 * What the owner can do to a paid booking on the route.
 * Money only moves when the owner cancels with refund: true, which refunds what's left in full
 * through ownerRefund. Other refunds go through ownerRefund / reviewRefundRequest.
 */
const OWNER_MOVES: Record<string, BookingStatus[]> = {
  in_progress: ["confirmed"],
  completed: ["confirmed", "in_progress"],
  missed: ["confirmed", "in_progress"],
  canceled: ["confirmed"],
  // Undo a mistaken tap on the night.
  confirmed: ["in_progress", "completed", "missed"],
};

function requireOwner(caller: Caller): void {
  if (!caller.isOwner) throw new AppError("permission-denied", "Only the owner can do this.");
}

export async function ownerSetBookingStatus(
  ctx: Ctx,
  caller: Caller,
  input: { bookingId?: unknown; status?: unknown; note?: unknown; photo?: unknown; refund?: unknown },
): Promise<Booking> {
  requireOwner(caller);
  if (typeof input.bookingId !== "string") throw new AppError("invalid-argument", "Missing booking.");
  const to = input.status as BookingStatus;
  const from = OWNER_MOVES[to as string];
  if (!from) throw new AppError("invalid-argument", "That status can't be set from the route.");
  const note = typeof input.note === "string" ? input.note.trim().slice(0, 500) : undefined;
  if (to === "missed" && !note) throw new AppError("invalid-argument", "Add a short note on why the pickup was missed.");

  // A stop can only be completed with a photo of the pickup.
  const photo = to === "completed" ? decodePickupPhoto(input.photo) : null;

  const now = ctx.now();
  const nowIso = now.toISOString();
  const patch: Partial<Booking> & Record<string, unknown> = { status: to, updatedAt: nowIso };
  if (to === "completed") patch.completedAt = nowIso;
  if (to === "canceled") Object.assign(patch, { canceledAt: nowIso, canceledBy: "owner" });
  if (note) patch.ownerNote = note;

  if (photo) {
    const booking = await ctx.store.getBooking(input.bookingId);
    if (!booking) throw new AppError("not-found", "Booking not found.");
    if (!from.includes(booking.status)) {
      throw new AppError("failed-precondition", `This pickup is ${booking.status.replace("_", " ")}, so it can't be marked completed.`);
    }
    const expiresAt = photoExpiry(now);
    // Saved before the status changes, so a completed stop always has its photo.
    await ctx.store.savePickupPhoto({ bookingId: booking.id, uid: booking.uid, jpeg: photo, takenAt: nowIso, expiresAt, takenBy: caller.uid });
    patch.photo = { takenAt: nowIso, expiresAt, bytes: photo.length };
  }

  const updated = await ctx.store.transitionBooking(input.bookingId, from, patch);
  if (!updated) {
    if (photo) await ctx.store.deletePickupPhoto(input.bookingId);
    const current = await ctx.store.getBooking(input.bookingId);
    if (!current) throw new AppError("not-found", "Booking not found.");
    throw new AppError("failed-precondition", `This pickup is ${current.status.replace("_", " ")}, so it can't be marked ${to.replace("_", " ")}.`);
  }
  const detail = { ...(note ? { note } : {}), ...(photo ? { photoBytes: photo.length } : {}) };
  await ctx.store.audit({ at: nowIso, actor: caller.uid, action: `owner-set-${to}`, bookingId: updated.id, detail: Object.keys(detail).length ? detail : undefined });
  if (to === "canceled" && input.refund === true && updated.paidAt && updated.price.totalCents - updated.amountRefundedCents > 0) {
    await ownerRefund(ctx, caller, { bookingId: updated.id, reason: note || "Canceled by owner" });
  }
  return updated;
}

/** Daily cleanup: deletes proof-of-pickup photos past their retention period. */
export async function purgeExpiredPhotos(ctx: Ctx): Promise<number> {
  const nowIso = ctx.now().toISOString();
  let total = 0;
  for (let i = 0; i < 20; i++) {
    const n = await ctx.store.deleteExpiredPhotos(nowIso, 200);
    total += n;
    if (n < 200) break;
  }
  return total;
}

/** Moves every confirmed pickup on a night onto the route. */
export async function ownerStartRoute(ctx: Ctx, caller: Caller, input: { serviceDate?: unknown }): Promise<{ started: number }> {
  requireOwner(caller);
  if (!isIsoDate(input.serviceDate)) throw new AppError("invalid-argument", "Choose a night.");
  const nowIso = ctx.now().toISOString();
  const bookings = await ctx.store.listBookingsForDate(input.serviceDate);
  let started = 0;
  for (const b of bookings) {
    if (b.status !== "confirmed") continue;
    if (await ctx.store.transitionBooking(b.id, ["confirmed"], { status: "in_progress", updatedAt: nowIso })) started++;
  }
  await ctx.store.audit({ at: nowIso, actor: caller.uid, action: "owner-start-route", detail: { serviceDate: input.serviceDate, started } });
  return { started };
}
