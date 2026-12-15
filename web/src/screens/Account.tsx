import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Dialog } from "../components/ui";
import { useData } from "../data/DataContext";
import type { PushStatus } from "../data/push";
import type { EmailPrefs, Property } from "../data/types";
import { prettyPhone } from "./OwnerCustomers";
import { OwnerDiscounts } from "./OwnerDiscounts";
import { api } from "../payments/api";
import { SavedCards } from "../payments/SavedCards";

const SAVE_CONSENT = {
  version: "2026-11-01",
  text: "Save this card to my Trash Lad account so I can use it for future bookings. I can remove it at any time from my account. Trash Lad will only charge it when I book.",
};

export function Account() {
  const { data, user } = useData();
  const nav = useNavigate();
  const [properties, setProperties] = useState<Property[]>([]);
  const [f, setF] = useState({
    name: user?.name ?? "", phone: user?.phone ?? "",
    propertyId: user?.defaults?.propertyId ?? "", buildingLabel: user?.defaults?.buildingLabel ?? "", unitLabel: user?.defaults?.unitLabel ?? "", instructions: user?.defaults?.instructions ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [consent, setConsent] = useState(SAVE_CONSENT);

  useEffect(() => {
    data.listProperties().then(setProperties).catch(() => {});
    if (data.mode === "live" && !user?.isOwner) api.getCheckoutSetup({}).then((s) => setConsent(s.savedCardConsent)).catch(() => {});
  }, [data, user?.isOwner]);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await data.updateProfile({
        name: f.name.trim(), phone: f.phone,
        defaults: { propertyId: f.propertyId, buildingLabel: f.buildingLabel.trim(), unitLabel: f.unitLabel.trim().toUpperCase(), instructions: f.instructions.trim() },
      });
      setMsg({ ok: true, text: "Saved. Your details will be filled in next time you book." });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack" style={{ gap: "1.5rem", maxWidth: 760 }}>
      <div className="split">
        <div>
          <h1 className="page-title">Account</h1>
          <p className="page-sub">{user?.email}<br /><Link to="/terms">Terms and Conditions</Link> &nbsp;|&nbsp; <Link to="/privacy">Privacy Policy</Link></p>
        </div>
        <button className="btn btn-outline" onClick={async () => { await data.signOut(); nav("/"); }}>Sign out</button>
      </div>

      <form className="card pad stack" onSubmit={save}>
        <h2 className="sec-title">My Details</h2>
        <div className="grid2">
          <div className="field"><label htmlFor="a-name">Name</label><input id="a-name" className="input" value={f.name} onChange={set("name")} autoComplete="name" /></div>
          <div className="field"><label htmlFor="a-phone">Mobile phone</label><input id="a-phone" className="input" type="tel" value={f.phone} onChange={set("phone")} autoComplete="tel" /></div>
        </div>
        {!user?.isOwner && (
          <>
            <div className="field">
              <label htmlFor="a-prop">Community</label>
              <select id="a-prop" className="input" value={f.propertyId} onChange={set("propertyId")}>
                <option value="">None saved</option>
                {properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div className="grid2">
              <div className="field"><label htmlFor="a-bldg">Building</label><input id="a-bldg" className="input" value={f.buildingLabel} onChange={set("buildingLabel")} /></div>
              <div className="field"><label htmlFor="a-unit">Unit</label><input id="a-unit" className="input" value={f.unitLabel} onChange={set("unitLabel")} /></div>
            </div>
            <div className="field"><label htmlFor="a-ins">Usual instructions</label><input id="a-ins" className="input" value={f.instructions} onChange={set("instructions")} maxLength={280} /></div>
          </>
        )}
        {msg && <p className={msg.ok ? "note" : "alert"} role="status">{msg.text}</p>}
        <div><button className="btn btn-dark" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button></div>
      </form>

      {!user?.isOwner && <Notifications />}

      {!user?.isOwner && <NearbyAlerts />}

      {!user?.isOwner && (
        data.mode === "live" ? (
          <div className="card pad"><SavedCards consent={consent} /></div>
        ) : (
          <section className="card pad">
            <h2 className="sec-title">Saved cards</h2>
            <p className="muted" style={{ marginTop: ".5rem" }}>In demo mode there are no saved cards. On the live site, cards you choose to save at checkout appear here, and you can remove them.</p>
          </section>
        )
      )}

      {user?.isOwner && <OwnerDiscounts />}

      {!user?.isOwner && <DeleteAccount />}
    </div>
  );
}

const NOTIFY: { key: Exclude<keyof EmailPrefs, "nearbyTexts">; title: string; detail: string }[] = [
  { key: "bookingConfirmations", title: "Booking confirmed or moved", detail: "Your pickup details after you pay, and a note if you reschedule. Your receipt is emailed either way." },
  { key: "pickupPhotos", title: "Trash picked up", detail: "A note with the photo of your doorstep once we've collected your bags." },
  { key: "promotions", title: "Offers and announcements", detail: "Discounts and Trash Lads news. Off unless you turn it on, and you can turn it off anytime." },
];

/** Account → Notifications: customers choose which emails they get. Each switch saves right away. */
function Notifications() {
  const { data, user } = useData();
  const current: EmailPrefs = {
    bookingConfirmations: user?.emailPrefs?.bookingConfirmations !== false,
    pickupPhotos: user?.emailPrefs?.pickupPhotos !== false,
    promotions: user?.emailPrefs?.promotions === true,
    nearbyTexts: user?.emailPrefs?.nearbyTexts === true,
  };
  const [prefs, setPrefs] = useState<EmailPrefs>(current);
  const [saving, setSaving] = useState<keyof EmailPrefs | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => setPrefs(current), [current.bookingConfirmations, current.pickupPhotos, current.promotions]); // eslint-disable-line react-hooks/exhaustive-deps

  async function flip(key: keyof EmailPrefs, on: boolean) {
    const next = { ...prefs, [key]: on };
    setPrefs(next);
    setSaving(key);
    setMsg(null);
    try {
      await data.updateProfile({ emailPrefs: next });
      setMsg({ ok: true, text: `${NOTIFY.find((n) => n.key === key)!.title} emails turned ${on ? "on" : "off"}.` });
    } catch (err) {
      setPrefs(prefs);
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(null);
    }
  }

  return (
    <section className="card pad stack" aria-labelledby="notify-h">
      <div>
        <h2 id="notify-h" className="sec-title">Notifications</h2>
        <p className="muted small" style={{ marginTop: ".25rem" }}>Emails go to {user?.email}.</p>
      </div>
      <ul className="toggles">
        {NOTIFY.map((n) => (
          <li key={n.key}>
            <label className="toggle-row">
              <span className="toggle-text">
                <strong>{n.title}</strong>
                <span className="muted small">{n.detail}</span>
              </span>
              <input
                type="checkbox"
                role="switch"
                className="switch"
                checked={prefs[n.key]}
                disabled={saving !== null}
                aria-checked={prefs[n.key]}
                onChange={(e) => flip(n.key, e.target.checked)}
              />
            </label>
          </li>
        ))}
      </ul>
      {msg && <p className={msg.ok ? "note" : "alert"} role="status">{msg.text}</p>}
      <p className="muted small">Payment receipts, password resets and other account security emails are always sent.</p>
    </section>
  );
}

/** Privacy Policy, Section 10: customers can permanently delete their account, after seeing what that means. */
function DeleteAccount() {
  const { data } = useData();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    if (busy) return;
    setOpen(false);
    setPassword("");
    setUnderstood(false);
    setError(null);
  }

  async function go(e: FormEvent) {
    e.preventDefault();
    if (!understood) return setError("Check the box to confirm you understand.");
    if (!password) return setError("Enter your password.");
    setBusy(true);
    setError(null);
    try {
      // Signing out sends the page to sign-in on its own, so leave the message where sign-in will find it.
      try { sessionStorage.setItem("tl-notice", "Your Trash Lads account has been deleted."); } catch { /* storage unavailable */ }
      await data.deleteAccount(password);
      nav("/signin", { replace: true });
    } catch (err) {
      try { sessionStorage.removeItem("tl-notice"); } catch { /* storage unavailable */ }
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <section className="card pad stack" aria-labelledby="delete-h">
      <h2 id="delete-h" className="sec-title">Delete account</h2>
      <p className="muted small">Permanently delete your Trash Lads account and personal information. See section 10 of our <Link to="/privacy">Privacy Policy</Link>.</p>
      <div><button className="btn btn-danger btn-sm" onClick={() => setOpen(true)}>Delete my account</button></div>

      <Dialog open={open} onClose={close} title="Delete your account?">
        <form onSubmit={go} className="stack" style={{ gap: ".9rem" }} noValidate>
          <p>Before you confirm, here's what happens:</p>
          <ul className="terms-list">
            <li>Your account and sign-in are deleted. This can't be undone.</li>
            <li>Your profile, saved pickup spot, email settings and pickup photos are deleted, and your saved cards are removed.</li>
            <li>Records of past pickups and payments are kept without your name, email or phone, for accounting and to resolve any disputes.</li>
            <li>Upcoming pickups need to be canceled first, from My Pickups.</li>
            <li>Deleting your account doesn't cancel anything you still owe.</li>
          </ul>
          <label className="check">
            <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
            <span>I understand my account will be permanently deleted.</span>
          </label>
          <div className="field">
            <label htmlFor="del-pw">Enter your password to confirm</label>
            <input id="del-pw" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {error && <p className="alert" role="alert">{error}</p>}
          <div className="row">
            <button className="btn btn-danger" disabled={busy || !understood || !password}>{busy ? "Deleting…" : "Delete my account permanently"}</button>
            <button type="button" className="btn btn-outline" disabled={busy} onClick={close}>Keep my account</button>
          </div>
        </form>
      </Dialog>
    </section>
  );
}

export const PUSH_HELP: Record<PushStatus, string> = {
  on: "On for this device.",
  off: "Off for this device.",
  blocked: "Notifications are blocked for trashlads.com. Turn them on in your browser or phone settings, then come back here.",
  "ios-install": "On iPhone and iPad: tap Share, then Add to Home Screen. Open Trash Lads from your Home Screen and turn this on there.",
  unsupported: "This browser doesn't support notifications. Try Chrome, or turn on texts below.",
  "not-ready": "Device notifications are coming soon. You can turn on texts below.",
};

/** Text-message alerts for residents. Off: the owner doesn't offer them. */
const TEXT_ALERTS = false;

/** Push to this device (pickup updates and "nearby" heads-ups) and/or a text when the Trash Lad is at the customer's community. */
function NearbyAlerts() {
  const { data, user } = useData();
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [busy, setBusy] = useState<"push" | "text" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const textsOn = user?.emailPrefs?.nearbyTexts === true;
  const phone = user?.phone ? prettyPhone(user.phone) : null;

  useEffect(() => {
    data.pushStatus().then(setStatus).catch(() => setStatus("unsupported"));
  }, [data]);

  async function togglePush() {
    setBusy("push");
    setMsg(null);
    try {
      if (status === "on") await data.disablePush();
      else await data.enablePush();
      const next = await data.pushStatus();
      setStatus(next);
      setMsg({ ok: true, text: next === "on" ? "Notifications are on for this device." : "Notifications are off for this device." });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
      setStatus(await data.pushStatus().catch(() => "off" as PushStatus));
    } finally {
      setBusy(null);
    }
  }

  async function toggleTexts(on: boolean) {
    if (!user) return;
    setBusy("text");
    setMsg(null);
    try {
      await data.updateProfile({
        emailPrefs: {
          bookingConfirmations: user.emailPrefs?.bookingConfirmations !== false,
          pickupPhotos: user.emailPrefs?.pickupPhotos !== false,
          promotions: user.emailPrefs?.promotions === true,
          nearbyTexts: on,
        },
      });
      setMsg({ ok: true, text: on ? `We'll text ${phone} when your Trash Lad is nearby. Reply STOP anytime to stop.` : "Nearby texts are off." });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(null);
    }
  }

  const canPush = status === "on" || status === "off";
  return (
    <section className="card pad stack" aria-labelledby="nearby-h">
      <div>
        <h2 id="nearby-h" className="sec-title">Phone notifications</h2>
        <p className="muted small" style={{ marginTop: ".25rem" }}>Know right away when your trash is picked up, if a pickup is missed, or when a refund is on its way. You'll also get a heads-up when your Trash Lad is at your community.</p>
      </div>
      <ul className="toggles">
        <li>
          <div className="toggle-row" style={{ cursor: "default" }}>
            <span className="toggle-text">
              <strong>Notifications on this device</strong>
              <span className="muted small">{status ? PUSH_HELP[status] : "Checking this device…"}</span>
            </span>
            {canPush && (
              <button className={`btn btn-sm ${status === "on" ? "btn-outline" : "btn-dark"}`} disabled={busy !== null} onClick={togglePush}>
                {busy === "push" ? "One moment…" : status === "on" ? "Turn off" : "Turn on"}
              </button>
            )}
          </div>
        </li>
        {/* Text alerts are off for residents (owner's choice, Dec 15 2026). Set TEXT_ALERTS to true to bring the switch back. */}
        {TEXT_ALERTS && (
        <li>
          <label className="toggle-row">
            <span className="toggle-text">
              <strong>Text me{phone ? ` at ${phone}` : ""}</strong>
              <span className="muted small">
                By turning this on, you agree to get automated texts from Trash Lads when your Trash Lad is at your community.
                Message frequency varies. Msg &amp; data rates may apply. Reply STOP to opt out, HELP for help. Not required to use Trash Lads.
              </span>
            </span>
            <input
              type="checkbox" role="switch" className="switch" aria-checked={textsOn} checked={textsOn}
              disabled={busy !== null || !phone} onChange={(e) => toggleTexts(e.target.checked)}
            />
          </label>
        </li>
        )}
      </ul>
      {!phone && <p className="muted small">Add your mobile number above to get texts.</p>}
      {msg && <p className={msg.ok ? "note" : "alert"} role="status">{msg.text}</p>}
    </section>
  );
}
