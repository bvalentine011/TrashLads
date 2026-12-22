import { addDays, bookableDates, CAPACITY, canCancel, easternNow, PRICING, TERMS, totalFor } from "./rules";
import type { DataSource, PropertyInput, SignUpInput } from "./source";
import { checkCommunity, deleteBlockedMessage, slugFor, UPCOMING_STATUSES } from "./communities";
import { buildCustomerList } from "./customers";
import type { Booking, BookingDraft, DiscountCode, BookingStatus, Features, NightTotals, Property, RefundRequest, RepeatPlan, Review, SessionUser, SupportRequest, Unsubscribe } from "./types";
import { firstChangeableDate, REPEAT, repeatConsentText } from "./repeat";
import { buildPropertyReport } from "./propertyReport";

/**
 * In-memory stand-in for Firebase, for `npm run dev:demo`. Same rules as the
 * server where it matters to the screens (capacity, cutoffs, refunds), so the
 * whole app can be clicked through with no backend. Nothing leaves the browser.
 */

const PROPERTIES: Property[] = [
  { id: "sample-commons", name: "Sample Commons", address: "100 Sample Way, Raleigh, NC 27601", approved: true, enabled: true, buildings: [{ label: "Building A" }, { label: "Building B", units: ["101", "102", "103", "201", "202", "203", "204", "207"] }] },
  { id: "example-lofts", name: "Example Lofts", approved: true, enabled: true, placementStartMinutes: 17 * 60 + 30, buildings: [{ label: "North" }, { label: "South" }] },
  { id: "placeholder-pointe", name: "Placeholder Pointe", approved: true, enabled: true },
];

const RESIDENT: SessionUser = {
  uid: "demo-resident", email: "resident@trashlads.test", name: "Jordan Rivera", phone: "5550100100", isOwner: false,
  registrationTermsVersion: TERMS.registrationTermsVersion,
  defaults: { propertyId: "sample-commons", buildingLabel: "Building B", unitLabel: "207", instructions: "" },
};
const OWNER: SessionUser = { uid: "demo-owner", email: "owner@trashlads.test", name: "Trash Lads owner", isOwner: true, registrationTermsVersion: TERMS.registrationTermsVersion };

function price(bags: number, d?: DiscountCode, boxes = false) {
  const bagSubtotalCents = PRICING.perBagCents * bags;
  const subtotal = totalFor(bags, boxes);
  let off = 0;
  if (d) off = Math.min(d.percentOff ? Math.round((subtotal * d.percentOff) / 100) : (d.amountOffCents ?? 0), subtotal - 50);
  return {
    currency: "usd", bagCount: bags, baseFeeCents: PRICING.baseFeeCents, perBagCents: PRICING.perBagCents, bagSubtotalCents,
    ...(boxes ? { boxes: true, boxCents: PRICING.boxAddOnCents } : {}), subtotalCents: subtotal,
    ...(d && off > 0 ? { discountCode: d.code, discountCents: off } : {}),
    taxCents: 0, totalCents: subtotal - off,
  };
}

let seq = 100;
const id = (p: string) => `${p}_${(++seq).toString(36)}`;

function sampleBookings(): Booking[] {
  const dates = bookableDates().filter((d) => d.available).map((d) => d.date);
  const tonight = dates[0];
  const next = dates[1] ?? tonight;
  const past = addDays(easternNow().date, -7);
  const mk = (n: number, o: Partial<Booking> & Pick<Booking, "unitLabel" | "serviceDate" | "bagCount" | "status">): Booking => ({
    id: `bk_demo${String(n).padStart(2, "0")}`, uid: `demo-neighbor-${n}`, propertyId: "sample-commons", buildingLabel: "Building B", locationUnverified: false,
    contact: { name: `Neighbor ${n}`, phone: "5550100100" }, price: price(o.bagCount), paidAt: new Date().toISOString(), amountRefundedCents: 0, refundState: "none",
    createdAt: new Date(Date.now() - n * 3_600_000).toISOString(), ...o,
  });
  return [
    mk(1, { uid: RESIDENT.uid, contact: { name: RESIDENT.name, phone: RESIDENT.phone! }, unitLabel: "207", serviceDate: next, bagCount: 2, status: "confirmed" }),
    mk(2, { uid: RESIDENT.uid, contact: { name: RESIDENT.name, phone: RESIDENT.phone! }, unitLabel: "207", serviceDate: past, bagCount: 1, status: "completed", completedAt: past }),
    mk(3, { unitLabel: "101", serviceDate: tonight, bagCount: 1, status: "confirmed", buildingLabel: "Building B" }),
    mk(4, { unitLabel: "102", serviceDate: tonight, bagCount: 3, status: "confirmed", instructions: "Bags by the mat, not the stairs" }),
    mk(5, { unitLabel: "203", serviceDate: tonight, bagCount: 2, status: "confirmed" }),
    mk(6, { unitLabel: "204", serviceDate: tonight, bagCount: 2, status: "confirmed" }),
    mk(7, { unitLabel: "12", serviceDate: tonight, bagCount: 1, status: "confirmed", buildingLabel: "Building A" }),
    mk(8, { unitLabel: "3C", serviceDate: tonight, bagCount: 2, status: "confirmed", propertyId: "example-lofts", buildingLabel: "North", locationUnverified: true }),
    mk(9, { unitLabel: "5A", serviceDate: tonight, bagCount: 1, status: "canceled", propertyId: "example-lofts", buildingLabel: "South", refundState: "full", amountRefundedCents: 800 }),
  ];
}

