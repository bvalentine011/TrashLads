import { useEffect, useState } from "react";
import { useData } from "../data/DataContext";
import type { Booking } from "../data/types";

/** Loads and shows a stop's proof-of-pickup photo. */
export function PickupPhoto({ booking }: { booking: Booking }) {
  const { data } = useData();
  const [state, setState] = useState<{ url: string | null; loading: boolean; error?: string }>({ url: null, loading: true });

  useEffect(() => {
    let live = true;
    setState({ url: null, loading: true });
    data
      .getPickupPhoto(booking.id)
      .then((url) => live && setState({ url, loading: false }))
      .catch(() => live && setState({ url: null, loading: false, error: "The photo couldn't be loaded. Try again in a moment." }));
    return () => {
      live = false;
    };
  }, [data, booking.id, booking.photo?.takenAt]);

  const taken = booking.photo?.takenAt
    ? new Date(booking.photo.takenAt).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })
    : null;

  if (state.loading) return <div className="pickup-photo loading" aria-busy="true">Loading photo…</div>;
  if (state.error) return <p className="alert" role="alert">{state.error}</p>;
  if (!state.url) return <p className="muted small">This photo has been deleted. Photos are kept for 30 days.</p>;
  return (
    <figure className="pickup-photo">
      <img src={state.url} alt={`Pickup photo for unit ${booking.unitLabel}`} />
      {taken && <figcaption className="muted small">Taken {taken}</figcaption>}
    </figure>
  );
}
