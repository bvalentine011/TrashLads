import Stripe from "stripe";
import type { CreatePaymentIntentInput, GatewayPaymentIntent, GatewayPaymentMethod, OffSessionChargeInput, PaymentGateway } from "../domain/ports";

const idOf = (v: string | { id: string } | null | undefined): string | null => (v == null ? null : typeof v === "string" ? v : v.id);

function toIntent(pi: Stripe.PaymentIntent): GatewayPaymentIntent {
  return {
    id: pi.id,
    clientSecret: pi.client_secret,
    status: pi.status,
    amount: pi.amount,
    amountReceived: pi.amount_received,
    currency: pi.currency,
    customerId: idOf(pi.customer as string | Stripe.Customer | Stripe.DeletedCustomer | null),
    livemode: pi.livemode,
    metadata: (pi.metadata ?? {}) as Record<string, string>,
    paymentMethodId: idOf(pi.payment_method as string | Stripe.PaymentMethod | null),
    latestChargeId: idOf(pi.latest_charge as string | Stripe.Charge | null),
    card: cardOf(pi.payment_method),
  };
}

function cardOf(pm: string | Stripe.PaymentMethod | null): GatewayPaymentIntent["card"] {
  if (!pm || typeof pm === "string" || !pm.card) return undefined;
  return { brand: pm.card.brand, last4: pm.card.last4, ...(pm.card.wallet?.type ? { wallet: pm.card.wallet.type } : {}) };
}

function toMethod(pm: Stripe.PaymentMethod): GatewayPaymentMethod {
  return {
    id: pm.id,
    customerId: idOf(pm.customer as string | Stripe.Customer | null),
    type: pm.type,
    brand: pm.card?.brand,
    last4: pm.card?.last4,
    expMonth: pm.card?.exp_month,
    expYear: pm.card?.exp_year,
    wallet: pm.card?.wallet?.type ?? null,
  };
}

export class StripeGateway implements PaymentGateway {
  constructor(private readonly stripe: Stripe, public readonly livemode: boolean) {}

  async createCustomer(input: { uid: string; email?: string; name?: string }, idempotencyKey: string): Promise<string> {
    const c = await this.stripe.customers.create(
      { email: input.email, name: input.name, metadata: { firebaseUid: input.uid } },
      { idempotencyKey },
    );
    return c.id;
  }

  async createCustomerSession(customerId: string): Promise<string> {
    const s = await this.stripe.customerSessions.create({
      customer: customerId,
      components: {
        payment_element: {
          enabled: true,
          features: {
            // Show cards the resident chose to save, and let them remove them.
            payment_method_redisplay: "enabled",
            payment_method_allow_redisplay_filters: ["always"],
            payment_method_remove: "enabled",
            // Saving is controlled by our own consent checkbox, not Stripe's.
            payment_method_save: "disabled",
          },
        },
      },
    });
    return s.client_secret;
  }

  async createPaymentIntent(input: CreatePaymentIntentInput, idempotencyKey: string): Promise<GatewayPaymentIntent> {
    const pi = await this.stripe.paymentIntents.create(
      {
        amount: input.amountCents,
        currency: input.currency,
        customer: input.customerId,
        // Cards only. Apple Pay and Google Pay are card wallets, so they're included
        // and the Payment Element shows them only on eligible browsers and devices.
        allowed_payment_method_types: ["card"],
        ...(input.saveForFutureOnSession ? { setup_future_usage: "on_session" as const } : {}),
        ...(input.paymentMethodId ? { payment_method: input.paymentMethodId } : {}),
        description: input.description,
        metadata: input.metadata,
      },
      { idempotencyKey },
    );
    return toIntent(pi);
  }

  async retrievePaymentIntent(id: string): Promise<GatewayPaymentIntent> {
    return toIntent(await this.stripe.paymentIntents.retrieve(id, { expand: ["payment_method"] }));
  }

  async cancelPaymentIntent(id: string): Promise<void> {
    await this.stripe.paymentIntents.cancel(id, { cancellation_reason: "abandoned" });
  }

  async createRefund(
    input: { paymentIntentId: string; amountCents: number; metadata: Record<string, string> },
    idempotencyKey: string,
  ) {
    const r = await this.stripe.refunds.create(
      { payment_intent: input.paymentIntentId, amount: input.amountCents, reason: "requested_by_customer", metadata: input.metadata },
      { idempotencyKey },
    );
    return { id: r.id, status: r.status ?? "pending", amount: r.amount };
  }

  async createSetupIntent(customerId: string, metadata: Record<string, string>, idempotencyKey: string, usage: "on_session" | "off_session" = "on_session") {
    const si = await this.stripe.setupIntents.create(
      { customer: customerId, usage, allowed_payment_method_types: ["card"], metadata },
      { idempotencyKey },
    );
    if (!si.client_secret) throw new Error("SetupIntent has no client secret");
    return { id: si.id, clientSecret: si.client_secret };
  }

  async retrieveSetupIntent(id: string) {
    const si = await this.stripe.setupIntents.retrieve(id);
    return { id: si.id, status: si.status, customerId: idOf(si.customer as string | { id: string } | null), paymentMethodId: idOf(si.payment_method as string | { id: string } | null), usage: si.usage, metadata: (si.metadata ?? {}) as Record<string, string> };
  }

  async chargeSavedCard(input: OffSessionChargeInput, idempotencyKey: string) {
    try {
      const pi = await this.stripe.paymentIntents.create(
        {
          amount: input.amountCents,
          currency: input.currency,
          customer: input.customerId,
          payment_method: input.paymentMethodId,
          allowed_payment_method_types: ["card"],
          off_session: true,
          confirm: true,
          description: input.description,
          metadata: input.metadata,
        },
        { idempotencyKey },
      );
      if (pi.status === "succeeded" || pi.status === "processing") return { id: pi.id, status: pi.status as "succeeded" | "processing" };
      // Needs the customer (e.g. their bank wants a code): don't leave it hanging.
      try { await this.stripe.paymentIntents.cancel(pi.id); } catch { /* already final */ }
      return { id: pi.id, status: "failed" as const, message: "The bank asked the customer to confirm this payment." };
    } catch (err) {
      const e = err as { type?: string; message?: string; raw?: { payment_intent?: { id?: string } } };
      if (e.type === "StripeCardError") return { id: e.raw?.payment_intent?.id ?? null, status: "failed" as const, message: e.message };
      throw err;
    }
  }

  async retrievePaymentMethod(id: string): Promise<GatewayPaymentMethod> {
    return toMethod(await this.stripe.paymentMethods.retrieve(id));
  }

  async listCardPaymentMethods(customerId: string, opts: { all?: boolean } = {}): Promise<GatewayPaymentMethod[]> {
    const list = await this.stripe.customers.listPaymentMethods(customerId, { type: "card", limit: 100 });
    return list.data.filter((pm) => opts.all || pm.allow_redisplay === "always").map(toMethod);
  }

  async allowRedisplay(paymentMethodId: string): Promise<void> {
    await this.stripe.paymentMethods.update(paymentMethodId, { allow_redisplay: "always" });
  }

  async detachPaymentMethod(id: string): Promise<void> {
    await this.stripe.paymentMethods.detach(id);
  }
}
