/**
 * Anonymous website visit counts: how many browsers opened trashlads.com each day, and where they
 * came from. Nothing identifies the visitor: no account, no IP, no device id, only counters per day.
 */
import { easternNow } from "../dates";
import { AppError } from "../domain/errors";
import type { Caller, Ctx } from "./context";

export const VISIT_SOURCES = ["direct", "flyer", "google", "facebook", "instagram", "nextdoor", "other"] as const;
export type VisitSource = (typeof VISIT_SOURCES)[number];

/** Search engines, site scanners and automated browsers: not people, so not counted. */
const BOT_RE = /bot|crawl|spider|slurp|preview|monitor|headless|lighthouse|pagespeed|python|curl|wget|httpclient|okhttp|go-http|java\/|axios|node-fetch|scrapy|dataprovider|ahrefs|semrush|exa\.ai|payme|facebookexternalhit|embedly|whatsapp|telegram/i;

export function isBot(userAgent: string | undefined): boolean {
  return !userAgent || userAgent.length < 20 || BOT_RE.test(userAgent);
}

export function deviceOf(userAgent: string): "phone" | "computer" {
  return /Mobi|Android|iPhone|iPad|iPod/i.test(userAgent) ? "phone" : "computer";
}

export interface VisitDay {
  /** YYYY-MM-DD (Eastern) */
  date: string;
  visitors: number;
  /** Browsers that had visited before. */
  returning: number;
  sources: Partial<Record<VisitSource, number>>;
  /** Phones vs computers (from Dec 30, 2026). Flyer scans come from phones. */
  devices?: { phone?: number; computer?: number };
}

/** One browser's first open of the site on a day (the browser itself keeps it to once a day). */
export async function countVisit(ctx: Ctx, raw: unknown, userAgent?: string): Promise<{ ok: true; counted: boolean }> {
  if (isBot(userAgent)) return { ok: true, counted: false };
  const r = (raw ?? {}) as Record<string, unknown>;
  const source: VisitSource = (VISIT_SOURCES as readonly string[]).includes(r.source as string) ? (r.source as VisitSource) : "other";
  await ctx.store.countVisit(easternNow(ctx.now()).date, source, r.returning === true, deviceOf(userAgent!));
  return { ok: true, counted: true };
}

/** The owner's device was counted before they signed in today: take that one visit back off. */
export async function ownerUndoVisit(ctx: Ctx, caller: Caller, raw: unknown): Promise<{ ok: true }> {
  if (!caller.isOwner) throw new AppError("permission-denied", "Only the owner can do this.");
  const r = (raw ?? {}) as Record<string, unknown>;
  const source: VisitSource = (VISIT_SOURCES as readonly string[]).includes(r.source as string) ? (r.source as VisitSource) : "other";
  const date = typeof r.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : easternNow(ctx.now()).date;
  await ctx.store.uncountVisit(date, source, r.returning === true);
  return { ok: true };
}

export async function ownerVisits(ctx: Ctx, caller: Caller, raw: unknown): Promise<{ days: VisitDay[] }> {
  if (!caller.isOwner) throw new AppError("permission-denied", "Only the owner can do this.");
  const n = Math.min(90, Math.max(1, Number((raw as { days?: number })?.days) || 30));
  return { days: await ctx.store.listVisitDays(n) };
}