const STORE_KEY = "tl.demo.v1";
interface Saved { session: string | null; users: SessionUser[]; bookings: Booking[]; refunds: RefundRequest[]; support: SupportRequest[] }
function loadSaved(): Saved | null {
  try {
    const raw = sessionStorage.getItem(STORE_KEY);
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

export function createDemoSource(): DataSource {
  // Demo state lives in this browser tab only, so a reload keeps you signed in and keeps your bookings.
  const saved = loadSaved();
  const users = new Map<string, SessionUser>(saved ? saved.users.map((u) => [u.uid, u]) : [[RESIDENT.uid, { ...RESIDENT }], [OWNER.uid, { ...OWNER }]]);
  let session: SessionUser | null = saved?.session ? users.get(saved.session) ?? null : null;
  const bookings = new Map((saved?.bookings ?? sampleBookings()).map((b) => [b.id, b]));
  const closedNights: Record<string, string> = {};
  const features: Features = { repeatPickups: false };
  const repeatPlans = new Map<string, RepeatPlan>();
  const demoContacts = new Map<string, { name?: string; email?: string; sent?: Record<string, string> }>();
  let demoPush = false;
  const demoDiscounts = new Map<string, DiscountCode>([
    ["WELCOME30", { code: "WELCOME30", description: "30% off your first pickup", percentOff: 30, newCustomersOnly: true, active: true, redemptions: 0 }],
  ]);
  function demoCheckCode(raw: string): DiscountCode {
    const code = raw.trim().toUpperCase();
    const d = demoDiscounts.get(code);
    if (!d) throw new Error("That code isn't valid. Check the spelling and try again.");
    if (!d.active) throw new Error("That code isn't active right now.");
    if (d.expiresOn && easternNow().date > d.expiresOn) throw new Error("That code has expired.");
    if (d.maxRedemptions !== undefined && (d.redemptions ?? 0) >= d.maxRedemptions) throw new Error("That code has been used up.");
    const mine = [...bookings.values()].filter((b) => b.uid === me().uid);
    if (mine.some((b) => b.price.discountCode === code && b.status !== "canceled")) throw new Error("You've already used this code.");
    if (d.newCustomersOnly && mine.some((b) => b.paidAt)) throw new Error("This code is for your first pickup only.");
    return d;
  }
  const demoAnnounced = new Map<string, number>();
  /** Demo pickup photos live only for this browser tab. */
  const demoPhotos = new Map<string, string>();
  const refunds = new Map<string, RefundRequest>((saved?.refunds ?? []).map((r) => [r.id, r]));
  const support = new Map<string, SupportRequest>((saved?.support ?? []).map((r) => [r.id, r]));
  // Demo reviews: one sample shown on the Home page, one waiting for the owner. This tab only.
  const reviews = new Map<string, Review>([
    ["bk_demo09", { id: "bk_demo09", bookingId: "bk_demo09", uid: "demo-neighbor-9", propertyId: "sample-commons", displayName: "Neighbor N.", rating: 5,
      comment: "Sample review: bags were gone by 7 and the photo made it easy to check.", status: "approved",
      createdAt: new Date(Date.now() - 86_400_000).toISOString(), updatedAt: new Date(Date.now() - 86_400_000).toISOString() }],
    ["bk_demo10", { id: "bk_demo10", bookingId: "bk_demo10", uid: "demo-neighbor-10", propertyId: "sample-commons", displayName: "Neighbor T.", rating: 4,
      comment: "Sample review waiting for approval.", status: "pending",
      createdAt: new Date(Date.now() - 3_600_000).toISOString(), updatedAt: new Date(Date.now() - 3_600_000).toISOString() }],
  ]);
  const persist = () => {
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify({ session: session?.uid ?? null, users: [...users.values()], bookings: [...bookings.values()], refunds: [...refunds.values()], support: [...support.values()] }));
    } catch {
      /* storage unavailable: the demo still works until reload */
    }
  };
  const seedSupport: SupportRequest = {
    id: "sr_demo01", uid: "demo-neighbor-3", bookingId: "bk_demo03", category: "missed_pickup", message: "I had two bags out by 5:45 and only one was taken.",
    contactName: "Neighbor 3", contactEmail: "neighbor3@trashlads.test", status: "open", createdAt: new Date(Date.now() - 5_400_000).toISOString(),
  };
  if (!saved) support.set(seedSupport.id, seedSupport);
  const seedRefund: RefundRequest = {
    id: "rr_demo01", bookingId: "bk_demo05", uid: "demo-neighbor-5", origin: "customer_exception", reason: "Rain soaked the bags and the crew skipped one. Could I get part of it back?",
    requestedCents: 1400, status: "pending_review", createdAt: new Date(Date.now() - 7_200_000).toISOString(),
  };
  if (!saved) refunds.set(seedRefund.id, seedRefund);

  const listeners = new Set<() => void>();
  const emit = () => {
    persist();
    listeners.forEach((l) => l());
  };
  const watch = <T>(get: () => T, cb: (v: T) => void): Unsubscribe => {
    const l = () => cb(get());
    listeners.add(l);
    queueMicrotask(l);
    return () => listeners.delete(l);
  };
  const sessionCbs = new Set<(u: SessionUser | null) => void>();
  const setSession = (u: SessionUser | null) => {
    session = u ? { ...u } : null;
    persist();
    sessionCbs.forEach((cb) => cb(session));
  };
  const me = () => {
    if (!session) throw new Error("Sign in to continue.");
    return session;
  };
  const owner = () => {
    if (!me().isOwner) throw new Error("Only the owner can do this.");
  };
  const wait = () => new Promise((r) => setTimeout(r, 350));
  const totals = (date: string): NightTotals => {
    let stops = 0, bags = 0;
    for (const b of bookings.values()) if (b.serviceDate === date && ["pending_payment", "confirmed", "in_progress", "completed"].includes(b.status)) { stops++; bags += b.bagCount; }
    return { stops, bags };
  };
  const refundBooking = (b: Booking, cents: number) => {
    b.amountRefundedCents = Math.min(b.price.totalCents, b.amountRefundedCents + cents);
    b.refundState = b.amountRefundedCents >= b.price.totalCents ? "full" : "partial";
  };

  return {
    mode: "demo",

    onSession(cb) {
      sessionCbs.add(cb);
      queueMicrotask(() => cb(session));
      return () => sessionCbs.delete(cb);
    },
    async signIn(email) {
      await wait();
      const u = [...users.values()].find((x) => x.email.toLowerCase() === email.trim().toLowerCase());
      if (!u) throw new Error("No account with that email. In the demo, use one of the demo accounts.");
      setSession(u);
    },
    async signUp(input: SignUpInput) {
      await wait();
      if (!input.ageConfirmed) throw new Error("You must be 18 or older to create an account.");
      if ([...users.values()].some((u) => u.email === input.email)) throw new Error("An account with that email already exists.");
      const u: SessionUser = { uid: id("demo-user"), email: input.email, name: input.name, phone: input.phone, isOwner: false, registrationTermsVersion: input.acceptedTermsVersion };
      users.set(u.uid, u);
      setSession(u);
    },
    async signOut() {
      setSession(null);
    },
    async sendPasswordReset() {
      await wait();
    },
    async acceptRegistrationTerms(version, ageConfirmed) {
      if (!ageConfirmed) throw new Error("You must be 18 or older to use Trash Lads.");
      const u = users.get(me().uid)!;
      u.registrationTermsVersion = version;
      setSession(u);
    },
    async deleteAccount(password) {
      await wait();
      const u = me();
      if (u.isOwner) throw new Error("The owner account can't be deleted from the app.");
      if (!password) throw new Error("That password isn't right. Try again.");
      const open = [...bookings.values()].filter((b) => b.uid === u.uid && ["pending_payment", "confirmed", "in_progress"].includes(b.status));
      if (open.length) throw new Error(`You have ${open.length} upcoming pickup${open.length === 1 ? "" : "s"}. Cancel ${open.length === 1 ? "it" : "them"} in My Pickups first, or contact support.`);
      for (const b of bookings.values()) if (b.uid === u.uid) { b.contact = { name: "Deleted customer", phone: "", email: "" }; b.instructions = ""; }
      users.delete(u.uid);
      setSession(null);
    },
    async updateProfile(patch) {
      await wait();
      const u = users.get(me().uid)!;
      Object.assign(u, { ...(patch.name !== undefined ? { name: patch.name } : {}), ...(patch.phone !== undefined ? { phone: patch.phone } : {}), ...(patch.defaults ? { defaults: patch.defaults } : {}), ...(patch.emailPrefs ? { emailPrefs: patch.emailPrefs } : {}) });
      setSession(u);
    },

    async listProperties() {
      return PROPERTIES.filter((p) => p.approved && p.enabled);
    },
    async nightTotals(dates) {
      return Object.fromEntries(dates.map((d) => [d, totals(d)]));
    },

    watchMyBookings(cb) {
      return watch(() => [...bookings.values()].filter((b) => b.uid === session?.uid && b.status !== "expired").sort((a, b) => b.serviceDate.localeCompare(a.serviceDate)), cb);
    },
    watchBooking(bid, cb) {
      return watch(() => (bookings.get(bid) ? { ...bookings.get(bid)! } : null), cb);
    },
    async getBooking(bid) {
      return bookings.get(bid) ?? null;
    },
    async cancelBooking(bid) {
      await wait();
      const b = bookings.get(bid);
      if (!b || b.uid !== me().uid) throw new Error("Booking not found.");
      if (b.status !== "confirmed") throw new Error("This pickup can't be canceled.");
      if (!canCancel(b.serviceDate)) return { canceled: false, reason: "cutoff-passed" };
      b.status = "canceled";
      refundBooking(b, b.price.totalCents);
      emit();
      return { canceled: true };
    },
    async rescheduleBooking(bid, serviceDate) {
      await wait();
      const b = bookings.get(bid);
      if (!b || b.uid !== me().uid) throw new Error("Pickup not found.");
      if (b.status !== "confirmed") throw new Error("Only booked pickups that haven't started can be rescheduled.");
      if (!canCancel(b.serviceDate)) throw new Error("It's past 5 PM on your pickup day. Send a request from Help and we'll review it.");
      if (b.serviceDate === serviceDate) throw new Error("Pick a different night.");
      if (!bookableDates(new Date(), new Set(), closedNights).some((d) => d.date === serviceDate && d.available)) throw new Error("That night isn't available. Choose another night.");
      b.reschedules = [...(b.reschedules ?? []), { from: b.serviceDate, to: serviceDate, at: new Date().toISOString() }];
      b.serviceDate = serviceDate;
      emit();
    },
    async requestRefund(bookingId, reason) {
      await wait();
      const b = bookings.get(bookingId);
      if (!b || b.uid !== me().uid) throw new Error("Booking not found.");
      if ([...refunds.values()].some((r) => r.bookingId === bookingId && (r.status === "pending_review" || r.status === "approved"))) throw new Error("There's already a refund request for this pickup.");
      const r: RefundRequest = { id: id("rr"), bookingId, uid: b.uid, origin: "customer_exception", reason, requestedCents: b.price.totalCents - b.amountRefundedCents, status: "pending_review", createdAt: new Date().toISOString() };
      refunds.set(r.id, r);
      emit();
    },
    watchMyRefundRequests(cb) {
      return watch(() => [...refunds.values()].filter((r) => r.uid === session?.uid), cb);
    },

    async createSupportRequest(input) {
      await wait();
      const u = me();
      const r: SupportRequest = { id: id("sr"), uid: u.uid, ...input, contactName: u.name, contactEmail: u.email, status: "open", createdAt: new Date().toISOString() };
      support.set(r.id, r);
      emit();
      return r.id;
    },
    watchMySupport(cb) {
      return watch(() => [...support.values()].filter((r) => r.uid === session?.uid).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), cb);
    },

    async previewDiscount(code, bagCount, boxes, moveOut) {
      await wait();
      const d = demoCheckCode(code);
      return { code: d.code, description: d.description, price: { ...price(bagCount, d, !!boxes), ...(moveOut ? { moveOut: true } : {}) } };
    },
    async ownerListDiscounts() {
      owner();
      await wait();
      return [...demoDiscounts.values()].map((d) => ({ ...d })).sort((a, b) => a.code.localeCompare(b.code));
    },
    async ownerSaveDiscount(d) {
      owner();
      await wait();
      demoDiscounts.set(d.code, { ...d });
    },
    async demoCheckout(draft: BookingDraft, opts) {
      await new Promise((r) => setTimeout(r, 900));
      const u = me();
      const disc = opts.discountCode ? demoCheckCode(opts.discountCode) : undefined;
      const t = totals(draft.serviceDate);
      if (t.stops + 1 > CAPACITY.maxStopsPerNight || t.bags + draft.bagCount > CAPACITY.maxBagsPerNight) throw new Error("That night is full. Choose another night.");
      const dupe = [...bookings.values()].some((b) => b.uid === u.uid && b.serviceDate === draft.serviceDate && b.propertyId === draft.propertyId && b.unitLabel === draft.unitLabel.toUpperCase() && ["confirmed", "in_progress", "completed"].includes(b.status));
      if (dupe) throw new Error("You already have a pickup booked for this unit that night. Check My Pickups.");
      if (draft.moveOut && [...bookings.values()].filter((x) => x.moveOut && x.serviceDate === draft.serviceDate && ["confirmed", "in_progress", "completed"].includes(x.status)).length >= 2) {
        throw new Error("Move-out cleanouts are full that night. Choose another night.");
      }
      const prop = PROPERTIES.find((p) => p.id === draft.propertyId);
      const known = prop?.buildings?.find((x) => x.label === draft.buildingLabel)?.units?.includes(draft.unitLabel.toUpperCase()) ?? false;
      const b: Booking = {
        id: `bk_${Math.random().toString(36).slice(2, 10)}`, uid: u.uid, propertyId: draft.propertyId, buildingLabel: draft.buildingLabel ?? "", unitLabel: draft.unitLabel.toUpperCase(),
        locationUnverified: !known, serviceDate: draft.serviceDate, bagCount: draft.bagCount, instructions: draft.instructions, contact: draft.contact, price: price(draft.bagCount, disc, !!draft.boxes), boxes: !!draft.boxes, ...(draft.moveOut ? { moveOut: true } : {}),
        status: "confirmed", paidAt: new Date().toISOString(), amountRefundedCents: 0, refundState: "none", createdAt: new Date().toISOString(),
      };
      if (disc) disc.redemptions = (disc.redemptions ?? 0) + 1;
      bookings.set(b.id, b);
      emit();
      return b.id;
    },

    watchRange(from, to, cb) {
      return watch(() => [...bookings.values()].filter((b) => b.serviceDate >= from && b.serviceDate <= to).map((b) => ({ ...b })), cb);
    },
    watchNight(date, cb) {
      return watch(() => [...bookings.values()].filter((b) => b.serviceDate === date).map((b) => ({ ...b })), cb);
    },
    async ownerCompleteWithPhoto(bid, photo) {
      owner();
      await wait();
      const b = bookings.get(bid)!;
      if (!photo.startsWith("data:image/jpeg")) throw new Error("Take a photo of the pickup to complete this stop.");
      demoPhotos.set(bid, photo);
      const now = new Date();
      b.status = "completed";
      b.completedAt = now.toISOString();
      b.photo = { takenAt: now.toISOString(), expiresAt: new Date(now.getTime() + 30 * 86_400_000).toISOString(), bytes: Math.round(photo.length * 0.75) };
      emit();
    },
    async getPickupPhoto(bid) {
      await wait();
      return demoPhotos.get(bid) ?? null;
    },
    async ownerSetStatus(bid, status: BookingStatus, note) {
      owner();
      await wait();
      const b = bookings.get(bid)!;
      if (status === "missed" && !note) throw new Error("Add a short note on why the pickup was missed.");
      if (status === "completed") throw new Error("Take a photo of the pickup to complete this stop.");
      b.status = status;
      if (note) b.ownerNote = note;
      emit();
    },
    async ownerCancel(bid, refund) {
      owner();
      await wait();
      const b = bookings.get(bid)!;
      if (b.status !== "confirmed") throw new Error(`This pickup is ${b.status.replace("_", " ")}, so it can't be canceled.`);
      Object.assign(b, { status: "canceled", canceledAt: new Date().toISOString(), canceledBy: "owner" });
      emit();
      if (refund && b.paidAt && b.price.totalCents - b.amountRefundedCents > 0) await this.ownerRefund(bid, "Canceled by owner");
    },
    watchCanceledAndRefunded(cb) {
      return watch(() => [...bookings.values()].filter((b) => b.status === "canceled" || b.refundState !== "none").map((b) => ({ ...b })), cb);
    },
    async ownerStartNight(date) {
      owner();
      await wait();
      let n = 0;
      for (const b of bookings.values()) if (b.serviceDate === date && b.status === "confirmed") { b.status = "in_progress"; n++; }
      emit();
      return n;
    },
    watchRefundQueue(cb) {
      return watch(() => [...refunds.values()], cb);
    },
    async ownerReviewRefund(rid, decision, amountCents, note) {
      owner();
      await wait();
      const r = refunds.get(rid)!;
      const b = bookings.get(r.bookingId)!;
      if (decision === "deny") {
        if (!note || note.trim().length < 5) throw new Error("Add a short reason for the resident.");
        r.status = "denied";
        r.reviewNote = note;
      } else {
        const max = b.price.totalCents - b.amountRefundedCents;
        const amt = amountCents ?? max;
        if (amt <= 0 || amt > max) throw new Error(`The most you can refund is $${(max / 100).toFixed(2)}.`);
        r.status = "refunded";
        r.approvedCents = amt;
        r.reviewNote = note;
        refundBooking(b, amt);
      }
      emit();
    },
    async ownerRefund(bid, reason, amountCents) {
      owner();
      await wait();
      const b = bookings.get(bid)!;
      const max = b.price.totalCents - b.amountRefundedCents;
      const amt = amountCents ?? max;
      reason = reason.trim() || "Refunded by owner";
      if (amt <= 0 || amt > max) throw new Error(`The most you can refund is $${(max / 100).toFixed(2)}.`);
      const r: RefundRequest = { id: id("rr"), bookingId: bid, uid: b.uid, origin: "owner", reason, requestedCents: amt, approvedCents: amt, status: "refunded", createdAt: new Date().toISOString() };
      refunds.set(r.id, r);
      refundBooking(b, amt);
      emit();
    },
    async pushStatus() {
      return demoPush ? "on" : "off";
    },
    async enablePush() {
      await wait();
      demoPush = true;
    },
    async disablePush() {
      await wait();
      demoPush = false;
    },
    async ownerAnnounceNearby(propertyId) {
      owner();
      await wait();
      const p = PROPERTIES.find((x) => x.id === propertyId);
      if (!p || !p.enabled) throw new Error("That community isn't taking bookings.");
      const last = demoAnnounced.get(propertyId);
      if (last && Date.now() - last < 30 * 60_000) {
        const mins = Math.floor((Date.now() - last) / 60_000);
        throw new Error(`You let ${p.name} know ${mins === 0 ? "just now" : `${mins} min ago`}. You can send again in ${30 - mins} min.`);
      }
      demoAnnounced.set(propertyId, Date.now());
      return { community: p.name, people: 14, devices: 9, pushSent: 9, pushFailed: 0, textsWanted: 4, textsSent: 4, textsFailed: 0, textsReady: true };
    },
    async ownerListCustomers() {
      owner();
      await wait();
      const extra = [
        { uid: "demo-a", name: "Alicia Moreno", email: "alicia@example.com", phone: "5550100201", defaultPropertyId: "sample-commons", defaultBuildingLabel: "Building A", defaultUnitLabel: "112" },
        { uid: "demo-b", name: "Devon Price", email: "devon@example.com", phone: "5550100202", defaultPropertyId: "example-lofts", defaultBuildingLabel: "North", defaultUnitLabel: "3C" },
        { uid: "demo-c", name: "Marcus Bell", email: "marcus@example.com", phone: "5550100203" },
        { uid: "demo-neighbor-5", name: "Neighbor 5", email: "neighbor5@trashlads.test", phone: "5550100205", defaultPropertyId: "sample-commons" },
      ];
      const fromSession = [...users.values()].map((u) => ({
        uid: u.uid, name: u.name, email: u.email, phone: u.phone,
        defaultPropertyId: u.defaults?.propertyId, defaultBuildingLabel: u.defaults?.buildingLabel, defaultUnitLabel: u.defaults?.unitLabel,
      }));
      return buildCustomerList([...fromSession, ...extra], [...bookings.values()], Object.fromEntries(PROPERTIES.map((p) => [p.id, p.name])), [OWNER.uid]);
    },
    async ownerListProperties() {
      owner();
      await wait();
      return PROPERTIES.map((p) => ({ ...p })).sort((a, b) => a.name.localeCompare(b.name));
    },
    async ownerSaveProperty(p: PropertyInput) {
      owner();
      await wait();
      const problem = checkCommunity(p.name, p.placementStartMinutes, p.address);
      if (problem) throw new Error(problem);
      const existing = p.id ? PROPERTIES.find((x) => x.id === p.id) : undefined;
      if (existing) {
        Object.assign(existing, { name: p.name.trim(), address: (p.address ?? "").trim(), placementStartMinutes: p.placementStartMinutes, enabled: p.enabled });
        return existing.id;
      }
      let id = slugFor(p.name);
      for (let i = 2; PROPERTIES.some((x) => x.id === id); i++) id = `${slugFor(p.name)}-${i}`;
      PROPERTIES.push({ id, name: p.name.trim(), address: (p.address ?? "").trim(), placementStartMinutes: p.placementStartMinutes, enabled: p.enabled, approved: true, buildings: [] });
      return id;
    },
    async countVisit() { /* demo: nothing to count */ },
    async ownerUndoVisit() { /* demo: nothing to count */ },
    async ownerVisits(days) {
      owner();
      await wait();
      // Sample numbers so the screen can be seen in demo mode.
      return Array.from({ length: Math.min(days, 10) }, (_, i) => {
        const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
        const v = [14, 9, 22, 6, 11, 3, 0, 8, 5, 2][i];
        return { date: d, visitors: v, returning: Math.floor(v / 3), sources: { flyer: Math.ceil(v / 2), direct: Math.floor(v / 3), google: v - Math.ceil(v / 2) - Math.floor(v / 3) } };
      });
    },

    async ownerGetPropertyContact(id) {
      owner();
      return structuredClone(demoContacts.get(id) ?? null);
    },
    async ownerSavePropertyContact(id, c) {
      owner();
      await wait();
      const email = (c.email ?? "").trim();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email for the property manager.");
      demoContacts.set(id, { ...demoContacts.get(id), name: (c.name ?? "").trim(), email });
    },
    async ownerPropertyReport(propertyId, month) {
      owner();
      await wait();
      const p = PROPERTIES.find((x) => x.id === propertyId);
      const c = demoContacts.get(propertyId);
      return { report: buildPropertyReport(propertyId, p?.name ?? propertyId, month, [...bookings.values()]), contact: c ? { name: c.name, email: c.email } : null, lastSentAt: c?.sent?.[month] };
    },
    async ownerSendPropertyReport(propertyId, month) {
      owner();
      await wait();
      const c = demoContacts.get(propertyId);
      if (!c?.email) throw new Error("Add the property manager's email to this community first (Communities → Edit).");
      const sentAt = new Date().toISOString();
      demoContacts.set(propertyId, { ...c, sent: { ...(c.sent ?? {}), [month]: sentAt } });
      return { sentTo: c.email, sentAt };
    },

    watchFeatures(cb) {
      return watch(() => ({ ...features }), cb);
    },
    async ownerSetFeature(name, on) {
      owner();
      await wait();
      features[name] = on;
      emit();
    },
    watchMyRepeatPlan(cb) {
      return watch(() => (session ? structuredClone(repeatPlans.get(session.uid) ?? null) : null), cb);
    },
    watchRepeatPlans(cb) {
      return watch(() => [...repeatPlans.values()].map((p) => structuredClone(p)), cb);
    },
    async repeatStartSetup() {
      me();
      if (!features.repeatPickups) throw new Error("Repeat pickups aren't available yet.");
      await wait();
      return { clientSecret: "demo" };
    },
    async repeatSave(input) {
      const u = me();
      await wait();
      if (!features.repeatPickups) throw new Error("Repeat pickups aren't available yet.");
      if (!input.weekdays.length) throw new Error("Choose at least one night.");
      const existing = repeatPlans.get(u.uid);
      if (!input.setupIntentId && !existing) throw new Error("Add a card for repeat pickups.");
      const priceChanged = !existing || existing.bagCount !== input.bagCount || !!existing.boxes !== !!input.boxes;
      if ((input.setupIntentId || priceChanged) && input.consentVersion !== REPEAT.consentVersion) throw new Error("Agree to the repeat pickup authorization to continue.");
      const now = new Date().toISOString();
      repeatPlans.set(u.uid, {
        uid: u.uid,
        status: input.setupIntentId || !existing ? "active" : existing.status,
        pausedReason: input.setupIntentId ? undefined : existing?.pausedReason,
        weekdays: [...input.weekdays].sort(),
        propertyId: input.propertyId, buildingLabel: input.buildingLabel ?? "", unitLabel: input.unitLabel.toUpperCase(),
        bagCount: input.bagCount, boxes: !!input.boxes, instructions: input.instructions, contact: input.contact,
        card: input.setupIntentId ? { brand: "visa", last4: "4242" } : existing?.card,
        skipDates: existing?.skipDates ?? [],
        consecutiveFailures: input.setupIntentId ? 0 : existing?.consecutiveFailures ?? 0,
        consent: input.consentVersion
          ? { version: REPEAT.consentVersion, text: repeatConsentText(totalFor(input.bagCount, input.boxes)), acceptedAt: now }
          : existing!.consent,
        createdAt: existing?.createdAt ?? now, updatedAt: now,
      });
      emit();
    },
    async repeatPause() {
      const p = repeatPlans.get(me().uid);
      if (!p) throw new Error("You don't have repeat pickups set up.");
      await wait();
      Object.assign(p, { status: "paused", pausedReason: "customer", updatedAt: new Date().toISOString() });
      emit();
    },
    async repeatResume() {
      const p = repeatPlans.get(me().uid);
      if (!p) throw new Error("You don't have repeat pickups set up.");
      await wait();
      Object.assign(p, { status: "active", pausedReason: undefined, consecutiveFailures: 0, updatedAt: new Date().toISOString() });
      emit();
    },
    async repeatStop() {
      await wait();
      repeatPlans.delete(me().uid);
      emit();
    },
    async repeatSkip(date, skip) {
      const p = repeatPlans.get(me().uid);
      if (!p) throw new Error("You don't have repeat pickups set up.");
      if (date < firstChangeableDate()) throw new Error("That night is already booked. Cancel it from My Pickups instead.");
      await wait();
      const set = new Set(p.skipDates);
      if (skip) set.add(date); else set.delete(date);
      p.skipDates = [...set].sort();
      emit();
    },

    async repeatHold(from, to) {
      const p = repeatPlans.get(me().uid);
      if (!p) throw new Error("You don't have repeat pickups set up.");
      if (to < from) throw new Error("The last night has to be on or after the first.");
      if (from < firstChangeableDate()) throw new Error("Holds start after tomorrow's pickup is booked (noon). For tomorrow, cancel the pickup from My Pickups.");
      await wait();
      p.holds = [...(p.holds ?? []), { from, to }].sort((a, b) => a.from.localeCompare(b.from));
      emit();
    },
    async repeatRemoveHold(from, to) {
      const p = repeatPlans.get(me().uid);
      if (!p) return;
      await wait();
      p.holds = (p.holds ?? []).filter((h) => !(h.from === from && h.to === to));
      emit();
    },

    watchClosedNights(cb) {
      return watch(() => ({ ...closedNights }), cb);
    },
    async ownerSetClosedNight(date, reason) {
      owner();
      await wait();
      if (reason === null) delete closedNights[date];
      else closedNights[date] = reason.trim().slice(0, 40) || "Closed";
      emit();
    },
    async ownerDeleteProperty(pid: string) {
      owner();
      await wait();
      const prop = PROPERTIES.find((x) => x.id === pid);
      if (!prop) return;
      const today = easternNow().date;
      const upcoming = [...bookings.values()].filter((b) => b.propertyId === pid && UPCOMING_STATUSES.includes(b.status) && b.serviceDate >= today).length;
      if (upcoming) throw new Error(deleteBlockedMessage(prop.name, upcoming));
      Object.assign(prop, { deleted: true, enabled: false, deletedAt: new Date().toISOString() });
    },
    async listPublicReviews() {
      await wait();
      return [...reviews.values()].filter((r) => r.status === "approved").sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    watchMyReviews(cb) {
      return watch(() => [...reviews.values()].filter((r) => r.uid === session?.uid), cb);
    },
    async submitReview(bookingId, rating, comment) {
      const u = me();
      await wait();
      const b = bookingId ? bookings.get(bookingId) : null;
      if (bookingId && (!b || b.uid !== u.uid)) throw new Error("Pickup not found.");
      if (b && b.status !== "completed") throw new Error("You can review a pickup once it's done.");
      const rid = b ? b.id : `general-${u.uid}`;
      const parts = (u.name ?? "").trim().split(/\s+/).filter(Boolean);
      const name = parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0] ?? "A Trash Lads customer";
      const now = new Date().toISOString();
      const prev = reviews.get(rid);
      reviews.set(rid, { id: rid, bookingId: b ? b.id : "", uid: u.uid, propertyId: b ? b.propertyId : "", displayName: name, rating: rating as Review["rating"],
        comment: comment.trim(), status: "pending", createdAt: prev?.createdAt ?? now, updatedAt: now });
      emit();
    },
    watchReviews(cb) {
      return watch(() => [...reviews.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), cb);
    },
    async ownerSetReview(bookingId, status) {
      owner();
      await wait();
      const r = reviews.get(bookingId);
      if (r) { r.status = status; r.updatedAt = new Date().toISOString(); }
      emit();
    },
    watchSupportQueue(cb) {
      return watch(() => [...support.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), cb);
    },
    async ownerUpdateSupport(sid, status, note) {
      owner();
      await wait();
      const r = support.get(sid)!;
      r.status = status;
      if (note !== undefined) r.ownerNote = note;
      emit();
    },
  };
}

export const DEMO_ACCOUNTS = { resident: RESIDENT.email, owner: OWNER.email };
