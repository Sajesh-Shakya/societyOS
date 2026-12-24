import * as THREE from "three";
import { METHODS } from "../domain/decoration";
import type { Decoration } from "../domain/schema";
import { FONTS } from "./fonts";

/** Decoded artwork by source, so a texture rebuilt for the same logo draws at once instead of flashing empty. */
const images = new Map<string, HTMLImageElement>();
function artworkImage(src: string): HTMLImageElement {
  let img = images.get(src);
  if (!img) {
    img = new Image();
    img.src = src;
    images.set(src, img);
    if (images.size > 24) images.delete(images.keys().next().value!);
  }
  return img;
}

export const STITCHED = new Set(Object.values(METHODS).filter((m) => m.stitched).map((m) => m.id));

/** Side of the square that holds the artwork at any rotation, mm. Projected decals and rotated prints are this size. */
export function decorationExtentMm(d: Pick<Decoration, "widthMm" | "heightMm" | "rotationDeg">, stretch = 1): number {
  return d.rotationDeg ? Math.ceil(Math.hypot(d.widthMm, d.heightMm) * Math.max(stretch, 1 / stretch)) : Math.max(d.widthMm, d.heightMm);
}

/** What changes a decoration's pixels. Moving it does not, so a texture memoised on this survives a drag. */
export function decorationTextureKey(d: Decoration): string {
  return [d.kind, d.text, d.font, d.colour, d.widthMm, d.heightMm, d.rotationDeg, STITCHED.has(d.method)].join("|");
}

/** Shades the painted artwork with fine slanted thread rows, so embroidery reads as stitched rather than printed. */
function stitch(ctx: CanvasRenderingContext2D, size: number, pxPerMm: number) {
  const row = Math.max(2, Math.round(0.45 * pxPerMm));
  ctx.save();
  ctx.globalCompositeOperation = "source-atop";
  ctx.translate(size / 2, size / 2);
  ctx.rotate(-Math.PI / 5);
  for (let y = -size, i = 0; y < size; y += row, i++) {
    ctx.fillStyle = i % 2 ? "rgba(0,0,0,0.26)" : "rgba(255,255,255,0.2)";
    ctx.fillRect(-size, y, size * 2, row);
  }
  ctx.restore();
}

/**
 * Draws a logo or text onto a transparent canvas texture. With `square` the canvas is 1024 x 1024, spans
 * `decorationExtentMm` and holds the artwork already rotated (used by projected decals and rotated prints);
 * otherwise the canvas matches the artwork's aspect and is unrotated. `stretch` is how much wider than tall the
 * surface draws a square of this texture; the rotation is pre-skewed by it so the artwork turns without shearing.
 */
export function decorationTexture(d: Decoration, src: string | undefined, onReady: () => void, square = false, stretch = 1): THREE.CanvasTexture {
  const aspect = d.heightMm / d.widthMm;
  const cw = square ? 1024 : 512;
  const ch = square ? 1024 : Math.max(64, Math.round(cw * aspect));
  const pxPerMm = square ? cw / decorationExtentMm(d, stretch) : cw / d.widthMm;
  const w = square ? Math.round(d.widthMm * pxPerMm) : cw;
  const h = square ? Math.round(d.heightMm * pxPerMm) : ch;
  const x0 = (cw - w) / 2, y0 = (ch - h) / 2;
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d")!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = square ? 16 : 4;
  if (square && d.rotationDeg) {
    ctx.translate(cw / 2, ch / 2);
    ctx.scale(1 / stretch, 1);
    ctx.rotate((d.rotationDeg * Math.PI) / 180);
    ctx.scale(stretch, 1);
    ctx.translate(-cw / 2, -ch / 2);
  }
  const finish = () => {
    if (!STITCHED.has(d.method)) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    stitch(ctx, Math.max(cw, ch), pxPerMm);
  };
  if (d.kind === "text" && d.text) {
    const text = d.text, face = FONTS[d.font];
    const font = (size: number) => `${face.weight} ${size}px ${face.family}`;
    const draw = () => {
      ctx.save();
      ctx.clearRect(-cw, -ch, cw * 3, ch * 3);
      let size = h * 0.8;
      ctx.font = font(size);
      const measured = ctx.measureText(text).width;
      if (measured > w * 0.94) size *= (w * 0.94) / measured;
      ctx.font = font(size);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = d.colour;
      ctx.fillText(text, cw / 2, ch / 2);
      ctx.restore();
      ctx.save();
      finish();
      ctx.restore();
      tex.needsUpdate = true;
    };
    draw();
    // Web fonts load on first use; repaint once this one has arrived.
    // Only the web font itself is awaited: its metric-matched fallback face is a local font that may not exist.
    const web = `${face.weight} 32px ${face.family.split(",")[0]}`;
    const repaint = () => { draw(); onReady(); };
    if (!document.fonts.check(web, text)) void document.fonts.load(web, text).then(repaint, repaint);
  } else if (src) {
    const img = artworkImage(src);
    const draw = () => {
      if (!img.width || !img.height) return;
      const s = Math.min(w / img.width, h / img.height);
      ctx.drawImage(img, (cw - img.width * s) / 2, (ch - img.height * s) / 2, img.width * s, img.height * s);
      finish();
      tex.needsUpdate = true;
    };
    if (img.complete) draw();
    else img.addEventListener("load", () => { draw(); onReady(); }, { once: true });
  } else {
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = square ? 10 : 6;
    ctx.setLineDash([18, 12]);
    ctx.strokeRect(x0 + 6, y0 + 6, w - 12, h - 12);
  }
  return tex;
}
