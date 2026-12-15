import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Dialog } from "../components/ui";
import { ADDRESS_MAX, BAGS_OUT_EARLIEST, BAGS_OUT_LATEST, checkCommunity, directionsUrl } from "../data/communities";
import { useData } from "../data/DataContext";
import { clock } from "../data/rules";
import type { PropertyInput } from "../data/source";
import type { Property } from "../data/types";

const TIMES: number[] = [];
for (let m = BAGS_OUT_EARLIEST; m <= BAGS_OUT_LATEST; m += 15) TIMES.push(m);
const DEFAULT_TIME = 17 * 60;

/** Owner: add, rename, pause, resume and delete the communities residents can book. */
export function OwnerCommunities() {
  const { data } = useData();
  const [list, setList] = useState<Property[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<PropertyInput | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  const load = useCallback(() => {
    data.ownerListProperties().then(setList).catch((e) => setError((e as Error).message));
  }, [data]);
  useEffect(load, [load]);

  async function toggle(p: Property) {
    setBusyId(p.id);
    setError(null);
    try {
      await data.ownerSaveProperty({ ...toInput(p), enabled: !p.enabled });
      setFlash(p.enabled ? `${p.name} is paused. It's hidden from the booking page.` : `${p.name} is taking bookings again.`);
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  const shown = (list ?? []).filter((p) => !p.deleted);
  const active = shown.filter((p) => p.enabled);
  const paused = shown.filter((p) => !p.enabled);

  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Communities</h1>
          <p className="page-sub">Changes show on the booking page right away.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setEditing({ name: "", address: "", placementStartMinutes: DEFAULT_TIME, enabled: true })}>Add community</button>
      </div>

      {flash && <p className="note" role="status">{flash}</p>}
      {error && <p className="alert" role="alert">{error}</p>}
      {!list && !error && <p className="muted">Loading communities…</p>}

      {list && (
        <>
          <section aria-labelledby="active-h" className="stack" style={{ gap: ".6rem" }}>
            <h2 id="active-h" className="sec-title">Taking bookings <span className="muted">({active.length})</span></h2>
            {active.length === 0 && <div className="card empty"><p>No communities are taking bookings</p><p>Add one, or resume a paused one below.</p></div>}
            {active.map((p) => (
              <Row key={p.id} p={p} busy={busyId === p.id} onEdit={() => setEditing(toInput(p))} onToggle={() => toggle(p)} />
            ))}
          </section>

          {paused.length > 0 && (
            <section aria-labelledby="paused-h" className="stack" style={{ gap: ".6rem" }}>
              <h2 id="paused-h" className="sec-title">Paused <span className="muted">({paused.length})</span></h2>
              <p className="muted small" style={{ marginTop: "-.3rem" }}>Hidden from the booking page. Existing bookings still show on your route.</p>
              {paused.map((p) => (
                <Row key={p.id} p={p} busy={busyId === p.id} onEdit={() => setEditing(toInput(p))} onToggle={() => toggle(p)} />
              ))}
            </section>
          )}
        </>
      )}

      <EditDialog
        value={editing}
        onClose={() => setEditing(null)}
        onSaved={(msg) => {
          setEditing(null);
          setFlash(msg);
          load();
        }}
      />
    </div>
  );
}

function toInput(p: Property): PropertyInput {
  return { id: p.id, name: p.name, address: p.address ?? "", placementStartMinutes: p.placementStartMinutes ?? DEFAULT_TIME, enabled: p.enabled };
}

function Row({ p, busy, onEdit, onToggle }: { p: Property; busy: boolean; onEdit: () => void; onToggle: () => void }) {
  return (
    <div className={`card community-row${p.enabled ? "" : " paused"}`}>
      <div className="community-main">
        <strong className="community-name">{p.name}</strong>
        {p.address ? (
          <a className="community-addr small" href={directionsUrl(p.address)} target="_blank" rel="noopener noreferrer">{p.address}</a>
        ) : (
          <button type="button" className="link-btn small" onClick={onEdit}>Add address</button>
        )}
        <span className="muted small">Bags out by {clock(p.placementStartMinutes ?? DEFAULT_TIME)}</span>
      </div>
      <div className="row">
        <button className="btn btn-outline btn-sm" onClick={onEdit}>Edit</button>
        <button className={`btn btn-sm ${p.enabled ? "btn-outline" : "btn-dark"}`} disabled={busy} onClick={onToggle}>
          {busy ? "Saving…" : p.enabled ? "Pause" : "Resume"}
        </button>
      </div>
    </div>
  );
}

function EditDialog({ value, onClose, onSaved }: { value: PropertyInput | null; onClose: () => void; onSaved: (msg: string) => void }) {
  const { data } = useData();
  const [f, setF] = useState<PropertyInput | null>(value);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [manager, setManager] = useState({ name: "", email: "" });
  useEffect(() => {
    setF(value);
    setError(null);
    setConfirmDelete(false);
    setManager({ name: "", email: "" });
    if (value?.id) {
      data.ownerGetPropertyContact(value.id).then((c) => c && setManager({ name: c.name ?? "", email: c.email ?? "" })).catch(() => {});
    }
  }, [value, data]);

  async function remove() {
    if (!value?.id) return;
    setBusy(true);
    setError(null);
    try {
      await data.ownerDeleteProperty(value.id);
      onSaved(`Deleted ${value.name}. It's off your list and the booking page.`);
    } catch (err) {
      setError((err as Error).message);
      setConfirmDelete(false);
    } finally {
      setBusy(false);
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!f) return;
    const problem = checkCommunity(f.name, f.placementStartMinutes, f.address);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      const id = await data.ownerSaveProperty(f);
      if (manager.name.trim() || manager.email.trim() || f.id) {
        await data.ownerSavePropertyContact(f.id ?? (id as string), manager);
      }
      onSaved(f.id ? `Saved ${f.name.trim()}.` : `Added ${f.name.trim()}. It's on the booking page now.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const isNew = !value?.id;
  return (
    <Dialog open={!!value} onClose={onClose} title={isNew ? "Add a community" : `Edit ${value?.name ?? ""}`}>
      {f && (
        <form onSubmit={save} className="stack" style={{ gap: ".9rem" }} noValidate>
          <div className="field">
            <label htmlFor="c-name">Name</label>
            <input id="c-name" className="input" value={f.name} maxLength={60} autoFocus={isNew} placeholder="Like Cassia Lane or Raines House" onChange={(e) => setF({ ...f, name: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="c-addr">Address <span className="muted small">(optional)</span></label>
            <input id="c-addr" className="input" value={f.address ?? ""} maxLength={ADDRESS_MAX} autoComplete="street-address" placeholder="Street, city, state, ZIP" onChange={(e) => setF({ ...f, address: e.target.value })} />
            <p className="hint">Tap it on your Places list for directions.</p>
          </div>
          <fieldset className="field manager-fields">
            <legend>Property manager <span className="muted small">(optional, only you see this)</span></legend>
            <div className="grid2">
              <div className="field">
                <label htmlFor="c-mname">Name</label>
                <input id="c-mname" className="input" value={manager.name} maxLength={80} autoComplete="off" onChange={(e) => setManager({ ...manager, name: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="c-memail">Email</label>
                <input id="c-memail" type="email" className="input" value={manager.email} maxLength={254} autoComplete="off" onChange={(e) => setManager({ ...manager, email: e.target.value })} />
              </div>
            </div>
            <p className="hint">Monthly reports go here when you press Send in Reports.</p>
          </fieldset>
          <div className="field">
            <label htmlFor="c-time">Bags out by</label>
            <select id="c-time" className="input" value={f.placementStartMinutes} onChange={(e) => setF({ ...f, placementStartMinutes: Number(e.target.value) })}>
              {TIMES.map((m) => <option key={m} value={m}>{clock(m)}</option>)}
            </select>
            <p className="hint">Residents are told to have bags out by this time. Pickup runs 6 to 11 PM.</p>
          </div>
          {!isNew && (
            <label className="check">
              <input type="checkbox" checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} />
              <span>Taking bookings</span>
            </label>
          )}
          {error && <p className="alert" role="alert">{error}</p>}
          <div className="row">
            <button className="btn btn-dark" disabled={busy}>{busy ? "Saving…" : isNew ? "Add community" : "Save"}</button>
            <button type="button" className="btn btn-outline" disabled={busy} onClick={onClose}>Cancel</button>
          </div>
          {!isNew && (
            <div className="danger-zone">
              {!confirmDelete ? (
                <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={() => setConfirmDelete(true)}>Delete community</button>
              ) : (
                <div className="stack" style={{ gap: ".6rem" }} role="alertdialog" aria-labelledby="del-h">
                  <p id="del-h"><strong>Delete {value?.name}?</strong></p>
                  <p className="muted small">It comes off your list and the booking page, and residents who saved it will pick a new spot. Past bookings keep their history. You can't undo this here.</p>
                  <div className="row">
                    <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={remove}>{busy ? "Deleting…" : "Yes, delete"}</button>
                    <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => setConfirmDelete(false)}>Keep it</button>
                  </div>
                </div>
              )}
            </div>
          )}
        </form>
      )}
    </Dialog>
  );
}
