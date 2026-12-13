import { SITE } from "../config";
import type { Booking } from "../domain/types";
import { longDate, money } from "../emails/templates";

export interface PushMessage {
  title: string;
  body: string;
  link: string;
}

type Watched = Pick<Booking, "status" | "serviceDate" | "amountRefundedCents" | "refundState">;

/**
 * The phone notification a customer gets when their pickup changes, or null.
 * Sent for: picked up, missed, and money refunded. Bookings and moves the
 * customer made themselves already get an email, so they don't get a push.
 */
export function customerPushFor(before: Watched | undefined, after: Watched): PushMessage | null {
  if (!before) return null;
  const link = `${SITE.url}/pickups`;
  const day = longDate(after.serviceDate);
  if (after.status === "completed" && before.status !== "completed") {
    return { title: "Your trash was picked up", body: `Your ${day} pickup is done. Tap to see the photo.`, link };
  }
  if (after.status === "missed" && before.status !== "missed") {
    return { title: "We missed your pickup", body: `Sorry, we couldn't get your ${day} pickup. Tap for details.`, link };
  }
  const refunded = (after.amountRefundedCents ?? 0) - (before.amountRefundedCents ?? 0);
  if (refunded > 0) {
    return {
      title: "Refund on its way",
      body: `We refunded ${money(refunded)} for your ${day} pickup. It can take 5–10 business days to show on your card.`,
      link,
    };
  }
  return null;
}

export interface CustomerAlertDeps {
  pushTokens(uid: string): Promise<string[]>;
  sendPush(tokens: string[], msg: PushMessage): Promise<{ sent: number; deadTokens: string[] }>;
  removePushTokens(tokens: string[]): Promise<void>;
}

/** Sends the notification (if any) to every device the customer turned notifications on for. */
export async function alertCustomerPickupChange(deps: CustomerAlertDeps, before: Watched | undefined, after: Watched & { uid: string; customerDeletedAt?: string }) {
  const msg = customerPushFor(before, after);
  if (!msg || after.customerDeletedAt) return { push: 0, reason: msg ? "account_deleted" : "no_change" };
  const tokens = await deps.pushTokens(after.uid);
  if (!tokens.length) return { push: 0, reason: "no_devices", title: msg.title };
  const res = await deps.sendPush(tokens, msg);
  if (res.deadTokens.length) await deps.removePushTokens(res.deadTokens);
  return { push: res.sent, devices: tokens.length, title: msg.title };
}
