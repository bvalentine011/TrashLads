/** Sends email through Resend's HTTPS API (https://resend.com/docs/api-reference/emails/send-email). */
import { EMAIL } from "../config";
import type { OutgoingEmail } from "../services/emails";

/** Returns null until a real key is set, so emails are skipped instead of failing. */
export function resendSender(apiKey: string | undefined): ((msg: OutgoingEmail) => Promise<{ id: string }>) | null {
  if (!apiKey || !apiKey.startsWith("re_") || apiKey === "re_not_set_yet") return null;
  return async (msg) => {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        // Resend ignores a repeat of the same key for 24 hours.
        "Idempotency-Key": msg.idempotencyKey,
      },
      body: JSON.stringify({
        from: EMAIL.from,
        to: [msg.to],
        subject: msg.subject,
        html: msg.html,
        text: msg.text,
        ...(msg.attachments?.length
          ? { attachments: msg.attachments.map((a) => ({ filename: a.filename, content: a.contentBase64, content_id: a.contentId })) }
          : {}),
        ...(EMAIL.replyTo ? { reply_to: EMAIL.replyTo } : {}),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
    if (!res.ok || !body.id) throw new Error(`Resend ${res.status}: ${body.message ?? body.name ?? "no id returned"}`);
    return { id: body.id };
  };
}
