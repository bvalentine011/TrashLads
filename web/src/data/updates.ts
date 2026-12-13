import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useData, useLive } from "./DataContext";
import type { Booking, RefundRequest } from "./types";

/**
 * "What changed since you last looked" for a resident's pickups.
 * Each booking gets a short fingerprint of the things a customer cares about
 * (status, date, refunds, photo, owner note). Fingerprints the customer has
 * already seen are kept on this device; any booking whose fingerprint differs,
 * or that is new, counts as an update until they open My Pickups.
 */

type Seen = Record<string, string>;

const listeners = new Set<() => void>();
let version = 0;
const bump = () => {
  version++;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

const keyFor = (uid: string) => `tl.pickupsSeen.${uid}`;

function readSeen(uid: string): Seen | null {
  try {
    const raw = localStorage.getItem(keyFor(uid));
    return raw ? (JSON.parse(raw) as Seen) : null;
  } catch {
    return null;
  }
}

function writeSeen(uid: string, seen: Seen) {
  try {
    localStorage.setItem(keyFor(uid), JSON.stringify(seen));
  } catch {
    /* storage unavailable: updates simply won't persist on this device */
  }
  bump();
}

function fingerprint(b: Booking, refunds: RefundRequest[]): string {
  const req = refunds
    .filter((r) => r.bookingId === b.id)
    .map((r) => `${r.id}:${r.status}`)
    .sort()
    .join(",");
  return [b.status, b.serviceDate, b.refundState, b.amountRefundedCents, b.photo ? 1 : 0, b.ownerNote ?? "", req].join("|");
}

/** Plain-words label for what changed, shown on the card. */
function labelFor(b: Booking, before: string | undefined, refunds: RefundRequest[]): string {
  if (!before) return "New";
  const [status, date, refundState, , photo, note, req] = before.split("|");
  if (b.status !== status) {
    if (b.status === "completed") return "Picked up";
    if (b.status === "canceled") return "Canceled";
    if (b.status === "missed") return "Missed";
    if (b.status === "confirmed") return "Confirmed";
    if (b.status === "payment_failed") return "Payment failed";
  }
  if (b.refundState !== refundState) return "Refunded";
  if (b.serviceDate !== date) return "Moved";
  const nowReq = fingerprint(b, refunds).split("|")[6];
  if (nowReq !== req) return "Refund update";
  if ((b.photo ? "1" : "0") !== photo) return "Photo added";
  if ((b.ownerNote ?? "") !== note) return "Note added";
  return "Updated";
}

const counts = (b: Booking) => b.status !== "expired" && b.status !== "pending_payment";

export interface PickupUpdates {
  /** Booking id → what changed, for bookings the customer hasn't seen yet. */
  changed: Map<string, string>;
  /** Mark everything currently shown as seen. */
  markSeen: () => void;
  ready: boolean;
}

export function usePickupUpdates(): PickupUpdates {
  const { data, user } = useData();
  const enabled = !!user && !user.isOwner;
  const bookings = useLive<Booking[]>(enabled ? (cb) => data.watchMyBookings(cb) : null, [data, enabled, user?.uid]);
  const refunds = useLive<RefundRequest[]>(enabled ? (cb) => data.watchMyRefundRequests(cb) : null, [data, enabled, user?.uid]);
  const v = useSyncExternalStore(subscribe, () => version);
  const uid = user?.uid;
  const ready = enabled && bookings !== undefined && refunds !== undefined;

  // First visit on this device: treat everything that already exists as seen.
  useEffect(() => {
    if (!ready || !uid || readSeen(uid)) return;
    const seen: Seen = {};
    for (const b of bookings!) seen[b.id] = fingerprint(b, refunds!);
    writeSeen(uid, seen);
  }, [ready, uid, bookings, refunds]);

  const changed = useMemo(() => {
    const out = new Map<string, string>();
    if (!ready || !uid) return out;
    const seen = readSeen(uid);
    if (!seen) return out;
    for (const b of bookings!) {
      if (!counts(b)) continue;
      const before = seen[b.id];
      if (before !== fingerprint(b, refunds!)) out.set(b.id, labelFor(b, before, refunds!));
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, uid, bookings, refunds, v]);

  const markSeen = () => {
    if (!ready || !uid) return;
    const seen: Seen = { ...(readSeen(uid) ?? {}) };
    for (const b of bookings!) if (counts(b)) seen[b.id] = fingerprint(b, refunds!);
    writeSeen(uid, seen);
  };

  return { changed, markSeen, ready };
}
