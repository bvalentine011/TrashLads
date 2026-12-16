import { describe, expect, it } from "vitest";
import { alertOwnerNewBooking, type OwnerAlertDeps } from "../src/services/ownerAlerts";
import type { Booking } from "../src/domain/types";

const booking = {
  id: "abcdef1234567890", uid: "u1", propertyId: "cassia-lane", buildingLabel: "4", unitLabel: "212",
  serviceDate: "2026-12-03", bagCount: 2, status: "confirmed", instructions: "Gate 4412",
  contact: { name: "Sam Rivera", phone: "5550100001", email: "s@example.com" },
  price: { totalCents: 1400 },
} as unknown as Booking;

function deps(over: Partial<OwnerAlertDeps> = {}) {
  const sent: { to: string; subject: string; text: string }[] = [];
  const pushes: { tokens: string[]; body: string }[] = [];
  const claimed = new Set<string>();
  const d: OwnerAlertDeps = {
    email: {
      claim: async (k) => (claimed.has(k) ? false : (claimed.add(k), true)),
      record: async () => {},
      send: async (m) => { sent.push(m); return { id: "re_1" }; },
      property: async () => ({ name: "Cassia Lane" }),
      log: () => {},
    },
    ownerPushTokens: async () => ["owner-phone"],
    sendPush: async (tokens, msg) => { pushes.push({ tokens, body: msg.body }); return { sent: tokens.length, deadTokens: [] }; },
    removePushTokens: async () => {},
    ...over,
  };
  return { d, sent, pushes };
}

describe("owner new-booking alerts", () => {
  it("emails and pushes the owner once when a booking is paid", async () => {
    const { d, sent, pushes } = deps();
    expect(await alertOwnerNewBooking(d, { status: "pending_payment" }, booking)).toEqual({ email: "sent", push: 1 });
    expect(sent.map((m) => m.to)).toEqual(["service@binporters.com", "bvalentine011@gmail.com"]);
    expect(sent[0]).toMatchObject({ subject: "New pickup: Cassia Lane, Thursday, December 3" });
    expect(sent[0].text).toContain("Customer: Sam Rivera");
    expect(sent[0].text).toContain("Note: Gate 4412");
    expect(pushes[0]).toEqual({ tokens: ["owner-phone"], body: "Cassia Lane, Bldg 4, Unit 212, 2 bags, Thu, Dec 3, $14.00" });
    expect((await alertOwnerNewBooking(d, { status: "pending_payment" }, booking)).email).toBe("duplicate");
    expect(sent).toHaveLength(2); // still one per inbox after a repeat
  });

  it("ignores reschedules and other changes", async () => {
    const { d, sent } = deps();
    expect((await alertOwnerNewBooking(d, { status: "confirmed" }, booking)).email).toBe("not_applicable");
    expect(sent).toHaveLength(0);
  });

  it("still pushes if email isn't set up, and still emails with no phone turned on", async () => {
    const a = deps({ email: { ...deps().d.email, send: null } });
    expect(await alertOwnerNewBooking(a.d, undefined, booking)).toEqual({ email: "not_configured", push: 1 });
    const b = deps({ ownerPushTokens: async () => [] });
    expect(await alertOwnerNewBooking(b.d, undefined, booking)).toEqual({ email: "sent", push: 0 });
  });
});
