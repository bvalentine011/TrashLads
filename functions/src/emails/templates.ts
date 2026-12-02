/**
 * Email content for Trash Lads. Pure functions: no network, no Firestore, so they're easy to test.
 * Every value from a user (names, unit labels, notes) is HTML-escaped before it goes in.
 */
import { EMAIL, PHOTOS, PRICING, SCHEDULE, SITE } from "../config";

export interface EmailContent {
  subject: string;
  html: string;
  text: string;
  /** Inline images, referenced in the HTML as cid:<contentId>. */
  attachments?: { filename: string; contentBase64: string; contentId: string }[];
}

const C = {
  forest: "#102A26",
  paper: "#F6F8F4",
  moss: "#3E6B4F",
  hiVis: "#F47B20",
  dusk: "#FFE3A3",
  ink: "#1D2B28",
  muted: "#5B6B66",
  line: "#DDE4DC",
};

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
}

function firstName(name: string | undefined): string {
  const first = (name ?? "").trim().split(/\s+/)[0];
  return first ? first.slice(0, 40) : "there";
}

export function money(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

/** "2026-12-03" → "Thursday, December 3" */
export function longDate(isoDate: string): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  return d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
}

/** 1050 → "5:30 PM" */
export function clock(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
}

/** Shared frame: dark header with the wordmark, light body, short footer. Table layout for email clients. */
function frame(preheader: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>Trash Lads</title></head>
<body style="margin:0;padding:0;background:${C.paper};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.paper};">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid ${C.line};">
<tr><td style="background:${C.forest};padding:18px 28px;">
<a href="${SITE.url}" style="text-decoration:none;">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td valign="middle" style="padding-right:14px;"><img src="${SITE.url}/email-logo.png" width="72" height="72" alt="Trash Lads" style="display:block;width:72px;height:72px;border:0;"></td>
<td valign="middle" style="font-family:Arial,Helvetica,sans-serif;">
<div style="font-size:22px;font-weight:800;color:#ffffff;letter-spacing:-0.3px;line-height:1.1;">Trash Lads</div>
<div style="height:4px;width:40px;background:${C.hiVis};border-radius:2px;margin:8px 0 6px;"></div>
<div style="font-size:13px;color:${C.dusk};">Doorstep Trash Pickup</div>
</td>
</tr></table>
</a>
</td></tr>
<tr><td style="padding:28px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.55;color:${C.ink};">
${body}
</td></tr>
<tr><td style="padding:18px 28px;border-top:1px solid ${C.line};font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.5;color:${C.muted};">
Doorstep trash pickup for apartment communities.<br>
<a href="${SITE.url}" style="color:${C.moss};">${SITE.url.replace("https://", "")}</a> &nbsp;|&nbsp; <a href="${SITE.url}/help" style="color:${C.moss};">Get help</a>
</td></tr>
</table>
</td></tr></table>
</body></html>`;
}

function button(label: string, href: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 6px;"><tr>
<td style="background:${C.hiVis};border-radius:10px;">
<a href="${href}" style="display:inline-block;padding:13px 22px;font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:700;color:${C.forest};text-decoration:none;">${escapeHtml(label)}</a>
</td></tr></table>`;
}

