import { useEffect } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { clock, money, PRICING, SCHEDULE, TERMS } from "../data/rules";

/** Prices in effect through version 1.3 ($8 pickup fee), so archived versions show what customers agreed to. */
const OLD_PRICING = { ...PRICING, baseFeeCents: 800 } as const;

/**
 * ARCHIVED: version 1.0 (interim page, live Dec 2, 2026 about 2 AM to 5 PM, accepted by testers).
 * Kept word for word so acceptance records for 1.0 point to the text people actually saw.
 * Replaced by version 1.1 below.
 * Approved by the owner's lawyer (owner confirmed Dec 2, 2026). Don't change the wording in
 * the full terms without the lawyer's review. After a material change: copy this component
 * to keep the old version, update the text, bump TERMS in functions/src/config.ts and
 * web/src/data/rules.ts, and customers will be asked to accept again before their next booking.
 */
function TermsV1_0() {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  return (
    <article className="card pad stack terms" style={{ maxWidth: 760 }}>
      <header>
        <h1 className="page-title">Trash Lads Terms and Conditions</h1>
        <p className="muted">Version 1.0, effective December 2, 2026</p>
        <p className="tl-pay-test" style={{ marginTop: ".75rem" }}>Archived version. Replaced by <Link to="/terms">version {TERMS.documentVersion}</Link> on {TERMS.effectiveDate}.</p>
      </header>

      <section className="terms-glance" aria-labelledby="glance-h">
        <h2 id="glance-h" className="sec-title">At a glance</h2>
        <ul>
          <li><strong>What we do:</strong> pick up tied bags from outside your door, weeknights {clock(SCHEDULE.windowStartMinutes)} to {clock(SCHEDULE.windowEndMinutes)}.</li>
          <li><strong>Price:</strong> {money(OLD_PRICING.baseFeeCents)} plus {money(OLD_PRICING.perBagCents)} a bag, up to 3 bags. You pay when you book.</li>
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
        <p>{money(OLD_PRICING.baseFeeCents)} per pickup plus {money(OLD_PRICING.perBagCents)} a bag, up to 3 bags, plus any tax that applies. You pay when you book, and the booking is confirmed once payment goes through.</p>
        <h3 className="sec-title">Your part</h3>
        <p>Put tied bags right outside your door, no earlier than your community's start time (usually {clock(SCHEDULE.defaultPlacementStartMinutes)}) and by {clock(SCHEDULE.windowStartMinutes)}. We can't take loose trash, boxes, furniture, liquids, hazardous waste, or bags over about 30 lb, and we leave anything unsafe behind.</p>
        <h3 className="sec-title">Cancellations and refunds</h3>
        <p>Cancel in My Pickups before {clock(SCHEDULE.cancelCutoffMinutes)} on the pickup date for a full refund. After that, you can request a refund and the owner will review it. If we miss a pickup that was set out correctly, we'll refund it.</p>
      </section>
    </article>
  );
}

/** /terms shows the current version; /terms/1.0 shows an archived one. */
export function TermsAndConditions() {
  const { version } = useParams();
  if (version === "1.0") return <TermsV1_0 />;
  if (version === "1.1") return <TermsV1_1 />;
  if (version === "1.2") return <TermsV1_2 />;
  if (version === "1.3") return <TermsV1_3 />;
  if (version === "1.4") return <TermsV1_4 />;
  return <TermsV1_5 />;
}

/**
 * CURRENT: version 1.5, effective December 10, 2026. Same as 1.4 except flattened boxes always add $3,
 * like a bag, so boxes on their own are $8 instead of $5 (Sections at a glance and 15), on the owner's
 * instruction (Dec 10, 2026).
 * Version 1.4 (effective December 10, 2026) made the pickup fee $5 instead of $8.
 * Version 1.3 (effective December 10, 2026) moved the same-day request cutoff to 10 PM (Section 6).
 * Version 1.2 (effective December 3, 2026) added flattened cardboard boxes (Sections 14 and 15).
 * Sections 1–9 are the lawyer-approved Trash Lads Terms and Conditions, word for word, except
 * that on the owner's instruction (Dec 2, 2026) the cancellation and rescheduling time is
 * 5 PM instead of 4 PM (Section 6) and the bag weight limit is 30 pounds instead of 25 (Section 5).
 * Sections 10–15 are the account and pickup terms from version 1.0, kept where they don't conflict.
 * Don't change any wording without the lawyer's review. To change it: copy this component as the
 * archived version, bump TERMS in functions/src/config.ts and web/src/data/rules.ts, and add the
 * old version to TermsAndConditions above.
 */
