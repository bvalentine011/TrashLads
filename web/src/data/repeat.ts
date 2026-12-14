/**
 * Repeat pickups: wording and helpers shared by the screens.
 * The consent text and version must match REPEAT in functions/src/config.ts exactly.
 */
import { addDays, easternNow, money, totalFor } from "./rules";

export const REPEAT = {
  consentVersion: "2026-12-14",
  consentText:
    "I authorize Trash Lads to book my repeat pickups and charge this card around noon the day before " +
    "each pickup night ({price} per pickup at today's prices). I'll get an email for each charge. " +
    "I can skip a night before noon the day before, cancel a booked pickup free before 5 PM on the pickup day, " +
    "or stop repeat pickups at any time from My Pickups. If prices change, I'll be told before the new price applies.",
  runMinutes: 12 * 60,
} as const;

export function repeatConsentText(priceCents: number): string {
  return REPEAT.consentText.replace("{price}", `$${(priceCents / 100).toFixed(2)}`);
}

export const WEEKNIGHTS: { day: number; short: string; long: string }[] = [
  { day: 1, short: "Mon", long: "Monday" },
  { day: 2, short: "Tue", long: "Tuesday" },
  { day: 3, short: "Wed", long: "Wednesday" },
  { day: 4, short: "Thu", long: "Thursday" },
  { day: 5, short: "Fri", long: "Friday" },
];

/** "Tuesdays and Thursdays", "Mondays, Wednesdays and Fridays" */
export function nightsText(days: number[]): string {
  const names = WEEKNIGHTS.filter((w) => days.includes(w.day)).map((w) => `${w.long}s`);
  if (names.length <= 1) return names[0] ?? "No nights";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** About what a month costs: per-pickup price × nights a week × 52 ÷ 12. */
export function monthlyEstimate(days: number[], bags: number, boxes?: boolean): string {
  return money(Math.round((totalFor(bags, boxes) * days.length * 52) / 12));
}

/** The first night a skip can still change: tomorrow only until noon today. */
export function firstChangeableDate(): string {
  const t = easternNow();
  return addDays(t.date, t.minutes < REPEAT.runMinutes ? 1 : 2);
}
