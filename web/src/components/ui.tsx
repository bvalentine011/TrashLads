import { useEffect, useRef, type ReactNode, type SVGProps } from "react";
import { clock, SCHEDULE, STATUS_LABEL } from "../data/rules";

const icon = (paths: ReactNode) => (p: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden {...p}>
    {paths}
  </svg>
);
export const HomeIcon = icon(<><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /></>);
export const CalendarIcon = icon(<><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>);
export const ListIcon = icon(<><path d="M9 6h12M9 12h12M9 18h12" /><circle cx="4" cy="6" r="1" /><circle cx="4" cy="12" r="1" /><circle cx="4" cy="18" r="1" /></>);
export const HelpIcon = icon(<><circle cx="12" cy="12" r="9" /><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01" /></>);
export const RouteIcon = icon(<><circle cx="6" cy="19" r="2" /><circle cx="18" cy="5" r="2" /><path d="M8 19h8.5a3.5 3.5 0 0 0 0-7h-9a3.5 3.5 0 0 1 0-7H16" /></>);
export const BuildingIcon = icon(<><path d="M4 21V5l8-3v19" /><path d="M12 9h8v12" /><path d="M8 8v.01M8 12v.01M8 16v.01M16 13v.01M16 17v.01" /><path d="M2 21h20" /></>);
export const PeopleIcon = icon(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c1-3.5 3.5-5.5 6.5-5.5s5.5 2 6.5 5.5" /><path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.8c1.7.7 3 2.4 3.5 5.2" /></>);
export const UserIcon = icon(<><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></>);

/** A tied trash bag: green fill, outline in the current text color, orange tie. */
export function TrashBag(p: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="8.4 3.4 31.2 39.8" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden {...p}>
      <path d="M19.6 14.2h8.8l.9 2C35.8 19.3 39 25.4 38.2 32.4c-.6 5.7-5.8 9.4-14.2 9.4s-13.6-3.7-14.2-9.4C9 25.4 12.2 19.3 18.7 16.2z"
        fill="var(--bag-fill, #3E6B4F)" stroke="currentColor" strokeWidth={2.6} />
      <path d="M24 14 18 5.5M24 14l6-8.5" stroke="currentColor" strokeWidth={2.6} />
      <path d="M20.5 15.2h7" stroke="#F47B20" strokeWidth={3.4} />
      <path d="M17.2 25.5c-.9 2.4-.8 5 .5 7.2" stroke="#F6F8F4" strokeOpacity={0.6} strokeWidth={2.2} />
    </svg>
  );
}

/** A closed, taped box sitting on a broken-down (flattened) box. The wavy line is the corrugated layer. */
export function FlatBoxes(p: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="4 13.5 72 41" strokeLinejoin="round" strokeLinecap="round" aria-hidden {...p}>
      {/* flattened box lying down */}
      <path d="M14 38H74L66 48H6Z" fill="#D8A96F" />
      <path d="M66 48 74 38V42L66 52Z" fill="#A9773F" />
      <path d="M6 48H66V52H6Z" fill="#E8C99B" />
      <path d="M6 50q1.5-1.5 3 0t3 0 3 0 3 0 3 0 3 0 3 0 3 0 3 0 3 0 3 0 3 0 3 0 3 0 3 0 3 0 3 0 3 0 3 0 3 0" fill="none" stroke="#6B4423" strokeWidth={1.3} />
      <path d="M14 38H74L66 48H6ZM6 48V52H66L74 42V38M66 48V52" fill="none" stroke="currentColor" strokeWidth={2.4} />
      {/* closed box on top */}
      <path d="M24 22H48V40H24Z" fill="#C98F52" />
      <path d="M48 22 54 15.5V33.5L48 40Z" fill="#A8733C" />
      <path d="M24 22 30 15.5H54L48 22Z" fill="#E2BC88" />
      <path d="M27 18.75H51" stroke="#6B4423" strokeOpacity={0.55} strokeWidth={1.1} />
      <path d="M33.6 22 39.6 15.5H43.4L37.4 22ZM33.6 22H37.4V27.5H33.6Z" fill="#F47B20" />
      <path d="M24 22H48V40H24ZM48 22 54 15.5H30L24 22M48 40 54 33.5V15.5" fill="none" stroke="currentColor" strokeWidth={2.4} />
    </svg>
  );
}

