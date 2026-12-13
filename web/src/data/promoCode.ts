/** A discount code from a link like trashlads.com/book?code=WELCOME30, kept until checkout uses it. */
const KEY = "tl.promoCode";

export function captureCodeFromUrl(search = window.location.search) {
  try {
    const code = new URLSearchParams(search).get("code");
    if (code && /^[A-Za-z0-9-]{2,20}$/.test(code)) sessionStorage.setItem(KEY, code.toUpperCase());
  } catch {
    /* storage unavailable */
  }
}

export function savedCode(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function clearSavedCode() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* storage unavailable */
  }
}
