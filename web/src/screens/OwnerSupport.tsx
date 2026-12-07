import { useEffect, useState } from "react";
import { shortRef, StatusBadge } from "../components/ui";
import { money } from "../data/rules";
import { prettyPhone } from "./OwnerCustomers";
import { useData, useLive } from "../data/DataContext";
import type { CustomerSummary, RefundRequest, SupportRequest, SupportStatus } from "../data/types";

const CATEGORY: Record<string, string> = {
  missed_pickup: "Missed pickup", billing: "Charge or refund", damage: "Damage or left behind", account: "Account", other: "Other",
};
const STATUS: Record<SupportStatus, string> = { open: "Open", in_progress: "In progress", resolved: "Resolved" };

export function OwnerSupport() {
  const { data } = useData();
  const all = useLive<SupportRequest[]>((cb) => data.watchSupportQueue(cb), [data]);
  const refunds = (useLive<RefundRequest[]>((cb) => data.watchRefundQueue(cb), [data]) ?? []).filter((r) => r.status === "pending_review");
  const [tab, setTab] = useState<SupportStatus>("open");
  const list = (all ?? []).filter((r) => r.status === tab);

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Support</h1>
          <p className="page-sub">Everything residents need from you. Refund requests come first; replies you add to support messages show on their Help page.</p>
        </div>
      </div>
      {refunds.length > 0 && <RefundQueue refunds={refunds} />}
      <h2 className="sec-title" style={{ margin: "1.5rem 0 .75rem" }}>Support messages</h2>
      <div className="tabs" role="tablist" aria-label="Support status">
        {(Object.keys(STATUS) as SupportStatus[]).map((s) => (
          <button key={s} role="tab" aria-selected={tab === s} className="tab" onClick={() => setTab(s)}>
            {STATUS[s]} <span className="n">{(all ?? []).filter((r) => r.status === s).length}</span>
          </button>
        ))}
      </div>
      {all === undefined ? <p className="muted">Loading…</p> : list.length === 0 ? (
        <div className="card empty"><p>Nothing {STATUS[tab].toLowerCase()}</p><p>New reports from the Help page land in Open.</p></div>
      ) : (
        <ul className="queue">{list.map((r) => <SupportItem key={r.id} r={r} />)}</ul>
      )}
    </>
  );
}

function SupportItem({ r }: { r: SupportRequest }) {
  const { data } = useData();
  const [note, setNote] = useState(r.ownerNote ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function set(status: SupportStatus) {
    setBusy(true);
    setError(null);
    try {
      await data.ownerUpdateSupport(r.id, status, note.trim());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <li className="card pad" style={{ display: "grid", gap: ".75rem" }}>
      <div className="split">
        <span className="row" style={{ gap: ".5rem" }}>
          <span className="badge">Support</span>
          <b>{CATEGORY[r.category]}{r.bookingId ? `, ${shortRef(r.bookingId)}` : ""}</b>
        </span>
        <StatusBadge status={r.status} label={STATUS[r.status]} />
      </div>
      <p>{r.message}</p>
      <p className="muted small">
        {r.contactName}, <a href={`mailto:${r.contactEmail}`}>{r.contactEmail}</a>, {new Date(r.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
      </p>
      <div className="field">
        <label htmlFor={`n-${r.id}`}>Reply to the resident</label>
        <input id={`n-${r.id}`} className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Sorry about that. We've refunded the pickup." />
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="row">
        {r.status !== "in_progress" && r.status !== "resolved" && <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => set("in_progress")}>Mark in progress</button>}
        {r.status !== "resolved" && <button className="btn btn-dark btn-sm" disabled={busy} onClick={() => set("resolved")}>Resolve</button>}
        {r.status === "resolved" && <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => set("open")}>Reopen</button>}
      </div>
    </li>
  );
}

function RefundQueue({ refunds }: { refunds: RefundRequest[] }) {
  const { data } = useData();
  // Who asked: name, email and phone from the customer directory.
  const [people, setPeople] = useState<Record<string, CustomerSummary>>({});
  const [peopleLoaded, setPeopleLoaded] = useState(false);
  const uids = refunds.map((r) => r.uid).sort().join(",");
  useEffect(() => {
    if (!uids || uids.split(",").every((u) => people[u])) return;
    data.ownerListCustomers()
      .then((list) => setPeople(Object.fromEntries(list.map((c) => [c.uid, c]))))
      .catch(() => {})
      .finally(() => setPeopleLoaded(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, uids]);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function decide(r: RefundRequest, decision: "approve" | "deny") {
    setBusy(r.id);
    setError(null);
    try {
      const dollars = amounts[r.id];
      const cents = dollars ? Math.round(parseFloat(dollars) * 100) : undefined;
      await data.ownerReviewRefund(r.id, decision, decision === "approve" ? cents : undefined, notes[r.id]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  return (
    <section className="card pad refund-flag" aria-labelledby="rq-h">
      <h2 id="rq-h" className="sec-title">Refund requests <span className="badge refund" style={{ marginLeft: ".4rem" }}>{refunds.length}</span></h2>
      <p className="muted small">Approve to refund the card through Stripe, or deny with a note. The resident sees your decision in My Pickups.</p>
      {error && <p className="alert" role="alert" style={{ marginTop: ".75rem" }}>{error}</p>}
      <ul className="queue" style={{ marginTop: "1rem" }}>
        {refunds.map((r) => (
          <li key={r.id} style={{ borderTop: "1px solid var(--line-soft)", paddingTop: "1rem", display: "grid", gap: ".6rem" }}>
            <div className="split"><span className="row" style={{ gap: ".5rem" }}><span className="badge refund">Refund request</span><b>{shortRef(r.bookingId)}</b></span><span className="muted small">Up to {money(r.requestedCents)}, {new Date(r.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span></div>
            <p className="small">
              {people[r.uid] ? (
                <>
                  <b>{people[r.uid].name}</b>, <a href={`mailto:${people[r.uid].email}`}>{people[r.uid].email}</a>
                  {people[r.uid].phone && <>, <a href={`tel:${people[r.uid].phone}`}>{prettyPhone(people[r.uid].phone!)}</a></>}
                </>
              ) : <span className="muted">{peopleLoaded ? "Customer details not found (the account may have been deleted)." : "Loading customer…"}</span>}
            </p>
            <p>“{r.reason}”</p>
            <div className="grid2">
              <div className="field">
                <label htmlFor={`amt-${r.id}`}>Refund amount ($)</label>
                <input id={`amt-${r.id}`} className="input num" inputMode="decimal" placeholder={(r.requestedCents / 100).toFixed(2)} value={amounts[r.id] ?? ""} onChange={(e) => setAmounts({ ...amounts, [r.id]: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor={`note-${r.id}`}>Note to the resident</label>
                <input id={`note-${r.id}`} className="input" placeholder="Required if you deny" value={notes[r.id] ?? ""} onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })} />
              </div>
            </div>
            <div className="row">
              <button className="btn btn-dark btn-sm" disabled={busy === r.id} onClick={() => decide(r, "approve")}>Approve refund</button>
              <button className="btn btn-outline btn-sm" disabled={busy === r.id} onClick={() => decide(r, "deny")}>Deny</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
