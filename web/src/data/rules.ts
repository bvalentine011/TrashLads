/**
 * Display copies of the server's business rules (functions/src/config.ts).
 * The server re-checks every one of these, so a mismatch can only cause a
 * clear error at checkout, never a wrong charge. Keep them in step anyway.
 */
export const PRICING = {
  baseFeeCents: 500,
  perBagCents: 300,
  bagCounts: [1, 2, 3] as const,
  /** Up to 10 flattened cardboard boxes: +$3, like a bag. Boxes alone are $8 ($5 pickup fee + $3). */
  boxAddOnCents: 300,
  maxBoxes: 10,
  /** Move-out cleanout: tied bags only, same rates. Must match functions/src/config.ts. */
  moveOutMinBags: 4,
  moveOutMaxBags: 10,
};
export const CAPACITY = { maxStopsPerNight: 300, maxBagsPerNight: 900 };
export const SCHEDULE = {
  windowStartMinutes: 18 * 60,
  windowEndMinutes: 23 * 60,
  defaultPlacementStartMinutes: 17 * 60,
  sameDayCutoffMinutes: 22 * 60,
  cancelCutoffMinutes: 17 * 60,
  bookingHorizonDays: 21,
  /** Holidays (keep in sync with functions/src/config.ts). Nights the owner closes come from Firestore. */
  closedDates: ["2026-11-26", "2026-11-27", "2026-12-24", "2026-12-25", "2026-12-31", "2027-01-01", "2027-01-18", "2027-05-31", "2027-06-18", "2027-07-05", "2027-09-06", "2027-11-25", "2027-11-26", "2027-12-24", "2027-12-31"] as readonly string[],
  closedReasons: { "2026-11-26": "Thanksgiving", "2026-11-27": "Day after Thanksgiving", "2026-12-24": "Christmas Eve", "2026-12-25": "Christmas", "2026-12-31": "New Year's Eve", "2027-01-01": "New Year's Day", "2027-01-18": "MLK Day", "2027-05-31": "Memorial Day", "2027-06-18": "Juneteenth", "2027-07-05": "Independence Day", "2027-09-06": "Labor Day", "2027-11-25": "Thanksgiving", "2027-11-26": "Day after Thanksgiving", "2027-12-24": "Christmas Eve", "2027-12-31": "New Year's" } as Record<string, string>,
};
/** The Trash Lads Terms and Conditions. Keep in step with TERMS in functions/src/config.ts. */
export const TERMS = {
  registrationTermsVersion: "1.5",
  documentVersion: "1.5",
  /** Must match TERMS.serviceTermsVersion in functions/src/config.ts. */
  serviceTermsVersion: "1.5",
  effectiveDate: "December 10, 2026",
  /** Exact checkbox wording; the server stores the same text with each acceptance. */
  registrationStatement: "I have read and agree to the Trash Lads Terms and Conditions.",
  checkoutStatement: "I agree to the applicable Trash Lads service terms, cancellation policy, and refund policy.",
};

export const boxCentsFor = (_bags: number, boxes?: boolean) => (boxes ? PRICING.boxAddOnCents : 0);
export const totalFor = (bags: number, boxes?: boolean) => PRICING.baseFeeCents + PRICING.perBagCents * bags + boxCentsFor(bags, boxes);

/** "2 bags", "1 bag + boxes", "Boxes only" */
export function loadLabel(bags: number, boxes?: boolean, long = false, moveOut = false): string {
  const b = bags ? `${moveOut ? "Move-out, " : ""}${bags} bag${bags === 1 ? "" : "s"}` : "";
  if (!boxes) return b;
  const box = long ? "up to 10 flattened boxes" : "boxes";
  return b ? `${b} + ${box}` : long ? "Up to 10 flattened boxes" : "Boxes only";
}

export const money = (cents: number) =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: cents % 100 ? 2 : 0 });

/** "6 PM", "5:30 PM" */
export function clock(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const h12 = ((h + 11) % 12) + 1;
  return `${h12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
}

/** Today's date and time in New York, whatever the device's time zone. */
export function easternNow(now = new Date()): { date: string; minutes: number } {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return { date: `${g("year")}-${g("month")}-${g("day")}`, minutes: Number(g("hour")) * 60 + Number(g("minute")) };
}

export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const weekday = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();

export function formatDate(iso: string, style: "long" | "short" | "day" = "long"): string {
  const d = new Date(`${iso}T12:00:00Z`);
  const opts: Intl.DateTimeFormatOptions =
    style === "long" ? { weekday: "long", month: "long", day: "numeric" } : style === "short" ? { month: "short", day: "numeric" } : { weekday: "short", month: "short", day: "numeric" };
  return d.toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
}

export type DateState = { date: string; available: boolean; reason?: string; isToday: boolean };

/** Weeknights from today through the booking horizon, with why any are closed. */
export function bookableDates(now = new Date(), full: Set<string> = new Set(), ownerClosed: Record<string, string> = {}): DateState[] {
  const today = easternNow(now);
  const out: DateState[] = [];
  for (let i = 0; i <= SCHEDULE.bookingHorizonDays; i++) {
    const date = addDays(today.date, i);
    const wd = weekday(date);
    if (wd === 0 || wd === 6) continue;
    const isToday = i === 0;
    if (isToday && today.minutes >= SCHEDULE.sameDayCutoffMinutes) continue;
    if (SCHEDULE.closedDates.includes(date)) out.push({ date, available: false, reason: SCHEDULE.closedReasons[date] ?? "Closed", isToday });
    else if (ownerClosed[date]) out.push({ date, available: false, reason: ownerClosed[date] || "Closed", isToday });
    else if (full.has(date)) out.push({ date, available: false, reason: "Full", isToday });
    else out.push({ date, available: true, isToday });
  }
  return out;
}

export function canCancel(serviceDate: string, now = new Date()): boolean {
  const t = easternNow(now);
  return t.date < serviceDate || (t.date === serviceDate && t.minutes < SCHEDULE.cancelCutoffMinutes);
}

export const STATUS_LABEL: Record<string, string> = {
  pending_payment: "Awaiting payment",
  confirmed: "Confirmed",
  in_progress: "On route",
  completed: "Completed",
  missed: "Missed",
  canceled: "Canceled",
  payment_failed: "Payment failed",
  expired: "Not paid",
};

/** Why a night is closed (holiday or owner-closed), or undefined if it's open. */
export function closedReason(date: string, ownerClosed: Record<string, string> = {}): string | undefined {
  if (SCHEDULE.closedDates.includes(date)) return SCHEDULE.closedReasons[date] ?? "Closed";
  return ownerClosed[date] || undefined;
}
