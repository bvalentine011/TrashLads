import { SCHEDULE, SITE } from "../config";
import { clock } from "../emails/templates";
import { AppError } from "../domain/errors";
import { easternNow, serviceDateProblem } from "../dates";
import type { Caller } from "./context";

/** Don't let the same community be alerted more than once in this many minutes. */
export const NEARBY_COOLDOWN_MINUTES = 30;

export interface NearbyRecipient {
  uid: string;
  phone?: string;
  /** Turned on "Text me when my Trash Lad is nearby" (off by default; needed before we text). */
  nearbyTexts: boolean;
}

export interface NearbyMessage {
  title: string;
  body: string;
  link: string;
  sms: string;
}

export interface NearbyDeps {
  now(): Date;
  property(id: string): Promise<{ name: string; enabled: boolean } | null>;
  /** Everyone signed up at the community: saved it as their spot, or has booked there. */
  recipients(propertyId: string): Promise<NearbyRecipient[]>;
  pushTokens(uids: string[]): Promise<string[]>;
  /** Returns the tokens that no longer work, so they can be removed. */
  sendPush(tokens: string[], msg: NearbyMessage): Promise<{ sent: number; failed: number; deadTokens: string[] }>;
  removePushTokens(tokens: string[]): Promise<void>;
  /** Null until Twilio is set up. */
  sendText: ((to: string, body: string) => Promise<void>) | null;
  lastAnnouncedAt(propertyId: string): Promise<string | null>;
  recordAnnouncement(rec: Record<string, unknown>): Promise<void>;
}

export function nearbyMessage(community: string, now: Date): NearbyMessage {
  // "Book by 10 PM" only while tonight can still be booked.
  const canBookTonight = serviceDateProblem(easternNow(now).date, now) === null;
  const link = `${SITE.url}/book`;
  const title = `Trash Lads is at ${community}`;
  const body = canBookTonight
    ? `Your Trash Lad is here tonight. Need a pickup? Book by ${clock(SCHEDULE.sameDayCutoffMinutes)}.`
    : `Your Trash Lad is here tonight. Book your next pickup anytime.`;
  const sms = canBookTonight
    ? `Trash Lads: Your Trash Lad is at ${community} tonight. Need a pickup? Book by ${clock(SCHEDULE.sameDayCutoffMinutes)} at ${link.replace("https://", "")}. Reply STOP to opt out.`
    : `Trash Lads: Your Trash Lad is at ${community} tonight. Book your next pickup at ${link.replace("https://", "")}. Reply STOP to opt out.`;
  return { title, body, link, sms };
}

/** US numbers as +1XXXXXXXXXX; null if it isn't a 10-digit US number. */
export function e164(phone: string | undefined): string | null {
  const d = (phone ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return d.length === 10 ? `+1${d}` : null;
}

/**
 * Owner presses "I'm in the area": push to every device that allowed notifications, and a text to
 * everyone who turned on nearby texts, for everyone signed up at that community.
 */
export async function announceNearby(deps: NearbyDeps, caller: Caller, input: { propertyId?: unknown }) {
  if (!caller.isOwner) throw new AppError("permission-denied", "Only the owner can do this.");
  if (typeof input.propertyId !== "string" || !input.propertyId) throw new AppError("invalid-argument", "Pick a community.");
  const property = await deps.property(input.propertyId);
  if (!property || !property.enabled) throw new AppError("not-found", "That community isn't taking bookings.");

  const now = deps.now();
  const last = await deps.lastAnnouncedAt(input.propertyId);
  if (last) {
    const mins = Math.floor((now.getTime() - Date.parse(last)) / 60_000);
    if (mins < NEARBY_COOLDOWN_MINUTES) {
      throw new AppError("resource-exhausted", `You let ${property.name} know ${mins === 0 ? "just now" : `${mins} min ago`}. You can send again in ${NEARBY_COOLDOWN_MINUTES - mins} min.`, "cooldown");
    }
  }

  const msg = nearbyMessage(property.name, now);
  const people = await deps.recipients(input.propertyId);
  const uids = [...new Set(people.map((p) => p.uid))];

  const tokens = uids.length ? await deps.pushTokens(uids) : [];
  const push = tokens.length ? await deps.sendPush(tokens, msg) : { sent: 0, failed: 0, deadTokens: [] };
  if (push.deadTokens.length) await deps.removePushTokens(push.deadTokens);

  const textable = [...new Map(people.filter((p) => p.nearbyTexts).map((p) => [e164(p.phone), p] as const)).entries()]
    .filter(([num]) => num !== null);
  let textsSent = 0;
  let textsFailed = 0;
  if (deps.sendText) {
    for (const [num] of textable) {
      try {
        await deps.sendText(num as string, msg.sms);
        textsSent++;
      } catch {
        textsFailed++;
      }
    }
  }

  const result = {
    community: property.name,
    people: uids.length,
    devices: tokens.length,
    pushSent: push.sent,
    pushFailed: push.failed,
    textsWanted: textable.length,
    textsSent,
    textsFailed,
    textsReady: deps.sendText !== null,
  };
  await deps.recordAnnouncement({ propertyId: input.propertyId, at: now.toISOString(), by: caller.uid, ...result });
  return result;
}
