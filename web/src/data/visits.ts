/**
 * Anonymous visit counter. Each browser is counted once per day, with where it came from.
 * Nothing about the visitor is sent: only "a visit", its source, and whether this browser came before.
 * The owner's own devices are never counted.
 */
import { useEffect } from "react";
import { useData } from "./DataContext";
import { easternNow } from "./rules";

export type VisitSource = "direct" | "flyer" | "google" | "facebook" | "instagram" | "nextdoor" | "other";

const DAY_KEY = "tl_visit_day";
const SEEN_KEY = "tl_visit_seen";
const OWNER_KEY = "tl_owner_device";
/** What this browser sent today ({date, source, returning}), so it can be taken back if it turns out to be the owner. */
const SENT_KEY = "tl_visit_sent";

function store(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}

/** Where this visit came from: ?src=flyer (or utm_source) first, then the page that linked here. */
export function visitSource(search: string, referrer: string): VisitSource {
  const p = new URLSearchParams(search);
  const tag = (p.get("src") ?? p.get("utm_source") ?? "").toLowerCase();
  if (tag) {
    if (["flyer", "qr", "door"].includes(tag)) return "flyer";
    if (["facebook", "fb"].includes(tag)) return "facebook";
    if (["instagram", "ig"].includes(tag)) return "instagram";
    if (["google", "nextdoor"].includes(tag)) return tag as VisitSource;
    return "other";
  }
  if (!referrer) return "direct";
  let host = "";
  try { host = new URL(referrer).hostname; } catch { return "other"; }
  if (host.endsWith("trashlads.com")) return "direct";
  if (/(^|\.)google\./.test(host)) return "google";
  if (/facebook\.com$|fb\.com$|fb\.me$/.test(host)) return "facebook";
  if (/instagram\.com$/.test(host)) return "instagram";
  if (/nextdoor\.com$/.test(host)) return "nextdoor";
  return "other";
}

/** Counts this browser's visit once per day, after sign-in is known (the owner is skipped). */
export function useVisitCounter() {
  const { data, user, ready } = useData();
  useEffect(() => {
    const ls = store();
    if (user?.isOwner && ls) {
      ls.setItem(OWNER_KEY, "1");
      // Opened the site signed out earlier today, then signed in as the owner: take that visit back.
      const sent = ls.getItem(SENT_KEY);
      if (sent) {
        ls.removeItem(SENT_KEY);
        try {
          const v = JSON.parse(sent) as { date: string; source: VisitSource; returning: boolean };
          data.ownerUndoVisit(v.date, v.source, v.returning).catch(() => {});
        } catch { /* ignore */ }
      }
    }
    if (!ready || !ls || user?.isOwner || ls.getItem(OWNER_KEY)) return;
    // Automated browsers (scanners, test robots) announce themselves this way: not a person.
    if ((navigator as { webdriver?: boolean }).webdriver) return;
    const today = easternNow().date;
    if (ls.getItem(DAY_KEY) === today) return;
    ls.setItem(DAY_KEY, today);
    const returning = ls.getItem(SEEN_KEY) === "1";
    ls.setItem(SEEN_KEY, "1");
    const source = visitSource(window.location.search, document.referrer);
    const payload = JSON.stringify({ source, returning });
    ls.setItem(SENT_KEY, JSON.stringify({ date: today, source, returning }));
    if (import.meta.env.VITE_DEMO_MODE === "true") return;
    // sendBeacon still delivers if the page is closed right away; same site, so no extra checks first.
    let sent = false;
    try { sent = navigator.sendBeacon?.("/api/visit", new Blob([payload], { type: "text/plain" })) ?? false; } catch { sent = false; }
    if (!sent) {
      fetch("/api/visit", { method: "POST", body: payload, keepalive: true, headers: { "Content-Type": "text/plain" } })
        .catch(() => ls.removeItem(DAY_KEY));
    }
  }, [data, user, ready]);
}
