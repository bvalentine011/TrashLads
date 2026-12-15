import { CAPACITY } from "../config";
import { isBeforeCancelCutoff, serviceDateProblem } from "../dates";
import { AppError } from "../domain/errors";
import type { Booking } from "../domain/types";
import { assertNotOwnerClosed, DATE_MESSAGES } from "./booking";
import type { Caller, Ctx } from "./context";

/**
 * Terms, Section 6: customers may reschedule before 5 PM Eastern on the pickup day without
 * additional charges, subject to availability. After that, rescheduling goes through support.
 */
export async function rescheduleMyBooking(
  ctx: Ctx,
  caller: Caller,
  input: { bookingId?: unknown; serviceDate?: unknown },
): Promise<Booking> {
  if (typeof input.bookingId !== "string" || !input.bookingId) throw new AppError("invalid-argument", "Missing booking.");
  const now = ctx.now();
  const booking = await ctx.store.getBooking(input.bookingId);
  if (!booking || booking.uid !== caller.uid) throw new AppError("not-found", "Pickup not found.");
  if (booking.status !== "confirmed") {
    throw new AppError("failed-precondition", "Only booked pickups that haven't started can be rescheduled.", "not-reschedulable");
  }
  if (!isBeforeCancelCutoff(booking.serviceDate, now)) {
    throw new AppError("failed-precondition", "It's past 5 PM on your pickup day. Send a request from Help and we'll review it.", "reschedule-cutoff-passed");
  }
  const problem = serviceDateProblem(input.serviceDate, now);
  if (problem) throw new AppError("invalid-argument", DATE_MESSAGES[problem], `date-${problem}`);
  await assertNotOwnerClosed(ctx, input.serviceDate as string);

  const nowIso = now.toISOString();
  const moved = await ctx.store.moveBooking(
    booking.id, caller.uid, input.serviceDate as string,
    { maxStops: CAPACITY.maxStopsPerNight, maxBags: CAPACITY.maxBagsPerNight, maxMoveOuts: CAPACITY.maxMoveOutsPerNight }, nowIso,
  );
  await ctx.store.audit({ at: nowIso, actor: caller.uid, action: "customer-reschedule", bookingId: booking.id, detail: { from: booking.serviceDate, to: moved.serviceDate } });
  return moved;
}
