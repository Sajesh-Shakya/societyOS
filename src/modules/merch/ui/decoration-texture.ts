import * as THREE from "three";
import type { Decoration } from "../domain/schema";
import { FONT_STACK } from "./shared";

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

/**
 * Draws a logo or text onto a transparent canvas texture. With `square` the canvas is 1024 x 1024 and the
 * artwork is letterboxed inside it (used by projected decals); otherwise the canvas matches the artwork's aspect.
 */
export function decorationTexture(d: Decoration, src: string | undefined, onReady: () => void, square = false): THREE.CanvasTexture {
  const aspect = d.heightMm / d.widthMm;
  const cw = square ? 1024 : 512;
  const ch = square ? 1024 : Math.max(64, Math.round(cw * aspect));
  const w = square ? Math.round(cw * Math.min(1, 1 / aspect)) : cw;
  const h = square ? Math.round(ch * Math.min(1, aspect)) : ch;
  const x0 = (cw - w) / 2, y0 = (ch - h) / 2;
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d")!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = square ? 16 : 4;
  if (d.kind === "text" && d.text) {
    let size = h * 0.8;
    const font = () => `${d.font === "script" ? 400 : 800} ${size}px ${FONT_STACK[d.font]}`;
    ctx.font = font();
    const measured = ctx.measureText(d.text).width;
    if (measured > w * 0.94) size *= (w * 0.94) / measured;
    ctx.font = font();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = d.colour;
    ctx.fillText(d.text, cw / 2, ch / 2);
  } else if (src) {
    const img = artworkImage(src);
    const draw = () => {
      if (!img.width || !img.height) return;
      const s = Math.min(w / img.width, h / img.height);
      ctx.drawImage(img, (cw - img.width * s) / 2, (ch - img.height * s) / 2, img.width * s, img.height * s);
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
