import { describe, expect, it } from "vitest";
import { cardLine, clock, confirmationEmail, escapeHtml, longDate, pickedUpEmail, pickupMovedEmail, receiptEmail, welcomeEmail } from "../src/emails/templates";
import { sendConfirmationIfNewlyConfirmed, sendPickedUpIfNewlyCompleted, sendPickupMovedIfMoved, sendWelcome, type EmailDeps, type OutgoingEmail } from "../src/services/emails";
import type { Booking } from "../src/domain/types";

function deps(over: Partial<EmailDeps> = {}) {
  const claimed = new Map<string, any>();
  const sent: OutgoingEmail[] = [];
  const d: EmailDeps = {
    async claim(key, info) {
      if (claimed.has(key)) return false;
      claimed.set(key, info);
      return true;
    },
    async record(key, result) {
      claimed.set(key, { ...claimed.get(key), ...result });
    },
    send: async (msg) => {
      sent.push(msg);
      return { id: `re_${sent.length}` };
    },
    authUser: async (uid) => (uid === "u1" ? { email: "sam@example.com", name: "Sam Rivera" } : null),
    property: async () => ({ name: "Sample Commons", placementStartMinutes: 1050 }),
    emailPrefs: async () => ({}),
    photo: async (id) => (id === "abcdef1234567890" ? Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]) : null),
    log: () => {},
    ...over,
  };
  return { d, sent, claimed };
}

const booking = (over: Partial<Booking> = {}): Booking =>
  ({
    id: "abcdef1234567890",
    uid: "u1",
    propertyId: "p1",
    buildingLabel: "4",
    unitLabel: "212",
    serviceDate: "2026-12-03",
    bagCount: 2,
    contact: { name: "Sam Rivera", phone: "555", email: "typed@elsewhere.com" },
    price: { currency: "usd", bagCount: 2, baseFeeCents: 800, perBagCents: 300, bagSubtotalCents: 600, subtotalCents: 1400, taxCents: 0, totalCents: 1400 },
    paidAt: "2026-12-02T23:14:00Z",
    paidWith: { brand: "visa", last4: "4242", wallet: "apple_pay" },
    status: "confirmed",
    ...over,
  }) as Booking;

describe("templates", () => {
  it("formats times and dates", () => {
    expect(clock(1050)).toBe("5:30 PM");
    expect(clock(18 * 60)).toBe("6 PM");
    expect(clock(0)).toBe("12 AM");
    expect(longDate("2026-12-03")).toBe("Thursday, December 3");
  });

  it("escapes anything a user typed", () => {
    expect(escapeHtml(`<b>"x"&'y'</b>`)).toBe("&lt;b&gt;&quot;x&quot;&amp;&#39;y&#39;&lt;/b&gt;");
    const e = confirmationEmail({ ...booking(), name: "<script>", propertyName: "P", totalCents: 1400, bookingId: "abc", instructions: "<img src=x>" });
    expect(e.html).not.toContain("<script>");
    expect(e.html).not.toContain("<img src=x>");
  });

  it("welcome uses the first name and current prices", () => {
    const e = welcomeEmail({ name: "Sam Rivera" });
    expect(e.subject).toBe("Welcome to Trash Lads");
    expect(e.html).toContain("Welcome to Trash Lads, Sam.");
    expect(e.text).toContain("$5.00 plus $3.00 per bag, up to 3 bags");
    expect(e.text).toContain("https://trashlads.com/book");
  });

  it("confirmation shows the night, place, bags-out time and total", () => {
    const e = confirmationEmail({
      name: "Sam Rivera", bookingId: "abcdef1234", serviceDate: "2026-12-03", propertyName: "Sample Commons",
      buildingLabel: "4", unitLabel: "212", bagCount: 2, totalCents: 1400, placementStartMinutes: 1050,
    });
    expect(e.subject).toBe("You're booked for Thursday, December 3");
    expect(e.text).toContain("Where: Sample Commons, Building 4, Unit 212");
    expect(e.text).toContain("Bags out: 5:30 PM to 6 PM");
    expect(e.text).toContain("Paid: $14.00"); // no price given, so no receipt section
    expect(e.text).toContain("Booking ref: ABCDEF12");
  });
});

