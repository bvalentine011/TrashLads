import { OWNER_ALERTS, SITE } from "../config";
import type { Booking } from "../domain/types";
import { ownerBookingLine, ownerNewBookingEmail, type OwnerNewBookingInput } from "../emails/templates";
import type { EmailDeps } from "./emails";

export interface OwnerAlertDeps {
  email: Pick<EmailDeps, "claim" | "record" | "send" | "property" | "log">;
  ownerPushTokens(): Promise<string[]>;
  /** Null when push isn't available. */
  sendPush: ((tokens: string[], msg: { title: string; body: string; link: string }) => Promise<{ sent: number; deadTokens: string[] }>) | null;
  removePushTokens(tokens: string[]): Promise<void>;
}

/** Tells the owner about every newly paid booking: an email, and a push to phones they turned on. */
export async function alertOwnerNewBooking(deps: OwnerAlertDeps, before: Pick<Booking, "status"> | undefined, after: Booking) {
  if (after.status !== "confirmed" || before?.status === "confirmed") return { email: "not_applicable", push: 0 };
  const property = await deps.email.property(after.propertyId);
  const info: OwnerNewBookingInput = {
    bookingId: after.id,
    serviceDate: after.serviceDate,
    propertyName: property?.name || "A community",
    buildingLabel: after.buildingLabel,
    unitLabel: after.unitLabel,
    bagCount: after.bagCount,
    boxes: after.boxes,
    totalCents: after.price.totalCents,
    customerName: after.contact?.name || "A customer",
    customerPhone: after.contact?.phone || undefined,
    instructions: after.instructions,
  };

  let email = "not_configured";
  if (deps.email.send) {
    const content = ownerNewBookingEmail(info);
    email = "sent";
    for (const to of OWNER_ALERTS.emails) {
      const key = `owner-new:${after.id}:${to}`;
      if (!(await deps.email.claim(key, { to, kind: "owner_new_booking" }))) { email = "duplicate"; continue; }
      try {
        const { id } = await deps.email.send({ ...content, to, idempotencyKey: key });
        await deps.email.record(key, { status: "sent", providerId: id });
      } catch (err) {
        email = "failed";
        await deps.email.record(key, { status: "failed", reason: (err as Error).message.slice(0, 500) });
      }
    }
  }

  let push = 0;
  if (deps.sendPush) {
    const tokens = await deps.ownerPushTokens();
    if (tokens.length) {
      const r = await deps.sendPush(tokens, { title: "New pickup booked", body: ownerBookingLine(info), link: `${SITE.url}/owner` });
      push = r.sent;
      if (r.deadTokens.length) await deps.removePushTokens(r.deadTokens);
    }
  }
  return { email, push };
}
