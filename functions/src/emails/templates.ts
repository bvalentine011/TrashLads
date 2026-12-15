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

/** "2 bags", "1 bag + up to 10 flattened boxes", "Up to 10 flattened boxes" */
export function loadText(bagCount: number, boxes?: boolean, moveOut?: boolean): string {
  if (moveOut) return `Move-out cleanout, ${bagCount} bags${boxes ? " + up to 10 flattened boxes" : ""}`;
  const bags = bagCount ? `${bagCount} bag${bagCount === 1 ? "" : "s"}` : "";
  if (!boxes) return bags;
  return bags ? `${bags} + up to 10 flattened boxes` : "Up to 10 flattened boxes";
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

/** The welcome gift: a bright box with the code, easy to spot and copy. */
function offerBlock(offer: { code: string; label: string }): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 24px;background:${C.forest};border-radius:12px;">
<tr><td style="padding:18px 20px;">
<div style="color:${C.dusk};font-size:13px;font-weight:700;letter-spacing:.02em;">Your welcome gift</div>
<div style="color:#ffffff;font-size:22px;font-weight:800;line-height:1.25;margin:4px 0 12px;">${escapeHtml(offer.label[0].toUpperCase() + offer.label.slice(1))}</div>
<div style="display:inline-block;background:${C.hiVis};color:${C.forest};font-family:'Courier New',Courier,monospace;font-size:20px;font-weight:800;letter-spacing:2px;padding:8px 14px;border-radius:8px;">${escapeHtml(offer.code)}</div>
<div style="color:#dfe8e2;font-size:14px;margin-top:10px;">Enter this code at checkout.</div>
</td></tr></table>
`;
}

export function welcomeEmail(input: { name?: string; offer?: { code: string; label: string } }): EmailContent {
  const who = firstName(input.name);
  const window = `${clock(SCHEDULE.windowStartMinutes)} and ${clock(SCHEDULE.windowEndMinutes)}`;
  const steps: [string, string][] = [
    ["Book a night", `Pick a weeknight, how many bags and whether you have flattened boxes. Same-day bookings are open until ${clock(SCHEDULE.sameDayCutoffMinutes)}.`],
    ["Set your bags out", "Tie them up and leave them outside your door by your community's bags-out time."],
    ["We take it from there", `Your Trash Lad picks them up between ${window} and takes them to your community's dumpster.`],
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
${input.offer ? offerBlock(input.offer) : ""}<table role="presentation" cellpadding="0" cellspacing="0" width="100%">${stepRows}</table>
<p style="margin:4px 0 0;color:${C.muted};">Pickups are ${money(PRICING.baseFeeCents)} plus ${money(PRICING.perBagCents)} per bag, up to ${Math.max(...PRICING.allowedBagCounts)} bags. Up to 10 flattened cardboard boxes add ${money(PRICING.boxAddOnCents)}, just like a bag.</p>
${button(input.offer ? `Book with ${input.offer.label.split(" ")[0]} off` : "Book your first pickup", input.offer ? `${SITE.url}/book?code=${encodeURIComponent(input.offer.code)}` : `${SITE.url}/book`)}
<p style="margin:18px 0 0;color:${C.muted};font-size:14px;">Questions? ${EMAIL.replyTo ? "Just reply to this email or visit" : "Visit"} our <a href="${SITE.url}/help" style="color:${C.moss};">help page</a>.</p>`,
  );

  const text = [
    `Welcome to Trash Lads, ${who}.`,
    "",
    "Your account is ready. Book a pickup and we'll grab your bags right from your door.",
    "",
    ...(input.offer ? [`Welcome gift: ${input.offer.label}. Use code ${input.offer.code} at checkout.`, ""] : []),
    ...steps.map(([t, l], i) => `${i + 1}. ${t}: ${l}`),
    "",
    `Pickups are ${money(PRICING.baseFeeCents)} plus ${money(PRICING.perBagCents)} per bag, up to ${Math.max(...PRICING.allowedBagCounts)} bags. Up to 10 flattened cardboard boxes add ${money(PRICING.boxAddOnCents)}, just like a bag.`,
    "",
    input.offer ? `Book with your code: ${SITE.url}/book?code=${encodeURIComponent(input.offer.code)}` : `Book your first pickup: ${SITE.url}/book`,
    `Help: ${SITE.url}/help`,
  ].join("\n");

  return { subject: input.offer ? `Welcome to Trash Lads: ${input.offer.label}` : "Welcome to Trash Lads", html, text };
}

export interface ConfirmationInput {
  name?: string;
  bookingId: string;
  serviceDate: string;
  propertyName: string;
  buildingLabel: string;
  unitLabel: string;
  bagCount: number;
  boxes?: boolean;
  moveOut?: boolean;
  instructions?: string;
  totalCents: number;
  /** Community's bags-out time, minutes after midnight. Defaults to the start of the pickup window. */
  placementStartMinutes?: number;
  /** For the receipt. */
  price?: ReceiptInput["price"];
  paidAt?: string;
  paidWith?: ReceiptInput["paidWith"];
}

export interface ReceiptInput {
  bookingId: string;
  serviceDate: string;
  price: { baseFeeCents: number; perBagCents: number; bagCount: number; taxCents: number; totalCents: number; discountCode?: string; discountCents?: number; boxes?: boolean; boxCents?: number };
  paidAt?: string;
  paidWith?: { brand: string; last4: string; wallet?: string };
}

const BRANDS: Record<string, string> = { visa: "Visa", mastercard: "Mastercard", amex: "American Express", discover: "Discover", jcb: "JCB", diners: "Diners Club", unionpay: "UnionPay" };
const WALLETS: Record<string, string> = { apple_pay: "Apple Pay", google_pay: "Google Pay", link: "Link" };

/** "TL-ABCDEF12": the receipt number, from the booking. */
export function receiptNumber(bookingId: string): string {
  return `TL-${bookingId.slice(0, 8).toUpperCase()}`;
}

export function cardLine(w?: ReceiptInput["paidWith"]): string {
  if (!w) return "Card";
  const brand = BRANDS[w.brand] ?? (w.brand ? w.brand[0].toUpperCase() + w.brand.slice(1) : "Card");
  const wallet = w.wallet && WALLETS[w.wallet] ? ` (${WALLETS[w.wallet]})` : "";
  return `${brand} ending in ${w.last4}${wallet}`;
}

/** "Dec 2, 2026, 6:14 PM" Eastern */
function paidStamp(iso: string): string {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: SCHEDULE.timeZone });
}

/** The receipt as rows: [label, amount]. */
function receiptLines(r: ReceiptInput): { items: [string, string][]; meta: [string, string][] } {
  const p = r.price;
  const items: [string, string][] = [
    ["Pickup fee", money(p.baseFeeCents)],
    ...(p.bagCount ? ([[`Bags (${p.bagCount} × ${money(p.perBagCents)})`, money(p.perBagCents * p.bagCount)]] as [string, string][]) : []),
    ...(p.boxes ? ([["Flattened boxes (up to 10)", p.boxCents ? money(p.boxCents) : "Included"]] as [string, string][]) : []),
    ...(p.discountCents ? ([[`Discount (${p.discountCode})`, `-${money(p.discountCents)}`]] as [string, string][]) : []),
    ["Tax", money(p.taxCents)],
    ["Total paid", money(p.totalCents)],
  ];
  const meta: [string, string][] = [
    ["Receipt", receiptNumber(r.bookingId)],
    ...(r.paidAt ? ([["Paid", paidStamp(r.paidAt)]] as [string, string][]) : []),
    ["Payment", cardLine(r.paidWith)],
    ["For", `Trash pickup on ${longDate(r.serviceDate)}`],
  ];
  return { items, meta };
}

function receiptHtml(r: ReceiptInput): string {
  const { items, meta } = receiptLines(r);
  const row = ([k, v]: [string, string], i: number, all: [string, string][]) => {
    const total = i === all.length - 1;
    return `<tr>
<td style="padding:7px 0;${total ? `border-top:2px solid ${C.forest};font-weight:800;color:${C.forest};` : `color:${C.ink};`}">${escapeHtml(k)}</td>
<td align="right" style="padding:7px 0;${total ? `border-top:2px solid ${C.forest};font-weight:800;color:${C.forest};` : `color:${C.ink};`}">${escapeHtml(v)}</td>
</tr>`;
  };
  return `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border:1px solid ${C.line};border-radius:12px;margin:22px 0 0;">
<tr><td style="padding:16px 18px;">
<div style="font-size:13px;font-weight:800;color:${C.moss};margin-bottom:6px;">Receipt</div>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%">${items.map(row).join("")}</table>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin-top:12px;font-size:13px;color:${C.muted};">
${meta.map(([k, v]) => `<tr><td style="padding:2px 12px 2px 0;white-space:nowrap;">${escapeHtml(k)}</td><td style="padding:2px 0;">${escapeHtml(v)}</td></tr>`).join("")}
</table>
<div style="margin-top:10px;font-size:12px;color:${C.muted};">Trash Lads, ${SITE.url.replace("https://", "")}</div>
</td></tr></table>`;
}

function receiptText(r: ReceiptInput): string[] {
  const { items, meta } = receiptLines(r);
  return ["RECEIPT", ...items.map(([k, v]) => `${k}: ${v}`), ...meta.map(([k, v]) => `${k}: ${v}`), "Trash Lads, trashlads.com"];
}

/** Sent instead of the booking email when the customer turned booking emails off: a receipt is always sent. */
export function receiptEmail(r: ReceiptInput & { name?: string }): EmailContent {
  const html = frame(
    `Receipt ${receiptNumber(r.bookingId)}, ${money(r.price.totalCents)}`,
    `<h1 style="margin:0 0 10px;font-size:26px;line-height:1.2;color:${C.forest};">Thanks for your payment, ${escapeHtml(firstName(r.name))}.</h1>
<p style="margin:0;">Here's your receipt for the trash pickup on ${escapeHtml(longDate(r.serviceDate))}.</p>
${receiptHtml(r)}
${button("View My Pickups", `${SITE.url}/pickups`)}`,
  );
  const text = [`Thanks for your payment, ${firstName(r.name)}.`, "", ...receiptText(r), "", `My Pickups: ${SITE.url}/pickups`].join("\n");
  return { subject: `Your Trash Lads receipt (${receiptNumber(r.bookingId)})`, html, text };
}

/** "5 PM to 6 PM": when bags go out (Terms, Section 14). */
function bagsOutRange(placementStartMinutes?: number): string {
  return `${clock(placementStartMinutes ?? SCHEDULE.windowStartMinutes)} to ${clock(SCHEDULE.windowStartMinutes)}`;
}

export function confirmationEmail(b: ConfirmationInput): EmailContent {
  const who = firstName(b.name);
  const date = longDate(b.serviceDate);
  const window = `${clock(SCHEDULE.windowStartMinutes)} – ${clock(SCHEDULE.windowEndMinutes)}`;
  const ref = b.bookingId.slice(0, 8).toUpperCase();
  const where = [b.buildingLabel && `Building ${b.buildingLabel}`, b.unitLabel && `Unit ${b.unitLabel}`].filter(Boolean).join(", ");
  const bags = loadText(b.bagCount, b.boxes, b.moveOut);
  const cancelBy = clock(SCHEDULE.customerCancelCutoffMinutes);

  const rows: [string, string][] = [
    ["Pickup night", date],
    ["Where", `${b.propertyName}${where ? `, ${where}` : ""}`],
    ["Picking up", bags],
    ["Bags out", bagsOutRange(b.placementStartMinutes)],
    ["Pickup window", window],
    ...(b.price ? [] : ([["Paid", money(b.totalCents)]] as [string, string][])),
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
    `You're booked for ${date}. Your receipt is included.`,
    `<h1 style="margin:0 0 10px;font-size:26px;line-height:1.2;color:${C.forest};">You're booked, ${escapeHtml(who)}.</h1>
<p style="margin:0 0 20px;">Your payment went through and your pickup is on the route. Here are the details.</p>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:${C.paper};border-radius:12px;">
<tr><td style="padding:6px 18px 10px;">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%">${detailRows}</table>
<div style="padding-top:10px;font-size:13px;color:${C.muted};">Booking ref ${escapeHtml(ref)}</div>
</td></tr></table>
<p style="margin:22px 0 0;"><strong style="color:${C.forest};">Set your bags out between ${escapeHtml(bagsOutRange(b.placementStartMinutes).replace(" to ", " and "))}.</strong> Tie them up and leave them right outside your door.</p>
${button("View My Pickups", `${SITE.url}/pickups`)}
<p style="margin:18px 0 0;color:${C.muted};font-size:14px;">Plans changed? Until ${cancelBy} on your pickup day, you can reschedule for free or cancel for a full refund from My Pickups.</p>
${b.price ? receiptHtml({ bookingId: b.bookingId, serviceDate: b.serviceDate, price: b.price, paidAt: b.paidAt, paidWith: b.paidWith }) : ""}`,
  );

  const text = [
    `You're booked, ${who}.`,
    "",
    "Your payment went through and your pickup is on the route.",
    "",
    ...rows.map(([k, v]) => `${k}: ${v}`),
    `Booking ref: ${ref}`,
    "",
    `Set your bags out between ${bagsOutRange(b.placementStartMinutes).replace(" to ", " and ")}, tied up, right outside your door.`,
    `Until ${cancelBy} on your pickup day, you can reschedule for free or cancel for a full refund.`,
    "",
    `My Pickups: ${SITE.url}/pickups`,
    ...(b.price ? ["", ...receiptText({ bookingId: b.bookingId, serviceDate: b.serviceDate, price: b.price, paidAt: b.paidAt, paidWith: b.paidWith })] : []),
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
  boxes?: boolean;
  moveOut?: boolean;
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
  const bagText = b.bagCount ? `${b.bagCount} bag${b.bagCount === 1 ? "" : "s"}` : "";
  const bags = b.boxes ? (bagText ? `${bagText} and your flattened boxes` : "your flattened boxes") : bagText;
  const where = [b.buildingLabel && `Building ${b.buildingLabel}`, b.unitLabel && `Unit ${b.unitLabel}`].filter(Boolean).join(", ");
  const place = `${b.propertyName}${where ? `, ${where}` : ""}`;
  const ref = b.bookingId.slice(0, 8).toUpperCase();
  const cid = "pickup-photo";

  const photoBlock = b.photoJpeg
    ? `<img src="cid:${cid}" width="504" alt="Photo of your doorstep after pickup" style="display:block;width:100%;max-width:504px;height:auto;border-radius:12px;margin:0 0 8px;">
<div style="font-size:13px;color:${C.muted};margin-bottom:20px;">Taken at ${escapeHtml(at)}. You can also see it in My Pickups for ${PHOTOS.retentionDays} days.</div>`
    : "";

  const html = frame(
    `Picked up at ${at}. Here's your photo.`,
    `<h1 style="margin:0 0 10px;font-size:26px;line-height:1.2;color:${C.forest};">Your trash is gone, ${escapeHtml(who)}.</h1>
<p style="margin:0 0 20px;">We picked up ${escapeHtml(bags)} from ${escapeHtml(place)} at ${escapeHtml(at)} on ${escapeHtml(date)}.</p>
${photoBlock}
${button("Book your next pickup", `${SITE.url}/book`)}
<p style="margin:18px 0 0;">How did we do? <a href="${SITE.url}/pickups" style="color:${C.moss};font-weight:700;">Rate this pickup</a> in My Pickups.</p>
<p style="margin:12px 0 0;color:${C.muted};font-size:14px;">Something not right? Let us know from the <a href="${SITE.url}/help" style="color:${C.moss};">help page</a> and mention booking ref ${escapeHtml(ref)}.</p>`,
  );

  const text = [
    `Your trash is gone, ${who}.`,
    "",
    `We picked up ${bags} from ${place} at ${at} on ${date}.`,
    b.photoJpeg ? `A photo of the pickup is attached, and in My Pickups for ${PHOTOS.retentionDays} days: ${SITE.url}/pickups` : "",
    "",
    `Book your next pickup: ${SITE.url}/book`,
    `How did we do? Rate this pickup in My Pickups: ${SITE.url}/pickups`,
    `Something not right? ${SITE.url}/help (booking ref ${ref})`,
  ].filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n");

  return {
    subject: `Picked up: ${date}`,
    html,
    text,
    attachments: b.photoJpeg ? [{ filename: "pickup-photo.jpg", contentBase64: b.photoJpeg.toString("base64"), contentId: cid }] : undefined,
  };
}

