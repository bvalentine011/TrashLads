import { useEffect, useMemo, useState } from "react";
import { useData } from "../data/DataContext";
import { formatDate } from "../data/rules";
import type { CustomerSummary } from "../data/types";

/** (555) 010-0100 for 10-digit US numbers; anything else as typed. */
export function prettyPhone(p?: string): string {
  const d = (p ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : p ?? "";
}

const digits = (s: string) => s.replace(/\D/g, "");

/** Owner: everyone who has signed up, A–Z, searchable, with tap-to-call and tap-to-email. */
export function OwnerCustomers() {
  const { data } = useData();
  const [all, setAll] = useState<CustomerSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");

  useEffect(() => {
    data.ownerListCustomers().then(setAll).catch((e) => setError((e as Error).message));
  }, [data]);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!all || !term) return all ?? [];
    const termDigits = digits(term);
    return all.filter((c) =>
      [c.name, c.email, c.communityName, c.buildingLabel, c.unitLabel].some((v) => v?.toLowerCase().includes(term)) ||
      (termDigits.length >= 3 && digits(c.phone ?? "").includes(termDigits)),
    );
  }, [all, q]);

  const groups = useMemo(() => {
    const out: [string, CustomerSummary[]][] = [];
    for (const c of shown) {
      const ch = c.name.charAt(0).toUpperCase();
      const letter = /[A-Z]/.test(ch) ? ch : "#";
      const last = out[out.length - 1];
      if (last && last[0] === letter) last[1].push(c);
      else out.push([letter, [c]]);
    }
    return out;
  }, [shown]);

  return (
    <div className="stack" style={{ gap: "1.1rem", maxWidth: 760 }}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Customers</h1>
          <p className="page-sub">{all ? `${all.length} ${all.length === 1 ? "person has" : "people have"} signed up` : "Everyone who has signed up"}</p>
        </div>
      </div>

      <div className="field">
        <label htmlFor="c-search" className="sr-only">Search customers</label>
        <input
          id="c-search"
          className="input"
          type="search"
          placeholder="Search name, phone, email or unit"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoComplete="off"
        />
      </div>

      {error && <p className="alert" role="alert">{error}</p>}
      {!all && !error && <p className="muted">Loading customers…</p>}
      {all && shown.length === 0 && (
        <div className="card empty">
          {q ? <><p>No one matches "{q}"</p><p>Try part of a name, an email, or the last 4 digits of a phone number.</p></> : <><p>No customers yet</p><p>People show up here as soon as they create an account.</p></>}
        </div>
      )}

      {groups.map(([letter, people]) => (
        <section key={letter} aria-label={letter} className="cust-group">
          <h2 className="cust-letter" aria-hidden="true">{letter}</h2>
          <ul className="card cust-list">
            {people.map((c) => (
              <li key={c.uid}>
                <details className="cust">
                  <summary>
                    <span className="cust-main">
                      <strong className="cust-name">{c.name}</strong>
                      <span className="muted small cust-sub">
                        {[c.communityName, c.unitLabel && `Unit ${c.unitLabel}`].filter(Boolean).join(", ") || c.email}
                      </span>
                    </span>
                    <span className="muted small cust-count">{c.bookings} {c.bookings === 1 ? "pickup" : "pickups"}</span>
                  </summary>
                  <dl className="cust-detail">
                    <div><dt>Phone</dt><dd>{c.phone ? <a href={`tel:${digits(c.phone)}`}>{prettyPhone(c.phone)}</a> : <span className="muted">Not given</span>}</dd></div>
                    <div><dt>Email</dt><dd>{c.email ? <a href={`mailto:${c.email}`}>{c.email}</a> : <span className="muted">Not given</span>}</dd></div>
                    <div><dt>Usual spot</dt><dd>{[c.communityName, c.buildingLabel, c.unitLabel && `Unit ${c.unitLabel}`].filter(Boolean).join(", ") || <span className="muted">Not saved</span>}</dd></div>
                    <div><dt>Pickups</dt><dd>{c.bookings}{c.lastPickupDate ? `, last on ${formatDate(c.lastPickupDate)}` : ""}</dd></div>
                  </dl>
                  {(c.phone || c.email) && (
                    <div className="row cust-actions">
                      {c.phone && <a className="btn btn-dark btn-sm" href={`tel:${digits(c.phone)}`}>Call</a>}
                      {c.phone && <a className="btn btn-outline btn-sm" href={`sms:${digits(c.phone)}`}>Text</a>}
                      {c.email && <a className="btn btn-outline btn-sm" href={`mailto:${c.email}`}>Email</a>}
                    </div>
                  )}
                </details>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
