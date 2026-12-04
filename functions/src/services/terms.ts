import { PRIVACY, TERMS } from "../config";
import { AppError } from "../domain/errors";
import type { Caller, Ctx } from "./context";

/** The exact checkbox wording customers agree to (shown in the app and stored with each acceptance). */
export const STATEMENTS = {
  registration: "I have read and agree to the Trash Lads Terms and Conditions.",
  checkout: "I agree to the applicable Trash Lads service terms, cancellation policy, and refund policy.",
  age: "I am 18 years of age or older.",
  privacy: "I have read and agree to the Trash Lads Privacy Policy.",
} as const;

/**
 * Called at sign-up (and whenever the terms version changes). Customers must also confirm
 * they're 18 or older (Privacy Policy, Section 11); both are recorded together.
 */
export async function acceptRegistrationTerms(ctx: Ctx, caller: Caller, version: unknown, ageConfirmed?: unknown, privacyVersion?: unknown): Promise<{ version: string }> {
  if (ageConfirmed !== true) {
    throw new AppError("failed-precondition", "You must be 18 or older to use Trash Lads.", "age-required");
  }
  if (version !== TERMS.registrationTermsVersion) {
    throw new AppError("failed-precondition", "These terms are out of date. Reload and try again.", "terms-outdated");
  }
  // Sent at sign-up, where the Privacy Policy is shown with the Terms. (Re-accepting new Terms later doesn't resend it.)
  if (privacyVersion !== undefined && privacyVersion !== PRIVACY.version) {
    throw new AppError("failed-precondition", "The Privacy Policy is out of date. Reload and try again.", "privacy-outdated");
  }
  const user = await ctx.store.getUser(caller.uid);
  if (!user) throw new AppError("failed-precondition", "Finish creating your account first.", "account-required");
  const acceptedAt = ctx.now().toISOString();
  await ctx.store.setRegistrationTerms(caller.uid, version, acceptedAt);
  await ctx.store.recordTermsAcceptance({
    uid: caller.uid, documentType: "terms_and_conditions", documentVersion: version, acceptedAt,
    statement: `${STATEMENTS.registration} ${STATEMENTS.age}`, ageConfirmed: true,
  });
  if (privacyVersion !== undefined) {
    await ctx.store.recordTermsAcceptance({
      uid: caller.uid, documentType: "privacy_policy", documentVersion: PRIVACY.version, acceptedAt, statement: STATEMENTS.privacy,
    });
  }
  await ctx.store.audit({ at: acceptedAt, actor: caller.uid, action: "registration-terms-accepted", detail: { version, ...(privacyVersion !== undefined ? { privacyVersion } : {}) } });
  return { version };
}

export async function requireCurrentRegistrationTerms(ctx: Ctx, uid: string): Promise<void> {
  const user = await ctx.store.getUser(uid);
  if (!user) throw new AppError("failed-precondition", "Finish creating your account first.", "account-required");
  if (user.registrationTerms?.version !== TERMS.registrationTermsVersion) {
    throw new AppError(
      "failed-precondition",
      "Accept the Trash Lads Terms and Conditions before booking.",
      "registration-terms-required",
    );
  }
}
