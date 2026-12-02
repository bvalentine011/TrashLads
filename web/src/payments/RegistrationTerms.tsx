import { useState } from "react";
import { TERMS } from "../data/rules";
import { api, errorMessage } from "./api";

export const REGISTRATION_TERMS_VERSION = TERMS.registrationTermsVersion;

/**
 * Shown at sign-up, and again at checkout if the account terms changed since the
 * resident last accepted. Acceptance is recorded by the server with its own timestamp.
 */
export function RegistrationTermsPrompt({ onAccepted, termsHref = "/terms" }: { onAccepted: () => void; termsHref?: string }) {
  const [checked, setChecked] = useState(false);
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      await api.acceptTerms({ version: REGISTRATION_TERMS_VERSION, ageConfirmed: adult });
      onAccepted();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="tl-pay">
      <p>Before you book, review and accept the Trash Lads Terms and Conditions.</p>
      <label className="tl-pay-check">
        <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
        <span>
          I have read and agree to the <a href={termsHref} target="_blank" rel="noreferrer">Trash Lads Terms and Conditions</a>.
        </span>
      </label>
      <label className="tl-pay-check">
        <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} />
        <span>I am 18 years of age or older.</span>
      </label>
      {error && <p role="alert" className="tl-pay-error">{error}</p>}
      <button className="tl-pay-button" onClick={accept} disabled={!checked || !adult || busy}>
        {busy ? "Saving…" : "Accept and continue"}
      </button>
    </div>
  );
}
