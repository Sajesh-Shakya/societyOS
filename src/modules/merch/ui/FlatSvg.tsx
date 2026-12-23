import { CATALOGUE } from "../domain/catalogue";
import { FLAT_VIEW_LABEL, buildFlat, decorationRect, type FlatView } from "../domain/flats";
import type { PointerEvent } from "react";
import { clampOffset, panelColour, topAligned, type DesignConfig } from "../domain/schema";
import { FONT_STACK, type ArtworkSources, type DragTarget } from "./shared";

interface Props {
  config: DesignConfig;
  view: FlatView;
  artwork?: ArtworkSources;
  /** Tech pack mode: draw zone limits and mm call-outs. */
  annotate?: boolean;
  activeZone?: string | null;
  /** Studio only: lets the decoration in this zone be dragged. Leave unset in server-rendered views. */
  drag?: DragTarget | null;
  className?: string;
  title?: string;
}

/** Crisp vector flat sketch. Pure markup, so it renders on the server, in print and with WebGL unavailable. */
export function FlatSvg({ config, view, artwork = {}, annotate = false, activeZone = null, drag = null, className, title }: Props) {
  const style = CATALOGUE[config.styleId];
  const flat = buildFlat(style, config.variantId, view, config.layoutId);
  const pad = annotate ? 46 : 24;
  const b = flat.bounds;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`${b.x - pad} ${b.y - pad} ${b.w + pad * 2} ${b.h + pad * 2}`}
      className={className}
      role="img"
      aria-label={title ?? `${style.name} ${FLAT_VIEW_LABEL[view].toLowerCase()} flat sketch`}
      data-flat-view={view}
    >
      {flat.parts.map((part, i) =>
        part.role === "fill" ? (
          <path key={i} d={part.d} fill={panelColour(config, part.panel)} stroke="#0e1116" strokeWidth={2.2} strokeLinejoin="round" />
        ) : (
          <path key={i} d={part.d} fill="none" stroke={panelColour(config, part.panel)} strokeWidth={part.strokeWidth ?? 4} strokeLinecap="round" />
        ),
      )}
      {flat.zones.map((fz) => {
        const deco = config.decorations.find((d) => d.zoneId === fz.zone.id);
        const showZone = annotate || activeZone === fz.zone.id;
        const r = deco ? decorationRect(fz, deco) : null;
        const src = deco?.artworkId ? artwork[deco.artworkId] : undefined;
        const dragTo = drag && deco && drag.zone.id === fz.zone.id
          ? (e: PointerEvent<SVGRectElement>) => {
            const m = e.currentTarget.ownerSVGElement?.getScreenCTM();
            if (!m) return;
            const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
            const o = clampOffset(fz.zone, deco, pt.x - (fz.x + fz.w / 2), topAligned(fz.zone.id) ? pt.y - fz.y - deco.heightMm / 2 : pt.y - (fz.y + fz.h / 2));
            if (o.x !== deco.offsetXMm || o.y !== deco.offsetYMm) drag.onMove(o.x, o.y);
          }
          : undefined;
        return (
          <g key={fz.zone.id}>
            {showZone && <rect x={fz.x} y={fz.y} width={fz.w} height={fz.h} fill="none" stroke={deco ? "#d92d20" : "#69707d"} strokeWidth={1.5} strokeDasharray="6 5" />}
            {deco && r && deco.kind === "text" && deco.text && (
              <text
                x={r.x + r.w / 2}
                y={r.y + r.h / 2}
                textAnchor="middle"
                dominantBaseline="central"
                fill={deco.colour}
                fontFamily={FONT_STACK[deco.font]}
                fontWeight={deco.font === "script" ? 400 : 800}
                fontSize={Math.min(r.h * 0.82, (r.w / Math.max(1, deco.text.length)) * 1.55)}
                textLength={deco.text.length > 1 ? r.w * 0.96 : undefined}
                lengthAdjust="spacingAndGlyphs"
              >
                {deco.text}
              </text>
            )}
            {deco && r && deco.kind === "logo" && (src ? (
              <image href={src} x={r.x} y={r.y} width={r.w} height={r.h} preserveAspectRatio="xMidYMid meet" />
            ) : (
              <g>
                <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="#ffffff" fillOpacity={0.55} stroke="#0e1116" strokeWidth={1.5} />
                <text x={r.x + r.w / 2} y={r.y + r.h / 2} textAnchor="middle" dominantBaseline="central" fontSize={Math.min(22, r.h * 0.4)} fill="#0e1116" fontFamily="Arial, sans-serif">LOGO</text>
              </g>
            ))}
            {dragTo && (
              <rect x={fz.x} y={fz.y} width={fz.w} height={fz.h} fill="transparent" style={{ cursor: "move", touchAction: "none" }} data-testid="drag-zone"
                onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); dragTo(e); }}
                onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) dragTo(e); }} />
            )}
            {annotate && deco && r && (
              <text x={r.x + r.w / 2} y={r.y + r.h + 20} textAnchor="middle" fontSize={17} fontWeight={700} fill="#b42318" fontFamily="Arial, sans-serif">
                {deco.widthMm} x {deco.heightMm} mm
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
