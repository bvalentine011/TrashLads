import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Dialog, Load, StatusBadge } from "../components/ui";
import { useClosedNights, useData, useFeatures, useLive } from "../data/DataContext";
import { firstChangeableDate, monthlyEstimate, nightsText, repeatConsentText, REPEAT, WEEKNIGHTS } from "../data/repeat";
import { addDays, closedReason, easternNow, formatDate, loadLabel, money, TERMS, totalFor, weekday } from "../data/rules";
import type { Property, RepeatPlan, RepeatPlanInput } from "../data/types";
import { appearance, getStripe } from "../payments/stripe";
import { LoadOption, LOADS } from "./Book";

/** My Pickups → Repeat pickups: the same nights every week, booked and charged the day before. */
export function Repeat() {
  const { data } = useData();
  const features = useFeatures();
  const plan = useLive<RepeatPlan | null>((cb) => data.watchMyRepeatPlan(cb), [data]);
  const [editing, setEditing] = useState(false);

  if (plan === undefined) return <p className="muted">Loading…</p>;

  const head = (
    <div className="page-head">
      <div>
        <h1 className="page-title">Repeat pickups</h1>
        <p className="page-sub">Pick your nights once. We book and charge your card around noon the day before each one.</p>
      </div>
      <Link to="/pickups" className="btn btn-outline">My Pickups</Link>
    </div>
  );

  if (!plan && !features.repeatPickups) {
    return (
      <>
        {head}
        <div className="card empty">
          <p>Repeat pickups aren't available yet.</p>
          <p style={{ marginBottom: "1rem" }}>Until then, book each night from the app.</p>
          <Link to="/book" className="btn btn-dark">Book a pickup</Link>
        </div>
      </>
    );
  }

  return (
    <>
      {head}
      {plan && !editing ? (
        <PlanOverview plan={plan} onEdit={() => setEditing(true)} />
      ) : (
        <PlanForm plan={plan} onDone={() => setEditing(false)} onCancel={plan ? () => setEditing(false) : undefined} />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------------------------

function PlanOverview({ plan, onEdit }: { plan: RepeatPlan; onEdit: () => void }) {
  const { data } = useData();
  const closed = useClosedNights();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  const [property, setProperty] = useState<Property | null>(null);
  useEffect(() => { data.listProperties().then((ps) => setProperty(ps.find((p) => p.id === plan.propertyId) ?? null)).catch(() => {}); }, [data, plan.propertyId]);

  const per = totalFor(plan.bagCount, plan.boxes);
  const firstOpen = firstChangeableDate();
  // The next four weeks of this plan's nights.
  const upcoming = useMemo(() => {
    const out: string[] = [];
    const today = easternNow().date;
    for (let i = 1; i <= 28; i++) {
      const d = addDays(today, i);
      if (plan.weekdays.includes(weekday(d))) out.push(d);
    }
    return out;
  }, [plan.weekdays]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try { await fn(); } catch (e) { setError((e as Error).message || "Something went wrong. Try again."); } finally { setBusy(false); }
  }

  const paused = plan.status === "paused";
  return (
    <div className="repeat-grid">
      <section className="card pad repeat-plan" aria-labelledby="plan-h">
        <div className="split" style={{ alignItems: "flex-start" }}>
          <div>
            <h2 id="plan-h" className="sec-title">{nightsText(plan.weekdays)}</h2>
            <p className="muted small">Between 6 and 11 PM, {property?.name ?? "your community"}, Unit {plan.unitLabel}{plan.buildingLabel ? `, ${plan.buildingLabel}` : ""}</p>
          </div>
          <StatusBadge status={paused ? "pending_payment" : "confirmed"} label={paused ? "Paused" : "On"} />
        </div>

        {paused && plan.pausedReason === "card_declined" && (
          <p className="alert" role="alert">Your card was declined twice in a row, so we paused your repeat pickups. Add a card that works, then they turn back on.</p>
        )}
        {!paused && plan.lastRun?.outcome === "declined" && (
          <p className="alert" role="alert">Your card was declined for {formatDate(plan.lastRun.date)}, so that pickup isn't booked. Update your card to avoid missing the next one.</p>
        )}
        {plan.lastRun?.outcome === "full" && plan.lastRun.date >= easternNow().date && (
          <p className="note small">{formatDate(plan.lastRun.date)} was full, so it wasn't booked and you weren't charged.</p>
        )}

        <div className="meta">
          <Load bags={plan.bagCount} boxes={plan.boxes} small />
          <span>{loadLabel(plan.bagCount, plan.boxes)}</span>
          <b>{money(per)} a pickup</b>
          <span className="muted">about {monthlyEstimate(plan.weekdays, plan.bagCount, plan.boxes)} a month</span>
        </div>
        <p className="small">Card: {plan.card?.last4 ? `${cap(plan.card.brand)} ending ${plan.card.last4}` : "Saved card"}</p>

        <div className="row">
          <button className="btn btn-outline btn-sm" onClick={onEdit} disabled={busy}>{paused && plan.pausedReason === "card_declined" ? "Add a new card" : "Change"}</button>
          {paused ? (
            plan.pausedReason !== "card_declined" && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => run(() => data.repeatResume())}>Turn back on</button>
          ) : (
            <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => run(() => data.repeatPause())}>Pause</button>
          )}
          <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => setStopping(true)}>Stop repeat pickups</button>
        </div>
        {error && <p role="alert" className="err">{error}</p>}
      </section>

      <section className="card pad" aria-labelledby="next-h">
        <h2 id="next-h" className="sec-title">Next 4 weeks</h2>
        <p className="muted small" style={{ margin: ".3rem 0 .8rem" }}>Skip a night until noon the day before. After that it's booked; cancel it from My Pickups before 5 PM that day for a full refund.</p>
        <ul className="repeat-nights">
          {upcoming.map((d) => {
            const shut = closedReason(d, closed);
            const held = (plan.holds ?? []).some((h) => h.from <= d && d <= h.to);
            const skipped = plan.skipDates.includes(d) || held;
            const locked = d < firstOpen;
            return (
              <li key={d} className={skipped || shut ? "off" : ""}>
                <span className="rn-date">{formatDate(d, "day")}</span>
                <span className="rn-state muted small">
                  {shut ? `Closed: ${shut}` : paused ? "Paused" : held ? "Vacation hold" : skipped ? "Skipped" : locked ? "Booking now" : "Will book at noon the day before"}
                </span>
                {!shut && !locked && !held && (
                  <button className="btn btn-sm btn-outline" disabled={busy} onClick={() => run(() => data.repeatSkip(d, !skipped))}>
                    {skipped ? "Undo skip" : "Skip"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <HoldsCard plan={plan} busy={busy} run={run} />

      <Dialog open={stopping} onClose={() => setStopping(false)} title="Stop repeat pickups?">
        <p>We won't book or charge any more nights. Pickups already booked stay booked; you can cancel them from My Pickups. The card saved for repeat pickups is removed.</p>
        <div className="row" style={{ marginTop: "1rem" }}>
          <button className="btn btn-danger" disabled={busy} onClick={() => run(async () => { await data.repeatStop(); setStopping(false); })}>Stop repeat pickups</button>
          <button className="btn btn-outline" onClick={() => setStopping(false)}>Keep them</button>
        </div>
      </Dialog>
    </div>
  );
}

const cap = (s?: string) => (s ? s[0].toUpperCase() + s.slice(1) : "Card");

// ---------------------------------------------------------------------------------------------

type Step = "details" | "card";

function PlanForm({ plan, onDone, onCancel }: { plan: RepeatPlan | null; onDone: () => void; onCancel?: () => void }) {
  const { data, user } = useData();
  const [properties, setProperties] = useState<Property[] | null>(null);
  useEffect(() => { data.listProperties().then(setProperties).catch(() => setProperties([])); }, [data]);
  const d0 = user?.defaults;
  const [f, setF] = useState({
    weekdays: plan?.weekdays ?? [],
    propertyId: plan?.propertyId ?? d0?.propertyId ?? "",
    buildingLabel: plan?.buildingLabel ?? d0?.buildingLabel ?? "",
    unitLabel: plan?.unitLabel ?? d0?.unitLabel ?? "",
    bagCount: (plan?.bagCount ?? 1) as 0 | 1 | 2 | 3,
    boxes: plan?.boxes ?? false,
    instructions: plan?.instructions ?? d0?.instructions ?? "",
    name: plan?.contact.name ?? user?.name ?? "",
    phone: plan?.contact.phone ?? user?.phone ?? "",
    email: plan?.contact.email ?? user?.email ?? "",
    placement: !!plan,
    terms: !!plan,
    consent: false,
    newCard: !plan || plan.pausedReason === "card_declined",
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [step, setStep] = useState<Step>("details");
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const per = totalFor(f.bagCount, f.boxes);
  const priceChanged = !plan || plan.bagCount !== f.bagCount || !!plan.boxes !== f.boxes;
  const needsConsent = f.newCard || priceChanged || plan?.consent.version !== REPEAT.consentVersion;

  function validate() {
    const e: Record<string, string> = {};
    if (!f.weekdays.length) e.weekdays = "Choose at least one night.";
    if (!f.propertyId) e.propertyId = "Choose your community.";
    if (!/^[A-Za-z0-9][A-Za-z0-9 -]{0,15}$/.test(f.unitLabel.trim())) e.unitLabel = "Enter your unit, like 204 or 12-B.";
    if (f.name.trim().length < 2) e.name = "Enter your name.";
    if (f.phone.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "").length !== 10) e.phone = "Enter a 10-digit phone number.";
    if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) e.email = "Enter a valid email or leave it blank.";
    if (!f.placement) e.placement = "Agree to the placement rules to continue.";
    if (!f.terms) e.terms = "Agree to the service terms to continue.";
    if (needsConsent && !f.consent) e.consent = "Check the box to authorize repeat charges.";
    return e;
  }

  const input = (setupIntentId?: string): RepeatPlanInput => ({
    weekdays: f.weekdays,
    propertyId: f.propertyId,
    buildingLabel: f.buildingLabel.trim() || undefined,
    unitLabel: f.unitLabel.trim().toUpperCase(),
    bagCount: f.bagCount,
    boxes: f.boxes,
    instructions: f.instructions.trim() || undefined,
    contact: { name: f.name.trim(), phone: f.phone, email: f.email.trim() || undefined },
    acceptedServiceTermsVersion: TERMS.serviceTermsVersion,
    acceptedPlacementPolicy: true,
    ...(needsConsent ? { consentVersion: REPEAT.consentVersion } : {}),
    ...(setupIntentId ? { setupIntentId } : {}),
  });

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      document.getElementById(Object.keys(e)[0])?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (f.newCard) {
        const { clientSecret } = await data.repeatStartSetup();
        setClientSecret(clientSecret);
        setStep("card");
      } else {
        await data.repeatSave(input());
        onDone();
      }
    } catch (err) {
      setError((err as Error).message || "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function cardSaved(setupIntentId: string) {
    await data.repeatSave(input(setupIntentId));
    onDone();
  }

  const err = (k: string) => (errors[k] ? <p className="err" id={`${k}-err`}>{errors[k]}</p> : null);
  const inv = (k: string) => ({ "aria-invalid": errors[k] ? true : undefined, "aria-describedby": errors[k] ? `${k}-err` : undefined });

  if (step === "card" && clientSecret) {
    return (
      <section className="card pad repeat-card" aria-labelledby="card-h">
        <h2 id="card-h" className="sec-title">Card for repeat pickups</h2>
        <p className="muted small" style={{ margin: ".3rem 0 1rem" }}>
          {nightsText(f.weekdays)}, {money(per)} a pickup. Nothing is charged now; the first charge is around noon the day before your first night.
        </p>
        {clientSecret === "demo" ? (
          <DemoCard onSaved={cardSaved} />
        ) : (
          <Elements stripe={getStripe()} options={{ clientSecret, appearance }}>
            <RepeatCardForm onSaved={cardSaved} />
          </Elements>
        )}
        <button className="btn btn-outline btn-sm" style={{ marginTop: ".8rem" }} onClick={() => setStep("details")}>Back</button>
      </section>
    );
  }

  return (
    <form className="book" onSubmit={submit} noValidate>
      <div className="form">
        <section className="fsec" aria-labelledby="nights-h">
          <h2 id="nights-h">Which nights?</h2>
          <div className="body">
            <div className="weeknights" role="group" aria-labelledby="nights-h" id="weekdays" tabIndex={-1} {...inv("weekdays")}>
              {WEEKNIGHTS.map((w) => {
                const on = f.weekdays.includes(w.day);
                return (
                  <button type="button" key={w.day} aria-pressed={on} className="wk" onClick={() => set("weekdays", on ? f.weekdays.filter((d) => d !== w.day) : [...f.weekdays, w.day].sort())}>
                    <span className="wk-short" aria-hidden>{w.short}</span>
                    <span className="sr-only">{w.long}</span>
                  </button>
                );
              })}
            </div>
            {err("weekdays")}
            <p className="muted small">Holidays and nights we're closed are skipped automatically, and you aren't charged for them.</p>
          </div>
        </section>

        <section className="fsec" aria-labelledby="loc-h">
          <h2 id="loc-h">Pickup location</h2>
          <div className="body">
            <div className="field">
              <label htmlFor="propertyId">Apartment community</label>
              <select id="propertyId" className="input" value={f.propertyId} onChange={(e) => set("propertyId", e.target.value)} {...inv("propertyId")}>
                <option value="">Choose your community</option>
                {properties?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              {err("propertyId")}
            </div>
            <div className="grid2">
              <div className="field">
                <label htmlFor="buildingLabel">Building <span className="muted">(if any)</span></label>
                <input id="buildingLabel" className="input" value={f.buildingLabel} onChange={(e) => set("buildingLabel", e.target.value)} maxLength={40} />
              </div>
              <div className="field">
                <label htmlFor="unitLabel">Unit</label>
                <input id="unitLabel" className="input" value={f.unitLabel} onChange={(e) => set("unitLabel", e.target.value)} maxLength={16} {...inv("unitLabel")} />
                {err("unitLabel")}
              </div>
            </div>
          </div>
        </section>

        <section className="fsec" aria-labelledby="bags-h">
          <h2 id="bags-h">Each night</h2>
          <div className="body">
            <div className="loads" role="radiogroup" aria-labelledby="bags-h">
              <p className="load-group-label" aria-hidden>Trash bags</p>
              {LOADS.filter((l) => !l.boxes).map((l) => (
                <LoadOption key={`${l.bags}`} bags={l.bags} boxes={false} checked={f.bagCount === l.bags && !f.boxes} onPick={() => setF((x) => ({ ...x, bagCount: l.bags, boxes: false }))} />
              ))}
              <p className="load-group-label" aria-hidden>With flattened boxes</p>
              <div className="boxrow">
                {LOADS.filter((l) => l.boxes).map((l) => (
                  <LoadOption key={`${l.bags}b`} bags={l.bags} boxes checked={f.bagCount === l.bags && f.boxes} onPick={() => setF((x) => ({ ...x, bagCount: l.bags, boxes: true }))} />
                ))}
              </div>
            </div>
            <div className="field">
              <label htmlFor="instructions">Pickup instructions <span className="muted">(optional)</span></label>
              <textarea id="instructions" className="input" maxLength={280} value={f.instructions} onChange={(e) => set("instructions", e.target.value)} placeholder="Gate code, which side of the door, anything the crew should know" />
            </div>
          </div>
        </section>

        <section className="fsec" aria-labelledby="contact-h">
          <h2 id="contact-h">Contact</h2>
          <div className="body">
            <div className="field">
              <label htmlFor="name">Name</label>
              <input id="name" className="input" autoComplete="name" value={f.name} onChange={(e) => set("name", e.target.value)} {...inv("name")} />
              {err("name")}
            </div>
            <div className="grid2">
              <div className="field">
                <label htmlFor="phone">Mobile phone</label>
                <input id="phone" className="input" type="tel" autoComplete="tel" value={f.phone} onChange={(e) => set("phone", e.target.value)} {...inv("phone")} />
                {err("phone")}
              </div>
              <div className="field">
                <label htmlFor="email">Email <span className="muted">(optional)</span></label>
                <input id="email" className="input" type="email" autoComplete="email" value={f.email} onChange={(e) => set("email", e.target.value)} {...inv("email")} />
                {err("email")}
              </div>
            </div>
          </div>
        </section>

        <section className="fsec" aria-labelledby="agree-h">
          <h2 id="agree-h">Card and agreement</h2>
          <div className="body">
            {plan && plan.pausedReason !== "card_declined" && (
              <label className="check">
                <input type="checkbox" checked={f.newCard} onChange={(e) => set("newCard", e.target.checked)} />
                <span>Use a different card{plan.card?.last4 ? ` (now ${cap(plan.card.brand)} ending ${plan.card.last4})` : ""}</span>
              </label>
            )}
            <label className="check" id="placement" tabIndex={-1}>
              <input type="checkbox" checked={f.placement} onChange={(e) => set("placement", e.target.checked)} {...inv("placement")} />
              <span>I'll tie my bags and put them right outside my door before 6 PM each pickup night, and follow the placement rules.</span>
            </label>
            {err("placement")}
            <label className="check" id="terms" tabIndex={-1}>
              <input type="checkbox" checked={f.terms} onChange={(e) => set("terms", e.target.checked)} {...inv("terms")} />
              <span>I agree to the applicable Trash Lads <a href="/terms#service" target="_blank" rel="noreferrer">service terms, cancellation policy, and refund policy</a>.</span>
            </label>
            {err("terms")}
            {needsConsent && (
              <>
                <label className="check consent" id="consent" tabIndex={-1}>
                  <input type="checkbox" checked={f.consent} onChange={(e) => set("consent", e.target.checked)} {...inv("consent")} />
                  <span>{repeatConsentText(per)}</span>
                </label>
                {err("consent")}
              </>
            )}
          </div>
        </section>
      </div>

      <aside className="card pad summary" aria-label="Summary">
        <h2 className="sec-title">Summary</h2>
        <div style={{ marginTop: ".75rem" }}>
          <div className="sum-row"><span>Nights</span><b>{f.weekdays.length ? WEEKNIGHTS.filter((w) => f.weekdays.includes(w.day)).map((w) => w.short).join(", ") : "Not chosen"}</b></div>
          <div className="sum-row"><span>Each pickup</span><span>{money(per)}</span></div>
          <div className="sum-row sum-total"><span>About a month</span><span>{f.weekdays.length ? monthlyEstimate(f.weekdays, f.bagCount, f.boxes) : "$0.00"}</span></div>
        </div>
        <p className="muted small" style={{ marginTop: ".6rem" }}>Charged one pickup at a time, around noon the day before. Skipped and closed nights aren't charged.</p>
        <button className="btn btn-primary btn-lg" style={{ width: "100%", marginTop: "1rem" }} disabled={busy}>
          {busy ? "One moment…" : f.newCard ? "Continue to card" : "Save changes"}
        </button>
        {onCancel && <button type="button" className="btn btn-outline" style={{ width: "100%", marginTop: ".5rem" }} onClick={onCancel}>Cancel</button>}
        {error && <p role="alert" className="err" style={{ marginTop: ".6rem" }}>{error}</p>}
      </aside>
    </form>
  );
}

function RepeatCardForm({ onSaved }: { onSaved: (setupIntentId: string) => Promise<void> }) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!stripe || !elements) return;
    setBusy(true);
    setError(null);
    try {
      const { error: err, setupIntent } = await stripe.confirmSetup({
        elements,
        confirmParams: { return_url: `${window.location.origin}/repeat` },
        redirect: "if_required",
      });
      if (err) setError(err.message ?? "The card couldn't be saved.");
      else if (setupIntent) await onSaved(setupIntent.id);
    } catch (e) {
      setError((e as Error)?.message || "The card couldn't be saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="tl-pay">
      <PaymentElement options={{ wallets: { applePay: "auto", googlePay: "auto", link: "never" } }} />
      {error && <p role="alert" className="tl-pay-error">{error}</p>}
      <button className="tl-pay-button" disabled={!stripe || busy}>{busy ? "Saving…" : "Save card and start repeat pickups"}</button>
    </form>
  );
}

function DemoCard({ onSaved }: { onSaved: (setupIntentId: string) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="tl-pay">
      <p className="tl-pay-test">Demo mode: no real card. This saves a sample Visa ending 4242.</p>
      {error && <p role="alert" className="tl-pay-error">{error}</p>}
      <button className="tl-pay-button" disabled={busy} onClick={async () => {
        setBusy(true);
        try { await onSaved("seti_demo"); } catch (e) { setError((e as Error).message); setBusy(false); }
      }}>{busy ? "Saving…" : "Save card and start repeat pickups"}</button>
    </div>
  );
}

/** Vacation holds: pick the first and last night away; nothing is booked or charged in between. */
function HoldsCard({ plan, busy, run }: { plan: RepeatPlan; busy: boolean; run: (fn: () => Promise<void>) => Promise<void> }) {
  const { data } = useData();
  const min = firstChangeableDate();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const today = easternNow().date;
  const holds = (plan.holds ?? []).filter((h) => h.to >= today);
  const canAdd = from && to && to >= from && from >= min;
  return (
    <section className="card pad" aria-labelledby="holds-h">
      <h2 id="holds-h" className="sec-title">Going away?</h2>
      <p className="muted small" style={{ margin: ".3rem 0 .8rem" }}>Put your repeat pickups on hold while you're gone. Nothing is booked or charged during a hold, and they start again by themselves after.</p>
      {holds.length > 0 && (
        <ul className="repeat-nights" style={{ marginBottom: ".9rem" }}>
          {holds.map((h) => (
            <li key={`${h.from}-${h.to}`}>
              <span className="rn-date">{formatDate(h.from, "day")}</span>
              <span className="rn-state muted small">to {formatDate(h.to, "day")}</span>
              <button className="btn btn-sm btn-outline" disabled={busy} onClick={() => run(() => data.repeatRemoveHold(h.from, h.to))}>Remove</button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="grid2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!canAdd) return;
          run(async () => { await data.repeatHold(from, to); setFrom(""); setTo(""); });
        }}
      >
        <div className="field">
          <label htmlFor="hold-from">First night away</label>
          <input id="hold-from" type="date" className="input" min={min} value={from} onChange={(e) => { setFrom(e.target.value); if (!to || to < e.target.value) setTo(e.target.value); }} />
        </div>
        <div className="field">
          <label htmlFor="hold-to">Last night away</label>
          <input id="hold-to" type="date" className="input" min={from || min} value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <div>
          <button className="btn btn-outline" disabled={busy || !canAdd}>Add hold</button>
        </div>
      </form>
    </section>
  );
}
