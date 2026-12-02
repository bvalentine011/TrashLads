import { describe, expect, it } from "vitest";
import { clock, confirmationEmail, escapeHtml, longDate, pickedUpEmail, welcomeEmail } from "../src/emails/templates";
import { sendConfirmationIfNewlyConfirmed, sendPickedUpIfNewlyCompleted, sendWelcome, type EmailDeps, type OutgoingEmail } from "../src/services/emails";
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
    price: { totalCents: 1400 },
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
    expect(e.text).toContain("$8.00 plus $3.00 per bag, up to 3 bags");
    expect(e.text).toContain("https://trashlads.com/book");
  });

  it("confirmation shows the night, place, bags-out time and total", () => {
    const e = confirmationEmail({
      name: "Sam Rivera", bookingId: "abcdef1234", serviceDate: "2026-12-03", propertyName: "Sample Commons",
      buildingLabel: "4", unitLabel: "212", bagCount: 2, totalCents: 1400, placementStartMinutes: 1050,
    });
    expect(e.subject).toBe("You're booked for Thursday, December 3");
    expect(e.text).toContain("Where: Sample Commons, Building 4, Unit 212");
    expect(e.text).toContain("Bags out by: 5:30 PM");
    expect(e.text).toContain("Paid: $14.00");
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
    expect(sent[0].text).toContain("Bags out by: 5:30 PM");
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
  it("skips confirmation and picked-up emails the customer turned off", async () => {
    const { d, sent } = deps({ emailPrefs: async () => ({ bookingConfirmations: false, pickupPhotos: false }) });
    expect(await sendConfirmationIfNewlyConfirmed(d, { status: "pending_payment" }, booking())).toBe("turned_off");
    const done = booking({ status: "completed", completedAt: "2026-12-04T01:42:00Z" } as Partial<Booking>);
    expect(await sendPickedUpIfNewlyCompleted(d, { status: "in_progress" }, done)).toBe("turned_off");
    expect(sent).toHaveLength(0);
  });

  it("turning one off leaves the other on", async () => {
    const { d, sent } = deps({ emailPrefs: async () => ({ bookingConfirmations: false }) });
    expect(await sendConfirmationIfNewlyConfirmed(d, { status: "pending_payment" }, booking())).toBe("turned_off");
    const done = booking({ status: "completed", completedAt: "2026-12-04T01:42:00Z" } as Partial<Booking>);
    expect(await sendPickedUpIfNewlyCompleted(d, { status: "in_progress" }, done)).toBe("sent");
    expect(sent).toHaveLength(1);
  });

  it("still sends the welcome email", async () => {
    const { d } = deps({ emailPrefs: async () => ({ bookingConfirmations: false, pickupPhotos: false }) });
    expect(await sendWelcome(d, "u1")).toBe("sent");
  });
});