/** Bags plus, when added, the box stack: what's being picked up. */
export function Load({ bags, boxes, small }: { bags: number; boxes?: boolean; small?: boolean }) {
  const label = [bags ? `${bags} bag${bags === 1 ? "" : "s"}` : "", boxes ? "flattened boxes" : ""].filter(Boolean).join(" and ");
  return (
    <span className={`loadicons${small ? " sm" : ""}`} role="img" aria-label={label}>
      {Array.from({ length: bags }, (_, i) => <TrashBag key={i} className="ic-bag" />)}
      {boxes && bags > 0 && <span className="ic-plus" aria-hidden>+</span>}
      {boxes && <FlatBoxes className="ic-box" />}
    </span>
  );
}

export function Bags({ count, small }: { count: number; small?: boolean }) {
  return (
    <span className={`bagicons${small ? " sm" : ""}`} role="img" aria-label={`${count} bag${count === 1 ? "" : "s"}`}>
      {Array.from({ length: count }, (_, i) => <TrashBag key={i} />)}
    </span>
  );
}

/**
 * Pickup night, 5 PM to 11 PM: bags out (orange) then the pickup window (dusk).
 * The orange segment's width follows the community's own placement time.
 */
export function Timeline({ placementStart = SCHEDULE.defaultPlacementStartMinutes, light, animate, windowCaption = "We pick up. No exact arrival time." }: {
  placementStart?: number; light?: boolean; animate?: boolean; windowCaption?: string;
}) {
  const span = SCHEDULE.windowEndMinutes - SCHEDULE.defaultPlacementStartMinutes; // 5 PM–11 PM
  const pct = (m: number) => ((m - SCHEDULE.defaultPlacementStartMinutes) / span) * 100;
  const outStart = Math.max(0, pct(placementStart));
  const winStart = pct(SCHEDULE.windowStartMinutes);
  return (
    <div
      className={`timeline${light ? " light" : ""}${animate ? " tl-animate" : ""}`}
      role="img"
      aria-label={`Put bags out between ${clock(placementStart)} and ${clock(SCHEDULE.windowStartMinutes)}. We pick up between ${clock(SCHEDULE.windowStartMinutes)} and ${clock(SCHEDULE.windowEndMinutes)}.`}
    >
      <div className="tl-track" aria-hidden>
        <span className="tl-out" style={{ left: `${outStart}%`, width: `${winStart - outStart}%` }} />
        <span className="tl-window" style={{ left: `${winStart}%` }} />
      </div>
      <div className="tl-ticks" aria-hidden>
        <span style={{ left: `${outStart}%` }}>{clock(placementStart)}</span>
        <span style={{ left: `${Math.max(winStart, outStart + 15)}%` }}>{clock(SCHEDULE.windowStartMinutes)}</span>
        <span className="end">{clock(SCHEDULE.windowEndMinutes)}</span>
      </div>
      <div className="tl-caps" aria-hidden style={{ gridTemplateColumns: `${Math.max(winStart, 26)}% 1fr` }}>
        <span className="out" style={{ paddingLeft: `${(outStart / Math.max(winStart, 26)) * 100}%` }}>Bags out</span>
        <span className="win">{windowCaption}</span>
      </div>
    </div>
  );
}

export function Plate({ unit, small, onClick, label }: { unit: string; small?: boolean; onClick?: () => void; label?: string }) {
  const body = (
    <>
      {!small && <span className="k">Unit</span>}
      <span className="v">{unit || "—"}</span>
    </>
  );
  return onClick ? (
    <button className={`plate${small ? " sm" : ""}`} onClick={onClick} aria-label={label ?? `Unit ${unit}`}>{body}</button>
  ) : (
    <div className={`plate${small ? " sm" : ""}`}>{body}</div>
  );
}

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return <span className={`badge ${status}`}>{label ?? STATUS_LABEL[status] ?? status.replace("_", " ")}</span>;
}

/** Native <dialog>, opened while `open` is true. Escape and the backdrop close it. */
export function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} aria-labelledby="dlg-title">
      <div className="dlg">
        <h2 id="dlg-title">{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

export function shortRef(id: string): string {
  return `TL-${id.replace(/^bk_/, "").slice(0, 6).toUpperCase()}`;
}
