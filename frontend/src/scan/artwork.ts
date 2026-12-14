import type { IPicture } from "music-metadata";

const maxInput = 8 * 1024 * 1024;
const maxOutput = 128 * 1024;
const side = 320;

// Sample a grid and favor colorful pixels over borders and transparent areas.
function coverColor(pixels: Uint8ClampedArray): string {
  let total = 0,
    red = 0,
    green = 0,
    blue = 0;
  for (let y = 5; y < side; y += 10) {
    for (let x = 5; x < side; x += 10) {
      const i = (y * side + x) * 4;
      const r = pixels[i],
        g = pixels[i + 1],
        b = pixels[i + 2];
      const weight =
        pixels[i + 3] * (24 + Math.max(r, g, b) - Math.min(r, g, b));
      total += weight;
      red += weight * r;
      green += weight * g;
      blue += weight * b;
    }
  }
  if (!total) return "";
  return (
    "#" +
    [red, green, blue]
      .map((value) =>
        Math.round(value / total)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

export async function thumbnail(
  picture: IPicture,
): Promise<{ art?: Blob; color: string }> {
  const { data, format } = picture;
  if (!data.byteLength || data.byteLength > maxInput) return { color: "" };
  const canResize =
    typeof OffscreenCanvas !== "undefined" &&
    typeof createImageBitmap === "function";
  if (
    !canResize &&
    (data.byteLength > maxOutput || !/^image\/(jpeg|png|webp)$/i.test(format))
  ) {
    return { color: "" };
  }
  const bytes =
    data.buffer instanceof ArrayBuffer
      ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
      : data.slice();
  const source = new Blob([bytes], { type: format });
  if (!canResize) return { art: source, color: "" };

  const canvas = new OffscreenCanvas(side, side);
  const ctx = canvas.getContext("2d");
  if (!ctx) return { color: "" };
  const bitmap = await createImageBitmap(source, {
    resizeWidth: side,
    resizeHeight: side,
  });
  try {
    ctx.drawImage(bitmap, 0, 0, side, side);
  } finally {
    bitmap.close();
  }
  const color = coverColor(ctx.getImageData(0, 0, side, side).data);
  const art = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.82 });
  return art.size && art.size <= maxOutput ? { color, art } : { color };
}
