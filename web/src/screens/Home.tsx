import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { bookableDates, clock, money, PRICING, SCHEDULE, totalFor } from "../data/rules";
import { Bags, Load, Stars, Timeline } from "../components/ui";
import { useData, useClosedNights } from "../data/DataContext";
import type { Property, Review } from "../data/types";

const STEPS = [
  { t: `Book by ${clock(SCHEDULE.sameDayCutoffMinutes)}`, b: `Pick your community, unit, bags and a weeknight. Same-day booking closes at ${clock(SCHEDULE.sameDayCutoffMinutes)}.` },
  { t: "Pay when you book", b: "Card, Apple Pay or Google Pay. Your pickup is confirmed as soon as payment goes through." },
  { t: "Bags out by 6 PM", b: "Tie them and set them right outside your door, no earlier than 5 PM." },
  { t: "We take them down", b: "Between 6 and 11 PM, a Trash Lad carries them to your community's dumpster." },
];

export function Home() {
  const today = bookableDates(new Date(), new Set(), useClosedNights())[0];
  const sameDayOpen = today?.isToday && today.available;
  return (
    <div className="home">
      <section className="hero" aria-labelledby="hero-h">
        <div>
          <h1 id="hero-h">Trash pickup on your schedule.</h1>
          <p className="lede">We carry your bags from your door to your community's dumpster, Monday to Friday nights.</p>
          <div className="cta">
            <Link to="/book" className="btn btn-primary btn-lg">Book a pickup</Link>
            <p>{sameDayOpen ? `Same-day pickup open until ${clock(SCHEDULE.sameDayCutoffMinutes)}` : "Same-day booking is closed. Choose a later night."}</p>
          </div>
        </div>
        <img className="hero-logo" src="/logo.webp" alt="Trash Lads: trash collection, reliable and friendly" width={260} height={260} />
        <Timeline animate windowCaption="We pick up, weeknights" />
      </section>

      <section aria-labelledby="price-h">
        <h2 id="price-h" className="sec-title" style={{ marginBottom: ".75rem" }}>Pricing</h2>
        <div className="strip">
          {PRICING.bagCounts.map((n) => (
            <div key={n}>
              <span className="row" style={{ gap: ".6rem" }}>
                <Bags count={n} />
                <b>{n} bag{n > 1 ? "s" : ""}</b>
              </span>
              <span className="price">{money(totalFor(n))}</span>
            </div>
          ))}
          <div>
            <span className="row" style={{ gap: ".6rem" }}>
              <Load bags={0} boxes />
              <span>
                <b>Flattened boxes</b>
                <small className="muted" style={{ display: "block", fontWeight: 600 }}>Up to {PRICING.maxBoxes}, +{money(PRICING.boxAddOnCents)} with bags</small>
              </span>
            </span>
            <span className="price">{money(totalFor(0, true))}</span>
          </div>
        </div>
        <div className="price-explain">
          <h3>How pricing works</h3>
          <ul>
            <li>Every pickup has a <b>{money(PRICING.baseFeeCents)} base fee</b>.</li>
            <li>Each bag adds <b>{money(PRICING.perBagCents)}</b>, up to 3 bags.</li>
            <li>Up to {PRICING.maxBoxes} flattened boxes add <b>{money(PRICING.boxAddOnCents)}</b>, just like a bag. On their own they're <b>{money(totalFor(0, true))}</b>.</li>
            <li>Moving out? Book a <b>move-out cleanout</b>: {PRICING.moveOutMinBags} to {PRICING.moveOutMaxBags} tied bags in one pickup, same rates.</li>
            <li>Cancel before 5 PM on your pickup night for a full refund.</li>
          </ul>
        </div>
      </section>

      <section aria-labelledby="how-h">
        <h2 id="how-h" className="sec-title" style={{ marginBottom: "1.25rem" }}>How it works</h2>
        <ol className="steps">
          {STEPS.map((s, i) => (
            <li key={s.t}>
              <span className="step-n" aria-hidden>{i + 1}</span>
              <p style={{ fontWeight: 800 }}>{s.t}</p>
              <p className="muted small" style={{ marginTop: ".25rem" }}>{s.b}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="schedule" aria-labelledby="schedule-h">
        <h2 id="schedule-h" className="sec-title">On your schedule</h2>
        <p>
          Trash Lads is designed around your schedule. Book whenever you want. Take out 1 bag tonight, or wait and
          book 3 bags later in the week, whatever is easiest for you. You're in control.
        </p>
        <ul className="schedule-perks">
          <li>No contract</li>
          <li>No sign-up fees</li>
          <li>No hidden charges</li>
        </ul>
      </section>

      <CustomerReviews />

      <section className="mission" aria-labelledby="mission-h">
        <h2 id="mission-h" className="sec-title">Our mission</h2>
        <p className="mission-lead">Get your time back. Book it, set your bags out, and we'll take it from there.</p>
        <p>
          Trash Lads is here for busy families, seniors, people with disabilities, and anyone who'd rather skip the
          walk to the dumpster after dark.
        </p>
        <p>
          No more sending the kids out to the dumpster at night. Keep them inside, where they can help out around
          the house instead.
        </p>
        <Link to="/book" className="btn btn-primary">Book a pickup</Link>
      </section>
    </div>
  );
}

/** Approved reviews only. The section stays hidden until there's at least one. */
function CustomerReviews() {
  const { data } = useData();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [places, setPlaces] = useState<Record<string, string>>({});
  useEffect(() => {
    let live = true;
    data.listPublicReviews().then((r) => live && setReviews(r)).catch(() => {});
    data.listProperties().then((ps: Property[]) => live && setPlaces(Object.fromEntries(ps.map((x) => [x.id, x.name])))).catch(() => {});
    return () => { live = false; };
  }, [data]);
  if (reviews.length === 0) return null;
  const avg = reviews.reduce((n, r) => n + r.rating, 0) / reviews.length;
  return (
    <section className="reviews" aria-labelledby="reviews-h">
      <h2 id="reviews-h" className="sec-title">What customers say</h2>
      <p className="reviews-sum">
        <b>{avg.toFixed(1)}</b>
        <Stars value={avg} size={22} />
        <span className="muted small">from {reviews.length} review{reviews.length === 1 ? "" : "s"}</span>
      </p>
      <ul className="review-list">
        {reviews.slice(0, 6).map((r) => (
          <li key={r.id}>
            <Stars value={r.rating} size={16} />
            {r.comment && <blockquote>“{r.comment}”</blockquote>}
            <p className="who">{r.displayName}{places[r.propertyId] ? `, ${places[r.propertyId]}` : ""}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
