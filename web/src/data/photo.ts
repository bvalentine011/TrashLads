/**
 * Shrinks a phone camera photo before upload: longest side 1280 px, JPEG,
 * stepping the quality down until it's under ~600 KB. Keeps the camera's rotation.
 */
const MAX_SIDE = 1280;
const MAX_BYTES = 600_000;

export async function compressPhoto(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("That file isn't a photo.");
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  const source: CanvasImageSource & { width: number; height: number } = bitmap ?? (await loadImage(file));
  const scale = Math.min(1, MAX_SIDE / Math.max(source.width, source.height));
  const w = Math.round(source.width * scale);
  const h = Math.round(source.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("This browser can't process photos.");
  g.drawImage(source, 0, 0, w, h);
  bitmap?.close();
  for (const q of [0.75, 0.65, 0.55, 0.45]) {
    const url = canvas.toDataURL("image/jpeg", q);
    if (approxBytes(url) <= MAX_BYTES) return url;
  }
  throw new Error("That photo is too large. Take it again a little closer.");
}

function approxBytes(dataUrl: string): number {
  return Math.floor(((dataUrl.length - dataUrl.indexOf(",") - 1) * 3) / 4);
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("That photo couldn't be opened. Take it again."));
    img.src = URL.createObjectURL(file);
  });
}