export function TermsV1_5() {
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
          <li><strong>What we do:</strong> pick up your bags from your door, Monday to Friday, {clock(SCHEDULE.windowStartMinutes)} to {clock(SCHEDULE.windowEndMinutes)} Eastern.</li>
          <li><strong>Price:</strong> {money(PRICING.baseFeeCents)} plus {money(PRICING.perBagCents)} a bag, up to 3 bags. You pay when you book.</li>
          <li><strong>Cancel or reschedule</strong> before 5 PM on your pickup day for a full refund.</li>
          <li><strong>Flattened cardboard boxes:</strong> up to 10, for {money(PRICING.boxAddOnCents)}, just like a bag ({money(PRICING.baseFeeCents + PRICING.boxAddOnCents)} on their own).</li>
          <li><strong>We don't take</strong> hazardous materials, liquids, sharp objects, furniture, construction debris, or bags over 30 pounds.</li>
          <li><strong>If we miss your pickup,</strong> you get a full refund or a free replacement pickup.</li>
          <li><strong>Your card</strong> is handled by Stripe. We never see your full card number, and we don't sell your information.</li>
        </ul>
        <p className="muted small">This summary is to help you find your way. The full terms below are what apply.</p>
      </section>

      <section className="stack" aria-labelledby="s1"><h2 id="s1" className="sec-title">1. Acceptance of terms</h2>
        <p>Customers must accept the Terms and Conditions when creating an account and accept applicable service terms during checkout.</p>
      </section>

      <section className="stack" aria-labelledby="s2"><h2 id="s2" className="sec-title">2. Description of services</h2>
        <p>Trash Lads provides scheduled and on-demand doorstep waste collection services at participating residential communities. Services may be performed by the owner or authorized porters.</p>
        <p>Customers are responsible for providing approved trash containers that comply with property requirements and applicable fire codes.</p>
      </section>

      <section id="service" className="stack" aria-labelledby="s3"><h2 id="s3" className="sec-title">3. Scheduling and pickup</h2>
        <ul className="terms-list">
          <li>Service days: Monday through Friday.</li>
          <li>Operating hours: 6 PM–11 PM Eastern.</li>
          <li>Same-day request cutoff: 10 PM Eastern.</li>
          <li>Requests submitted after 10 PM automatically schedule for the next available service day.</li>
          <li>Trash may only be placed outside during property-approved set-out hours.</li>
          <li>Eligible pickup requests are automatically confirmed without manual approval.</li>
          <li>Customers who are not ready when contacted by their porter will receive a 10-minute preparation window. If the pickup cannot be completed because the customer is not ready, issue a full refund.</li>
        </ul>
      </section>

      <section className="stack" aria-labelledby="s4"><h2 id="s4" className="sec-title">4. Payments</h2>
        <ul className="terms-list">
          <li>Display all applicable charges before checkout.</li>
          <li>Require payment at booking under the existing payment policy.</li>
          <li>Process payments through an authorized third-party payment provider.</li>
          <li>Provide customers with payment confirmations and receipts.</li>
          <li>Do not store raw credit card information.</li>
        </ul>
      </section>

      <section className="stack" aria-labelledby="s5"><h2 id="s5" className="sec-title">5. Accepted and prohibited waste</h2>
        <p>Accept standard household waste.</p>
        <p>Each trash bag must weigh no more than 30 pounds.</p>
        <p>Prohibited items include hazardous materials, liquids, exposed sharp objects, furniture, construction debris, and oversized or unsafe items.</p>
        <p>Trash Lads reserves the right to refuse unsafe or noncompliant waste.</p>
      </section>

      <section id="cancellations" className="stack" aria-labelledby="s6"><h2 id="s6" className="sec-title">6. Cancellations, refunds and rescheduling</h2>
        <ul className="terms-list">
          <li>Customers may cancel before 5 PM Eastern on their scheduled pickup day for a full refund.</li>
          <li>Cancellations at or after 5 PM are subject to the applicable refund policy and customer support review.</li>
          <li>Customers may reschedule before 5 PM without additional charges, subject to availability.</li>
          <li>Rescheduling after 5 PM requires customer support review.</li>
          <li>Pickups missed by Trash Lads qualify for a full refund or complimentary replacement pickup.</li>
          <li>When some bags are refused for noncompliance, refund the applicable per-bag charge for each refused bag.</li>
          <li>When every bag is refused, determine the refund through individual customer support review.</li>
        </ul>
      </section>

      <section className="stack" aria-labelledby="s7"><h2 id="s7" className="sec-title">7. Customer support</h2>
        <p>Customers may contact Trash Lads through the application's support section.</p>
        <p>Trash Lads aims to respond to customer support requests within 12 hours.</p>
      </section>

      <section className="stack" aria-labelledby="s8"><h2 id="s8" className="sec-title">8. Property damage</h2>
        <p>Trash Lads will investigate reported property damage, determine responsibility, and arrange reasonable remedies when appropriate.</p>
      </section>

      <section className="stack" aria-labelledby="s9"><h2 id="s9" className="sec-title">9. Agreement and acceptance</h2>
        <p>Customers must affirmatively accept the account Terms and Conditions during registration and applicable service terms during checkout.</p>
      </section>

      <section className="stack" aria-labelledby="s10"><h2 id="s10" className="sec-title">10. Your account</h2>
        <p>You need an account to book pickups. Keep your password private and your contact details current, because we use them to reach you about your pickups.</p>
      </section>

      <section className="stack" aria-labelledby="s11"><h2 id="s11" className="sec-title">11. Card payments</h2>
        <p>Payments are processed by Stripe. Trash Lads never sees or stores your full card number. If you choose to save a card, Stripe keeps it and we only charge it when you book.</p>
      </section>

      <section className="stack" aria-labelledby="s12"><h2 id="s12" className="sec-title">12. Your information</h2>
        <p>We use your name, phone, email and pickup location to provide the service and contact you about it. We don't sell your information.</p>
      </section>

      <section className="stack" aria-labelledby="s13"><h2 id="s13" className="sec-title">13. Closing your account</h2>
        <p>Contact us through Help to close your account. Saved cards are removed when it's closed.</p>
      </section>

      <section className="stack" aria-labelledby="s14"><h2 id="s14" className="sec-title">14. Pickup details</h2>
        <p>On the night you book, Monday to Friday, a Trash Lad collects tied bags from outside your door between {clock(SCHEDULE.windowStartMinutes)} and {clock(SCHEDULE.windowEndMinutes)} and takes them to your community's dumpster. There's no exact arrival time.</p>
        <p>Put tied bags right outside your door, no earlier than your community's start time (usually {clock(SCHEDULE.defaultPlacementStartMinutes)}) and by {clock(SCHEDULE.windowStartMinutes)}.</p>
        <p>You can also book a pickup of up to {PRICING.maxBoxes} flattened cardboard boxes, on their own or with your bags. Boxes must be empty, flattened and stacked right outside your door during the same set-out hours. We take up to {PRICING.maxBoxes} boxes per booking and may leave any that aren't flattened.</p>
      </section>

      <section className="stack" aria-labelledby="s15"><h2 id="s15" className="sec-title">15. Price</h2>
        <p>{money(PRICING.baseFeeCents)} per pickup plus {money(PRICING.perBagCents)} a bag, up to 3 bags, plus any tax that applies. Up to {PRICING.maxBoxes} flattened cardboard boxes add {money(PRICING.boxAddOnCents)} to a pickup, with or without bags, so a pickup of boxes only is {money(PRICING.baseFeeCents + PRICING.boxAddOnCents)}. You pay when you book, and the booking is confirmed once payment goes through.</p>
      </section>

      <footer className="muted small">
        Also see the <Link to="/privacy">Trash Lads Privacy Policy</Link>. Earlier versions: <Link to="/terms/1.4">1.4</Link>, <Link to="/terms/1.3">1.3</Link>, <Link to="/terms/1.2">1.2</Link>, <Link to="/terms/1.1">1.1</Link>, <Link to="/terms/1.0">1.0</Link>.
      </footer>
    </article>
  );
}

