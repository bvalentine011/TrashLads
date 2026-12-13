import { useEffect, useState } from "react";
import { shortRef, Stars, StatusBadge } from "../components/ui";
import { formatDate, money } from "../data/rules";
import { prettyPhone } from "./OwnerCustomers";
import { useData, useLive } from "../data/DataContext";
import type { Booking, CustomerSummary, Property, RefundRequest, Review, SupportRequest, SupportStatus } from "../data/types";

const CATEGORY: Record<string, string> = {
  missed_pickup: "Missed pickup", billing: "Charge or refund", damage: "Damage or left behind", account: "Account", other: "Other",
};
const STATUS: Record<SupportStatus, string> = { open: "Open", in_progress: "In progress", resolved: "Resolved" };
type Tab = SupportStatus | "canceled";

/** Where a refund request sits among the support tabs. */
function refundTab(r: RefundRequest): SupportStatus {
  if (r.status === "pending_review" || r.status === "failed") return "open";
  if (r.status === "approved") return "in_progress";
  return "resolved";
}
/** Customer cancellations and refunds you send yourself are automatic, not requests to handle. */
const isRequest = (r: RefundRequest) => r.status === "pending_review" || r.origin === "customer_exception";
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

type Item = { kind: "refund"; r: RefundRequest } | { kind: "support"; r: SupportRequest } | { kind: "review"; r: Review };
const ORDER: Record<Item["kind"], number> = { refund: 0, support: 1, review: 2 };