export interface MovedInput {
  name?: string;
  bookingId: string;
  fromDate: string;
  toDate: string;
  propertyName: string;
  buildingLabel: string;
  unitLabel: string;
  bagCount: number;
  boxes?: boolean;
  moveOut?: boolean;
  placementStartMinutes?: number;
}

export function pickupMovedEmail(b: MovedInput): EmailContent {
  const who = firstName(b.name);
  const to = longDate(b.toDate);
  const from = longDate(b.fromDate);
  const where = [b.buildingLabel && `Building ${b.buildingLabel}`, b.unitLabel && `Unit ${b.unitLabel}`].filter(Boolean).join(", ");
  const rows: [string, string][] = [
    ["New pickup night", to],
    ["Was", from],
    ["Where", `${b.propertyName}${where ? `, ${where}` : ""}`],
    ["Picking up", loadText(b.bagCount, b.boxes, b.moveOut)],
    ["Bags out", bagsOutRange(b.placementStartMinutes)],
    ["Pickup window", `${clock(SCHEDULE.windowStartMinutes)} – ${clock(SCHEDULE.windowEndMinutes)}`],
  ];
  const cancelBy = clock(SCHEDULE.customerCancelCutoffMinutes);
  const detailRows = rows
    .map(([k, v], i) => `<tr>
<td valign="top" style="padding:9px 12px 9px 0;border-bottom:1px solid ${C.line};color:${C.muted};font-size:14px;white-space:nowrap;">${k}</td>
<td valign="top" style="padding:9px 0;border-bottom:1px solid ${C.line};font-weight:700;color:${i === 1 ? C.muted : C.forest};${i === 1 ? "text-decoration:line-through;font-weight:400;" : ""}">${escapeHtml(v)}</td>
</tr>`)
    .join("");
  const html = frame(
    `Your pickup moved to ${to}. No extra charge.`,
    `<h1 style="margin:0 0 10px;font-size:26px;line-height:1.2;color:${C.forest};">Your pickup moved to ${escapeHtml(to)}.</h1>
<p style="margin:0 0 20px;">All set, ${escapeHtml(who)}. Same booking and price, nothing extra to pay.</p>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:${C.paper};border-radius:12px;">
<tr><td style="padding:6px 18px 10px;"><table role="presentation" cellpadding="0" cellspacing="0" width="100%">${detailRows}</table>
<div style="padding-top:10px;font-size:13px;color:${C.muted};">Booking ref ${escapeHtml(b.bookingId.slice(0, 8).toUpperCase())}</div>
</td></tr></table>
${button("View My Pickups", `${SITE.url}/pickups`)}
<p style="margin:18px 0 0;color:${C.muted};font-size:14px;">Until ${cancelBy} on ${escapeHtml(to)}, you can reschedule again or cancel for a full refund from My Pickups.</p>`,
  );
  const text = [
    `Your pickup moved to ${to}.`,
    "",
    `All set, ${who}. Same booking and price, nothing extra to pay.`,
    "",
    ...rows.map(([k, v]) => `${k}: ${v}`),
    "",
    `Until ${cancelBy} on ${to}, you can reschedule again or cancel for a full refund.`,
    `My Pickups: ${SITE.url}/pickups`,
  ].join("\n");
  return { subject: `Your pickup moved to ${to}`, html, text };
}

