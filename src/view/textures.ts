import { CanvasTexture, SRGBColorSpace } from "three";

let glow: CanvasTexture | undefined;

/** Soft round light spot, shared by engines, torpedoes and explosions. */
export function glowTexture(): CanvasTexture {
  if (glow) return glow;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.14, "rgba(255,255,255,0.95)");
  g.addColorStop(0.3, "rgba(255,255,255,0.38)");
  g.addColorStop(0.6, "rgba(255,255,255,0.1)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  glow = new CanvasTexture(canvas);
  glow.colorSpace = SRGBColorSpace;
  return glow;
}
