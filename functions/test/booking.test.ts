import { describe, expect, it } from "vitest";
import { CAPACITY, PRIVACY, TERMS } from "../src/config";
import { createBookingPayment, expireHolds } from "../src/services/booking";
import { acceptRegistrationTerms } from "../src/services/terms";
import { addUser, bookingRequest, setup } from "./fakes";

describe("createBookingPayment: server-side checks", () => {
  it("creates a held booking and a PaymentIntent for the server's price", async () => {
    const { ctx, store, gateway, resident } = setup();
    const res = await createBookingPayment(ctx, resident, bookingRequest({ bagCount: 3, price: 1, totalCents: 1 }));
    expect(res.price.totalCents).toBe(1400);
    const b = store.bookings.get(res.bookingId)!;
    expect(b.status).toBe("pending_payment");
    expect(b.paidAt).toBeUndefined();
    const pi = gateway.intents.get(b.paymentIntentId!)!;
    expect(pi.amount).toBe(1400);
    expect(pi.currency).toBe("usd");
    expect(pi.customerId).toBe(store.users.get(resident.uid)!.stripeCustomerId);
    expect(pi.setupFutureUsage).toBe(false);
    expect(store.nights.get("2026-11-24")).toEqual({ stops: 1, bags: 3 });
  });

  it("refuses a night the owner closed from the app", async () => {
    const { ctx, store, resident } = setup();
    store.closedNights = { "2026-11-24": "Weather" };
    await expect(createBookingPayment(ctx, resident, bookingRequest())).rejects.toMatchObject({ reason: "date-closed" });
    expect(store.bookings.size).toBe(0);
  });

  it("requires current registration terms, accepted through the server", async () => {
    const { ctx, store } = setup();
    const newbie = addUser(store, "u_new", false);
    await expect(createBookingPayment(ctx, newbie, bookingRequest())).rejects.toMatchObject({ reason: "registration-terms-required" });
    await expect(acceptRegistrationTerms(ctx, newbie, "2020-01-01", true)).rejects.toMatchObject({ reason: "terms-outdated" });
    await acceptRegistrationTerms(ctx, newbie, TERMS.registrationTermsVersion, true);
    await expect(createBookingPayment(ctx, newbie, bookingRequest())).resolves.toBeTruthy();
  });

  it("records the Privacy Policy agreement at sign-up, and rejects an outdated version", async () => {
    const { ctx, store } = setup();
    const newbie = addUser(store, "u_priv", false);
    await expect(acceptRegistrationTerms(ctx, newbie, TERMS.registrationTermsVersion, true, "0.9")).rejects.toMatchObject({ reason: "privacy-outdated" });
    await acceptRegistrationTerms(ctx, newbie, TERMS.registrationTermsVersion, true, PRIVACY.version);
    const mine = store.acceptances.filter((a) => a.uid === "u_priv");
    expect(mine.map((a) => a.documentType)).toEqual(["terms_and_conditions", "privacy_policy"]);
    expect(mine[1]).toMatchObject({ documentVersion: PRIVACY.version, statement: "I have read and agree to the Trash Lads Privacy Policy." });
  });

  it("keeps a permanent record of each terms acceptance, with the order for checkouts", async () => {
    const { ctx, store } = setup();
    const newbie = addUser(store, "u_rec", false);
    await acceptRegistrationTerms(ctx, newbie, TERMS.registrationTermsVersion, true);
    const req = bookingRequest();
    const { bookingId } = await createBookingPayment(ctx, newbie, req);
    await createBookingPayment(ctx, newbie, req); // a retry of the same checkout
    const mine = store.acceptances.filter((a) => a.uid === "u_rec");
    expect(mine).toHaveLength(2);
    expect(mine[0]).toMatchObject({
      documentType: "terms_and_conditions", documentVersion: TERMS.documentVersion,
      statement: "I have read and agree to the Trash Lads Terms and Conditions. I am 18 years of age or older.",
      ageConfirmed: true,
    });
    expect(mine[1]).toMatchObject({
      documentType: "service_terms", documentVersion: TERMS.documentVersion, orderId: bookingId,
      statement: "I agree to the applicable Trash Lads service terms, cancellation policy, and refund policy.",
    });
    expect(Date.parse(mine[1].acceptedAt)).not.toBeNaN();
  });

  it("requires confirming 18 or older with the terms", async () => {
    const { ctx, store } = setup();
    const kid = addUser(store, "u_age", false);
    await expect(acceptRegistrationTerms(ctx, kid, TERMS.registrationTermsVersion)).rejects.toMatchObject({ reason: "age-required" });
    await expect(acceptRegistrationTerms(ctx, kid, TERMS.registrationTermsVersion, "yes")).rejects.toMatchObject({ reason: "age-required" });
    expect(store.acceptances.filter((a) => a.uid === "u_age")).toHaveLength(0);
    await expect(createBookingPayment(ctx, kid, bookingRequest())).rejects.toMatchObject({ reason: "registration-terms-required" });
  });

  it("asks customers who accepted an older version to accept the current one", async () => {
    const { ctx, store } = setup();
    const old = addUser(store, "u_old", true);
    store.users.get("u_old")!.registrationTerms = { version: "1.1", acceptedAt: "2026-12-02T17:01:32Z" };
    await expect(createBookingPayment(ctx, old, bookingRequest())).rejects.toMatchObject({ reason: "registration-terms-required" });
    await expect(acceptRegistrationTerms(ctx, old, "1.1", true)).rejects.toMatchObject({ reason: "terms-outdated" });
    await acceptRegistrationTerms(ctx, old, TERMS.registrationTermsVersion, true);
    await expect(createBookingPayment(ctx, old, bookingRequest())).resolves.toBeTruthy();
  });

  it("requires the separate service terms and the placement rules", async () => {
    const { ctx, resident } = setup();
    await expect(createBookingPayment(ctx, resident, bookingRequest({ acceptedServiceTermsVersion: undefined }))).rejects.toMatchObject({ reason: "service-terms-required" });
    await expect(createBookingPayment(ctx, resident, bookingRequest({ acceptedServiceTermsVersion: "old" }))).rejects.toMatchObject({ reason: "service-terms-required" });
    await expect(createBookingPayment(ctx, resident, bookingRequest({ acceptedPlacementPolicy: false }))).rejects.toMatchObject({ reason: "placement-policy-required" });
  });

  it("refuses communities that aren't approved or don't exist", async () => {
    const { ctx, resident } = setup();
    await expect(createBookingPayment(ctx, resident, bookingRequest({ propertyId: "placeholder-pointe" }))).rejects.toMatchObject({ reason: "property-not-served" });
    await expect(createBookingPayment(ctx, resident, bookingRequest({ propertyId: "nowhere" }))).rejects.toMatchObject({ reason: "property-not-served" });
  });

  it("rejects bad bag counts, dates and contact details", async () => {
    const { ctx, resident } = setup();
    await expect(createBookingPayment(ctx, resident, bookingRequest({ bagCount: 4 }))).rejects.toThrow(/1, 2 or 3/);
    await expect(createBookingPayment(ctx, resident, bookingRequest({ serviceDate: "2026-11-28" }))).rejects.toMatchObject({ reason: "date-weekend" });
    await expect(createBookingPayment(ctx, resident, bookingRequest({ contact: { name: "A B", phone: "12345" } }))).rejects.toThrow(/10-digit/);
    await expect(createBookingPayment(ctx, resident, bookingRequest({ unitLabel: "<script>" }))).rejects.toThrow(/unit/);
  });

  it("flags units the community hasn't listed, for the owner to check", async () => {
    const { ctx, store, resident } = setup();
    const known = await createBookingPayment(ctx, resident, bookingRequest());
    const other = addUser(store, "u_two", true);
    const unknown = await createBookingPayment(ctx, other, bookingRequest({ unitLabel: "999" }));
    expect(store.bookings.get(known.bookingId)!.locationUnverified).toBe(false);
    expect(store.bookings.get(unknown.bookingId)!.locationUnverified).toBe(true);
  });

  it("enforces stop capacity per night", async () => {
    const { ctx, store } = setup();
    for (let i = 0; i < CAPACITY.maxStopsPerNight; i++) {
      const u = addUser(store, `u_${i}`, true);
      await createBookingPayment(ctx, u, bookingRequest({ unitLabel: `${100 + i}`, bagCount: 1 }));
    }
    const late = addUser(store, "u_late", true);
    await expect(createBookingPayment(ctx, late, bookingRequest({ unitLabel: "500", bagCount: 1 }))).rejects.toMatchObject({ reason: "night-full" });
    expect(store.nights.get("2026-11-24")!.stops).toBe(CAPACITY.maxStopsPerNight);
  });

  it("closes a night once it reaches its booking limit", async () => {
    const { ctx, store } = setup();
    expect(CAPACITY.maxStopsPerNight).toBe(300);
    for (let i = 0; i < CAPACITY.maxStopsPerNight; i++) {
      const u = addUser(store, `u_${i}`, true);
      await createBookingPayment(ctx, u, bookingRequest({ unitLabel: `${1000 + i}`, bagCount: 3 }));
    }
    const late = addUser(store, "u_late", true);
    await expect(createBookingPayment(ctx, late, bookingRequest({ unitLabel: "500", bagCount: 1 }))).rejects.toMatchObject({ reason: "night-full" });
  });

  it("lets different accounts book the same unit on the same night", async () => {
    const { ctx, store, resident } = setup();
    await createBookingPayment(ctx, resident, bookingRequest());
    const roommate = addUser(store, "u_roommate", true);
    await expect(createBookingPayment(ctx, roommate, bookingRequest())).resolves.toBeTruthy();
  });

  it("stops one account from booking the same unit twice on the same night", async () => {
    const { ctx, resident } = setup();
    await createBookingPayment(ctx, resident, bookingRequest());
    await expect(createBookingPayment(ctx, resident, bookingRequest({ clientRequestId: "second-checkout-0001" }))).rejects.toMatchObject({ reason: "unit-already-booked" });
  });

  it("is idempotent for retries of the same checkout", async () => {
    const { ctx, store, gateway, resident } = setup();
    const req = bookingRequest();
    const a = await createBookingPayment(ctx, resident, req);
    const b = await createBookingPayment(ctx, resident, req);
    expect(b.bookingId).toBe(a.bookingId);
    expect(b.clientSecret).toBe(a.clientSecret);
    expect(gateway.intents.size).toBe(1);
    expect(gateway.customers).toHaveLength(1);
    expect(store.nights.get("2026-11-24")!.stops).toBe(1);
  });

  it("sets up the card for future use only with explicit, current consent", async () => {
    const { ctx, store, gateway, resident } = setup();
    await expect(createBookingPayment(ctx, resident, bookingRequest({ saveCardConsentVersion: "old" }))).rejects.toMatchObject({ reason: "save-card-consent-outdated" });
    const res = await createBookingPayment(ctx, resident, bookingRequest({ saveCardConsentVersion: TERMS.savedCardConsentVersion }));
    const b = store.bookings.get(res.bookingId)!;
    expect(gateway.intents.get(b.paymentIntentId!)!.setupFutureUsage).toBe(true);
    expect(b.saveCardConsent?.version).toBe(TERMS.savedCardConsentVersion);
  });

  it("gives capacity back if Stripe can't create the payment", async () => {
    const { ctx, store, gateway, resident } = setup();
    gateway.failNextPaymentIntent = true;
    await expect(createBookingPayment(ctx, resident, bookingRequest())).rejects.toThrow(/unavailable/);
    expect(store.nights.get("2026-11-24")).toEqual({ stops: 0, bags: 0 });
    expect([...store.bookings.values()][0].status).toBe("expired");
  });
});

