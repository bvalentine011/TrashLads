# Emails

Trash Lads sends two emails through [Resend](https://resend.com):

| Email | When | Code |
|---|---|---|
| Welcome | A new account's profile is created at sign-up | `welcomeEmail` trigger, `src/emails/templates.ts` |
| Booking confirmation | The Stripe webhook marks a booking `confirmed` (payment verified) | `bookingConfirmedEmail` trigger |

- Each email is sent at most once. Its key (`welcome:<uid>`, `confirmation:<bookingId>`) is claimed in the
  server-only `emailLog` collection before sending, and passed to Resend as an idempotency key.
- The recipient is always the account's sign-in email from Firebase Auth, never a field the browser writes.
- Until `RESEND_API_KEY` is set, emails are skipped and logged ("email skipped: RESEND_API_KEY not set");
  sign-up and booking are never blocked by email.
- A send that fails is recorded in `emailLog` with `status: "failed"` and the reason, and shows in the server logs.

## Setup

1. Create a Resend account and add the domain `trashlads.com` (Domains → Add domain).
2. Add the DNS records Resend shows at Namecheap (Advanced DNS). They live on `send.trashlads.com` and
   `resend._domainkey`, so they don't touch the website records. Wait for Resend to show **Verified**.
3. Create an API key with **Sending access** for trashlads.com.
4. Add it to GitHub: Settings → Secrets and variables → Actions → New repository secret,
   name `RESEND_API_KEY`.
5. Run Actions → Deploy.

Sender and reply-to are in `functions/src/config.ts` (`EMAIL`). Set `replyTo` to an inbox you read.

## Picked-up email (with photo)

When a stop is completed, `pickupCompletedEmail` sends "Picked up: <night>" to the customer with the
proof-of-pickup photo shown inline (Resend attachment with `content_id`). Key: `pickedup:<bookingId>`.

## Proof-of-pickup photos

- A stop can only be marked completed with a photo (`ownerSetStatus` with `status: "completed"` and `photo`).
- The app shrinks the photo to at most 1280 px and about 600 KB; the server accepts only JPEGs of 2–750 KB.
- Stored in Firestore at `pickupPhotos/{bookingId}`; readable only by that customer and the owner.
- `purgeOldPhotos` deletes them after `PHOTOS.retentionDays` (30) days, every night at 4 AM Eastern.
