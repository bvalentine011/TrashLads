import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Dialog } from "../components/ui";
import { useData } from "../data/DataContext";
import { recentMonths, type PropertyReportResult } from "../data/propertyReport";
import { easternNow, formatDate } from "../data/rules";
import type { Property, VisitDay } from "../data/types";

/** Owner → Reports: a community's month, reviewed here, then emailed to its property manager. */
export function OwnerReports() {
  const { data } = useData();
  const [params, setParams] = useSearchParams();
  const [properties, setProperties] = useState<Property[] | null>(null);
  const months = recentMonths(easternNow().date);
  const propertyId = params.get("community") ?? "";
  // Default to last month: that's the one that's finished.
  const month = params.get("month") ?? months[1];
  const [result, setResult] = useState<PropertyReportResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<string | null>(null);

  useEffect(() => {
    data.ownerListProperties().then((ps) => {
      const live = ps.filter((p) => !p.deleted);
      setProperties(live);
      if (!propertyId && live[0]) setParams({ community: live[0].id, month }, { replace: true });
    }).catch((e) => setError((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  useEffect(() => {
    if (!propertyId) return;
    let live = true;
    setLoading(true);
    setError(null);
    setSent(null);
    data.ownerPropertyReport(propertyId, month)
      .then((r) => live && setResult(r))
      .catch((e) => live && setError((e as Error).message))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [data, propertyId, month]);

  async function send() {
    setSending(true);
    setError(null);
    try {
      const r = await data.ownerSendPropertyReport(propertyId, month);
      setSent(`Sent to ${r.sentTo}.`);
      setResult((x) => (x ? { ...x, lastSentAt: r.sentAt } : x));
      setConfirming(false);
    } catch (e) {
      setError((e as Error).message);
      setConfirming(false);
    } finally {
      setSending(false);
    }
  }

  const r = result?.report;
  const email = result?.contact?.email;
  const stats: [string, string][] = r
    ? [
        ["Pickups completed", String(r.pickupsCompleted)],
        ["Bags taken to the dumpster", String(r.bagsCollected)],
        ["Nights serviced", String(r.nightsServiced)],
        ["Apartments served", String(r.homesServed)],
        ["Came back for more", String(r.returningHomes)],
        ["Completed as booked", r.completionRate === null ? "None due" : `${r.completionRate}%`],
        ...(r.boxPickups ? ([["With flattened boxes", String(r.boxPickups)]] as [string, string][]) : []),
        ...(r.moveOutCleanouts ? ([["Move-out cleanouts", String(r.moveOutCleanouts)]] as [string, string][]) : []),
        ["With photo proof", String(r.photosTaken)],
      ]
    : [];

  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Property reports</h1>
          <p className="page-sub">What you did at each community, month by month. Check it, then email it to the property manager.</p>
        </div>
        <Link to="/owner/communities" className="btn btn-outline btn-sm">Communities</Link>
      </div>

      <VisitsCard />

      <h2 className="sec-title" style={{ marginBottom: "-.5rem" }}>Community report</h2>
      <div className="grid2 report-pick">
        <div className="field">
          <label htmlFor="r-community">Community</label>
          <select id="r-community" className="input" value={propertyId} onChange={(e) => setParams({ community: e.target.value, month })}>
            {properties?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="r-month">Month</label>
          <select id="r-month" className="input" value={month} onChange={(e) => setParams({ community: propertyId, month: e.target.value })}>
            {months.map((m, i) => <option key={m} value={m}>{new Date(`${m}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric" })}{i === 0 ? " (so far)" : ""}</option>)}
          </select>
        </div>
      </div>

      {properties?.length === 0 && <div className="card empty"><p>Add a community first.</p></div>}
      {error && <p className="alert" role="alert">{error}</p>}
      {loading && !r && <p className="muted">Loading…</p>}

      {r && (
        <section className={`card pad report${loading ? " is-loading" : ""}`} aria-labelledby="rep-h">
          <h2 id="rep-h" className="sec-title">Trash Lads at {r.propertyName}: {r.monthLabel}</h2>
          <p className="muted small" style={{ margin: ".3rem 0 1rem" }}>Counts only. The email doesn't include residents' names, apartment numbers or what you earned.</p>
          <dl className="report-stats">
            {stats.map(([k, v]) => (
              <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
            ))}
          </dl>
          <h3 className="report-sub">Missed pickups</h3>
          {r.missed.length ? (
            <ul className="report-missed">
              {r.missed.map((m, i) => <li key={i}><b>{formatDate(m.date, "short")}</b>{m.note ? `: ${m.note}` : ""}</li>)}
            </ul>
          ) : (
            <p className="small">{r.pickupsCompleted ? "None this month." : "No pickups this month."}</p>
          )}
          {r.missed.length > 0 && <p className="muted small">Your notes on missed pickups are included in the email. Check they read well before sending.</p>}

          <div className="report-send">
            {email ? (
              <>
                <p className="small">
                  To <b>{result?.contact?.name ? `${result.contact.name} (${email})` : email}</b>
                  {result?.lastSentAt && <span className="muted">. Last sent {new Date(result.lastSentAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>}
                </p>
                <button className="btn btn-primary" onClick={() => setConfirming(true)} disabled={sending}>{result?.lastSentAt ? "Send again" : "Send report"}</button>
              </>
            ) : (
              <p className="small">No property manager email for this community yet. <Link to="/owner/communities">Add it in Communities</Link> to send this report.</p>
            )}
            {sent && <p className="note small" role="status">{sent}</p>}
          </div>
        </section>
      )}

      <Dialog open={confirming} onClose={() => setConfirming(false)} title="Send this report?">
        <p>We'll email the {r?.monthLabel} report for {r?.propertyName} to {email}.</p>
        <div className="row" style={{ marginTop: "1rem" }}>
          <button className="btn btn-primary" disabled={sending} onClick={send}>{sending ? "Sending…" : "Send report"}</button>
          <button className="btn btn-outline" onClick={() => setConfirming(false)}>Not yet</button>
        </div>
      </Dialog>
    </div>
  );
}

const SOURCE_LABEL: Record<string, string> = {
  flyer: "Flyer link", direct: "Typed in or QR code", google: "Google", facebook: "Facebook", instagram: "Instagram", nextdoor: "Nextdoor", other: "Other sites",
};

/** Anonymous website visits: how many browsers opened trashlads.com each day (yours aren't counted). */
function VisitsCard() {
  const { data } = useData();
  const [days, setDays] = useState<VisitDay[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { data.ownerVisits(30).then(setDays).catch((e) => setError((e as Error).message)); }, [data]);

  // Fill in days with no visits so the last 14 days always show.
  const today = easternNow().date;
  const byDate = new Map((days ?? []).map((d) => [d.date, d]));
  const last14 = Array.from({ length: 14 }, (_, i) => {
    const t = new Date(`${today}T12:00:00Z`);
    t.setUTCDate(t.getUTCDate() - i);
    const date = t.toISOString().slice(0, 10);
    return byDate.get(date) ?? { date, visitors: 0, returning: 0, sources: {} };
  });
  const week = last14.slice(0, 7);
  const weekTotal = week.reduce((n, d) => n + d.visitors, 0);
  const weekSources = new Map<string, number>();
  for (const d of week) for (const [k, v] of Object.entries(d.sources)) weekSources.set(k, (weekSources.get(k) ?? 0) + (v ?? 0));
  const max = Math.max(1, ...last14.map((d) => d.visitors));

  return (
    <section className="card pad" aria-labelledby="visits-h">
      <h2 id="visits-h" className="sec-title">Website visits</h2>
      <p className="muted small" style={{ margin: ".3rem 0 1rem" }}>How many people opened trashlads.com each day. Each phone or computer counts once a day. Your own devices, search engines and other robots aren't counted (robots are filtered from Dec 30 on).</p>
      {error && <p className="alert" role="alert">{error}</p>}
      {!days && !error && <p className="muted">Loading…</p>}
      {days && (
        <>
          <dl className="report-stats" style={{ marginBottom: "1rem" }}>
            <div><dt>Today</dt><dd>{last14[0].visitors}</dd></div>
            <div><dt>Last 7 days</dt><dd>{weekTotal}</dd></div>
            <div><dt>On phones (7 days)</dt><dd>{week.reduce((n, d) => n + (d.devices?.phone ?? 0), 0)}</dd></div>
            <div><dt>Came back again (7 days)</dt><dd>{week.reduce((n, d) => n + d.returning, 0)}</dd></div>
          </dl>
          {weekSources.size > 0 && (
            <p className="small" style={{ marginBottom: ".8rem" }}>
              <b>Where they came from (7 days):</b>{" "}
              {[...weekSources.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${SOURCE_LABEL[k] ?? k} ${v}`).join(", ")}
            </p>
          )}
          <ul className="visit-bars" aria-label="Visitors per day, last 14 days">
            {last14.map((d) => (
              <li key={d.date}>
                <span className="vb-date">{formatDate(d.date, "short")}</span>
                <span className="vb-track" aria-hidden><span className="vb-fill" style={{ width: `${(d.visitors / max) * 100}%` }} /></span>
                <span className="vb-n">{d.visitors}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
