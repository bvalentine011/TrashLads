import { PRICING } from "./config";
import { AppError } from "./domain/errors";

export interface PriceBreakdown {
  currency: string;
  bagCount: number;
  baseFeeCents: number;
  perBagCents: number;
  bagSubtotalCents: number;
  subtotalCents: number;
  /** Up to 10 flattened cardboard boxes. On their own they cost the pickup fee; with bags, boxCents is added. */
  boxes?: boolean;
  boxCents?: number;
  /** Move-out cleanout (4-10 bags). */
  moveOut?: boolean;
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

/**
 * $5 pickup fee + $3 per bag: 1 bag = $8, 2 = $11, 3 = $14.
 * Flattened cardboard boxes (up to 10): +$3, like a bag. Boxes alone = $8, 1 bag + boxes = $11.
 * Move-out cleanout: 4-10 bags at the same rates (4 bags = $17, 10 bags = $35).
 * Before any tax and discount.
 */
export function priceFor(bagCount: number, discount?: DiscountTerms, boxes = false, moveOut = false): PriceBreakdown {
  if (moveOut) {
    if (!Number.isInteger(bagCount) || bagCount < PRICING.moveOutMinBags || bagCount > PRICING.moveOutMaxBags) {
      throw new AppError("invalid-argument", `A move-out cleanout is ${PRICING.moveOutMinBags} to ${PRICING.moveOutMaxBags} bags.`);
    }
  } else if (!(isAllowedBagCount(bagCount) || (boxes && bagCount === 0))) {
    throw new AppError("invalid-argument", boxes ? "Choose 0 to 3 bags with your boxes." : "Choose 1, 2 or 3 bags, or add boxes.");
  }
  const bagSubtotalCents = PRICING.perBagCents * bagCount;
  const boxCents = boxes ? PRICING.boxAddOnCents : 0;
  const subtotalCents = PRICING.baseFeeCents + bagSubtotalCents + boxCents;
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
    ...(boxes ? { boxes: true, boxCents } : {}),
    ...(moveOut ? { moveOut: true } : {}),
    subtotalCents,
    ...(discount && discountCents > 0 ? { discountCode: discount.code, discountCents } : {}),
    taxCents,
    totalCents: taxable + taxCents,
  };
}
