import { easternNow } from "../dates";
import { AppError } from "../domain/errors";
import type { BookingStatus, DiscountCode } from "../domain/types";
import { priceFor, type PriceBreakdown } from "../pricing";
import type { Caller, Ctx } from "./context";

/** Bookings that count as having used a code (or as having paid before). */
const USED: BookingStatus[] = ["pending_payment", "confirmed", "in_progress", "completed", "missed"];

export function normalizeCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const c = raw.trim().toUpperCase().replace(/\s+/g, "");
  return /^[A-Z0-9-]{3,20}$/.test(c) ? c : null;
}

/**
 * Checks a code for this customer. Every code works once per customer; new-customer codes only
 * for people who've never paid for a pickup. `ignoreBookingId` skips the checkout being retried.
 */
export async function checkDiscount(ctx: Ctx, caller: Caller, raw: unknown, ignoreBookingId?: string): Promise<DiscountCode> {
  const code = normalizeCode(raw);
  const d = code ? await ctx.store.getDiscountCode(code) : null;
  if (!d || !code) throw new AppError("not-found", "That code isn't valid. Check the spelling and try again.", "code-invalid");
  if (!d.active) throw new AppError("failed-precondition", "That code isn't active right now.", "code-paused");
  if (d.expiresOn && easternNow(ctx.now()).date > d.expiresOn) throw new AppError("failed-precondition", "That code has expired.", "code-expired");
  if (d.maxRedemptions !== undefined && (d.redemptions ?? 0) >= d.maxRedemptions) {
    throw new AppError("resource-exhausted", "That code has been used up.", "code-used-up");
  }
  const mine = (await ctx.store.listBookingsForUser(caller.uid)).filter((b) => b.id !== ignoreBookingId);
  if (mine.some((b) => USED.includes(b.status) && b.price.discountCode === code)) {
    throw new AppError("failed-precondition", "You've already used this code.", "code-already-used");
  }
  if (d.newCustomersOnly && mine.some((b) => b.paidAt || (USED.includes(b.status) && b.status !== "pending_payment"))) {
    throw new AppError("failed-precondition", "This code is for your first pickup only.", "code-new-customers-only");
  }
  return d;
}

/** For the checkout screen: shows the discounted price before paying. */
export async function previewDiscount(ctx: Ctx, caller: Caller, input: { code?: unknown; bagCount?: unknown; boxes?: unknown; moveOut?: unknown }): Promise<{ code: string; description?: string; price: PriceBreakdown }> {
  const d = await checkDiscount(ctx, caller, input.code);
  const price = priceFor(input.bagCount as number, { code: d.code, percentOff: d.percentOff, amountOffCents: d.amountOffCents }, input.boxes === true, input.moveOut === true);
  return { code: d.code, description: d.description, price };
}
