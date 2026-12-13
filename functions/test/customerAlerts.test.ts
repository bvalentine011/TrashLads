import { describe, expect, it } from "vitest";
import { alertCustomerPickupChange, customerPushFor } from "../src/services/customerAlerts";

const base = { status: "confirmed" as const, serviceDate: "2026-12-14", amountRefundedCents: 0, refundState: "none" as const };

describe("customer pickup notifications", () => {
  it("tells the customer when the pickup is done", () => {
    const m = customerPushFor(base, { ...base, status: "completed" });
    expect(m?.title).toBe("Your trash was picked up");
    expect(m?.body).toContain("Monday, December 14");
    expect(m?.link).toMatch(/\/pickups$/);
  });

  it("tells the customer about a missed pickup", () => {
    expect(customerPushFor(base, { ...base, status: "missed" })?.title).toBe("We missed your pickup");
  });

  it("tells the customer how much was refunded, once per refund", () => {
    const m = customerPushFor(base, { ...base, status: "canceled", amountRefundedCents: 800, refundState: "full" });
    expect(m?.title).toBe("Refund on its way");
    expect(m?.body).toContain("$8.00");
    const after = { ...base, amountRefundedCents: 800, refundState: "full" as const };
    expect(customerPushFor(after, { ...after })).toBeNull();
  });

  it("stays quiet for changes the customer made or that don't matter", () => {
    expect(customerPushFor(undefined, { ...base, status: "completed" })).toBeNull();
    expect(customerPushFor({ ...base, status: "pending_payment" }, base)).toBeNull();
    expect(customerPushFor(base, { ...base, serviceDate: "2026-12-15" })).toBeNull();
  });

  it("sends to every device the customer turned on and drops dead ones", async () => {
    const sent: string[][] = [];
    const removed: string[][] = [];
    const res = await alertCustomerPickupChange(
      {
        pushTokens: async () => ["tok_a", "tok_b"],
        sendPush: async (tokens) => { sent.push(tokens); return { sent: 1, deadTokens: ["tok_b"] }; },
        removePushTokens: async (t) => { removed.push(t); },
      },
      base,
      { ...base, status: "completed", uid: "u1" },
    );
    expect(sent).toEqual([["tok_a", "tok_b"]]);
    expect(removed).toEqual([["tok_b"]]);
    expect(res.push).toBe(1);
  });

  it("doesn't notify a deleted account", async () => {
    const res = await alertCustomerPickupChange(
      { pushTokens: async () => ["tok"], sendPush: async () => ({ sent: 1, deadTokens: [] }), removePushTokens: async () => {} },
      base,
      { ...base, status: "completed", uid: "u1", customerDeletedAt: "2026-12-14T00:00:00Z" },
    );
    expect(res.push).toBe(0);
  });
});
