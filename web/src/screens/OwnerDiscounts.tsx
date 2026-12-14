import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Dialog } from "../components/ui";
import { useData } from "../data/DataContext";
import { formatDate, money } from "../data/rules";
import type { DiscountCode } from "../data/types";

const offLabel = (d: DiscountCode) => (d.percentOff ? `${d.percentOff}% off` : `${money(d.amountOffCents ?? 0)} off`);

/** Owner: create, pause and track discount codes. Customers enter them on Review & pay. */
export function OwnerDiscounts() {
  const { data } = useData();
  const [list, setList] = useState<DiscountCode[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<DiscountCode | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    data.ownerListDiscounts().then(setList).catch((e) => setError((e as Error).message));
  }, [data]);
  useEffect(load, [load]);

  async function toggle(d: DiscountCode) {
    setBusy(d.code);
    setError(null);
    try {
      await data.ownerSaveDiscount({ ...d, active: !d.active });
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="card pad stack" aria-labelledby="disc-h">
      <div className="toggle-row" style={{ padding: 0, cursor: "default" }}>
        <span className="toggle-text">
          <h2 id="disc-h" className="sec-title">Discount codes</h2>
          <span className="muted small">Customers enter these on Review &amp; pay. Each code works once per customer.</span>
        </span>
        <button className="btn btn-dark btn-sm" onClick={() => setEditing({ code: "", percentOff: 10, newCustomersOnly: false, active: true, redemptions: 0 })}>New code</button>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      {!list && !error && <p className="muted">Loading codes…</p>}
      {list && list.length === 0 && <p className="muted">No codes yet.</p>}
      {list && list.length > 0 && (
        <ul className="toggles">
          {list.map((d) => (
            <li key={d.code}>
              <div className="toggle-row" style={{ cursor: "default" }}>
                <span className="toggle-text">
                  <strong className="disc-code">{d.code}{!d.active && <span className="muted small"> (paused)</span>}</strong>
                  <span className="muted small">
                    {[
                      offLabel(d),
                      d.newCustomersOnly ? "first pickup only" : null,
                      `used ${d.redemptions ?? 0}${d.maxRedemptions ? ` of ${d.maxRedemptions}` : ""} ${(d.redemptions ?? 0) === 1 ? "time" : "times"}`,
                      d.expiresOn ? `ends ${formatDate(d.expiresOn)}` : null,
                    ].filter(Boolean).join(", ")}
                  </span>
                </span>
                <span className="row" style={{ flexWrap: "nowrap" }}>
                  <button className="btn btn-outline btn-sm" onClick={() => setEditing({ ...d })}>Edit</button>
                  <button className={`btn btn-sm ${d.active ? "btn-outline" : "btn-dark"}`} disabled={busy === d.code} onClick={() => toggle(d)}>
                    {busy === d.code ? "Saving…" : d.active ? "Pause" : "Resume"}
                  </button>
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
      <EditDiscount
        value={editing}
        isNew={!!editing && !(list ?? []).some((d) => d.code === editing.code)}
        onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); load(); }}
      />
    </section>
  );
}

function EditDiscount({ value, isNew, onClose, onSaved }: { value: DiscountCode | null; isNew: boolean; onClose: () => void; onSaved: () => void }) {
  const { data } = useData();
  const [d, setD] = useState<DiscountCode | null>(value);
  const [kind, setKind] = useState<"percent" | "amount">("percent");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setD(value);
    setError(null);
    setKind(value?.amountOffCents ? "amount" : "percent");
    setAmount(value?.amountOffCents ? (value.amountOffCents / 100).toFixed(2) : "");
  }, [value]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!d) return;
    const code = d.code.trim().toUpperCase();
    if (!/^[A-Z0-9-]{3,20}$/.test(code)) return setError("Codes are 3 to 20 letters, numbers or dashes.");
    const out: DiscountCode = {
      code,
      description: d.description?.trim() || undefined,
      newCustomersOnly: d.newCustomersOnly,
      active: d.active,
      redemptions: d.redemptions ?? 0,
      maxRedemptions: d.maxRedemptions || undefined,
      expiresOn: d.expiresOn || undefined,
    };
    if (kind === "percent") {
      const p = Math.round(Number(d.percentOff));
      if (!(p >= 1 && p <= 90)) return setError("Percent off must be between 1 and 90.");
      out.percentOff = p;
    } else {
      const cents = Math.round(Number(amount) * 100);
      if (!(cents >= 50 && cents <= 5000)) return setError("Amount off must be between $0.50 and $50.");
      out.amountOffCents = cents;
    }
    setBusy(true);
    setError(null);
    try {
      await data.ownerSaveDiscount(out);
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={!!value} onClose={() => !busy && onClose()} title={isNew ? "New discount code" : `Edit ${value?.code ?? ""}`}>
      {d && (
        <form onSubmit={save} className="stack" style={{ gap: ".85rem" }} noValidate>
          <div className="field">
            <label htmlFor="dc-code">Code</label>
            <input id="dc-code" className="input disc-code" value={d.code} disabled={!isNew} maxLength={20} placeholder="Like SPRING10"
              onChange={(e) => setD({ ...d, code: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "") })} />
          </div>
          <div className="field">
            <label htmlFor="dc-kind">Discount</label>
            <div className="row" style={{ flexWrap: "nowrap" }}>
              <select id="dc-kind" className="input" style={{ width: "auto" }} value={kind} onChange={(e) => setKind(e.target.value as "percent" | "amount")}>
                <option value="percent">Percent off</option>
                <option value="amount">Dollars off</option>
              </select>
              {kind === "percent" ? (
                <input aria-label="Percent off" className="input" type="number" inputMode="numeric" min={1} max={90} value={d.percentOff ?? ""} onChange={(e) => setD({ ...d, percentOff: Number(e.target.value), amountOffCents: undefined })} />
              ) : (
                <input aria-label="Dollars off" className="input" type="number" inputMode="decimal" min={0.5} max={50} step={0.5} value={amount} onChange={(e) => { setAmount(e.target.value); setD({ ...d, percentOff: undefined }); }} />
              )}
            </div>
          </div>
          <div className="field">
            <label htmlFor="dc-desc">What customers see (optional)</label>
            <input id="dc-desc" className="input" maxLength={80} value={d.description ?? ""} placeholder="Like 30% off your first pickup" onChange={(e) => setD({ ...d, description: e.target.value })} />
          </div>
          <label className="check">
            <input type="checkbox" checked={d.newCustomersOnly} onChange={(e) => setD({ ...d, newCustomersOnly: e.target.checked })} />
            <span>First pickup only (customers who haven't paid before)</span>
          </label>
          <div className="row">
            <div className="field" style={{ flex: "1 1 8rem", margin: 0 }}>
              <label htmlFor="dc-max">Total uses, all customers combined (optional)</label>
              <input id="dc-max" className="input" type="number" inputMode="numeric" min={1} value={d.maxRedemptions ?? ""} onChange={(e) => setD({ ...d, maxRedemptions: e.target.value ? Number(e.target.value) : undefined })} />
            </div>
            <div className="field" style={{ flex: "1 1 9rem", margin: 0 }}>
              <label htmlFor="dc-end">Last day (optional)</label>
              <input id="dc-end" className="input" type="date" value={d.expiresOn ?? ""} onChange={(e) => setD({ ...d, expiresOn: e.target.value || undefined })} />
            </div>
          </div>
          {error && <p className="alert" role="alert">{error}</p>}
          <div className="row">
            <button className="btn btn-dark" disabled={busy}>{busy ? "Saving…" : isNew ? "Create code" : "Save"}</button>
            <button type="button" className="btn btn-outline" disabled={busy} onClick={onClose}>Cancel</button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
