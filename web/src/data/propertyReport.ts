/** Monthly property-manager report (same numbers as functions/src/services/propertyReport.ts). */
import type { Booking } from "./types";

export interface PropertyReport {
  propertyId: string;
  propertyName: string;
  month: string;
  monthLabel: string;
  pickupsCompleted: number;
  bagsCollected: number;
  boxPickups: number;
  moveOutCleanouts: number;
  nightsServiced: number;
  homesServed: number;
  returningHomes: number;
  photosTaken: number;
  missed: { date: string; note?: string }[];
  completionRate: number | null;
  generatedAt: string;
}

export interface PropertyReportResult {
  report: PropertyReport;
  contact: { name?: string; email?: string } | null;
  lastSentAt?: string;
}

export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

/** The last 12 months, newest first, as YYYY-MM. */
export function recentMonths(today: string, count = 12): string[] {
  const [y, m] = today.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

/** Demo mode only: the server builds the real one. */
export function buildPropertyReport(propertyId: string, propertyName: string, month: string, bookings: Booking[]): PropertyReport {
  const mine = bookings.filter((b) => b.propertyId === propertyId && b.serviceDate.startsWith(month));
  const done = mine.filter((b) => b.status === "completed");
  const missed = mine.filter((b) => b.status === "missed").sort((a, b) => a.serviceDate.localeCompare(b.serviceDate));
  const perHome = new Map<string, number>();
  for (const b of done) {
    const k = `${(b.buildingLabel ?? "").toUpperCase()}|${b.unitLabel.toUpperCase()}`;
    perHome.set(k, (perHome.get(k) ?? 0) + 1);
  }
  const due = done.length + missed.length;
  return {
    propertyId, propertyName, month, monthLabel: monthLabel(month),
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
    generatedAt: new Date().toISOString(),
  };
}
