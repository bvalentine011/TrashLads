import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { PickupPhoto } from "../components/PickupPhoto";
import { compressPhoto } from "../data/photo";
import { Dialog, Load, Plate, shortRef, StatusBadge } from "../components/ui";
import { useClosedNights, useData, useFeatures, useLive } from "../data/DataContext";
import { addDays, clock, closedReason, easternNow, formatDate, loadLabel, money, SCHEDULE, weekday } from "../data/rules";
import type { Booking, BookingStatus, Property, RefundRequest, RepeatPlan } from "../data/types";
import type { PushStatus } from "../data/push";
import { PUSH_HELP } from "./Account";

const ON_ROUTE: BookingStatus[] = ["confirmed", "in_progress", "completed", "missed"];

/** "203" → "2", "1105" → "11", "3C" → "3". Unknown shapes go under "Floor not known". */
function floorOf(unit: string): string | null {
  const m = unit.match(/^(\d+)/);
  if (!m) return null;
  return m[1].length >= 3 ? m[1].slice(0, -2) : m[1].length === 1 ? m[1] : null;
}

/** Monday of the week that contains this date. */
function mondayOf(iso: string): string {
  const wd = weekday(iso);
  return addDays(iso, wd === 0 ? -6 : 1 - wd);
}

/** On weekends there's nothing left this week, so open on next week. */
function defaultWeek(today: string): string {
  const wd = weekday(today);
  return wd === 6 || wd === 0 ? addDays(mondayOf(today), 7) : mondayOf(today);
}

function weekLabel(monday: string, today: string): string {
  const current = mondayOf(today);
  if (monday === current) return "This week";
  if (monday === addDays(current, 7)) return "Next week";
  if (monday === addDays(current, -7)) return "Last week";
  return `Week of ${formatDate(monday, "short")}`;
}

const netCents = (b: Booking) => b.price.totalCents - b.amountRefundedCents;