export interface RefundInput {
  name?: string;
  bookingId: string;
  serviceDate: string;
  /** This refund. */
  refundedCents: number;
  /** All refunds on this booking so far, including this one. */
  totalRefundedCents: number;
  paidCents: number;
  paidWith?: ReceiptInput["paidWith"];
}

export function refundEmail(r: RefundInput): EmailContent {
  const who = firstName(r.name);
  const day = longDate(r.serviceDate);
  const amount = money(r.refundedCents);
  const full = r.totalRefundedCents >= r.paidCents;
  const rows: [string, string][] = [
    ["Refund", amount],
    ["Pickup", day],
    ["Back to", r.paidWith ? cardLine(r.paidWith) : "The card you paid with"],
  ];
  if (!full) rows.push(["Refunded so far", `${money(r.totalRefundedCents)} of ${money(r.paidCents)}`]);
  const detailRows = rows
    .map(([k, v]) => `<tr>
<td valign="top" style="padding:9px 12px 9px 0;border-bottom:1px solid ${C.line};color:${C.muted};font-size:14px;white-space:nowrap;">${k}</td>
<td valign="top" style="padding:9px 0;border-bottom:1px solid ${C.line};font-weight:700;color:${C.forest};">${escapeHtml(v)}</td>
</tr>`)
    .join("");
  const timing = "Refunds usually show on your statement in 5–10 business days, depending on your bank.";
  const html = frame(
    `Your ${amount} refund is on its way.`,
    `<h1 style="margin:0 0 10px;font-size:26px;line-height:1.2;color:${C.forest};">Your ${escapeHtml(amount)} refund is on its way.</h1>
<p style="margin:0 0 20px;">Hi ${escapeHtml(who)}, we've refunded ${escapeHtml(amount)} for your ${escapeHtml(day)} pickup.</p>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:${C.paper};border-radius:12px;">
<tr><td style="padding:6px 18px 10px;"><table role="presentation" cellpadding="0" cellspacing="0" width="100%">${detailRows}</table>
<div style="padding-top:10px;font-size:13px;color:${C.muted};">Booking ref ${escapeHtml(r.bookingId.slice(0, 8).toUpperCase())}</div>
</td></tr></table>
<p style="margin:18px 0 0;">${timing}</p>
${button("View My Pickups", `${SITE.url}/pickups`)}
<p style="margin:18px 0 0;color:${C.muted};font-size:14px;">Questions? Just reply to this email.</p>`,
  );
  const text = [
    `Your ${amount} refund is on its way.`,
    "",
    `Hi ${who}, we've refunded ${amount} for your ${day} pickup.`,
    "",
    ...rows.map(([k, v]) => `${k}: ${v}`),
    "",
    timing,
    `My Pickups: ${SITE.url}/pickups`,
  ].join("\n");
  return { subject: `Your ${amount} refund is on its way`, html, text };
}