/**
 * ARCHIVED: version 1.4, effective December 10, 2026 (replaced by 1.5 the same day: boxes always +$3). Same as 1.3 except the pickup fee is $5
 * instead of $8 (bags still $3 each; boxes on their own $5), on the owner's instruction (Dec 10, 2026).
 * Version 1.3 (effective December 10, 2026) moved the same-day request cutoff to 10 PM (Section 6).
 * Version 1.2 (effective December 3, 2026) added flattened cardboard boxes (Sections 14 and 15).
 * Sections 1–9 are the lawyer-approved Trash Lads Terms and Conditions, word for word, except
 * that on the owner's instruction (Dec 2, 2026) the cancellation and rescheduling time is
 * 5 PM instead of 4 PM (Section 6) and the bag weight limit is 30 pounds instead of 25 (Section 5).
 * Sections 10–15 are the account and pickup terms from version 1.0, kept where they don't conflict.
 * Don't change any wording without the lawyer's review. To change it: copy this component as the
 * archived version, bump TERMS in functions/src/config.ts and web/src/data/rules.ts, and add the
 * old version to TermsAndConditions above.
 */
function TermsV1_4() {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  return (
    <article className="card pad stack terms" style={{ maxWidth: 760 }}>
      <header>
        <h1 className="page-title">Trash Lads Terms and Conditions</h1>
        <p className="muted">Version 1.4, effective December 10, 2026</p>
        <p className="tl-pay-test" style={{ marginTop: ".75rem" }}>Archived version. Replaced by <Link to="/terms">version {TERMS.documentVersion}</Link> on {TERMS.effectiveDate}.</p>
      </header>

      <section className="terms-glance" aria-labelledby="glance-h">
        <h2 id="glance-h" className="sec-title">At a glance</h2>
        <ul>
          <li><strong>What we do:</strong> pick up your bags from your door, Monday to Friday, {clock(SCHEDULE.windowStartMinutes)} to {clock(SCHEDULE.windowEndMinutes)} Eastern.</li>
          <li><strong>Price:</strong> {money(PRICING.baseFeeCents)} plus {money(PRICING.perBagCents)} a bag, up to 3 bags. You pay when you book.</li>
          <li><strong>Cancel or reschedule</strong> before 5 PM on your pickup day for a full refund.</li>
          <li><strong>Flattened cardboard boxes:</strong> up to 10, for {money(PRICING.baseFeeCents)} on their own or {money(PRICING.boxAddOnCents)} more with bags.</li>
          <li><strong>We don't take</strong> hazardous materials, liquids, sharp objects, furniture, construction debris, or bags over 30 pounds.</li>
          <li><strong>If we miss your pickup,</strong> you get a full refund or a free replacement pickup.</li>
          <li><strong>Your card</strong> is handled by Stripe. We never see your full card number, and we don't sell your information.</li>
        </ul>
        <p className="muted small">This summary is to help you find your way. The full terms below are what apply.</p>
      </section>

      <section className="stack" aria-labelledby="s1"><h2 id="s1" className="sec-title">1. Acceptance of terms</h2>
        <p>Customers must accept the Terms and Conditions when creating an account and accept applicable service terms during checkout.</p>
      </section>

      <section className="stack" aria-labelledby="s2"><h2 id="s2" className="sec-title">2. Description of services</h2>
        <p>Trash Lads provides scheduled and on-demand doorstep waste collection services at participating residential communities. Services may be performed by the owner or authorized porters.</p>
        <p>Customers are responsible for providing approved trash containers that comply with property requirements and applicable fire codes.</p>
      </section>

      <section id="service" className="stack" aria-labelledby="s3"><h2 id="s3" className="sec-title">3. Scheduling and pickup</h2>
        <ul className="terms-list">
          <li>Service days: Monday through Friday.</li>
          <li>Operating hours: 6 PM–11 PM Eastern.</li>
          <li>Same-day request cutoff: 10 PM Eastern.</li>
          <li>Requests submitted after 10 PM automatically schedule for the next available service day.</li>
          <li>Trash may only be placed outside during property-approved set-out hours.</li>
          <li>Eligible pickup requests are automatically confirmed without manual approval.</li>
          <li>Customers who are not ready when contacted by their porter will receive a 10-minute preparation window. If the pickup cannot be completed because the customer is not ready, issue a full refund.</li>
        </ul>
      </section>

      <section className="stack" aria-labelledby="s4"><h2 id="s4" className="sec-title">4. Payments</h2>
        <ul className="terms-list">
          <li>Display all applicable charges before checkout.</li>
          <li>Require payment at booking under the existing payment policy.</li>
          <li>Process payments through an authorized third-party payment provider.</li>
          <li>Provide customers with payment confirmations and receipts.</li>
          <li>Do not store raw credit card information.</li>
        </ul>
      </section>

      <section className="stack" aria-labelledby="s5"><h2 id="s5" className="sec-title">5. Accepted and prohibited waste</h2>
        <p>Accept standard household waste.</p>
        <p>Each trash bag must weigh no more than 30 pounds.</p>
        <p>Prohibited items include hazardous materials, liquids, exposed sharp objects, furniture, construction debris, and oversized or unsafe items.</p>
        <p>Trash Lads reserves the right to refuse unsafe or noncompliant waste.</p>
      </section>

      <section id="cancellations" className="stack" aria-labelledby="s6"><h2 id="s6" className="sec-title">6. Cancellations, refunds and rescheduling</h2>
        <ul className="terms-list">
          <li>Customers may cancel before 5 PM Eastern on their scheduled pickup day for a full refund.</li>
          <li>Cancellations at or after 5 PM are subject to the applicable refund policy and customer support review.</li>
          <li>Customers may reschedule before 5 PM without additional charges, subject to availability.</li>
          <li>Rescheduling after 5 PM requires customer support review.</li>
          <li>Pickups missed by Trash Lads qualify for a full refund or complimentary replacement pickup.</li>
          <li>When some bags are refused for noncompliance, refund the applicable per-bag charge for each refused bag.</li>
          <li>When every bag is refused, determine the refund through individual customer support review.</li>
        </ul>
      </section>

      <section className="stack" aria-labelledby="s7"><h2 id="s7" className="sec-title">7. Customer support</h2>
        <p>Customers may contact Trash Lads through the application's support section.</p>
        <p>Trash Lads aims to respond to customer support requests within 12 hours.</p>
      </section>

      <section className="stack" aria-labelledby="s8"><h2 id="s8" className="sec-title">8. Property damage</h2>
        <p>Trash Lads will investigate reported property damage, determine responsibility, and arrange reasonable remedies when appropriate.</p>
      </section>

      <section className="stack" aria-labelledby="s9"><h2 id="s9" className="sec-title">9. Agreement and acceptance</h2>
        <p>Customers must affirmatively accept the account Terms and Conditions during registration and applicable service terms during checkout.</p>
      </section>

      <section className="stack" aria-labelledby="s10"><h2 id="s10" className="sec-title">10. Your account</h2>
        <p>You need an account to book pickups. Keep your password private and your contact details current, because we use them to reach you about your pickups.</p>
      </section>

      <section className="stack" aria-labelledby="s11"><h2 id="s11" className="sec-title">11. Card payments</h2>
        <p>Payments are processed by Stripe. Trash Lads never sees or stores your full card number. If you choose to save a card, Stripe keeps it and we only charge it when you book.</p>
      </section>

      <section className="stack" aria-labelledby="s12"><h2 id="s12" className="sec-title">12. Your information</h2>
        <p>We use your name, phone, email and pickup location to provide the service and contact you about it. We don't sell your information.</p>
      </section>

      <section className="stack" aria-labelledby="s13"><h2 id="s13" className="sec-title">13. Closing your account</h2>
        <p>Contact us through Help to close your account. Saved cards are removed when it's closed.</p>
      </section>

      <section className="stack" aria-labelledby="s14"><h2 id="s14" className="sec-title">14. Pickup details</h2>
        <p>On the night you book, Monday to Friday, a Trash Lad collects tied bags from outside your door between {clock(SCHEDULE.windowStartMinutes)} and {clock(SCHEDULE.windowEndMinutes)} and takes them to your community's dumpster. There's no exact arrival time.</p>
        <p>Put tied bags right outside your door, no earlier than your community's start time (usually {clock(SCHEDULE.defaultPlacementStartMinutes)}) and by {clock(SCHEDULE.windowStartMinutes)}.</p>
        <p>You can also book a pickup of up to {PRICING.maxBoxes} flattened cardboard boxes, on their own or with your bags. Boxes must be empty, flattened and stacked right outside your door during the same set-out hours. We take up to {PRICING.maxBoxes} boxes per booking and may leave any that aren't flattened.</p>
      </section>

      <section className="stack" aria-labelledby="s15"><h2 id="s15" className="sec-title">15. Price</h2>
        <p>{money(PRICING.baseFeeCents)} per pickup plus {money(PRICING.perBagCents)} a bag, up to 3 bags, plus any tax that applies. Up to {PRICING.maxBoxes} flattened cardboard boxes cost {money(PRICING.baseFeeCents)} as a pickup on their own, or {money(PRICING.boxAddOnCents)} more when added to a pickup with bags. You pay when you book, and the booking is confirmed once payment goes through.</p>
      </section>

      <footer className="muted small">
        Also see the <Link to="/privacy">Trash Lads Privacy Policy</Link>. Earlier versions: <Link to="/terms/1.3">1.3</Link>, <Link to="/terms/1.2">1.2</Link>, <Link to="/terms/1.1">1.1</Link>, <Link to="/terms/1.0">1.0</Link>.
      </footer>
    </article>
  );
}

