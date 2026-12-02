import type { Booking, CustomerSummary } from "./types";

const PAID: Booking["status"][] = ["confirmed", "in_progress", "completed", "missed", "canceled"];

/** Builds the owner's customer directory from profiles, bookings and community names. */
export function buildCustomerList(
  users: { uid: string; name?: string; email?: string; phone?: string; defaultPropertyId?: string; defaultBuildingLabel?: string; defaultUnitLabel?: string }[],
  bookings: Pick<Booking, "uid" | "status" | "serviceDate" | "paidAt">[],
  propertyNames: Record<string, string>,
  excludeUids: string[],
): CustomerSummary[] {
  const stats = new Map<string, { n: number; last?: string }>();
  for (const b of bookings) {
    if (!PAID.includes(b.status) || (b.status === "canceled" && !b.paidAt)) continue;
    const s = stats.get(b.uid) ?? { n: 0 };
    s.n++;
    if (!s.last || b.serviceDate > s.last) s.last = b.serviceDate;
    stats.set(b.uid, s);
  }
  return users
    .filter((u) => !excludeUids.includes(u.uid))
    .map((u) => ({
      uid: u.uid,
      name: (u.name ?? "").trim() || "(no name)",
      email: u.email ?? "",
      phone: u.phone || undefined,
      communityName: u.defaultPropertyId ? propertyNames[u.defaultPropertyId] : undefined,
      buildingLabel: u.defaultBuildingLabel || undefined,
      unitLabel: u.defaultUnitLabel || undefined,
      bookings: stats.get(u.uid)?.n ?? 0,
      lastPickupDate: stats.get(u.uid)?.last,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.email.localeCompare(b.email));
}
