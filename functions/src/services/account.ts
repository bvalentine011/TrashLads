import { AppError } from "../domain/errors";
import type { BookingStatus } from "../domain/types";
import type { Caller, Ctx } from "./context";
import { storedCustomerId } from "./customers";

/** Pickups that still need to happen or be paid; the customer cancels these before deleting. */
const OPEN: BookingStatus[] = ["pending_payment", "confirmed", "in_progress"];

/**
 * Privacy Policy, Section 10: customers can permanently delete their account from Account settings.
 * Removes saved cards at Stripe (Terms, Section 13), deletes the profile, pickup photos and email
 * log entries, and anonymizes bookings, which are kept as service and payment records.
 * The app then deletes the sign-in itself.
 */
export async function deleteMyAccount(ctx: Ctx, caller: Caller, input: { confirm?: unknown }) {
  if (caller.isOwner) throw new AppError("permission-denied", "The owner account can't be deleted from the app.");
  if (input.confirm !== "DELETE") throw new AppError("invalid-argument", "Confirm that you want to delete your account.");

  const bookings = await ctx.store.listBookingsForUser(caller.uid);
  const open = bookings.filter((b) => OPEN.includes(b.status));
  if (open.length) {
    throw new AppError(
      "failed-precondition",
      `You have ${open.length} upcoming pickup${open.length === 1 ? "" : "s"}. Cancel ${open.length === 1 ? "it" : "them"} in My Pickups first, or contact support.`,
      "open-pickups",
    );
  }

  const user = await ctx.store.getUser(caller.uid);
  let cardsRemoved = 0;
  const customerId = storedCustomerId(user, ctx.gateway.livemode);
  if (customerId) {
    for (const pm of await ctx.gateway.listCardPaymentMethods(customerId, { all: true })) {
      await ctx.gateway.detachPaymentMethod(pm.id);
      cardsRemoved++;
    }
  }

  const nowIso = ctx.now().toISOString();
  const erased = await ctx.store.eraseCustomer(caller.uid, caller.email ?? user?.email, nowIso);
  await ctx.store.audit({ at: nowIso, actor: caller.uid, action: "customer-deleted-account", detail: { ...erased, cardsRemoved } });
  return { deleted: true, ...erased, cardsRemoved };
}