/**
 * ARCHIVED: version 1.3, effective December 10, 2026 (replaced by 1.4 the same day: $5 pickup fee). Same as 1.2 except the same-day request
 * cutoff is 10 PM instead of 8 PM (Section 6), on the owner's instruction (Dec 10, 2026).
 * Version 1.2 (effective December 3, 2026) added flattened cardboard boxes (Sections 14 and 15).
 * Sections 1–9 are the lawyer-approved Trash Lads Terms and Conditions, word for word, except
 * that on the owner's instruction (Dec 2, 2026) the cancellation and rescheduling time is
 * 5 PM instead of 4 PM (Section 6) and the bag weight limit is 30 pounds instead of 25 (Section 5).
 * Sections 10–15 are the account and pickup terms from version 1.0, kept where they don't conflict.
 * Don't change any wording without the lawyer's review. To change it: copy this component as the
 * archived version, bump TERMS in functions/src/config.ts and web/src/data/rules.ts, and add the
 * old version to TermsAndConditions above.
 */
function TermsV1_3() {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  return (
    <article className="card pad stack terms" style={{ maxWidth: 760 }}>
      <header>
        <h1 className="page-title">Trash Lads Terms and Conditions</h1>
        <p className="muted">Version 1.3, effective December 10, 2026</p>
        <p className="tl-pay-test" style={{ marginTop: ".75rem" }}>Archived version. Replaced by <Link to="/terms">version {TERMS.documentVersion}</Link> on {TERMS.effectiveDate}.</p>
      </header>

      <section className="terms-glance" aria-labelledby="glance-h">
        <h2 id="glance-h" className="sec-title">At a glance</h2>
        <ul>
          <li><strong>What we do:</strong> pick up your bags from your door, Monday to Friday, {clock(SCHEDULE.windowStartMinutes)} to {clock(SCHEDULE.windowEndMinutes)} Eastern.</li>
          <li><strong>Price:</strong> {money(OLD_PRICING.baseFeeCents)} plus {money(OLD_PRICING.perBagCents)} a bag, up to 3 bags. You pay when you book.</li>
          <li><strong>Cancel or reschedule</strong> before 5 PM on your pickup day for a full refund.</li>
          <li><strong>Flattened cardboard boxes:</strong> up to 10, for {money(OLD_PRICING.baseFeeCents)} on their own or {money(OLD_PRICING.boxAddOnCents)} more with bags.</li>
          <li><strong>We don't take</strong> hazardous materials, liquids, sharp objects, furniture, construction debris, or bags over 30 pounds.</li>
          <li><strong>If we miss your pickup,</strong> you get a full refund or a free replacement pickup.</li>
          <li><strong>Your card</strong> is handled by Stripe. We never see your full card number, and we don't sell your information.</li>
        </ul>
        <p className="muted small">This summary is to help you find your way. The full terms below are what apply.</p>
      </section>

      <section className="stack" aria-labelledby="s1"><h2 id="s1" className="sec-title">1. Acceptance of terms</h2>
        <p>Customers must accept the Terms and Conditions when creating an account and accept applicable service terms during checkout.</p>
      </section>

      <section className="stack" aria-labelledby="s2"><h2 id="s2" className="sec-title">2. Description of services</h2>
        <p>Trash Lads provides scheduled and on-demand doorstep waste collection services at participating residential communities. Services may be performed by the owner or authorized porters.</p>
        <p>Customers are responsible for providing approved trash containers that comply with property requirements and applicable fire codes.</p>
      </section>

      <section id="service" className="stack" aria-labelledby="s3"><h2 id="s3" className="sec-title">3. Scheduling and pickup</h2>
        <ul className="terms-list">
          <li>Service days: Monday through Friday.</li>
          <li>Operating hours: 6 PM–11 PM Eastern.</li>
          <li>Same-day request cutoff: 10 PM Eastern.</li>
          <li>Requests submitted after 10 PM automatically schedule for the next available service day.</li>
          <li>Trash may only be placed outside during property-approved set-out hours.</li>
          <li>Eligible pickup requests are automatically confirmed without manual approval.</li>
          <li>Customers who are not ready when contacted by their porter will receive a 10-minute preparation window. If the pickup cannot be completed because the customer is not ready, issue a full refund.</li>
        </ul>
      </section>

      <section className="stack" aria-labelledby="s4"><h2 id="s4" className="sec-title">4. Payments</h2>
        <ul className="terms-list">
          <li>Display all applicable charges before checkout.</li>
          <li>Require payment at booking under the existing payment policy.</li>
          <li>Process payments through an authorized third-party payment provider.</li>
          <li>Provide customers with payment confirmations and receipts.</li>
          <li>Do not store raw credit card information.</li>
        </ul>
      </section>

      <section className="stack" aria-labelledby="s5"><h2 id="s5" className="sec-title">5. Accepted and prohibited waste</h2>
        <p>Accept standard household waste.</p>
        <p>Each trash bag must weigh no more than 30 pounds.</p>
        <p>Prohibited items include hazardous materials, liquids, exposed sharp objects, furniture, construction debris, and oversized or unsafe items.</p>
        <p>Trash Lads reserves the right to refuse unsafe or noncompliant waste.</p>
      </section>

      <section id="cancellations" className="stack" aria-labelledby="s6"><h2 id="s6" className="sec-title">6. Cancellations, refunds and rescheduling</h2>
        <ul className="terms-list">
          <li>Customers may cancel before 5 PM Eastern on their scheduled pickup day for a full refund.</li>
          <li>Cancellations at or after 5 PM are subject to the applicable refund policy and customer support review.</li>
          <li>Customers may reschedule before 5 PM without additional charges, subject to availability.</li>
          <li>Rescheduling after 5 PM requires customer support review.</li>
          <li>Pickups missed by Trash Lads qualify for a full refund or complimentary replacement pickup.</li>
          <li>When some bags are refused for noncompliance, refund the applicable per-bag charge for each refused bag.</li>
          <li>When every bag is refused, determine the refund through individual customer support review.</li>
        </ul>
      </section>

      <section className="stack" aria-labelledby="s7"><h2 id="s7" className="sec-title">7. Customer support</h2>
        <p>Customers may contact Trash Lads through the application's support section.</p>
        <p>Trash Lads aims to respond to customer support requests within 12 hours.</p>
      </section>

      <section className="stack" aria-labelledby="s8"><h2 id="s8" className="sec-title">8. Property damage</h2>
        <p>Trash Lads will investigate reported property damage, determine responsibility, and arrange reasonable remedies when appropriate.</p>
      </section>

      <section className="stack" aria-labelledby="s9"><h2 id="s9" className="sec-title">9. Agreement and acceptance</h2>
        <p>Customers must affirmatively accept the account Terms and Conditions during registration and applicable service terms during checkout.</p>
      </section>

      <section className="stack" aria-labelledby="s10"><h2 id="s10" className="sec-title">10. Your account</h2>
        <p>You need an account to book pickups. Keep your password private and your contact details current, because we use them to reach you about your pickups.</p>
      </section>

      <section className="stack" aria-labelledby="s11"><h2 id="s11" className="sec-title">11. Card payments</h2>
        <p>Payments are processed by Stripe. Trash Lads never sees or stores your full card number. If you choose to save a card, Stripe keeps it and we only charge it when you book.</p>
      </section>

      <section className="stack" aria-labelledby="s12"><h2 id="s12" className="sec-title">12. Your information</h2>
        <p>We use your name, phone, email and pickup location to provide the service and contact you about it. We don't sell your information.</p>
      </section>

      <section className="stack" aria-labelledby="s13"><h2 id="s13" className="sec-title">13. Closing your account</h2>
        <p>Contact us through Help to close your account. Saved cards are removed when it's closed.</p>
      </section>

      <section className="stack" aria-labelledby="s14"><h2 id="s14" className="sec-title">14. Pickup details</h2>
        <p>On the night you book, Monday to Friday, a Trash Lad collects tied bags from outside your door between {clock(SCHEDULE.windowStartMinutes)} and {clock(SCHEDULE.windowEndMinutes)} and takes them to your community's dumpster. There's no exact arrival time.</p>
        <p>Put tied bags right outside your door, no earlier than your community's start time (usually {clock(SCHEDULE.defaultPlacementStartMinutes)}) and by {clock(SCHEDULE.windowStartMinutes)}.</p>
        <p>You can also book a pickup of up to {OLD_PRICING.maxBoxes} flattened cardboard boxes, on their own or with your bags. Boxes must be empty, flattened and stacked right outside your door during the same set-out hours. We take up to {OLD_PRICING.maxBoxes} boxes per booking and may leave any that aren't flattened.</p>
      </section>

      <section className="stack" aria-labelledby="s15"><h2 id="s15" className="sec-title">15. Price</h2>
        <p>{money(OLD_PRICING.baseFeeCents)} per pickup plus {money(OLD_PRICING.perBagCents)} a bag, up to 3 bags, plus any tax that applies. Up to {OLD_PRICING.maxBoxes} flattened cardboard boxes cost {money(OLD_PRICING.baseFeeCents)} as a pickup on their own, or {money(OLD_PRICING.boxAddOnCents)} more when added to a pickup with bags. You pay when you book, and the booking is confirmed once payment goes through.</p>
      </section>

      <footer className="muted small">
        Also see the <Link to="/privacy">Trash Lads Privacy Policy</Link>. Earlier versions: <Link to="/terms/1.2">1.2</Link>, <Link to="/terms/1.1">1.1</Link>, <Link to="/terms/1.0">1.0</Link>.
      </footer>
    </article>
  );
}

