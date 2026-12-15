import type { Track } from "./model";
import { db } from "./storage";

export function hash(key: string) {
  let value = 1;
  for (const c of key) value = (value * 31 + c.charCodeAt(0)) >>> 0;
  return value;
}
const palette = [
  "#e17f52",
  "#dcbd75",
  "#708bbe",
  "#90b39c",
  "#b18cbd",
  "#ce6471",
  "#76b4b9",
  "#ee855d",
];
export const hue = (t: Track) =>
  t.color || palette[hash(t.artist + t.title) % palette.length];

// The arm pivots about (899, 65) in the 1000-unit illustration. Its stylus
// travels from the lead-in to the runout, just outside the centre label.
export const armAngle = (fraction: number) =>
  -2.7 + Math.min(1, Math.max(0, fraction)) * 22.2;

function surface(size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.scale(size / 1000, size / 1000);
  return ctx;
}

function circle(ctx: CanvasRenderingContext2D, radius: number) {
  ctx.beginPath();
  ctx.arc(500, 500, radius, 0, 2 * Math.PI);
}

async function makeLabel(track: Track) {
  const ctx = surface(320);
  ctx.fillStyle = hue(track);
  ctx.fillRect(0, 0, 1000, 1000);
  const seed = hash(track.artist + track.title);
  ctx.save();
  ctx.translate(500, 500);
  ctx.rotate(((seed % 360) * Math.PI) / 180);
  ctx.fillStyle = "#181817";
  const rays = 14 + (seed % 13);
  for (let i = 0; i < rays; i++) {
    ctx.rotate((2 * Math.PI) / rays);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -510);
    ctx.lineTo(1200 / rays, -510);
    ctx.fill();
  }
  ctx.restore();
  circle(ctx, 174);
  ctx.fillStyle = "#ffebbf";
  ctx.fill();
  if (track.art) {
    try {
      const blob = await (await db()).get("covers", track.art);
      if (blob) {
        const bitmap = await createImageBitmap(blob);
        try {
          ctx.drawImage(bitmap, 0, 0, 1000, 1000);
        } finally {
          bitmap.close();
        }
      }
    } catch {
      // Keep the printed label if artwork has been evicted or cannot decode.
    }
  }
  circle(ctx, 489);
  ctx.strokeStyle = "#ffffff45";
  ctx.lineWidth = 4;
  ctx.stroke();
  return ctx.canvas;
}

// Now Playing and Media Session share one decoded label, never a library of bitmaps.
let label: { track: Track; image: Promise<HTMLCanvasElement> } | undefined;
export function recordLabel(track: Track) {
  if (label?.track !== track) label = { track, image: makeLabel(track) };
  return label.image;
}

async function image(src: string) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

// Mobile OS media cards accept a single still, not a live DOM or animation.
export async function lockArtwork(track: Track) {
  const [disc, arm, centre] = await Promise.all([
    image("/disc.webp"),
    image("/tonearm.svg"),
    recordLabel(track),
  ]);
  const ctx = surface(512);
  ctx.fillStyle = "#10100f";
  ctx.fillRect(0, 0, 1000, 1000);
  const glow = ctx.createRadialGradient(500, 180, 0, 500, 180, 870);
  glow.addColorStop(0, hue(track));
  glow.addColorStop(1, "#10100f");
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1000, 1000);
  ctx.globalAlpha = 1;
  ctx.save();
  circle(ctx, 475);
  ctx.clip();
  ctx.drawImage(disc, 25, 25, 950, 950);
  circle(ctx, 190);
  ctx.clip();
  ctx.drawImage(centre, 310, 310, 380, 380);
  circle(ctx, 13);
  ctx.fillStyle = "#161513";
  ctx.fill();
  ctx.strokeStyle = "#ddd8ce";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();
  ctx.translate(899, 65);
  ctx.rotate((armAngle(0.5) * Math.PI) / 180);
  ctx.shadowColor = "#000a";
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 6;
  ctx.drawImage(arm, -899, -65);
  return new Promise<Blob | null>((resolve) =>
    ctx.canvas.toBlob(resolve, "image/png"),
  );
}
