import { describe, expect, it } from "vitest";
import { announceNearby, e164, nearbyMessage, type NearbyDeps } from "../src/services/nearby";

const owner = { uid: "owner", isOwner: true, email: "o@x.com" };
const MON_6PM = new Date("2026-11-23T23:00:00Z"); // Monday 6 PM Eastern

function deps(over: Partial<NearbyDeps> = {}) {
  const pushed: string[][] = [];
  const texts: [string, string][] = [];
  const removed: string[][] = [];
  const records: Record<string, unknown>[] = [];
  const d: NearbyDeps = {
    now: () => MON_6PM,
    property: async (id) => (id === "cassia-lane" ? { name: "Cassia Lane", enabled: true } : id === "paused" ? { name: "Old Place", enabled: false } : null),
    recipients: async () => [
      { uid: "a", phone: "(555) 010-0001", nearbyTexts: true },
      { uid: "b", phone: "5550100002", nearbyTexts: false },
      { uid: "c", phone: "123", nearbyTexts: true },
      { uid: "a", phone: "5550100001", nearbyTexts: true },
    ],
    pushTokens: async (uids) => uids.flatMap((u) => (u === "c" ? [] : [`tok-${u}`, `tok-${u}-2`])),
    sendPush: async (tokens) => { pushed.push(tokens); return { sent: tokens.length - 1, failed: 1, deadTokens: [tokens[0]] }; },
    removePushTokens: async (t) => { removed.push(t); },
    sendText: async (to, body) => { texts.push([to, body]); },
    lastAnnouncedAt: async () => (records.length ? (records[records.length - 1].at as string) : null),
    recordAnnouncement: async (r) => { records.push(r); },
    ...over,
  };
  return { d, pushed, texts, removed, records };
}

describe("I'm in the area", () => {
  it("pushes to every device and texts only people who opted in, once each", async () => {
    const { d, pushed, texts, removed } = deps();
    const r = await announceNearby(d, owner, { propertyId: "cassia-lane" });
    expect(pushed[0]).toEqual(["tok-a", "tok-a-2", "tok-b", "tok-b-2"]);
    expect(removed[0]).toEqual(["tok-a"]);
    expect(texts).toEqual([["+15550100001", expect.stringContaining("Cassia Lane")]]);
    expect(texts[0][1]).toContain("Reply STOP to opt out.");
    expect(r).toMatchObject({ people: 3, devices: 4, pushSent: 3, pushFailed: 1, textsWanted: 1, textsSent: 1, textsReady: true });
  });

  it("waits 30 minutes before the same community can be alerted again", async () => {
    let now = MON_6PM;
    const { d } = deps({ now: () => now });
    await announceNearby(d, owner, { propertyId: "cassia-lane" });
    now = new Date(MON_6PM.getTime() + 12 * 60_000);
    await expect(announceNearby(d, owner, { propertyId: "cassia-lane" })).rejects.toMatchObject({ reason: "cooldown" });
    now = new Date(MON_6PM.getTime() + 31 * 60_000);
    await expect(announceNearby(d, owner, { propertyId: "cassia-lane" })).resolves.toBeTruthy();
  });

  it("only the owner can send, and only for active communities", async () => {
    const { d } = deps();
    await expect(announceNearby(d, { uid: "x", isOwner: false }, { propertyId: "cassia-lane" })).rejects.toThrow(/owner/);
    await expect(announceNearby(d, owner, { propertyId: "paused" })).rejects.toThrow(/isn't taking bookings/);
  });

  it("still pushes when texting isn't set up yet", async () => {
    const { d, pushed } = deps({ sendText: null });
    const r = await announceNearby(d, owner, { propertyId: "cassia-lane" });
    expect(pushed).toHaveLength(1);
    expect(r).toMatchObject({ textsSent: 0, textsWanted: 1, textsReady: false });
  });

  it("only says 'book by 10 PM' while tonight can still be booked", () => {
    expect(nearbyMessage("Cassia Lane", MON_6PM).body).toContain("Book by 10 PM");
    expect(nearbyMessage("Cassia Lane", new Date("2026-11-24T01:30:00Z")).body).toContain("Book by 10 PM"); // 8:30 PM
    expect(nearbyMessage("Cassia Lane", new Date("2026-11-24T03:30:00Z")).body).toContain("next pickup"); // 10:30 PM
    expect(nearbyMessage("Cassia Lane", new Date("2026-11-28T23:00:00Z")).body).toContain("next pickup"); // Saturday
  });

  it("formats US numbers for texting", () => {
    expect(e164("(555) 010-0001")).toBe("+15550100001");
    expect(e164("1-555-010-0001")).toBe("+15550100001");
    expect(e164("12345")).toBeNull();
  });
});