describe("expireHolds", () => {
  it("releases unpaid holds after 30 minutes and cancels their PaymentIntents", async () => {
    const { ctx, store, gateway, clock, resident } = setup();
    const res = await createBookingPayment(ctx, resident, bookingRequest());
    expect((await expireHolds(ctx)).expired).toBe(0);
    clock.now = new Date(clock.now.getTime() + 31 * 60_000);
    expect(await expireHolds(ctx)).toEqual({ expired: 1, skipped: 0 });
    const b = store.bookings.get(res.bookingId)!;
    expect(b.status).toBe("expired");
    expect(gateway.intents.get(b.paymentIntentId!)!.status).toBe("canceled");
    expect(store.nights.get("2026-11-24")).toEqual({ stops: 0, bags: 0 });
  });

  it("leaves a hold alone when the payment already went through", async () => {
    const { ctx, store, gateway, clock, resident } = setup();
    const res = await createBookingPayment(ctx, resident, bookingRequest());
    gateway.pay(store.bookings.get(res.bookingId)!.paymentIntentId!);
    clock.now = new Date(clock.now.getTime() + 31 * 60_000);
    expect(await expireHolds(ctx)).toEqual({ expired: 0, skipped: 1 });
    expect(store.bookings.get(res.bookingId)!.status).toBe("pending_payment");
  });
});