export interface RepeatDeclinedInput {
  name?: string;
  serviceDate: string;
  amountCents: number;
  card?: { brand?: string; last4?: string };
  /** True when this was the second decline in a row and repeat pickups are now paused. */
  paused: boolean;
}

export function repeatDeclinedEmail(r: RepeatDeclinedInput): EmailContent {
  const who = firstName(r.name);
  const day = longDate(r.serviceDate);
  const card = r.card?.last4 ? `your ${r.card.brand ? r.card.brand[0].toUpperCase() + r.card.brand.slice(1) : "card"} ending in ${r.card.last4}` : "your card";
  const headline = r.paused ? "Your repeat pickups are paused." : `We couldn't charge ${card}.`;
  const lead = `Hi ${who}, the ${money(r.amountCents)} charge for your ${day} pickup was declined, so that pickup isn't booked. You weren't charged.`;
  const next = r.paused
    ? "This is the second declined charge in a row, so we've paused your repeat pickups. Update your card and turn them back on from My Pickups."
    : "Your other repeat pickups stay on, and we'll try again before the next one. To avoid another miss, update your card from My Pickups.";
  const html = frame(
    headline,
    `<h1 style="margin:0 0 10px;font-size:26px;line-height:1.2;color:${C.forest};">${escapeHtml(headline)}</h1>
<p style="margin:0 0 14px;">${escapeHtml(lead)}</p>
<p style="margin:0 0 4px;">${escapeHtml(next)}</p>
${button(r.paused ? "Update card and resume" : "Update my card", `${SITE.url}/repeat`)}
<p style="margin:18px 0 0;color:${C.muted};font-size:14px;">Still need that pickup? You can book it yourself from the app until 10 PM on the pickup night. Questions? Just reply to this email.</p>`,
  );
  const text = [headline, "", lead, "", next, "", `Repeat pickups: ${SITE.url}/repeat`].join("\n");
  return { subject: r.paused ? "Your Trash Lads repeat pickups are paused" : `Card declined: your ${day} pickup isn't booked`, html, text };
}

