/**
 * Monthly report for a community's property manager: what Trash Lads did there.
 * Counts only, no resident names, units or money. The owner reviews it, then presses Send.
 */
import { AppError } from "../domain/errors";
import type { Booking } from "../domain/types";
import { SITE } from "../config";
import type { Caller, Ctx } from "./context";
import { sendPropertyReport, type EmailDeps } from "./emails";

export interface PropertyReport {
  propertyId: string;
  propertyName: string;
  /** YYYY-MM */
  month: string;
  monthLabel: string;
  pickupsCompleted: number;
  bagsCollected: number;
  boxPickups: number;
  moveOutCleanouts: number;
  nightsServiced: number;
  /** Different apartments served (counted, never listed). */
  homesServed: number;
  /** Apartments that used Trash Lads 2 or more times. */
  returningHomes: number;
  photosTaken: number;
  /** Pickups we didn't complete, with the owner's note. */
  missed: { date: string; note?: string }[];
  /** completed ÷ (completed + missed), 0–100; null when nothing was due. */
  completionRate: number | null;
  generatedAt: string;
}

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function monthRange(month: string): { from: string; to: string; label: string } {
  const m = MONTH_RE.exec(month);
  if (!m) throw new AppError("invalid-argument", "Choose a month.");
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const label = new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}`, label };
}

export function buildPropertyReport(propertyId: string, propertyName: string, month: string, bookings: Booking[], nowIso: string): PropertyReport {
  const { label } = monthRange(month);
  const mine = bookings.filter((b) => b.propertyId === propertyId);
  const done = mine.filter((b) => b.status === "completed");
  const missed = mine.filter((b) => b.status === "missed").sort((a, b) => a.serviceDate.localeCompare(b.serviceDate));
  const perHome = new Map<string, number>();
  for (const b of done) {
    const k = `${(b.buildingLabel ?? "").trim().toUpperCase()}|${b.unitLabel.trim().toUpperCase()}`;
    perHome.set(k, (perHome.get(k) ?? 0) + 1);
  }
  const due = done.length + missed.length;
  return {
    propertyId,
    propertyName,
    month,
    monthLabel: label,
    pickupsCompleted: done.length,
    bagsCollected: done.reduce((n, b) => n + b.bagCount, 0),
    boxPickups: done.filter((b) => b.boxes).length,
    moveOutCleanouts: done.filter((b) => b.moveOut).length,
    nightsServiced: new Set(done.map((b) => b.serviceDate)).size,
    homesServed: perHome.size,
    returningHomes: [...perHome.values()].filter((n) => n >= 2).length,
    photosTaken: done.filter((b) => b.photo).length,
    missed: missed.map((b) => ({ date: b.serviceDate, ...(b.ownerNote ? { note: b.ownerNote } : {}) })),
    completionRate: due ? Math.round((done.length / due) * 1000) / 10 : null,
    generatedAt: nowIso,
  };
}

export async function ownerPropertyReport(ctx: Ctx, caller: Caller, raw: unknown): Promise<{ report: PropertyReport; contact: { name?: string; email?: string } | null; lastSentAt?: string }> {
  if (!caller.isOwner) throw new AppError("permission-denied", "Only the owner can do this.");
  const r = (raw ?? {}) as Record<string, unknown>;
  if (typeof r.propertyId !== "string") throw new AppError("invalid-argument", "Choose a community.");
  const month = String(r.month ?? "");
  const { from, to } = monthRange(month);
  const property = await ctx.store.getProperty(r.propertyId);
  if (!property) throw new AppError("not-found", "Community not found.");
  const bookings = await ctx.store.listBookingsBetween(from, to);
  const report = buildPropertyReport(property.id, property.name, month, bookings, ctx.now().toISOString());
  const contact = await ctx.store.getPropertyContact(property.id);
  return { report, contact: contact ? { name: contact.managerName, email: contact.managerEmail } : null, lastSentAt: contact?.reportsSent?.[month] };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Owner pressed Send: email this month's report to the community's property manager. */
export async function ownerSendPropertyReport(ctx: Ctx, caller: Caller, raw: unknown, deps: EmailDeps): Promise<{ sentTo: string; sentAt: string }> {
  const { report, contact } = await ownerPropertyReport(ctx, caller, raw);
  const to = contact?.email?.trim();
  if (!to || !EMAIL_RE.test(to)) {
    throw new AppError("failed-precondition", "Add the property manager's email to this community first (Communities → Edit).", "no-manager-email");
  }
  const sentAt = ctx.now().toISOString();
  const outcome = await sendPropertyReport(
    deps, to,
    { ...report, managerName: contact?.name, phone: SITE.phone },
    report.propertyId, report.month, String(ctx.now().getTime()),
  );
  if (outcome !== "sent") {
    throw new AppError("failed-precondition", outcome === "not_configured" ? "Email isn't set up yet, so the report wasn't sent." : "The report couldn't be sent. Try again.", `email-${outcome}`);
  }
  await ctx.store.markPropertyReportSent(report.propertyId, report.month, sentAt);
  await ctx.store.audit({ at: sentAt, actor: caller.uid, action: "property-report-sent", detail: { propertyId: report.propertyId, month: report.month, to } });
  return { sentTo: to, sentAt };
}
