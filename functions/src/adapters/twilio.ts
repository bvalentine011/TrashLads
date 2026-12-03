/** Sends SMS through Twilio's REST API. Null until real credentials are set, so texts are skipped instead of failing. */
export function twilioSender(sid: string | undefined, token: string | undefined, from: string | undefined): ((to: string, body: string) => Promise<void>) | null {
  if (!sid?.startsWith("AC") || !token || token === "not_set_yet" || !from || from === "not_set_yet") return null;
  return async (to, body) => {
    const form = new URLSearchParams({ To: to, Body: body });
    // A Messaging Service (MG...) handles number pools and STOP replies; otherwise send from a single number.
    if (from.startsWith("MG")) form.set("MessagingServiceSid", from);
    else form.set("From", from);
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { message?: string; code?: number };
      throw new Error(`Twilio ${res.status}${err.code ? ` (${err.code})` : ""}: ${err.message ?? "send failed"}`);
    }
  };
}
