import { PHOTOS } from "../config";
import { AppError } from "../domain/errors";

/**
 * Turns the photo the app sends (base64 JPEG, with or without a data: prefix) into bytes,
 * and refuses anything that isn't a reasonably sized JPEG.
 */
export function decodePickupPhoto(input: unknown): Buffer {
  if (typeof input !== "string" || !input) throw new AppError("invalid-argument", "Take a photo of the pickup to complete this stop.");
  const b64 = input.replace(/^data:image\/jpeg;base64,/, "");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) throw new AppError("invalid-argument", "That photo couldn't be read. Take it again.");
  const bytes = Buffer.from(b64, "base64");
  if (bytes.length < PHOTOS.minBytes) throw new AppError("invalid-argument", "That photo looks empty. Take it again.");
  if (bytes.length > PHOTOS.maxBytes) throw new AppError("invalid-argument", "That photo is too large. Take it again.");
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (!isJpeg) throw new AppError("invalid-argument", "That photo couldn't be read. Take it again.");
  return bytes;
}

export function photoExpiry(takenAt: Date): string {
  return new Date(takenAt.getTime() + PHOTOS.retentionDays * 86_400_000).toISOString();
}