export function welcomeEmail(input: { name?: string }): EmailContent {
  const who = firstName(input.name);
  const window = `${clock(SCHEDULE.windowStartMinutes)} and ${clock(SCHEDULE.windowEndMinutes)}`;
  const steps: [string, string][] = [
    ["Book a night", `Pick a weeknight and how many bags. Same-day bookings are open until ${clock(SCHEDULE.sameDayCutoffMinutes)}.`],
    ["Set your bags out", "Tie them up and leave them outside your door by your community's bags-out time."],
    ["We take it from there", `Your Trash Lad picks them up between ${window} and takes them to the compactor.`],
  ];
  const stepRows = steps
    .map(
      ([title, line], i) => `<tr>
<td valign="top" style="padding:0 14px 16px 0;"><div style="width:30px;height:30px;border-radius:15px;background:${C.dusk};color:${C.forest};font-weight:800;font-size:15px;line-height:30px;text-align:center;">${i + 1}</div></td>
<td valign="top" style="padding:0 0 16px;"><strong style="color:${C.forest};">${title}</strong><br><span style="color:${C.muted};">${line}</span></td>
</tr>`,
    )
    .join("");

  const html = frame(
    "Your account is ready. Here's how pickup works.",
    `<h1 style="margin:0 0 12px;font-size:26px;line-height:1.2;color:${C.forest};">Welcome to Trash Lads, ${escapeHtml(who)}.</h1>
<p style="margin:0 0 22px;">Your account is ready. No more late-night trips to the dumpster: book a pickup and we'll grab your bags right from your door.</p>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%">${stepRows}</table>
<p style="margin:4px 0 0;color:${C.muted};">Pickups are ${money(PRICING.baseFeeCents)} plus ${money(PRICING.perBagCents)} per bag, up to ${Math.max(...PRICING.allowedBagCounts)} bags.</p>
${button("Book your first pickup", `${SITE.url}/book`)}
<p style="margin:18px 0 0;color:${C.muted};font-size:14px;">Questions? ${EMAIL.replyTo ? "Just reply to this email or visit" : "Visit"} our <a href="${SITE.url}/help" style="color:${C.moss};">help page</a>.</p>`,
  );

  const text = [
    `Welcome to Trash Lads, ${who}.`,
    "",
    "Your account is ready. Book a pickup and we'll grab your bags right from your door.",
    "",
    ...steps.map(([t, l], i) => `${i + 1}. ${t}: ${l}`),
    "",
    `Pickups are ${money(PRICING.baseFeeCents)} plus ${money(PRICING.perBagCents)} per bag, up to ${Math.max(...PRICING.allowedBagCounts)} bags.`,
    "",
    `Book your first pickup: ${SITE.url}/book`,
    `Help: ${SITE.url}/help`,
  ].join("\n");

  return { subject: "Welcome to Trash Lads", html, text };
}

export interface ConfirmationInput {
  name?: string;
  bookingId: string;
  serviceDate: string;
  propertyName: string;
  buildingLabel: string;
  unitLabel: string;
  bagCount: number;
  instructions?: string;
  totalCents: number;
  /** Community's bags-out time, minutes after midnight. Defaults to the start of the pickup window. */
  placementStartMinutes?: number;
}

export function confirmationEmail(b: ConfirmationInput): EmailContent {
  const who = firstName(b.name);
  const date = longDate(b.serviceDate);
  const bagsOut = clock(b.placementStartMinutes ?? SCHEDULE.windowStartMinutes);
  const window = `${clock(SCHEDULE.windowStartMinutes)} – ${clock(SCHEDULE.windowEndMinutes)}`;
  const ref = b.bookingId.slice(0, 8).toUpperCase();
  const where = [b.buildingLabel && `Building ${b.buildingLabel}`, b.unitLabel && `Unit ${b.unitLabel}`].filter(Boolean).join(", ");
  const bags = `${b.bagCount} bag${b.bagCount === 1 ? "" : "s"}`;
  const cancelBy = clock(SCHEDULE.customerCancelCutoffMinutes);

  const rows: [string, string][] = [
    ["Pickup night", date],
    ["Where", `${b.propertyName}${where ? `, ${where}` : ""}`],
    ["Bags", bags],
    ["Bags out by", bagsOut],
    ["Pickup window", window],
    ["Paid", money(b.totalCents)],
  ];
  if (b.instructions?.trim()) rows.push(["Your note", b.instructions.trim().slice(0, 300)]);

  const detailRows = rows
    .map(
      ([k, v]) => `<tr>
<td valign="top" style="padding:9px 12px 9px 0;border-bottom:1px solid ${C.line};color:${C.muted};font-size:14px;white-space:nowrap;">${k}</td>
<td valign="top" style="padding:9px 0;border-bottom:1px solid ${C.line};font-weight:700;color:${C.forest};">${escapeHtml(v)}</td>
</tr>`,
    )
    .join("");

  const html = frame(
    `You're booked for ${date}. Bags out by ${bagsOut}.`,
    `<h1 style="margin:0 0 10px;font-size:26px;line-height:1.2;color:${C.forest};">You're booked, ${escapeHtml(who)}.</h1>
<p style="margin:0 0 20px;">Your payment went through and your pickup is on the route. Here are the details.</p>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:${C.paper};border-radius:12px;">
<tr><td style="padding:6px 18px 10px;">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%">${detailRows}</table>
<div style="padding-top:10px;font-size:13px;color:${C.muted};">Booking ref ${escapeHtml(ref)}</div>
</td></tr></table>
<p style="margin:22px 0 0;"><strong style="color:${C.forest};">Set your bags out by ${escapeHtml(bagsOut)}.</strong> Tie them up and leave them right outside your door.</p>
${button("View my pickups", `${SITE.url}/pickups`)}
<p style="margin:18px 0 0;color:${C.muted};font-size:14px;">Plans changed? You can cancel for a full refund until ${cancelBy} on your pickup night from My pickups.</p>`,
  );

  const text = [
    `You're booked, ${who}.`,
    "",
    "Your payment went through and your pickup is on the route.",
    "",
    ...rows.map(([k, v]) => `${k}: ${v}`),
    `Booking ref: ${ref}`,
    "",
    `Set your bags out by ${bagsOut}, tied up, right outside your door.`,
    `You can cancel for a full refund until ${cancelBy} on your pickup night.`,
    "",
    `My pickups: ${SITE.url}/pickups`,
  ].join("\n");

  return { subject: `You're booked for ${date}`, html, text };
}

