import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Dialog } from "../components/ui";
import { useData } from "../data/DataContext";
import { recentMonths, type PropertyReportResult } from "../data/propertyReport";
import { easternNow, formatDate } from "../data/rules";
import type { Property } from "../data/types";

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