describe("sending", () => {
  it("sends the welcome once, to the sign-in address", async () => {
    const { d, sent } = deps();
    expect(await sendWelcome(d, "u1")).toBe("sent");
    expect(await sendWelcome(d, "u1")).toBe("duplicate");
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("sam@example.com");
    expect(sent[0].idempotencyKey).toBe("welcome:u1");
  });

  it("skips quietly when no email provider is set up", async () => {
    const { d, claimed } = deps({ send: null });
    expect(await sendWelcome(d, "u1")).toBe("not_configured");
    expect(claimed.size).toBe(0);
  });

  it("skips when the account has no email", async () => {
    const { d } = deps();
    expect(await sendWelcome(d, "nobody")).toBe("no_recipient");
  });

  it("confirms only on the move into confirmed, and only once", async () => {
    const { d, sent } = deps();
    expect(await sendConfirmationIfNewlyConfirmed(d, { status: "pending_payment" }, booking({ status: "pending_payment" }))).toBe("not_applicable");
    expect(await sendConfirmationIfNewlyConfirmed(d, { status: "pending_payment" }, booking())).toBe("sent");
    expect(await sendConfirmationIfNewlyConfirmed(d, { status: "confirmed" }, booking())).toBe("not_applicable");
    expect(await sendConfirmationIfNewlyConfirmed(d, { status: "pending_payment" }, booking())).toBe("duplicate");
    expect(sent).toHaveLength(1);
    // The sign-in address, not the contact email typed at checkout.
    expect(sent[0].to).toBe("sam@example.com");
    expect(sent[0].text).toContain("Bags out: 5:30 PM to 6 PM");
    expect(sent[0].text).toContain("RECEIPT");
    expect(sent[0].text).toContain("Bags (2 × $3.00): $6.00");
    expect(sent[0].text).toContain("Total paid: $14.00");
    expect(sent[0].text).toContain("Payment: Visa ending in 4242 (Apple Pay)");
    expect(sent[0].text).toContain("Receipt: TL-ABCDEF12");
  });

  it("records a failure instead of throwing", async () => {
    const { d, claimed } = deps({ send: async () => { throw new Error("Resend 403: domain not verified"); } });
    expect(await sendWelcome(d, "u1")).toBe("failed");
    expect(claimed.get("welcome:u1").status).toBe("failed");
  });
});

describe("picked-up email", () => {
  it("shows the photo inline and the Eastern time", () => {
    const e = pickedUpEmail({
      name: "Sam Rivera", bookingId: "abcdef1234", serviceDate: "2026-12-03", propertyName: "Sample Commons",
      buildingLabel: "4", unitLabel: "212", bagCount: 2, completedAt: "2026-12-04T01:42:00Z", photoJpeg: Buffer.from([0xff, 0xd8, 0xff]),
    });
    expect(e.subject).toBe("Picked up: Thursday, December 3");
    expect(e.html).toContain('src="cid:pickup-photo"');
    expect(e.text).toContain("at 8:42 PM on Thursday, December 3");
    expect(e.attachments).toEqual([{ filename: "pickup-photo.jpg", contentBase64: "/9j/", contentId: "pickup-photo" }]);
  });

  it("sends once, only on the move into completed", async () => {
    const { d, sent } = deps();
    const done = booking({ status: "completed", completedAt: "2026-12-04T01:42:00Z" } as Partial<Booking>);
    expect(await sendPickedUpIfNewlyCompleted(d, { status: "in_progress" }, booking({ status: "missed" }))).toBe("not_applicable");
    expect(await sendPickedUpIfNewlyCompleted(d, { status: "in_progress" }, done)).toBe("sent");
    expect(await sendPickedUpIfNewlyCompleted(d, { status: "confirmed" }, done)).toBe("duplicate");
    expect(sent).toHaveLength(1);
    expect(sent[0].attachments?.[0].contentId).toBe("pickup-photo");
    expect(sent[0].to).toBe("sam@example.com");
  });
});

