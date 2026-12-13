import { AppError } from "../domain/errors";
import type { UserRecord } from "../domain/types";
import type { Caller, Ctx } from "./context";

/** The caller's Stripe Customer for the mode the server runs in (test and live customers are separate). */
export function storedCustomerId(user: UserRecord | null | undefined, live: boolean): string | undefined {
  return live ? user?.stripeCustomerIdLive : user?.stripeCustomerId;
}

/**
 * Returns the caller's Stripe Customer id, creating the Customer once.
 * The Stripe idempotency key and the store's create-if-missing write together
 * make sure two simultaneous requests can't create two Customers.
 */
export async function ensureStripeCustomer(ctx: Ctx, caller: Caller): Promise<string> {
  const user = await ctx.store.getUser(caller.uid);
  if (!user) throw new AppError("failed-precondition", "Finish creating your account first.", "account-required");
  const live = ctx.gateway.livemode;
  const existing = storedCustomerId(user, live);
  if (existing) return existing;
  const created = await ctx.gateway.createCustomer(
    { uid: caller.uid, email: user.email ?? caller.email, name: user.name ?? caller.name },
    `customer-${caller.uid}`,
  );
  return ctx.store.setStripeCustomerIdIfMissing(caller.uid, created, live);
}
