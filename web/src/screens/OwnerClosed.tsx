import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useClosedNights, useData, useLive } from "../data/DataContext";
import { addDays, easternNow, formatDate, SCHEDULE, weekday } from "../data/rules";
import type { Booking } from "../data/types";

const REASONS = ["Weather", "Day off", "Holiday", "Truck trouble"];
const BOOKED = ["pending_payment", "confirmed", "in_progress"];

/** Owner: close a night (bad weather, a day off) so customers can't book it, or reopen it. */
export function OwnerClosed() {
  const { data } = useData();
  const closed = useClosedNights();
  const today = easternNow().date;
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  // Pickups already booked on the night being closed: they stay booked, so the owner should move or cancel them.
  const night = useLive<Booking[]>(date ? (cb) => data.watchRange(date, date, cb) : null, [data, date]);
  const booked = (night ?? []).filter((b) => BOOKED.includes(b.status)).length;

  const wd = date ? weekday(date) : -1;
  const isWeekend = wd === 0 || wd === 6;
  const isHoliday = !!date && SCHEDULE.closedDates.includes(date);

  async function close(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFlash(null);
    if (!date) return setError("Pick a night.");
    if (date < today) return setError("Pick tonight or a future night.");
    if (isWeekend) return setError("Weekends are already closed.");
    if (isHoliday) return setError(`${formatDate(date)} is already closed for ${SCHEDULE.closedReasons[date] ?? "a holiday"}.`);
    setBusy("close");
    try {
      await data.ownerSetClosedNight(date, reason || "Closed");
      setFlash(`${formatDate(date)} is closed. Customers can't book it.${booked ? ` ${booked} ${booked === 1 ? "pickup is" : "pickups are"} still booked that night: move or cancel ${booked === 1 ? "it" : "them"} from Route.` : ""}`);
      setDate("");
      setReason("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function reopen(d: string) {
    setBusy(d);
    setError(null);
    setFlash(null);
    try {
      await data.ownerSetClosedNight(d, null);
      setFlash(`${formatDate(d)} is open for booking again.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const upcoming = [
    ...Object.entries(closed).filter(([d]) => d >= today).map(([d, r]) => ({ date: d, reason: r, holiday: false })),
    ...SCHEDULE.closedDates.filter((d) => d >= today).map((d) => ({ date: d, reason: SCHEDULE.closedReasons[d] ?? "Holiday", holiday: true })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div>
        <p className="small"><Link to="/owner">← Route</Link></p>
        <h1 className="page-title">Closed nights</h1>
        <p className="page-sub">Close a night for weather, a day off or anything else, and customers can't book it. Holidays are already closed.</p>
      </div>

      {flash && <p className="note" role="status">{flash}</p>}

      <form className="card pad stack" onSubmit={close} noValidate style={{ gap: ".9rem" }}>
        <h2 className="sec-title" style={{ margin: 0 }}>Close a night</h2>
        <div className="field" style={{ margin: 0 }}>
          <label htmlFor="cn-date">Night</label>
          <input id="cn-date" className="input" type="date" min={today} max={addDays(today, 400)} value={date} onChange={(e) => setDate(e.target.value)} />
          {date && isWeekend && <p className="hint">Weekends are already closed.</p>}
          {date && isHoliday && <p className="hint">Already closed for {SCHEDULE.closedReasons[date] ?? "a holiday"}.</p>}
          {date && !isWeekend && !isHoliday && booked > 0 && (
            <p className="alert" role="status" style={{ margin: ".4rem 0 0" }}>
              {booked} {booked === 1 ? "pickup is" : "pickups are"} already booked that night. Closing stops new bookings; move or cancel the booked {booked === 1 ? "one" : "ones"} from Route.
            </p>
          )}
        </div>
        <div className="field" style={{ margin: 0 }}>
          <label htmlFor="cn-why">Reason customers see <span className="muted small">(optional)</span></label>
          <input id="cn-why" className="input" maxLength={40} placeholder="Closed" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <div className="reason-picks" role="group" aria-label="Quick reasons">
          {REASONS.map((r) => (
            <button key={r} type="button" className={`pick${reason === r ? " on" : ""}`} aria-pressed={reason === r} onClick={() => setReason(reason === r ? "" : r)}>{r}</button>
          ))}
        </div>
        {error && <p className="alert" role="alert" style={{ margin: 0 }}>{error}</p>}
        <div><button className="btn btn-dark" disabled={busy === "close"}>{busy === "close" ? "Closing…" : "Close this night"}</button></div>
      </form>

      <section aria-labelledby="up-h" className="stack" style={{ gap: ".6rem" }}>
        <h2 id="up-h" className="sec-title" style={{ margin: 0 }}>Coming up</h2>
        {upcoming.length === 0 ? (
          <p className="muted">No closed nights coming up.</p>
        ) : (
          <ul className="closed-list">
            {upcoming.map((n) => (
              <li key={n.date}>
                <span>
                  <b>{formatDate(n.date)}</b>
                  <span className="muted small">{n.reason}</span>
                </span>
                {n.holiday ? (
                  <span className="tag-closed" style={{ margin: 0 }}>Holiday</span>
                ) : (
                  <button className="btn btn-outline btn-sm" disabled={busy === n.date} onClick={() => reopen(n.date)}>{busy === n.date ? "Opening…" : "Reopen"}</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