export function OwnerSupport() {
  const { data } = useData();
  const support = useLive<SupportRequest[]>((cb) => data.watchSupportQueue(cb), [data]);
  const refundsAll = useLive<RefundRequest[]>((cb) => data.watchRefundQueue(cb), [data]);
  const refunds = (refundsAll ?? []).filter(isRequest);
  const reviews = useLive<Review[]>((cb) => data.watchReviews(cb), [data]);
  const [tab, setTab] = useState<Tab>("open");
  const changed = useLive<Booking[]>((cb) => data.watchCanceledAndRefunded(cb), [data]);
  const [properties, setProperties] = useState<Property[]>([]);
  useEffect(() => {
    data.ownerListProperties().then(setProperties).catch(() => {});
  }, [data]);
  const changedList = [...(changed ?? [])].sort((a, b) => (b.canceledAt ?? b.paidAt ?? b.serviceDate).localeCompare(a.canceledAt ?? a.paidAt ?? a.serviceDate));

  // Who asked for each refund: name, email and phone from the customer directory.
  const [people, setPeople] = useState<Record<string, CustomerSummary>>({});
  const [peopleLoaded, setPeopleLoaded] = useState(false);
  const uids = [...new Set([...refunds.map((r) => r.uid), ...(reviews ?? []).map((r) => r.uid)])].sort().join(",");
  useEffect(() => {
    if (!uids || uids.split(",").every((u) => people[u])) return;
    data.ownerListCustomers()
      .then((list) => setPeople(Object.fromEntries(list.map((c) => [c.uid, c]))))
      .catch(() => {})
      .finally(() => setPeopleLoaded(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, uids]);

  const items: Item[] = [
    ...refunds.map((r) => ({ kind: "refund" as const, r })),
    ...(support ?? []).map((r) => ({ kind: "support" as const, r })),
    ...(reviews ?? []).map((r) => ({ kind: "review" as const, r })),
  ];
  const tabOf = (i: Item): SupportStatus => (i.kind === "refund" ? refundTab(i.r) : i.kind === "review" ? (i.r.status === "pending" ? "open" : "resolved") : i.r.status);
  // Refund requests first, then newest first.
  const list = items
    .filter((i) => tabOf(i) === tab)
    .sort((x, y) => (x.kind === y.kind ? y.r.createdAt.localeCompare(x.r.createdAt) : ORDER[x.kind] - ORDER[y.kind]));
  const loading = support === undefined || refundsAll === undefined || reviews === undefined;

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Support</h1>
          <p className="page-sub">Refund requests, Help page messages, reviews, and every canceled or refunded pickup, all in one place.</p>
        </div>
      </div>
      <div className="tabs" role="tablist" aria-label="Support status">
        {(Object.keys(STATUS) as SupportStatus[]).map((s) => (
          <button key={s} role="tab" aria-selected={tab === s} className="tab" onClick={() => setTab(s)}>
            {STATUS[s]} <span className="n">{items.filter((i) => tabOf(i) === s).length}</span>
          </button>
        ))}
        <button role="tab" aria-selected={tab === "canceled"} className="tab" onClick={() => setTab("canceled")}>
          Canceled &amp; refunded <span className="n">{changedList.length}</span>
        </button>
      </div>
      {tab === "canceled" ? (
        changed === undefined ? <p className="muted">Loading…</p> : changedList.length === 0 ? (
          <div className="card empty"><p>No canceled or refunded pickups</p><p>Pickups you or your customers cancel, and any refunds, show up here.</p></div>
        ) : (
          <ul className="queue">
            {changedList.map((b) => (
              <CanceledItem
                key={`cx-${b.id}`}
                b={b}
                propertyName={properties.find((p) => p.id === b.propertyId)?.name ?? "Community"}
                refunds={(refundsAll ?? []).filter((r) => r.bookingId === b.id)}
              />
            ))}
          </ul>
        )
      ) : loading ? <p className="muted">Loading…</p> : list.length === 0 ? (
        <div className="card empty"><p>Nothing {STATUS[tab as SupportStatus].toLowerCase()}</p><p>New refund requests, Help page messages and reviews land in Open.</p></div>
      ) : (
        <ul className="queue">
          {list.map((i) => i.kind === "refund"
            ? <RefundItem key={`rf-${i.r.id}`} r={i.r} person={people[i.r.uid]} peopleLoaded={peopleLoaded} />
            : i.kind === "review"
              ? <ReviewItem key={`rv-${i.r.id}`} r={i.r} person={people[i.r.uid]} />
              : <SupportItem key={`sp-${i.r.id}`} r={i.r} />)}
        </ul>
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

function RefundItem({ r, person, peopleLoaded }: { r: RefundRequest; person?: CustomerSummary; peopleLoaded: boolean }) {
  const { data } = useData();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = r.status === "pending_review";
  async function decide(decision: "approve" | "deny") {
    setBusy(true);
    setError(null);
    try {
      const cents = amount ? Math.round(parseFloat(amount) * 100) : undefined;
      await data.ownerReviewRefund(r.id, decision, decision === "approve" ? cents : undefined, note.trim() || undefined);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const outcome =
    r.status === "refunded" ? `Refunded ${money(r.approvedCents ?? r.requestedCents)}.` :
    r.status === "denied" ? "Denied." :
    r.status === "approved" ? `Approved ${money(r.approvedCents ?? r.requestedCents)}. Stripe is sending the refund.` :
    r.status === "failed" ? "The refund didn't go through in Stripe. Check Stripe, then refund it from the stop on the Route page." : null;
  return (
    <li className={`card pad${pending || r.status === "failed" ? " refund-flag" : ""}`} style={{ display: "grid", gap: ".6rem" }}>
      <div className="split">
        <span className="row" style={{ gap: ".5rem" }}>
          <span className="badge refund">Refund request</span>
          <b>{shortRef(r.bookingId)}</b>
        </span>
        <span className="muted small">Up to {money(r.requestedCents)}, {when(r.createdAt)}</span>
      </div>
      <p className="small">
        {person ? (
          <>
            <b>{person.name}</b>, <a href={`mailto:${person.email}`}>{person.email}</a>
            {person.phone && <>, <a href={`tel:${person.phone}`}>{prettyPhone(person.phone)}</a></>}
          </>
        ) : <span className="muted">{peopleLoaded ? "Customer details not found (the account may have been deleted)." : "Loading customer…"}</span>}
      </p>
      <p>“{r.reason}”</p>
      {pending ? (
        <>
          <div className="grid2">
            <div className="field">
              <label htmlFor={`amt-${r.id}`}>Refund amount ($)</label>
              <input id={`amt-${r.id}`} className="input num" inputMode="decimal" placeholder={(r.requestedCents / 100).toFixed(2)} value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor={`note-${r.id}`}>Note to the resident</label>
              <input id={`note-${r.id}`} className="input" placeholder="Required if you deny" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
          <p className="muted small">Approving refunds their card through Stripe. Either way, they see your decision in My Pickups.</p>
          {error && <p className="alert" role="alert">{error}</p>}
          <div className="row">
            <button className="btn btn-dark btn-sm" disabled={busy} onClick={() => decide("approve")}>Approve refund</button>
            <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => decide("deny")}>Deny</button>
          </div>
        </>
      ) : (
        <p><b>{outcome}</b>{r.reviewNote && <span className="muted"> Your note: “{r.reviewNote}”</span>}</p>
      )}
    </li>
  );
}

function ReviewItem({ r, person }: { r: Review; person?: CustomerSummary }) {
  const { data } = useData();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function set(status: Review["status"]) {
    setBusy(true);
    setError(null);
    try {
      await data.ownerSetReview(r.id, status);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const low = r.rating <= 2;
  return (
    <li className="card pad" style={{ display: "grid", gap: ".6rem" }}>
      <div className="split">
        <span className="row" style={{ gap: ".5rem" }}>
          <span className="badge review">Review</span>
          <Stars value={r.rating} size={18} />
          <b>{r.bookingId ? shortRef(r.bookingId) : "General"}</b>
        </span>
        <span className="muted small">{when(r.updatedAt)}</span>
      </div>
      {r.comment ? <p>“{r.comment}”</p> : <p className="muted">No comment, stars only.</p>}
      <p className="small">
        Shows as <b>{r.displayName}</b>
        {person && <> · <a href={`mailto:${person.email}`}>{person.email}</a>{person.phone && <>, <a href={`tel:${person.phone}`}>{prettyPhone(person.phone)}</a></>}</>}
      </p>
      {low && r.status === "pending" && <p className="note small">Low rating. You might reach out to this customer before deciding.</p>}
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="row">
        {r.status !== "approved" && <button className="btn btn-dark btn-sm" disabled={busy} onClick={() => set("approved")}>Show on website</button>}
        {r.status !== "hidden" && <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => set("hidden")}>{r.status === "approved" ? "Remove from website" : "Don't show"}</button>}
        {r.status !== "pending" && <span className="muted small">{r.status === "approved" ? "Shown on the Home page." : "Not shown on the website."}</span>}
      </div>
    </li>
  );
}

/** Who canceled: recorded on newer bookings; for older ones, a customer cancel left a refund request. */
function canceledByLabel(b: Booking, refunds: RefundRequest[]): string {
  const by = b.canceledBy ?? (refunds.some((r) => r.origin === "customer_cancel") ? "customer" : undefined);
  const at = b.canceledAt ? `, ${when(b.canceledAt)}` : "";
  return by === "owner" ? `Canceled by you${at}` : by === "customer" ? `Canceled by the customer${at}` : `Canceled${at}`;
}

function CanceledItem({ b, propertyName, refunds }: { b: Booking; propertyName: string; refunds: RefundRequest[] }) {
  const { data } = useData();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const left = b.price.totalCents - b.amountRefundedCents;
  const canRefund = b.status === "canceled" && !!b.paidAt && left > 0 && b.refundState !== "pending";
  const refundBadge =
    b.refundState === "full" ? `Refunded ${money(b.amountRefundedCents)}` :
    b.refundState === "partial" ? `Refunded ${money(b.amountRefundedCents)} of ${money(b.price.totalCents)}` :
    b.refundState === "pending" ? "Refund in progress" :
    b.paidAt ? "Not refunded" : "Never paid";
  async function refund() {
    setBusy(true);
    setError(null);
    try {
      await data.ownerRefund(b.id, "Canceled pickup");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const reasons = refunds.filter((r) => r.status !== "denied");
  return (
    <li className={`card pad${canRefund ? " refund-flag" : ""}`} style={{ display: "grid", gap: ".5rem" }}>
      <div className="split">
        <span className="row" style={{ gap: ".5rem" }}>
          <b>{formatDate(b.serviceDate)}</b>
          <StatusBadge status={b.status} />
          <span className={`badge${canRefund ? " refund" : ""}`}>{refundBadge}</span>
        </span>
        <span className="muted small">{shortRef(b.id)}</span>
      </div>
      <p className="small">{propertyName}{b.buildingLabel ? `, ${b.buildingLabel}` : ""}, Unit {b.unitLabel}</p>
      {(b.contact?.name || b.contact?.phone) && (
        <p className="small">
          {b.contact?.name && <b>{b.contact.name}</b>}
          {b.contact?.phone && <>{b.contact?.name ? ", " : ""}<a href={`tel:${b.contact.phone}`}>{prettyPhone(b.contact.phone)}</a></>}
        </p>
      )}
      <p className="small muted">{`${b.status === "canceled" ? canceledByLabel(b, refunds) : "Refunded after the pickup"}. Paid ${money(b.price.totalCents)}.`}</p>
      {reasons.length > 0 && (
        <ul className="small" style={{ margin: 0, paddingLeft: "1.1rem" }}>
          {reasons.map((r) => (
            <li key={r.id}>{money(r.approvedCents ?? r.requestedCents)}: “{r.reason}”{r.status === "failed" ? " (failed in Stripe)" : ""}</li>
          ))}
        </ul>
      )}
      {error && <p className="alert" role="alert">{error}</p>}
      {canRefund && (
        <div><button className="btn btn-dark btn-sm" disabled={busy} onClick={refund}>{busy ? "Refunding…" : `Refund ${money(left)}`}</button></div>
      )}
    </li>
  );
}
