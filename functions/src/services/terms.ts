import { TERMS } from "../config";

/** The exact checkbox wording customers agree to (shown in the app and stored with each acceptance). */
export const STATEMENTS = {
  registration: "I have read and agree to the Trash Lads Terms and Conditions.",
  checkout: "I agree to the applicable Trash Lads service terms, cancellation policy, and refund policy.",
} as const;
import { AppError } from "../domain/errors";
import type { Caller, Ctx } from "./context";

/** Called at sign-up (and whenever the registration terms version changes). */
export async function acceptRegistrationTerms(ctx: Ctx, caller: Caller, version: unknown): Promise<{ version: string }> {
  if (version !== TERMS.registrationTermsVersion) {
    throw new AppError("failed-precondition", "These terms are out of date. Reload and try again.", "terms-outdated");
  }
  const user = await ctx.store.getUser(caller.uid);
  if (!user) throw new AppError("failed-precondition", "Finish creating your account first.", "account-required");
  const acceptedAt = ctx.now().toISOString();
  await ctx.store.setRegistrationTerms(caller.uid, version, acceptedAt);
  await ctx.store.recordTermsAcceptance({
    uid: caller.uid, documentType: "terms_and_conditions", documentVersion: version, acceptedAt, statement: STATEMENTS.registration,
  });
  await ctx.store.audit({ at: acceptedAt, actor: caller.uid, action: "registration-terms-accepted", detail: { version } });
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
