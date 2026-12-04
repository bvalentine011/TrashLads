import { PRICING } from "./config";
import { AppError } from "./domain/errors";

export interface PriceBreakdown {
  currency: string;
  bagCount: number;
  baseFeeCents: number;
  perBagCents: number;
  bagSubtotalCents: number;
  subtotalCents: number;
  /** Discount code applied, and how much it took off (before tax). */
  discountCode?: string;
  discountCents?: number;
  taxCents: number;
  totalCents: number;
}

export interface DiscountTerms {
  code: string;
  percentOff?: number;
  amountOffCents?: number;
}

/** Stripe won't charge less than 50 cents. */
export const MIN_CHARGE_CENTS = 50;

export function isAllowedBagCount(n: unknown): n is 1 | 2 | 3 {
  return typeof n === "number" && (PRICING.allowedBagCounts as readonly number[]).includes(n);
}

/** $8 base + $3 per bag: 1 bag = $11, 2 = $14, 3 = $17, before any tax and discount. */
export function priceFor(bagCount: number, discount?: DiscountTerms): PriceBreakdown {
  if (!isAllowedBagCount(bagCount)) {
    throw new AppError("invalid-argument", "Choose 1, 2 or 3 bags.");
  }
  const bagSubtotalCents = PRICING.perBagCents * bagCount;
  const subtotalCents = PRICING.baseFeeCents + bagSubtotalCents;
  let discountCents = 0;
  if (discount) {
    discountCents = discount.percentOff
      ? Math.round((subtotalCents * discount.percentOff) / 100)
      : Math.min(discount.amountOffCents ?? 0, subtotalCents);
    discountCents = Math.min(discountCents, subtotalCents - MIN_CHARGE_CENTS);
  }
  const taxable = subtotalCents - discountCents;
  const taxCents = Math.round((taxable * PRICING.taxRateBasisPoints) / 10_000);
  return {
    currency: PRICING.currency,
    bagCount,
    baseFeeCents: PRICING.baseFeeCents,
    perBagCents: PRICING.perBagCents,
    bagSubtotalCents,
    subtotalCents,
    ...(discount && discountCents > 0 ? { discountCode: discount.code, discountCents } : {}),
    taxCents,
    totalCents: taxable + taxCents,
  };
}
