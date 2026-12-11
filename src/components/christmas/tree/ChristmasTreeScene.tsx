'use client';

import React, { useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type { TPlacedOrnament } from "@/lib/christmasTree";
import { ChristmasSnow } from "../ChristmasDecorations";
import { IOrnamentDef, ORNAMENTS_BY_TYPE, TOrnamentZone } from "./ornaments";

/* Geometría de la escena (viewBox 400 × 480) --------------------------- */

const CX = 200;
// De abajo hacia arriba (se dibujan en este orden para que se superpongan bien).
const TIERS = [
  { apex: 160, base: 352, hw: 152 },
  { apex: 98, base: 268, hw: 120 },
  { apex: 40, base: 182, hw: 86 },
];
const FLOOR_TOP = 372;
const FLOOR_BOTTOM = 470;
/** Escala de los adornos dentro de la escena (el catálogo dibuja a ~26u). */
const SCALE = { tree: 1.25, floor: 1.35 } as const;

function tierPath({ apex, base, hw }: (typeof TIERS)[number]) {
  const n = 6;
  const step = (2 * hw) / n;
  const right = CX + hw;
  let d = `M${CX} ${apex} L${right} ${base}`;
  for (let i = 0; i < n; i++) {
    d += ` Q${right - step * (i + 0.5)} ${base + 12} ${right - step * (i + 1)} ${base}`;
  }
  return `${d} Z`;
}

function isOnTree(x: number, y: number) {
  if (Math.hypot(x - CX, y - TIERS[2].apex) < 18) return true; // la punta (estrella)
  return TIERS.some(({ apex, base, hw }) => {
    if (y < apex || y > base + 8) return false;
    const half = (hw * (Math.min(y, base) - apex)) / (base - apex);
    return Math.abs(x - CX) <= half + 2;
  });
}

function isOnFloor(x: number, y: number) {
  return y >= FLOOR_TOP && y <= FLOOR_BOTTOM && x >= 14 && x <= 386;
}

export function fitsZone(zone: TOrnamentZone, x: number, y: number) {
  return zone === "tree" ? isOnTree(x, y) : isOnFloor(x, y);
}

function seeded(n: number) {
  const x = Math.sin(n * 91.345 + 17.17) * 43758.5453;
  return x - Math.floor(x);
}

/* Escena -------------------------------------------------------------- */

interface Props {
  ornaments: TPlacedOrnament[];
  tool: IOrnamentDef | null;
  selectedId: string | null;
  poppedId: string | null;
  onPlace: (x: number, y: number) => void;
  onInvalid: (zone: TOrnamentZone) => void;
  onSelect: (id: string | null) => void;
  onRemove: (id: string) => void;
  /** Click en una estrella colgada (lluvia de adornos). */
  onStarClick?: () => void;
}

export function ChristmasTreeScene({
  ornaments,
  tool,
  selectedId,
  poppedId,
  onPlace,
  onInvalid,
  onSelect,
  onRemove,
  onStarClick,
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [ghost, setGhost] = useState<{ x: number; y: number } | null>(null);

  const stars = useMemo(
    () =>
      Array.from({ length: 34 }, (_, i) => ({
        x: seeded(i + 1) * 400,
        y: seeded(i + 51) * 330,
        r: 0.6 + seeded(i + 101) * 1.3,
        delay: seeded(i + 151) * 3,
      })),
    [],
  );

  // Lo del piso se ordena por altura: lo que está más adelante tapa a lo de atrás.
  const sorted = useMemo(() => {
    const onTree: TPlacedOrnament[] = [];
    const onFloor: TPlacedOrnament[] = [];
    for (const o of ornaments) {
      const def = ORNAMENTS_BY_TYPE[o.type];
      if (!def) continue;
      (def.zone === "floor" ? onFloor : onTree).push(o);
    }
    onFloor.sort((a, b) => a.y - b.y);
    return { onTree, onFloor };
  }, [ornaments]);

  const toSvgPoint = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return null;
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const p = pt.matrixTransform(ctm.inverse());
    return { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 };
  };

  const handleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!tool) {
      onSelect(null);
      return;
    }
    const p = toSvgPoint(e.clientX, e.clientY);
    if (!p) return;
    if (fitsZone(tool.zone, p.x, p.y)) onPlace(p.x, p.y);
    else onInvalid(tool.zone);
  };

  const handleMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!tool || e.pointerType !== "mouse") return;
    setGhost(toSvgPoint(e.clientX, e.clientY));
  };

  const renderOrnament = (o: TPlacedOrnament) => {
    const def = ORNAMENTS_BY_TYPE[o.type];
    if (!def) return null;
    const selected = o.id === selectedId;
    return (
      <g
        key={o.id}
        transform={`translate(${o.x} ${o.y})`}
        onClick={(e) => {
          if (tool) return; // con un adorno elegido, el click cuelga otro encima
          e.stopPropagation();
          if (def.type === "star" && !selected) onStarClick?.();
          onSelect(selected ? null : o.id);
        }}
        className={cn(!tool && "cursor-pointer")}
      >
        <title>{def.label}</title>
        <g transform={`rotate(${o.r}) scale(${SCALE[def.zone]})`}>
          <g className={cn(o.id === poppedId && "xmas-ornament-pop")}>{def.render()}</g>
        </g>
        {selected && (
          <>
            <circle r={def.zone === "floor" ? 28 : 19} fill="none" stroke="#fff" strokeWidth={1.5} strokeDasharray="3 3" />
            <g
              transform={`translate(${def.zone === "floor" ? 22 : 15} ${def.zone === "floor" ? -22 : -15})`}
              className="cursor-pointer"
              onClick={(e) => {
                e.stopPropagation();
                onRemove(o.id);
              }}
            >
              <circle r={7.5} fill="#fff" stroke="#dc2626" strokeWidth={1.5} />
              <path d="M-3 -3 L3 3 M3 -3 L-3 3" stroke="#dc2626" strokeWidth={1.8} strokeLinecap="round" />
            </g>
          </>
        )}
      </g>
    );
  };

  const ghostOk = !!(tool && ghost && fitsZone(tool.zone, ghost.x, ghost.y));

  return (
    <div className="relative overflow-hidden rounded-2xl shadow-lg ring-1 ring-black/5">
      <svg
        ref={svgRef}
        viewBox="0 0 400 480"
        className={cn("block h-auto w-full select-none touch-manipulation", tool && "cursor-crosshair")}
        onClick={handleClick}
        onPointerMove={handleMove}
        onPointerLeave={() => setGhost(null)}
      >
        <defs>
          <linearGradient id="xmas-tree-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0b1a3f" />
            <stop offset="65%" stopColor="#1e3a8a" />
            <stop offset="100%" stopColor="#3b5bab" />
          </linearGradient>
          <radialGradient id="xmas-tree-glow" cx="50%" cy="55%" r="50%">
            <stop offset="0%" stopColor="#fde68a" stopOpacity={0.35} />
            <stop offset="100%" stopColor="#fde68a" stopOpacity={0} />
          </radialGradient>
          <linearGradient id="xmas-tree-green" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#14532d" />
            <stop offset="55%" stopColor="#15803d" />
            <stop offset="100%" stopColor="#16a34a" />
          </linearGradient>
        </defs>

        {/* cielo */}
        <rect width={400} height={480} fill="url(#xmas-tree-sky)" />
        {stars.map((s, i) => (
          <circle
            key={i}
            cx={s.x}
            cy={s.y}
            r={s.r}
            fill="#fff"
            className="xmas-twinkle"
            style={{ animationDelay: `${s.delay}s` }}
          />
        ))}
        <circle cx={62} cy={62} r={24} fill="#fef9c3" opacity={0.12} />
        <circle cx={62} cy={62} r={16} fill="#fef9c3" />
        <circle cx={57} cy={58} r={3} fill="#fde68a" />
        <circle cx={67} cy={67} r={2.2} fill="#fde68a" />
        <ellipse cx={200} cy={250} rx={200} ry={190} fill="url(#xmas-tree-glow)" />

        {/* piso nevado */}
        <path d="M0 392 Q70 368 150 382 T300 378 T400 386 V480 H0 Z" fill="#e2e8f0" />
        <path d="M0 410 Q90 392 200 404 T400 400 V480 H0 Z" fill="#f8fafc" />

        {/* tronco */}
        <rect x={184} y={344} width={32} height={50} rx={3} fill="#78350f" />
        <rect x={184} y={344} width={11} height={50} fill="#451a03" opacity={0.35} />

        {/* árbol */}
        {TIERS.map((t, i) => (
          <path key={i} d={tierPath(t)} fill="url(#xmas-tree-green)" stroke="#14532d" strokeWidth={2} strokeLinejoin="round" />
        ))}

        {/* adornos */}
        {sorted.onTree.map(renderOrnament)}
        {sorted.onFloor.map(renderOrnament)}

        {/* vista previa del adorno elegido */}
        {tool && ghost && (
          <g
            transform={`translate(${ghost.x} ${ghost.y})`}
            opacity={ghostOk ? 0.6 : 0.2}
            pointerEvents="none"
          >
            <g transform={`scale(${SCALE[tool.zone]})`}>{tool.render()}</g>
          </g>
        )}
      </svg>
      <ChristmasSnow count={26} />
    </div>
  );
}