describe("notification settings", () => {
  it("with booking emails off, still sends the receipt on its own; skips the picked-up email", async () => {
    const { d, sent } = deps({ emailPrefs: async () => ({ bookingConfirmations: false, pickupPhotos: false }) });
    expect(await sendConfirmationIfNewlyConfirmed(d, { status: "pending_payment" }, booking())).toBe("sent");
    expect(sent[0].subject).toBe("Your Trash Lads receipt (TL-ABCDEF12)");
    expect(sent[0].text).toContain("Total paid: $14.00");
    expect(sent[0].text).not.toContain("Bags out");
    const done = booking({ status: "completed", completedAt: "2026-12-04T01:42:00Z" } as Partial<Booking>);
    expect(await sendPickedUpIfNewlyCompleted(d, { status: "in_progress" }, done)).toBe("turned_off");
    expect(sent).toHaveLength(1);
  });

  it("turning one off leaves the other on", async () => {
    const { d, sent } = deps({ emailPrefs: async () => ({ pickupPhotos: false }) });
    expect(await sendConfirmationIfNewlyConfirmed(d, { status: "pending_payment" }, booking())).toBe("sent");
    expect(sent[0].subject).toMatch(/^You're booked/);
    const done = booking({ status: "completed", completedAt: "2026-12-04T01:42:00Z" } as Partial<Booking>);
    expect(await sendPickedUpIfNewlyCompleted(d, { status: "in_progress" }, done)).toBe("turned_off");
    expect(sent).toHaveLength(1);
  });

  it("still sends the welcome email", async () => {
    const { d } = deps({ emailPrefs: async () => ({ bookingConfirmations: false, pickupPhotos: false }) });
    expect(await sendWelcome(d, "u1")).toBe("sent");
  });
});

describe("receipts and moved pickups", () => {
  it("names the card and wallet plainly", () => {
    expect(cardLine({ brand: "mastercard", last4: "4444" })).toBe("Mastercard ending in 4444");
    expect(cardLine({ brand: "amex", last4: "0005", wallet: "google_pay" })).toBe("American Express ending in 0005 (Google Pay)");
    expect(cardLine(undefined)).toBe("Card");
  });

  it("receipt-only email lists the charges", () => {
    const e = receiptEmail({
      name: "Sam Rivera", bookingId: "abcdef1234", serviceDate: "2026-12-03",
      price: { baseFeeCents: 800, perBagCents: 300, bagCount: 3, taxCents: 0, totalCents: 1700 },
      paidAt: "2026-12-02T23:14:00Z", paidWith: { brand: "visa", last4: "4242" },
    });
    expect(e.text).toContain("Pickup fee: $8.00");
    expect(e.text).toContain("Bags (3 × $3.00): $9.00");
    expect(e.text).toContain("Tax: $0.00");
    expect(e.text).toContain("Total paid: $17.00");
    expect(e.text).toContain("Paid: Dec 2, 2026, 6:14 PM");
  });

  it("emails once per move, with the old and new nights", async () => {
    const { d, sent } = deps();
    const b1 = booking({ serviceDate: "2026-12-07", reschedules: [{ from: "2026-12-03", to: "2026-12-07", at: "x" }] } as Partial<Booking>);
    expect(await sendPickupMovedIfMoved(d, { status: "confirmed", serviceDate: "2026-12-03" }, b1)).toBe("sent");
    expect(await sendPickupMovedIfMoved(d, { status: "confirmed", serviceDate: "2026-12-03" }, b1)).toBe("duplicate");
    expect(sent[0].subject).toBe("Your pickup moved to Monday, December 7");
    expect(sent[0].text).toContain("Was: Thursday, December 3");
    const b2 = booking({ serviceDate: "2026-12-09", reschedules: [...b1.reschedules!, { from: "2026-12-07", to: "2026-12-09", at: "y" }] } as Partial<Booking>);
    expect(await sendPickupMovedIfMoved(d, { status: "confirmed", serviceDate: "2026-12-07" }, b2)).toBe("sent");
    expect(sent).toHaveLength(2);
    expect(await sendPickupMovedIfMoved(d, { status: "pending_payment", serviceDate: "2026-12-03" }, b1)).toBe("not_applicable");
  });

  it("moved email respects the booking-email setting", async () => {
    const { d } = deps({ emailPrefs: async () => ({ bookingConfirmations: false }) });
    const b1 = booking({ serviceDate: "2026-12-07", reschedules: [{ from: "2026-12-03", to: "2026-12-07", at: "x" }] } as Partial<Booking>);
    expect(await sendPickupMovedIfMoved(d, { status: "confirmed", serviceDate: "2026-12-03" }, b1)).toBe("turned_off");
    expect(pickupMovedEmail).toBeTypeOf("function");
  });
});

describe("refund email", () => {
  it("is sent once per confirmed refund, with the amount and card", async () => {
    const { sendRefundIfRefunded } = await import("../src/services/emails");
    const sent: { subject: string; text: string; to: string; idempotencyKey: string }[] = [];
    const claimed = new Set<string>();
    const deps = {
      claim: async (k: string) => (claimed.has(k) ? false : (claimed.add(k), true)),
      record: async () => {},
      send: async (m: { subject: string; text: string; to: string; idempotencyKey: string }) => { sent.push(m); return { id: "em_1" }; },
      authUser: async () => ({ email: "jason@example.com", name: "Jason V" }),
      property: async () => null,
      emailPrefs: async () => ({ bookingConfirmations: false }),
      photo: async () => null,
      log: () => {},
    };
    const booking = {
      id: "bk_refund1", uid: "u1", serviceDate: "2026-12-14", amountRefundedCents: 800,
      price: { totalCents: 800 }, contact: { name: "Jason Valentine", phone: "" },
      paidWith: { brand: "visa", last4: "4242" },
    } as never;
    expect(await sendRefundIfRefunded(deps as never, { amountRefundedCents: 0 }, booking)).toBe("sent");
    expect(sent[0].subject).toBe("Your $8.00 refund is on its way");
    expect(sent[0].text).toContain("Visa ending in 4242");
    expect(sent[0].text).toContain("Monday, December 14");
    expect(sent[0].to).toBe("jason@example.com");
    // Same refund again (trigger retried): no second email.
    expect(await sendRefundIfRefunded(deps as never, { amountRefundedCents: 0 }, booking)).toBe("duplicate");
    // No new money back: nothing to send.
    expect(await sendRefundIfRefunded(deps as never, { amountRefundedCents: 800 }, booking)).toBe("not_applicable");
  });
});

describe("welcome offer", () => {
  const code = { code: "WELCOME30", percentOff: 30, newCustomersOnly: true, active: true };
  const now = () => new Date("2026-12-13T15:00:00Z");

  it("puts the code in the welcome email while it's active", async () => {
    const { d, sent } = deps({ discount: async () => code, now });
    await sendWelcome(d, "u1");
    expect(sent[0].subject).toBe("Welcome to Trash Lads: 30% off your first pickup");
    expect(sent[0].html).toContain("WELCOME30");
    expect(sent[0].html).toContain("/book?code=WELCOME30");
    expect(sent[0].text).toContain("Use code WELCOME30 at checkout");
  });

  it("leaves it out when the code is off, expired, used up, or missing", async () => {
    for (const disc of [
      { ...code, active: false },
      { ...code, expiresOn: "2026-12-12" },
      { ...code, maxRedemptions: 5, redemptions: 5 },
      null,
    ]) {
      const { d, sent } = deps({ discount: async () => disc, now });
      await sendWelcome(d, "u1");
      expect(sent[0].subject).toBe("Welcome to Trash Lads");
      expect(sent[0].html).not.toContain("WELCOME30");
    }
  });
});
