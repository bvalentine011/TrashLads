import { AppError } from "./errors";
import type { Booking } from "./types";

export interface CapacityLimits {
  maxStops: number;
  maxBags: number;
  /** Move-out cleanouts per night (big loads). Leave out for no separate limit. */
  maxMoveOuts?: number;
}

/** Throws when the night already has its move-out cleanouts. */
export function assertMoveOutRoom(b: Pick<Booking, "moveOut">, moveOutsThatNight: number, limits: CapacityLimits): void {
  if (b.moveOut && limits.maxMoveOuts !== undefined && moveOutsThatNight + 1 > limits.maxMoveOuts) {
    throw new AppError("resource-exhausted", "Move-out cleanouts are full that night. Choose another night.", "moveout-full");
  }
}