export interface OwnerNewBookingInput {
  bookingId: string;
  serviceDate: string;
  propertyName: string;
  buildingLabel: string;
  unitLabel: string;
  bagCount: number;
  boxes?: boolean;
  moveOut?: boolean;
  totalCents: number;
  customerName: string;
  customerPhone?: string;
  instructions?: string;
}

/** One line for the push notification and email preview: "Cassia Lane, Unit 212 · 2 bags · Thu, Dec 3 · $14.00" */
export function ownerBookingLine(b: OwnerNewBookingInput): string {
  const d = new Date(`${b.serviceDate}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  const where = [b.propertyName, b.buildingLabel && `Bldg ${b.buildingLabel}`, b.unitLabel && `Unit ${b.unitLabel}`].filter(Boolean).join(", ");
  return `${where}, ${loadText(b.bagCount, b.boxes, b.moveOut).replace("up to 10 flattened boxes", "boxes")}, ${d}, ${money(b.totalCents)}`;
}

export function ownerNewBookingEmail(b: OwnerNewBookingInput): EmailContent {
  const date = longDate(b.serviceDate);
  const rows: [string, string][] = [
    ["Night", date],
    ["Where", [b.propertyName, b.buildingLabel && `Building ${b.buildingLabel}`, b.unitLabel && `Unit ${b.unitLabel}`].filter(Boolean).join(", ")],
    ["Picking up", loadText(b.bagCount, b.boxes, b.moveOut)],
    ["Paid", money(b.totalCents)],
    ["Customer", b.customerName],
    ...(b.customerPhone ? ([["Phone", b.customerPhone]] as [string, string][]) : []),
    ...(b.instructions?.trim() ? ([["Note", b.instructions.trim().slice(0, 300)]] as [string, string][]) : []),
  ];
  const detail = rows
    .map(([k, v]) => `<tr><td style="padding:7px 12px 7px 0;color:${C.muted};font-size:14px;white-space:nowrap;border-bottom:1px solid ${C.line};">${k}</td><td style="padding:7px 0;font-weight:700;color:${C.forest};border-bottom:1px solid ${C.line};">${escapeHtml(v)}</td></tr>`)
    .join("");
  const html = frame(
    ownerBookingLine(b),
    `<h1 style="margin:0 0 14px;font-size:24px;line-height:1.2;color:${C.forest};">New pickup booked</h1>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%">${detail}</table>
${button("Open tonight's route", `${SITE.url}/owner`)}
<p style="margin:14px 0 0;color:${C.muted};font-size:13px;">Booking ref ${escapeHtml(b.bookingId.slice(0, 8).toUpperCase())}</p>`,
  );
  const text = ["New pickup booked", "", ...rows.map(([k, v]) => `${k}: ${v}`), "", `Route: ${SITE.url}/owner`].join("\n");
  return { subject: `New pickup: ${b.propertyName}, ${date}`, html, text };
}

export interface PropertyReportInput {
  propertyName: string;
  monthLabel: string;
  managerName?: string;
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
  /** Owner's phone, shown so the manager can call. */
  phone: string;
}

/** The monthly report a property manager gets: what Trash Lads did at their community. */
export function propertyReportEmail(r: PropertyReportInput): EmailContent {
  const hi = r.managerName ? `Hi ${firstName(r.managerName)},` : "Hello,";
  const headline = `Trash Lads at ${r.propertyName}: ${r.monthLabel}`;
  const rows: [string, string][] = [
    ["Pickups completed", String(r.pickupsCompleted)],
    ["Bags taken to the dumpster", String(r.bagsCollected)],
    ["Nights we serviced", String(r.nightsServiced)],
    ["Apartments served", String(r.homesServed)],
    ["Apartments that came back for more", String(r.returningHomes)],
    ...(r.boxPickups ? ([["Pickups with flattened boxes", String(r.boxPickups)]] as [string, string][]) : []),
    ...(r.moveOutCleanouts ? ([["Move-out cleanouts", String(r.moveOutCleanouts)]] as [string, string][]) : []),
    ["Pickups with a photo for proof", String(r.photosTaken)],
    ["Completed as booked", r.completionRate === null ? "No pickups due" : `${r.completionRate}%`],
  ];
  const lead = r.pickupsCompleted
    ? `Here's what Trash Lads did for your residents in ${r.monthLabel}. Every pickup was paid for by the resident; it cost the property nothing.`
    : `We didn't complete any pickups at ${r.propertyName} in ${r.monthLabel}. Resident flyers or a note in your resident newsletter help people find us.`;
  const missedHtml = r.missed.length
    ? `<p style="margin:18px 0 6px;font-weight:800;color:${C.forest};">Missed pickups</p>
<ul style="margin:0;padding-left:20px;color:${C.ink};">${r.missed.map((m) => `<li style="margin:2px 0;">${escapeHtml(longDate(m.date))}${m.note ? `: ${escapeHtml(m.note)}` : ""}</li>`).join("")}</ul>`
    : r.pickupsCompleted
      ? `<p style="margin:18px 0 0;color:${C.moss};font-weight:700;">No missed pickups this month.</p>`
      : "";
  const html = frame(
    headline,
    `<h1 style="margin:0 0 10px;font-size:24px;line-height:1.25;color:${C.forest};">${escapeHtml(headline)}</h1>
<p style="margin:0 0 6px;">${escapeHtml(hi)}</p>
<p style="margin:0 0 14px;">${escapeHtml(lead)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border:1px solid ${C.line};border-radius:12px;">
<tr><td style="padding:12px 18px;">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%">
${rows.map(([k, v]) => `<tr><td style="padding:7px 0;border-bottom:1px solid ${C.line};color:${C.ink};">${escapeHtml(k)}</td><td align="right" style="padding:7px 0;border-bottom:1px solid ${C.line};font-weight:800;color:${C.forest};">${escapeHtml(v)}</td></tr>`).join("")}
</table></td></tr></table>
${missedHtml}
<p style="margin:18px 0 0;">Questions, or something you'd like us to handle differently? Call or text ${escapeHtml(r.phone)}, or reply to this email.</p>
<p style="margin:14px 0 0;color:${C.muted};font-size:13px;">This report counts pickups only. It doesn't include residents' names or apartment numbers.</p>`,
  );
  const text = [
    headline, "", hi, "", lead, "",
    ...rows.map(([k, v]) => `${k}: ${v}`),
    ...(r.missed.length ? ["", "Missed pickups:", ...r.missed.map((m) => `- ${longDate(m.date)}${m.note ? `: ${m.note}` : ""}`)] : []),
    "", `Questions? Call or text ${r.phone}, or reply to this email.`,
  ].join("\n");
  return { subject: headline, html, text };
}
