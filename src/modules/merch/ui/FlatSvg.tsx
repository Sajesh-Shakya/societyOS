import { CATALOGUE } from "../domain/catalogue";
import { FLAT_VIEW_LABEL, buildFlat, decorationRect, type FlatView } from "../domain/flats";
import type { PointerEvent } from "react";
import { METHODS } from "../domain/decoration";
import { offsetForCentre, panelColour, type DesignConfig } from "../domain/schema";
import { FONTS } from "./fonts";
import { roamBox, type ArtworkSources, type DragTarget } from "./shared";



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
        const decos = config.decorations.filter((d) => d.zoneId === fz.zone.id);
        const showZone = annotate || activeZone === fz.zone.id;
        const held = drag && drag.zone.id === fz.zone.id ? decos.find((d) => d.id === drag.id) : undefined;
        const box = roamBox(fz.zone);
        const dragTo = drag && held
          ? (e: PointerEvent<SVGRectElement>) => {
            const m = e.currentTarget.ownerSVGElement?.getScreenCTM();
            if (!m) return;
            const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
            const o = offsetForCentre(fz.zone, held, pt.x - (fz.x + fz.w / 2), pt.y - fz.y);
            if (o.x !== held.offsetXMm || o.y !== held.offsetYMm) drag.onMove(o.x, o.y, held.id);
          }
          : undefined;
        return (
          <g key={fz.zone.id}>
            {showZone && <rect x={fz.x} y={fz.y} width={fz.w} height={fz.h} fill="none" stroke={decos.length ? "#d92d20" : "#69707d"} strokeWidth={1.5} strokeDasharray="6 5" />}
            {decos.map((deco) => {
              const r = decorationRect(fz, deco);
              const src = deco.artworkId ? artwork[deco.artworkId] : undefined;
              const stitched = !!METHODS[deco.method].stitched;
              return (
                <g key={deco.id}>
                  <g transform={deco.rotationDeg ? `rotate(${deco.rotationDeg} ${r.x + r.w / 2} ${r.y + r.h / 2})` : undefined}>
                    {deco.kind === "text" && deco.text && (
                      <text
                        x={r.x + r.w / 2}
                        y={r.y + r.h / 2}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill={deco.colour}
                        stroke={stitched ? deco.colour : undefined}
                        strokeWidth={stitched ? 1.2 : undefined}
                        strokeDasharray={stitched ? "2.2 1.4" : undefined}
                        fontFamily={FONTS[deco.font].family}
                        fontWeight={FONTS[deco.font].weight}
                        fontSize={Math.min(r.h * 0.82, (r.w / Math.max(1, deco.text.length)) * 1.55)}
                        textLength={deco.text.length > 1 ? r.w * 0.96 : undefined}
                        lengthAdjust="spacingAndGlyphs"
                      >
                        {deco.text}
                      </text>
                    )}
                    {deco.kind === "logo" && (src ? (
                      <image href={src} x={r.x} y={r.y} width={r.w} height={r.h} preserveAspectRatio="xMidYMid meet" />
                    ) : (
                      <g>
                        <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="#ffffff" fillOpacity={0.55} stroke="#0e1116" strokeWidth={1.5} />
                        <text x={r.x + r.w / 2} y={r.y + r.h / 2} textAnchor="middle" dominantBaseline="central" fontSize={Math.min(22, r.h * 0.4)} fill="#0e1116" fontFamily="Arial, sans-serif">LOGO</text>
                      </g>
                    ))}
                    {held?.id === deco.id && decos.length > 1 && <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="none" stroke="#0e1116" strokeWidth={1} strokeDasharray="3 3" />}
                  </g>
                  {annotate && (
                    <text x={r.x + r.w / 2} y={r.y + r.h + 20} textAnchor="middle" fontSize={17} fontWeight={700} fill="#b42318" fontFamily="Arial, sans-serif">
                      {deco.widthMm} x {deco.heightMm} mm
                    </text>
                  )}
                </g>
              );
            })}
            {dragTo && (
              <rect x={fz.x + box.x} y={fz.y + box.y} width={box.w} height={box.h} fill="transparent" style={{ cursor: "move", touchAction: "none" }} data-testid="drag-zone"
                onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); dragTo(e); }}
                onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) dragTo(e); }} />
            )}
          </g>
        );
      })}
    </svg>
  );
}
