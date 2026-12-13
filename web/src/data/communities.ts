/** Shared rules for community names, ids and bags-out times. */
export const BAGS_OUT_EARLIEST = 16 * 60; // 4:00 PM
export const BAGS_OUT_LATEST = 18 * 60; // 6:00 PM

export function slugFor(name: string): string {
  const s = name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
  return s.length >= 2 ? s : `community-${Date.now().toString(36)}`;
}

export const ADDRESS_MAX = 150;

export function checkCommunity(name: string, minutes: number, address = ""): string | null {
  const n = name.trim();
  if (n.length < 2) return "Enter the community's name.";
  if (n.length > 60) return "Keep the name under 60 characters.";
  if (address.trim().length > ADDRESS_MAX) return `Keep the address under ${ADDRESS_MAX} characters.`;
  if (!Number.isInteger(minutes) || minutes < BAGS_OUT_EARLIEST || minutes > BAGS_OUT_LATEST) return "Choose a bags-out time between 4 and 6 PM.";
  return null;
}

/** Statuses that mean a pickup is still coming up. */
export const UPCOMING_STATUSES = ["pending_payment", "confirmed", "in_progress"];

export function deleteBlockedMessage(name: string, upcoming: number): string {
  return `${name} has ${upcoming} upcoming ${upcoming === 1 ? "pickup" : "pickups"}. Cancel or move ${upcoming === 1 ? "it" : "them"} first, or pause the community instead.`;
}

/** Google Maps directions link for a community's address. */
export function directionsUrl(address: string): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address.trim())}`;
}