/**
 * ARCHIVED: version 1.2, effective December 3, 2026 (replaced by 1.3 on December 10, 2026). Same as 1.1 plus flattened cardboard boxes
 * (at a glance, Sections 14 and 15), added on the owner's instruction; Sections 1-9 unchanged.
 * Sections 1–9 are the lawyer-approved Trash Lads Terms and Conditions, word for word, except
 * that on the owner's instruction (Dec 2, 2026) the cancellation and rescheduling time is
 * 5 PM instead of 4 PM (Section 6) and the bag weight limit is 30 pounds instead of 25 (Section 5).
 * Sections 10–15 are the account and pickup terms from version 1.0, kept where they don't conflict.
 * Don't change any wording without the lawyer's review. To change it: copy this component as the
 * archived version, bump TERMS in functions/src/config.ts and web/src/data/rules.ts, and add the
 * old version to TermsAndConditions above.
 */
function TermsV1_2() {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  return (
    <article className="card pad stack terms" style={{ maxWidth: 760 }}>
      <header>
        <h1 className="page-title">Trash Lads Terms and Conditions</h1>
        <p className="muted">Version 1.2, effective December 3, 2026</p>
        <p className="tl-pay-test" style={{ marginTop: ".75rem" }}>Archived version. Replaced by <Link to="/terms">version {TERMS.documentVersion}</Link> on {TERMS.effectiveDate}.</p>
      </header>

      <section className="terms-glance" aria-labelledby="glance-h">
        <h2 id="glance-h" className="sec-title">At a glance</h2>
        <ul>
          <li><strong>What we do:</strong> pick up your bags from your door, Monday to Friday, {clock(SCHEDULE.windowStartMinutes)} to {clock(SCHEDULE.windowEndMinutes)} Eastern.</li>
          <li><strong>Price:</strong> {money(OLD_PRICING.baseFeeCents)} plus {money(OLD_PRICING.perBagCents)} a bag, up to 3 bags. You pay when you book.</li>
          <li><strong>Cancel or reschedule</strong> before 5 PM on your pickup day for a full refund.</li>
          <li><strong>Flattened cardboard boxes:</strong> up to 10, for {money(OLD_PRICING.baseFeeCents)} on their own or {money(OLD_PRICING.boxAddOnCents)} more with bags.</li>
          <li><strong>We don't take</strong> hazardous materials, liquids, sharp objects, furniture, construction debris, or bags over 30 pounds.</li>
          <li><strong>If we miss your pickup,</strong> you get a full refund or a free replacement pickup.</li>
          <li><strong>Your card</strong> is handled by Stripe. We never see your full card number, and we don't sell your information.</li>
        </ul>
        <p className="muted small">This summary is to help you find your way. The full terms below are what apply.</p>
      </section>

      <section className="stack" aria-labelledby="s1"><h2 id="s1" className="sec-title">1. Acceptance of terms</h2>
        <p>Customers must accept the Terms and Conditions when creating an account and accept applicable service terms during checkout.</p>
      </section>

      <section className="stack" aria-labelledby="s2"><h2 id="s2" className="sec-title">2. Description of services</h2>
        <p>Trash Lads provides scheduled and on-demand doorstep waste collection services at participating residential communities. Services may be performed by the owner or authorized porters.</p>
        <p>Customers are responsible for providing approved trash containers that comply with property requirements and applicable fire codes.</p>
      </section>

      <section id="service" className="stack" aria-labelledby="s3"><h2 id="s3" className="sec-title">3. Scheduling and pickup</h2>
        <ul className="terms-list">
          <li>Service days: Monday through Friday.</li>
          <li>Operating hours: 6 PM–11 PM Eastern.</li>
          <li>Same-day request cutoff: 8 PM Eastern.</li>
          <li>Requests submitted after 8 PM automatically schedule for the next available service day.</li>
          <li>Trash may only be placed outside during property-approved set-out hours.</li>
          <li>Eligible pickup requests are automatically confirmed without manual approval.</li>
          <li>Customers who are not ready when contacted by their porter will receive a 10-minute preparation window. If the pickup cannot be completed because the customer is not ready, issue a full refund.</li>
        </ul>
      </section>

      <section className="stack" aria-labelledby="s4"><h2 id="s4" className="sec-title">4. Payments</h2>
        <ul className="terms-list">
          <li>Display all applicable charges before checkout.</li>
          <li>Require payment at booking under the existing payment policy.</li>
          <li>Process payments through an authorized third-party payment provider.</li>
          <li>Provide customers with payment confirmations and receipts.</li>
          <li>Do not store raw credit card information.</li>
        </ul>
      </section>

      <section className="stack" aria-labelledby="s5"><h2 id="s5" className="sec-title">5. Accepted and prohibited waste</h2>
        <p>Accept standard household waste.</p>
        <p>Each trash bag must weigh no more than 30 pounds.</p>
        <p>Prohibited items include hazardous materials, liquids, exposed sharp objects, furniture, construction debris, and oversized or unsafe items.</p>
        <p>Trash Lads reserves the right to refuse unsafe or noncompliant waste.</p>
      </section>

      <section id="cancellations" className="stack" aria-labelledby="s6"><h2 id="s6" className="sec-title">6. Cancellations, refunds and rescheduling</h2>
        <ul className="terms-list">
          <li>Customers may cancel before 5 PM Eastern on their scheduled pickup day for a full refund.</li>
          <li>Cancellations at or after 5 PM are subject to the applicable refund policy and customer support review.</li>
          <li>Customers may reschedule before 5 PM without additional charges, subject to availability.</li>
          <li>Rescheduling after 5 PM requires customer support review.</li>
          <li>Pickups missed by Trash Lads qualify for a full refund or complimentary replacement pickup.</li>
          <li>When some bags are refused for noncompliance, refund the applicable per-bag charge for each refused bag.</li>
          <li>When every bag is refused, determine the refund through individual customer support review.</li>
        </ul>
      </section>

      <section className="stack" aria-labelledby="s7"><h2 id="s7" className="sec-title">7. Customer support</h2>
        <p>Customers may contact Trash Lads through the application's support section.</p>
        <p>Trash Lads aims to respond to customer support requests within 12 hours.</p>
      </section>

      <section className="stack" aria-labelledby="s8"><h2 id="s8" className="sec-title">8. Property damage</h2>
        <p>Trash Lads will investigate reported property damage, determine responsibility, and arrange reasonable remedies when appropriate.</p>
      </section>

      <section className="stack" aria-labelledby="s9"><h2 id="s9" className="sec-title">9. Agreement and acceptance</h2>
        <p>Customers must affirmatively accept the account Terms and Conditions during registration and applicable service terms during checkout.</p>
      </section>

      <section className="stack" aria-labelledby="s10"><h2 id="s10" className="sec-title">10. Your account</h2>
        <p>You need an account to book pickups. Keep your password private and your contact details current, because we use them to reach you about your pickups.</p>
      </section>

      <section className="stack" aria-labelledby="s11"><h2 id="s11" className="sec-title">11. Card payments</h2>
        <p>Payments are processed by Stripe. Trash Lads never sees or stores your full card number. If you choose to save a card, Stripe keeps it and we only charge it when you book.</p>
      </section>

      <section className="stack" aria-labelledby="s12"><h2 id="s12" className="sec-title">12. Your information</h2>
        <p>We use your name, phone, email and pickup location to provide the service and contact you about it. We don't sell your information.</p>
      </section>

      <section className="stack" aria-labelledby="s13"><h2 id="s13" className="sec-title">13. Closing your account</h2>
        <p>Contact us through Help to close your account. Saved cards are removed when it's closed.</p>
      </section>

      <section className="stack" aria-labelledby="s14"><h2 id="s14" className="sec-title">14. Pickup details</h2>
        <p>On the night you book, Monday to Friday, a Trash Lad collects tied bags from outside your door between {clock(SCHEDULE.windowStartMinutes)} and {clock(SCHEDULE.windowEndMinutes)} and takes them to your community's dumpster. There's no exact arrival time.</p>
        <p>Put tied bags right outside your door, no earlier than your community's start time (usually {clock(SCHEDULE.defaultPlacementStartMinutes)}) and by {clock(SCHEDULE.windowStartMinutes)}.</p>
        <p>You can also book a pickup of up to {OLD_PRICING.maxBoxes} flattened cardboard boxes, on their own or with your bags. Boxes must be empty, flattened and stacked right outside your door during the same set-out hours. We take up to {OLD_PRICING.maxBoxes} boxes per booking and may leave any that aren't flattened.</p>
      </section>

      <section className="stack" aria-labelledby="s15"><h2 id="s15" className="sec-title">15. Price</h2>
        <p>{money(OLD_PRICING.baseFeeCents)} per pickup plus {money(OLD_PRICING.perBagCents)} a bag, up to 3 bags, plus any tax that applies. Up to {OLD_PRICING.maxBoxes} flattened cardboard boxes cost {money(OLD_PRICING.baseFeeCents)} as a pickup on their own, or {money(OLD_PRICING.boxAddOnCents)} more when added to a pickup with bags. You pay when you book, and the booking is confirmed once payment goes through.</p>
      </section>

      <footer className="muted small">
        Also see the <Link to="/privacy">Trash Lads Privacy Policy</Link>. Earlier versions: <Link to="/terms/1.1">1.1</Link>, <Link to="/terms/1.0">1.0</Link>.
      </footer>
    </article>
  );
}