export interface PickedUpInput {
  name?: string;
  bookingId: string;
  serviceDate: string;
  propertyName: string;
  buildingLabel: string;
  unitLabel: string;
  bagCount: number;
  /** When the stop was completed (ISO). */
  completedAt: string;
  photoJpeg?: Buffer;
}

/** "2026-12-03T01:42:00Z" → "8:42 PM" Eastern */
export function easternTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: SCHEDULE.timeZone });
}

export function pickedUpEmail(b: PickedUpInput): EmailContent {
  const who = firstName(b.name);
  const date = longDate(b.serviceDate);
  const at = easternTime(b.completedAt);
  const bags = `${b.bagCount} bag${b.bagCount === 1 ? "" : "s"}`;
  const where = [b.buildingLabel && `Building ${b.buildingLabel}`, b.unitLabel && `Unit ${b.unitLabel}`].filter(Boolean).join(", ");
  const place = `${b.propertyName}${where ? `, ${where}` : ""}`;
  const ref = b.bookingId.slice(0, 8).toUpperCase();
  const cid = "pickup-photo";

  const photoBlock = b.photoJpeg
    ? `<img src="cid:${cid}" width="504" alt="Photo of your doorstep after pickup" style="display:block;width:100%;max-width:504px;height:auto;border-radius:12px;margin:0 0 8px;">
<div style="font-size:13px;color:${C.muted};margin-bottom:20px;">Taken at ${escapeHtml(at)}. You can also see it in My pickups for ${PHOTOS.retentionDays} days.</div>`
    : "";

  const html = frame(
    `Picked up at ${at}. Here's your photo.`,
    `<h1 style="margin:0 0 10px;font-size:26px;line-height:1.2;color:${C.forest};">Your trash is gone, ${escapeHtml(who)}.</h1>
<p style="margin:0 0 20px;">We picked up ${escapeHtml(bags)} from ${escapeHtml(place)} at ${escapeHtml(at)} on ${escapeHtml(date)}.</p>
${photoBlock}
${button("Book your next pickup", `${SITE.url}/book`)}
<p style="margin:18px 0 0;color:${C.muted};font-size:14px;">Something not right? Let us know from the <a href="${SITE.url}/help" style="color:${C.moss};">help page</a> and mention booking ref ${escapeHtml(ref)}.</p>`,
  );

  const text = [
    `Your trash is gone, ${who}.`,
    "",
    `We picked up ${bags} from ${place} at ${at} on ${date}.`,
    b.photoJpeg ? `A photo of the pickup is attached, and in My pickups for ${PHOTOS.retentionDays} days: ${SITE.url}/pickups` : "",
    "",
    `Book your next pickup: ${SITE.url}/book`,
    `Something not right? ${SITE.url}/help (booking ref ${ref})`,
  ].filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n");

  return {
    subject: `Picked up: ${date}`,
    html,
    text,
    attachments: b.photoJpeg ? [{ filename: "pickup-photo.jpg", contentBase64: b.photoJpeg.toString("base64"), contentId: cid }] : undefined,
  };
}