export function Owner() {
  const { data } = useData();
  const today = easternNow().date;
  const [monday, setMonday] = useState(() => defaultWeek(today));
  const sunday = addDays(monday, 6);
  const week = useLive<Booking[]>((cb) => data.watchRange(monday, sunday, cb), [data, monday]);
  const refunds = useLive<RefundRequest[]>((cb) => data.watchRefundQueue(cb), [data]) ?? [];
  const [properties, setProperties] = useState<Property[]>([]);
  const [open, setOpen] = useState<Booking | null>(null);
  const [missing, setMissing] = useState<Booking | null>(null);
  const [completing, setCompleting] = useState<Booking | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const closedNights = useClosedNights();
  useEffect(() => setToggled({}), [monday]);
  useEffect(() => {
    // The owner list includes paused and deleted communities, so every booking shows a real name.
    data.ownerListProperties().then(setProperties).catch(() => data.listProperties().then(setProperties).catch(() => {}));
  }, [data]);
  const propName = (id: string) => properties.find((p) => p.id === id)?.name ?? "Community";

  const all = (week ?? []).filter((b) => b.status !== "expired" && b.status !== "payment_failed");
  const days = useMemo(() => {
    const out: { date: string; list: Booking[] }[] = [];
    for (let i = 0; i < 7; i++) {
      const date = addDays(monday, i);
      const list = all.filter((b) => b.serviceDate === date);
      if (i < 5 || list.length) out.push({ date, list });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [week, monday]);

  const onRoute = all.filter((b) => ON_ROUTE.includes(b.status));
  const weekStops = onRoute.length;
  const weekBags = onRoute.reduce((s, b) => s + b.bagCount, 0);
  const weekDone = onRoute.filter((b) => b.status === "completed").length;
  const weekPaid = all.filter((b) => b.paidAt && b.status !== "canceled").reduce((s, b) => s + netCents(b), 0);
  const pendingRefunds = refunds.filter((r) => r.status === "pending_review");

  // Tonight opens by itself; in other weeks, the first night with pickups does.
  const autoOpen = days.some((d) => d.date === today) ? today : days.find((d) => d.list.some((b) => ON_ROUTE.includes(b.status)))?.date;
  const isOpen = (date: string) => toggled[date] ?? date === autoOpen;

  async function act(fn: () => Promise<unknown>, id: string) {
    setBusyId(id);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  const current = mondayOf(today);
  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">{weekLabel(monday, today)}</h1>
          <p className="page-sub">{`${formatDate(monday, "short")} – ${formatDate(addDays(monday, 4), "short")}, pickups ${clock(SCHEDULE.windowStartMinutes)}–${clock(SCHEDULE.windowEndMinutes)}`}</p>
        </div>
        <div className="week-nav" role="group" aria-label="Choose a week">
          <Link to="/owner/closed" className="btn btn-outline btn-sm">Closed nights</Link>
          <Link to="/owner/reports" className="btn btn-outline btn-sm">Reports</Link>
          <button className="btn btn-outline btn-sm" aria-label="Previous week" onClick={() => setMonday(addDays(monday, -7))}>‹</button>
          {monday !== current && <button className="btn btn-outline btn-sm" onClick={() => setMonday(current)}>This week</button>}
          <button className="btn btn-outline btn-sm" aria-label="Next week" onClick={() => setMonday(addDays(monday, 7))}>›</button>
        </div>
      </div>

      {error && <p className="alert" role="alert">{error}</p>}

      <section className="week-stats" aria-label="Week summary">
        <div><p className="k">Stops</p><p className="v">{weekStops}</p></div>
        <div><p className="k">Bags</p><p className="v">{weekBags}</p></div>
        <div><p className="k">Done</p><p className="v">{weekDone}<span className="of"> of {weekStops}</span></p></div>
        <div><p className="k">Paid</p><p className="v">{money(weekPaid)}</p></div>
      </section>

      {pendingRefunds.length > 0 && (
        <Link to="/owner/support" className="card pad refund-flag" style={{ display: "block" }}>
          <span className="badge refund">Refund request</span>{" "}
          <b>{pendingRefunds.length === 1 ? "1 refund request is" : `${pendingRefunds.length} refund requests are`} waiting in Support.</b>
        </Link>
      )}

      {week === undefined ? (
        <p className="muted">Loading the week…</p>
      ) : (
        <ul className="days">
          {days.map(({ date, list }) => {
            const stops = list.filter((b) => ON_ROUTE.includes(b.status));
            const bags = stops.reduce((s, b) => s + b.bagCount, 0);
            const done = stops.filter((b) => b.status === "completed").length;
            const missed = stops.filter((b) => b.status === "missed").length;
            const toDo = stops.filter((b) => b.status === "confirmed" || b.status === "in_progress").length;
            const confirmed = stops.filter((b) => b.status === "confirmed").length;
            const waiting = list.filter((b) => b.status === "pending_payment").length;
            const canceled = list.filter((b) => b.status === "canceled").length;
            const expanded = stops.length > 0 && isOpen(date);
            const isToday = date === today;
            const past = date < today;
            const closedWhy = closedReason(date, closedNights);
            return (
              <li key={date} className={`day${isToday ? " today" : ""}${stops.length ? "" : " day-none"}${past ? " past" : ""}`}>
                {!stops.length ? (
                  <div className="day-head day-head-empty">
                    <span className="day-date"><b>{formatDate(date, "day").split(",")[0]}</b><span>{formatDate(date, "short")}</span></span>
                    <span className="muted">{closedWhy ? `Closed: ${closedWhy}` : `No pickups${isToday ? " tonight" : ""}`}{waiting ? `, ${waiting} waiting on payment` : ""}</span>
                  </div>
                ) : (
                <button
                  className="day-head btn-reset"
                  aria-expanded={stops.length ? expanded : undefined}
                  disabled={!stops.length}
                  onClick={() => setToggled({ ...toggled, [date]: !expanded })}
                >
                  <span className="day-date">
                    <b>{formatDate(date, "day").split(",")[0]}</b>
                    <span>{formatDate(date, "short")}</span>
                  </span>
                  <span className="day-sum">
                    {stops.length ? (
                      <>
                        <b>{stops.length} {stops.length === 1 ? "stop" : "stops"}</b>{`, ${bags} ${bags === 1 ? "bag" : "bags"}`}
                        {isToday && <span className="tag-tonight">Tonight</span>}
                        {closedWhy && <span className="tag-closed">Closed: {closedWhy}</span>}
                        <span className="day-sub">
                          {toDo ? `${toDo} to do` : done === stops.length ? "All done" : ""}
                          {done && toDo ? `, ${done} done` : ""}
                          {missed ? `, ${missed} missed` : ""}
                        </span>
                      </>
                    ) : (
                      <span className="muted">No pickups{isToday ? " tonight" : ""}</span>
                    )}
                  </span>
                  {stops.length > 0 && (
                    <span className="day-progress" aria-hidden="true">
                      <span className="bar"><span style={{ width: `${Math.round(((done + missed) / stops.length) * 100)}%` }} /></span>
                      <span className="chev">{expanded ? "▴" : "▾"}</span>
                    </span>
                  )}
                </button>
                )}
                {expanded && (
                  <div className="day-body">
                    <div className="day-actions">
                      {confirmed > 0 && !past && (
                        <button className="btn btn-primary btn-sm" disabled={busyId === `start-${date}`} onClick={() => act(() => data.ownerStartNight(date), `start-${date}`)}>
                          Start route
                        </button>
                      )}
                      {waiting > 0 && <span className="muted small">{waiting} waiting on payment</span>}
                      {canceled > 0 && <span className="muted small">{canceled} canceled</span>}
                    </div>
                    <DayRoute
                      list={list}
                      propName={propName}
                      busyId={busyId}
                      onOpen={setOpen}
                      onComplete={setCompleting}
                      onMissed={setMissing}
                      onUndo={(b) => act(() => data.ownerSetStatus(b.id, "confirmed"), b.id)}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <NearbyButton properties={properties.filter((p) => p.enabled && !p.deleted)} />
      <OwnerPhoneAlerts />
      <RepeatSwitch />

      <StopDialog booking={open} propertyName={open ? propName(open.propertyId) : ""} onClose={() => setOpen(null)} />
      <MissedDialog booking={missing} onClose={() => setMissing(null)} />
      <CompleteDialog booking={completing} onClose={() => setCompleting(null)} />
    </div>
  );
}

/** One night's stops, grouped community → building → floor, in walking order. */
function DayRoute({ list, propName, busyId, onOpen, onComplete, onMissed, onUndo }: {
  list: Booking[];
  propName: (id: string) => string;
  busyId: string | null;
  onOpen: (b: Booking) => void;
  onComplete: (b: Booking) => void;
  onMissed: (b: Booking) => void;
  onUndo: (b: Booking) => void;
}) {
  const groups = useMemo(() => {
    const byProp = new Map<string, Map<string, Map<string, Booking[]>>>();
    for (const b of [...list].sort((a, b) => a.unitLabel.localeCompare(b.unitLabel, undefined, { numeric: true }))) {
      if (!ON_ROUTE.includes(b.status)) continue;
      const bl = byProp.get(b.propertyId) ?? new Map();
      const fl = bl.get(b.buildingLabel || "No building") ?? new Map();
      const key = floorOf(b.unitLabel) ?? "?";
      fl.set(key, [...(fl.get(key) ?? []), b]);
      bl.set(b.buildingLabel || "No building", fl);
      byProp.set(b.propertyId, bl);
    }
    return byProp;
  }, [list]);

  return (
    <div className="route">
      {[...groups].map(([pid, buildings]) => {
        const stops = [...buildings.values()].flatMap((f) => [...f.values()].flat());
        const bags = stops.reduce((s, b) => s + b.bagCount, 0);
        return (
          <section key={pid} className="route-prop" aria-label={propName(pid)}>
            <h3 className="route-prop-h">{propName(pid)} <small>{stops.length} {stops.length === 1 ? "stop" : "stops"}, {bags} {bags === 1 ? "bag" : "bags"}{stops.some((b) => b.boxes) ? `, ${stops.filter((b) => b.boxes).length} with boxes` : ""}</small></h3>
            {[...buildings].map(([bname, floors]) => (
              <div key={bname} className="bldg">
                <h4>{bname}</h4>
                {[...floors].sort(([a], [b]) => (a === "?" ? 1 : b === "?" ? -1 : Number(a) - Number(b))).map(([floor, stopsOnFloor]) => (
                  <div key={floor} className="floor">
                    <p className="floor-k">{floor === "?" ? "Floor not known" : `Floor ${floor}`}</p>
                    <ul className="stops">
                      {stopsOnFloor.map((b) => (
                        <li key={b.id}>
                          <div className="stop">
                            <div className="stop-main">
                              <Plate unit={b.unitLabel} small onClick={() => onOpen(b)} label={`Open unit ${b.unitLabel}`} />
                              <button className="btn-reset" style={{ textAlign: "left", flex: 1, minWidth: 0 }} onClick={() => onOpen(b)}>
                                <span className="row" style={{ gap: ".5rem" }}>
                                  <StatusBadge status={b.status} />
                                  {b.repeatPlanId && <span className="badge repeat">Repeat</span>}
                                  {b.moveOut && <span className="badge moveout-tag">Move-out</span>}
                                  {b.locationUnverified && <span className="badge pending_review">Check unit</span>}
                                  {b.refundState !== "none" && <span className="badge">{b.refundState === "full" ? "Refunded" : "Part refunded"}</span>}
                                </span>
                                <span className="meta" style={{ marginTop: ".25rem" }}>
                                  <span className="ref-sm">{shortRef(b.id)}</span>
                                  <Load bags={b.bagCount} boxes={b.boxes} small />
                                  <span>{money(b.price.totalCents)}</span>
                                </span>
                                {b.instructions && <span className="stop-note" style={{ display: "block" }}>“{b.instructions}”</span>}
                              </button>
                            </div>
                            <div className="stop-actions">
                              {(b.status === "confirmed" || b.status === "in_progress") && (
                                <>
                                  <button className="btn btn-dark btn-sm" disabled={busyId === b.id} onClick={() => onComplete(b)}><CameraIcon /> Photo &amp; complete</button>
                                  <button className="btn btn-outline btn-sm" disabled={busyId === b.id} onClick={() => onMissed(b)}>Missed</button>
                                </>
                              )}
                              {b.status === "completed" && b.photo && <button className="btn btn-outline btn-sm" onClick={() => onOpen(b)}>See photo</button>}
                              {(b.status === "completed" || b.status === "missed") && (
                                <button className="btn btn-outline btn-sm" disabled={busyId === b.id} onClick={() => onUndo(b)}>Undo</button>
                              )}
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}

const REFUND_REASONS = ["Missed pickup", "Customer request", "Test payment", "Service issue"];

function StopDialog({ booking, propertyName, onClose }: { booking: Booking | null; propertyName: string; onClose: () => void }) {
  const { data } = useData();
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [refundOnCancel, setRefundOnCancel] = useState(true);
  useEffect(() => { setAmount(""); setReason(""); setMsg(null); setConfirmCancel(false); setRefundOnCancel(true); }, [booking?.id]);
  if (!booking) return <Dialog open={false} onClose={onClose} title="">{null}</Dialog>;
  const left = booking.price.totalCents - booking.amountRefundedCents;

  async function refund() {
    setBusy(true);
    setMsg(null);
    try {
      await data.ownerRefund(booking!.id, reason.trim(), amount ? Math.round(parseFloat(amount) * 100) : undefined);
      setMsg({ ok: true, text: "Refund sent. The customer gets an email once Stripe confirms it." });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }
  async function cancel() {
    setBusy(true);
    try {
      await data.ownerCancel(booking!.id, refundOnCancel && left > 0 && !!booking!.paidAt);
      onClose();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title={`Unit ${booking.unitLabel}`}>
      <div className="row"><StatusBadge status={booking.status} /><span className="muted small">{shortRef(booking.id)}</span></div>
      <dl className="facts" style={{ marginTop: 0, paddingTop: 0, borderTop: 0 }}>
        <div><dt>Pickup night</dt><dd>{formatDate(booking.serviceDate)}, {clock(SCHEDULE.windowStartMinutes)}–{clock(SCHEDULE.windowEndMinutes)}</dd></div>
        <div><dt>Where</dt><dd>{propertyName}, {booking.buildingLabel || "no building"}{booking.locationUnverified ? " (not on the community's unit list)" : ""}</dd></div>
        <div><dt>Picking up</dt><dd>{loadLabel(booking.bagCount, booking.boxes, true, booking.moveOut)}</dd></div>
        <div><dt>Resident</dt><dd>{booking.contact.name}, <a href={`tel:${booking.contact.phone}`}>{booking.contact.phone}</a></dd></div>
        {booking.instructions && <div><dt>Instructions</dt><dd>{booking.instructions}</dd></div>}
        {booking.ownerNote && <div><dt>Note</dt><dd>{booking.ownerNote}</dd></div>}
        {booking.status === "completed" && booking.photo && <div><dt>Photo</dt><dd><PickupPhoto booking={booking} /></dd></div>}
        <div><dt>Paid</dt><dd>{money(booking.price.totalCents)}{booking.amountRefundedCents ? `, ${money(booking.amountRefundedCents)} refunded` : ""}</dd></div>
      </dl>
      {booking.paidAt && left > 0 && (
        <div className="stack" style={{ borderTop: "1px solid var(--line-soft)", paddingTop: "1rem" }}>
          <p className="label">Refund this pickup</p>
          <div className="grid2">
            <div className="field"><label htmlFor="r-amt">Amount ($)</label><input id="r-amt" className="input num" inputMode="decimal" placeholder={(left / 100).toFixed(2)} value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
            <div className="field"><label htmlFor="r-why">Reason <span className="muted small">(optional)</span></label><input id="r-why" className="input" placeholder="For your records" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
          </div>
          <div className="reason-picks" role="group" aria-label="Quick reasons">
            {REFUND_REASONS.map((r) => (
              <button key={r} type="button" className={`pick${reason === r ? " on" : ""}`} aria-pressed={reason === r} onClick={() => setReason(reason === r ? "" : r)}>{r}</button>
            ))}
          </div>
          <div><button className="btn btn-dark btn-sm" disabled={busy} onClick={refund}>Send refund</button></div>
        </div>
      )}
      {msg && <p className={msg.ok ? "note" : "alert"} role="status">{msg.text}</p>}
      {confirmCancel && booking.status === "confirmed" && (
        <div className="danger-zone stack" style={{ gap: ".6rem" }} role="alertdialog" aria-labelledby="cancel-h">
          <p id="cancel-h"><strong>Cancel the {formatDate(booking.serviceDate)} pickup for Unit {booking.unitLabel}?</strong></p>
          {booking.paidAt && left > 0 && (
            <label className="check">
              <input type="checkbox" checked={refundOnCancel} onChange={(e) => setRefundOnCancel(e.target.checked)} />
              <span>Refund {money(left)} to the customer (they get an email)</span>
            </label>
          )}
          <div className="row">
            <button className="btn btn-danger btn-sm" disabled={busy} onClick={cancel}>{busy ? "Canceling…" : refundOnCancel && left > 0 && booking.paidAt ? `Cancel and refund ${money(left)}` : "Cancel pickup"}</button>
            <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => setConfirmCancel(false)}>Keep it</button>
          </div>
        </div>
      )}
      <div className="split">
        {booking.status === "confirmed" && !confirmCancel ? <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => setConfirmCancel(true)}>Cancel pickup</button> : <span />}
        <button className="btn btn-outline" onClick={onClose}>Close</button>
      </div>
    </Dialog>
  );
}

function MissedDialog({ booking, onClose }: { booking: Booking | null; onClose: () => void }) {
  const { data } = useData();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setNote(""); setError(null); }, [booking?.id]);
  async function go() {
    if (!booking) return;
    if (note.trim().length < 3) return setError("Add a short note. The resident sees it.");
    setBusy(true);
    try {
      await data.ownerSetStatus(booking.id, "missed", note.trim());
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={!!booking} onClose={onClose} title={booking ? `Mark unit ${booking.unitLabel} missed` : ""}>
      <div className="field">
        <label htmlFor="miss-note">What happened?</label>
        <input id="miss-note" className="input" placeholder="e.g. No bags out at 9 PM" value={note} onChange={(e) => setNote(e.target.value)} />
        <span className="hint">The resident sees this note in My Pickups.</span>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="row">
        <button className="btn btn-dark" disabled={busy} onClick={go}>Mark missed</button>
        <button className="btn btn-outline" onClick={onClose}>Back</button>
      </div>
    </Dialog>
  );
}

function CameraIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ marginRight: ".35rem", verticalAlign: "-3px" }}>
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

/** A stop can only be completed with a photo. The camera opens straight from the button on phones. */
function CompleteDialog({ booking, onClose }: { booking: Booking | null; onClose: () => void }) {
  const { data } = useData();
  const input = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState<"processing" | "saving" | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setPhoto(null); setError(null); setBusy(null); }, [booking?.id]);

  async function picked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setBusy("processing");
    try {
      setPhoto(await compressPhoto(file));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function complete() {
    if (!booking || !photo) return;
    setBusy("saving");
    setError(null);
    try {
      await data.ownerCompleteWithPhoto(booking.id, photo);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dialog open={!!booking} onClose={onClose} title={booking ? `Complete unit ${booking.unitLabel}` : ""}>
      <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={picked} />
      {photo ? (
        <figure className="pickup-photo">
          <img src={photo} alt="Photo you just took" />
        </figure>
      ) : (
        <button className="photo-drop" onClick={() => input.current?.click()} disabled={!!busy}>
          <CameraIcon />
          {busy === "processing" ? "Getting the photo ready…" : "Take photo"}
        </button>
      )}
      <p className="hint">Photograph the empty spot by the door, or the bags at the compactor. Keep people out of the shot. The resident gets this photo by email.</p>
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="row">
        <button className="btn btn-dark" disabled={!photo || !!busy} onClick={complete}>{busy === "saving" ? "Saving…" : "Complete stop"}</button>
        {photo && <button className="btn btn-outline" disabled={!!busy} onClick={() => input.current?.click()}>Retake</button>}
        <button className="btn btn-outline" disabled={busy === "saving"} onClick={onClose}>Back</button>
      </div>
    </Dialog>
  );
}

/** "I'm in the area": push + text to everyone signed up at one community. */
function NearbyButton({ properties }: { properties: Property[] }) {
  const { data } = useData();
  const [pick, setPick] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (!pick && properties.length) setPick(properties[0].id);
  }, [properties, pick]);
  const name = properties.find((p) => p.id === pick)?.name ?? "";

  async function send() {
    setBusy(true);
    setResult(null);
    try {
      const r = await data.ownerAnnounceNearby(pick);
      const parts = [
        `${r.pushSent} ${r.pushSent === 1 ? "notification" : "notifications"}`,
        r.textsReady ? `${r.textsSent} ${r.textsSent === 1 ? "text" : "texts"}` : null,
      ].filter(Boolean).join(" and ");
      const note = !r.textsReady && r.textsWanted ? ` Texts aren't set up yet, so ${r.textsWanted} ${r.textsWanted === 1 ? "person" : "people"} who want texts didn't get one.` : "";
      const failed = r.pushFailed + r.textsFailed ? ` ${r.pushFailed + r.textsFailed} didn't go through.` : "";
      setResult({ ok: true, text: `Sent ${parts} to people at ${r.community} (${r.people} signed up).${failed}${note}` });
      setConfirming(false);
    } catch (err) {
      setResult({ ok: false, text: (err as Error).message });
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  }

  if (!properties.length) return null;
  return (
    <section className="card pad stack nearby" aria-labelledby="nearby-owner-h">
      <h2 id="nearby-owner-h" className="sec-title">Let people know you're here</h2>
      <div className="row" style={{ alignItems: "flex-end" }}>
        <div className="field" style={{ flex: "1 1 12rem", margin: 0 }}>
          <label htmlFor="nearby-pick">Community</label>
          <select id="nearby-pick" className="input" value={pick} onChange={(e) => { setPick(e.target.value); setResult(null); }}>
            {properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <button className="btn btn-primary" disabled={!pick || busy} onClick={() => setConfirming(true)}>I'm in the area</button>
      </div>
      <p className="muted small">Sends a notification to everyone signed up at the community who turned on alerts, and a text to those who asked for texts. Once every 30 minutes per community.</p>
      {result && <p className={result.ok ? "note" : "alert"} role="status">{result.text}</p>}
      <Dialog open={confirming} onClose={() => !busy && setConfirming(false)} title={`Tell ${name} you're here?`}>
        <p>Everyone signed up at {name} who turned on alerts will get: <strong>"Trash Lads is at {name}. Your Trash Lad is here tonight."</strong></p>
        <div className="row" style={{ marginTop: "1rem" }}>
          <button className="btn btn-primary" disabled={busy} onClick={send}>{busy ? "Sending…" : "Send now"}</button>
          <button className="btn btn-outline" disabled={busy} onClick={() => setConfirming(false)}>Cancel</button>
        </div>
      </Dialog>
    </section>
  );
}

/** Owner: a notification on this phone for every new paid booking (an email always goes out too). */
function OwnerPhoneAlerts() {
  const { data } = useData();
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    data.pushStatus().then(setStatus).catch(() => setStatus("unsupported"));
  }, [data]);

  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      if (status === "on") await data.disablePush();
      else await data.enablePush();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setStatus(await data.pushStatus().catch(() => "off" as PushStatus));
      setBusy(false);
    }
  }

  const can = status === "on" || status === "off";
  return (
    <section className="card pad owner-alerts" aria-labelledby="owner-alerts-h">
      <div className="toggle-row" style={{ cursor: "default", padding: 0 }}>
        <span className="toggle-text">
          <strong id="owner-alerts-h">New booking alerts on this phone</strong>
          <span className="muted small">
            {status === "on" ? "On. You'll get a notification for every paid booking." : status ? PUSH_HELP[status] : "Checking this device…"}
            {" "}You also get an email for each one.
          </span>
        </span>
        {can && (
          <button className={`btn btn-sm ${status === "on" ? "btn-outline" : "btn-dark"}`} disabled={busy} onClick={toggle}>
            {busy ? "One moment…" : status === "on" ? "Turn off" : "Turn on"}
          </button>
        )}
      </div>
      {error && <p className="alert" role="alert" style={{ marginTop: ".6rem" }}>{error}</p>}
    </section>
  );
}

/** Owner switch for repeat pickups. Off at launch; turning it on lets customers set them up. */
function RepeatSwitch() {
  const { data } = useData();
  const features = useFeatures();
  const plans = useLive<RepeatPlan[]>((cb) => data.watchRepeatPlans(cb), [data]) ?? [];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = plans.filter((p) => p.status === "active").length;
  const paused = plans.length - active;
  return (
    <section className="card pad" aria-labelledby="repeat-switch-h">
      <ul className="toggles">
        <li>
          <label className="toggle-row">
            <span className="toggle-text">
              <strong id="repeat-switch-h">Repeat pickups</strong>
              <span className="muted small">
                {features.repeatPickups
                  ? "On. Customers can choose nights every week; we book and charge them at noon the day before."
                  : "Off. Turn on to let customers set up the same nights every week."}
                {plans.length > 0 && ` ${active} active${paused ? `, ${paused} paused` : ""}.`}
                {!features.repeatPickups && active > 0 && " Nothing is booked or charged while this is off."}
              </span>
            </span>
            <input
              type="checkbox" role="switch" className="switch" checked={features.repeatPickups} disabled={busy}
              onChange={async (e) => {
                setBusy(true);
                setError(null);
                try { await data.ownerSetFeature("repeatPickups", e.target.checked); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
              }}
            />
          </label>
        </li>
      </ul>
      {error && <p role="alert" className="err">{error}</p>}
    </section>
  );
}
