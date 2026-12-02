import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { clock, money, PRICING, SCHEDULE, TERMS } from "../data/rules";

/**
 * The Trash Lads Terms and Conditions, version 1.0, effective December 2, 2026.
 * Approved by the owner's lawyer (owner confirmed Dec 2, 2026). Don't change the wording in
 * the full terms without the lawyer's review. After a material change: copy this component
 * to keep the old version, update the text, bump TERMS in functions/src/config.ts and
 * web/src/data/rules.ts, and customers will be asked to accept again before their next booking.
 */
export function TermsAndConditions() {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  return (
    <article className="card pad stack terms" style={{ maxWidth: 760 }}>
      <header>
        <h1 className="page-title">Trash Lads Terms and Conditions</h1>
        <p className="muted">Version {TERMS.documentVersion}, effective {TERMS.effectiveDate}</p>
      </header>

      <section className="terms-glance" aria-labelledby="glance-h">
        <h2 id="glance-h" className="sec-title">At a glance</h2>
        <ul>
          <li><strong>What we do:</strong> pick up tied bags from outside your door, weeknights {clock(SCHEDULE.windowStartMinutes)} to {clock(SCHEDULE.windowEndMinutes)}.</li>
          <li><strong>Price:</strong> {money(PRICING.baseFeeCents)} plus {money(PRICING.perBagCents)} a bag, up to 3 bags. You pay when you book.</li>
          <li><strong>Cancel</strong> before {clock(SCHEDULE.cancelCutoffMinutes)} on your pickup date for a full refund.</li>
          <li><strong>We don't take</strong> loose trash, boxes, furniture, liquids, hazardous waste or very heavy bags.</li>
          <li><strong>Your card</strong> is handled by Stripe. We never see your full card number, and we don't sell your information.</li>
        </ul>
        <p className="muted small">This summary is to help you find your way. The full terms below are what apply.</p>
      </section>

      <section aria-labelledby="account-h" className="stack">
        <h2 id="account-h" className="terms-part">Part 1: Account terms</h2>
        <h3 className="sec-title">Your account</h3>
        <p>You need an account to book pickups. Keep your password private and your contact details current, because we use them to reach you about your pickups.</p>
        <h3 className="sec-title">Payments</h3>
        <p>Payments are processed by Stripe. Trash Lads never sees or stores your full card number. If you choose to save a card, Stripe keeps it and we only charge it when you book.</p>
        <h3 className="sec-title">Your information</h3>
        <p>We use your name, phone, email and pickup location to provide the service and contact you about it. We don't sell your information.</p>
        <h3 className="sec-title">Closing your account</h3>
        <p>Contact us through Help to close your account. Saved cards are removed when it's closed.</p>
      </section>

      <section id="service" aria-labelledby="service-h" className="stack">
        <h2 id="service-h" className="terms-part">Part 2: Pickup service terms</h2>
        <h3 className="sec-title">The service</h3>
        <p>On the night you book, Monday to Friday, a Trash Lad collects tied bags from outside your door between {clock(SCHEDULE.windowStartMinutes)} and {clock(SCHEDULE.windowEndMinutes)} and takes them to your community's dumpster. There's no exact arrival time.</p>
        <h3 className="sec-title">Price</h3>
        <p>{money(PRICING.baseFeeCents)} per pickup plus {money(PRICING.perBagCents)} a bag, up to 3 bags, plus any tax that applies. You pay when you book, and the booking is confirmed once payment goes through.</p>
        <h3 className="sec-title">Your part</h3>
        <p>Put tied bags right outside your door, no earlier than your community's start time (usually {clock(SCHEDULE.defaultPlacementStartMinutes)}) and by {clock(SCHEDULE.windowStartMinutes)}. We can't take loose trash, boxes, furniture, liquids, hazardous waste, or bags over about 30 lb, and we leave anything unsafe behind.</p>
        <h3 className="sec-title">Cancellations and refunds</h3>
        <p>Cancel in My Pickups before {clock(SCHEDULE.cancelCutoffMinutes)} on the pickup date for a full refund. After that, you can request a refund and the owner will review it. If we miss a pickup that was set out correctly, we'll refund it.</p>
      </section>
    </article>
  );
}