/**
 * ARCHIVED: version 1.1, effective December 2, 2026 (replaced by 1.2 on December 3, 2026).
 * Sections 1–9 are the lawyer-approved Trash Lads Terms and Conditions, word for word, except
 * that on the owner's instruction (Dec 2, 2026) the cancellation and rescheduling time is
 * 5 PM instead of 4 PM (Section 6) and the bag weight limit is 30 pounds instead of 25 (Section 5).
 * Sections 10–15 are the account and pickup terms from version 1.0, kept where they don't conflict.
 * Don't change any wording without the lawyer's review. To change it: copy this component as the
 * archived version, bump TERMS in functions/src/config.ts and web/src/data/rules.ts, and add the
 * old version to TermsAndConditions above.
 */
function TermsV1_1() {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  return (
    <article className="card pad stack terms" style={{ maxWidth: 760 }}>
      <header>
        <h1 className="page-title">Trash Lads Terms and Conditions</h1>
        <p className="muted">Version 1.1, effective December 2, 2026</p>
        <p className="tl-pay-test" style={{ marginTop: ".75rem" }}>Archived version. Replaced by <Link to="/terms">version {TERMS.documentVersion}</Link> on {TERMS.effectiveDate}.</p>
      </header>

      <section className="terms-glance" aria-labelledby="glance-h">
        <h2 id="glance-h" className="sec-title">At a glance</h2>
        <ul>
          <li><strong>What we do:</strong> pick up your bags from your door, Monday to Friday, {clock(SCHEDULE.windowStartMinutes)} to {clock(SCHEDULE.windowEndMinutes)} Eastern.</li>
          <li><strong>Price:</strong> {money(OLD_PRICING.baseFeeCents)} plus {money(OLD_PRICING.perBagCents)} a bag, up to 3 bags. You pay when you book.</li>
          <li><strong>Cancel or reschedule</strong> before 5 PM on your pickup day for a full refund.</li>
          <li><strong>We don't take</strong> hazardous materials, liquids, sharp objects, furniture, construction debris, or bags over 30 pounds.</li>
          <li><strong>If we miss your pickup,</strong> you get a full refund or a free replacement pickup.</li>
          <li><strong>Your card</strong> is handled by Stripe. We never see your full card number, and we don't sell your information.</li>
        </ul>
        <p className="muted small">This summary is to help you find your way. The full terms below are what apply.</p>
      </section>

      <section className="stack" aria-labelledby="s1"><h2 id="s1" className="sec-title">1. Acceptance of terms</h2>
        <p>Customers must accept the Terms and Conditions when creating an account and accept applicable service terms during checkout.</p>
      </section>

      <section className="stack" aria-labelledby="s2"><h2 id="s2" className="sec-title">2. Description of services</h2>
        <p>Trash Lads provides scheduled and on-demand doorstep waste collection services at participating residential communities. Services may be performed by the owner or authorized porters.</p>
        <p>Customers are responsible for providing approved trash containers that comply with property requirements and applicable fire codes.</p>
      </section>

      <section id="service" className="stack" aria-labelledby="s3"><h2 id="s3" className="sec-title">3. Scheduling and pickup</h2>
        <ul className="terms-list">
          <li>Service days: Monday through Friday.</li>
          <li>Operating hours: 6 PM–11 PM Eastern.</li>
          <li>Same-day request cutoff: 8 PM Eastern.</li>
          <li>Requests submitted after 8 PM automatically schedule for the next available service day.</li>
          <li>Trash may only be placed outside during property-approved set-out hours.</li>
          <li>Eligible pickup requests are automatically confirmed without manual approval.</li>
          <li>Customers who are not ready when contacted by their porter will receive a 10-minute preparation window. If the pickup cannot be completed because the customer is not ready, issue a full refund.</li>
        </ul>
      </section>

      <section className="stack" aria-labelledby="s4"><h2 id="s4" className="sec-title">4. Payments</h2>
        <ul className="terms-list">
          <li>Display all applicable charges before checkout.</li>
          <li>Require payment at booking under the existing payment policy.</li>
          <li>Process payments through an authorized third-party payment provider.</li>
          <li>Provide customers with payment confirmations and receipts.</li>
          <li>Do not store raw credit card information.</li>
        </ul>
      </section>

      <section className="stack" aria-labelledby="s5"><h2 id="s5" className="sec-title">5. Accepted and prohibited waste</h2>
        <p>Accept standard household waste.</p>
        <p>Each trash bag must weigh no more than 30 pounds.</p>
        <p>Prohibited items include hazardous materials, liquids, exposed sharp objects, furniture, construction debris, and oversized or unsafe items.</p>
        <p>Trash Lads reserves the right to refuse unsafe or noncompliant waste.</p>
      </section>

      <section id="cancellations" className="stack" aria-labelledby="s6"><h2 id="s6" className="sec-title">6. Cancellations, refunds and rescheduling</h2>
        <ul className="terms-list">
          <li>Customers may cancel before 5 PM Eastern on their scheduled pickup day for a full refund.</li>
          <li>Cancellations at or after 5 PM are subject to the applicable refund policy and customer support review.</li>
          <li>Customers may reschedule before 5 PM without additional charges, subject to availability.</li>
          <li>Rescheduling after 5 PM requires customer support review.</li>
          <li>Pickups missed by Trash Lads qualify for a full refund or complimentary replacement pickup.</li>
          <li>When some bags are refused for noncompliance, refund the applicable per-bag charge for each refused bag.</li>
          <li>When every bag is refused, determine the refund through individual customer support review.</li>
        </ul>
      </section>

      <section className="stack" aria-labelledby="s7"><h2 id="s7" className="sec-title">7. Customer support</h2>
        <p>Customers may contact Trash Lads through the application's support section.</p>
        <p>Trash Lads aims to respond to customer support requests within 12 hours.</p>
      </section>

      <section className="stack" aria-labelledby="s8"><h2 id="s8" className="sec-title">8. Property damage</h2>
        <p>Trash Lads will investigate reported property damage, determine responsibility, and arrange reasonable remedies when appropriate.</p>
      </section>

      <section className="stack" aria-labelledby="s9"><h2 id="s9" className="sec-title">9. Agreement and acceptance</h2>
        <p>Customers must affirmatively accept the account Terms and Conditions during registration and applicable service terms during checkout.</p>
      </section>

      <section className="stack" aria-labelledby="s10"><h2 id="s10" className="sec-title">10. Your account</h2>
        <p>You need an account to book pickups. Keep your password private and your contact details current, because we use them to reach you about your pickups.</p>
      </section>

      <section className="stack" aria-labelledby="s11"><h2 id="s11" className="sec-title">11. Card payments</h2>
        <p>Payments are processed by Stripe. Trash Lads never sees or stores your full card number. If you choose to save a card, Stripe keeps it and we only charge it when you book.</p>
      </section>

      <section className="stack" aria-labelledby="s12"><h2 id="s12" className="sec-title">12. Your information</h2>
        <p>We use your name, phone, email and pickup location to provide the service and contact you about it. We don't sell your information.</p>
      </section>

      <section className="stack" aria-labelledby="s13"><h2 id="s13" className="sec-title">13. Closing your account</h2>
        <p>Contact us through Help to close your account. Saved cards are removed when it's closed.</p>
      </section>

      <section className="stack" aria-labelledby="s14"><h2 id="s14" className="sec-title">14. Pickup details</h2>
        <p>On the night you book, Monday to Friday, a Trash Lad collects tied bags from outside your door between {clock(SCHEDULE.windowStartMinutes)} and {clock(SCHEDULE.windowEndMinutes)} and takes them to your community's dumpster. There's no exact arrival time.</p>
        <p>Put tied bags right outside your door, no earlier than your community's start time (usually {clock(SCHEDULE.defaultPlacementStartMinutes)}) and by {clock(SCHEDULE.windowStartMinutes)}.</p>
      </section>

      <section className="stack" aria-labelledby="s15"><h2 id="s15" className="sec-title">15. Price</h2>
        <p>{money(OLD_PRICING.baseFeeCents)} per pickup plus {money(OLD_PRICING.perBagCents)} a bag, up to 3 bags, plus any tax that applies. You pay when you book, and the booking is confirmed once payment goes through.</p>
      </section>

      <footer className="muted small">
        Also see the <Link to="/privacy">Trash Lads Privacy Policy</Link>. Earlier version: <Link to="/terms/1.0">1.0</Link>.
      </footer>
    </article>
  );
}
