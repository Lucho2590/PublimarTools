'use client';

import React, { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useChristmas } from "./ChristmasContext";

/*
 * Papá Noel en trineo (sacudir el mouse). El 5 y 6 de enero, en vez del
 * trineo pasan caminando los Reyes Magos por abajo de la pantalla.
 * La primera vez que alguien lo encuentra, del trineo cae un regalo que
 * aterriza en el sidebar y desbloquea "Decorá tu arbolito".
 */

function Reindeer({ x, lead }: { x: number; lead?: boolean }) {
  return (
    <g transform={`translate(${x} 0)`}>
      {/* patas traseras */}
      <g className="xmas-gallop" style={{ animationDelay: "-0.17s" }}>
        <path d="M-14 66 L-26 82 M-19 66 L-33 78" stroke="#78350f" strokeWidth={3.5} strokeLinecap="round" />
      </g>
      {/* cola */}
      <ellipse cx={-26} cy={57} rx={4.5} ry={3} fill="#fef3c7" />
      {/* cuerpo */}
      <ellipse cx={0} cy={61} rx={26} ry={11} fill="#92400e" />
      <ellipse cx={0} cy={66} rx={17} ry={4.5} fill="#d97706" opacity={0.45} />
      {/* patas delanteras */}
      <g className="xmas-gallop">
        <path d="M14 66 L25 83 M19 65 L32 79" stroke="#78350f" strokeWidth={3.5} strokeLinecap="round" />
      </g>
      {/* cuello */}
      <path d="M14 56 C20 48 24 42 28 36 L37 41 C33 48 29 56 24 64 Z" fill="#92400e" />
      {/* collar con cascabel */}
      <path d="M18 53 Q24 61 30 53" stroke="#dc2626" strokeWidth={3} fill="none" strokeLinecap="round" />
      <circle cx={24} cy={59} r={2.3} fill="#facc15" />
      {/* astas */}
      <path
        d="M31 31 L27 19 M27 19 L22 15 M27 19 L31 12 M36 30 L39 18 M39 18 L36 11 M39 18 L45 14"
        stroke="#a16207"
        strokeWidth={2}
        strokeLinecap="round"
        fill="none"
      />
      {/* oreja */}
      <ellipse cx={29} cy={33} rx={4.5} ry={2} fill="#78350f" transform="rotate(-30 29 33)" />
      {/* cabeza */}
      <ellipse cx={37} cy={37} rx={9} ry={6.5} fill="#92400e" transform="rotate(-15 37 37)" />
      <ellipse cx={45} cy={39} rx={5} ry={4} fill="#a16207" />
      <circle cx={35} cy={34.5} r={1.3} fill="#111827" />
      {/* nariz */}
      <circle
        cx={49}
        cy={38.5}
        r={lead ? 3 : 2.4}
        fill={lead ? "#ef4444" : "#1f2937"}
        className={lead ? "xmas-red-nose" : undefined}
      />
    </g>
  );
}

export function SantaSleighSvg({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 330 100" className={cn("overflow-visible", className)} aria-hidden>
      {/* riendas */}
      <path d="M118 50 Q160 72 202 55 M222 56 Q252 68 282 55" stroke="#78350f" strokeWidth={1.6} fill="none" />

      {/* bolsa de regalos */}
      <rect x={22} y={14} width={14} height={12} rx={1.5} fill="#16a34a" />
      <path d="M29 14 V26 M22 20 H36" stroke="#facc15" strokeWidth={2} />
      <rect x={30} y={18} width={11} height={10} rx={1.5} fill="#2563eb" />
      <path d="M35.5 18 V28" stroke="#f8fafc" strokeWidth={1.8} />
      <path d="M12 60 C6 42 14 27 30 25 C46 23 52 40 48 60 Z" fill="#7c2d12" />
      <path d="M20 28 Q30 33 42 27" stroke="#451a03" strokeWidth={2.5} fill="none" strokeLinecap="round" />

      {/* Papá Noel */}
      <g>
        <path d="M86 43 L97 25" stroke="#dc2626" strokeWidth={7} strokeLinecap="round" className="xmas-wave" />
        <circle cx={98} cy={22} r={4.2} fill="#f8fafc" className="xmas-wave" />
        <path d="M52 62 C50 44 58 34 70 34 C82 34 90 44 88 62 Z" fill="#dc2626" />
        <rect x={52} y={49} width={36} height={5} fill="#1f2937" />
        <rect x={67} y={48.5} width={6} height={6} fill="none" stroke="#facc15" strokeWidth={1.5} />
        <circle cx={70} cy={26} r={9} fill="#fcd9b6" />
        <path d="M61 26 C60 38 66 45 70 45 C74 45 80 38 79 26 C76 31 64 31 61 26 Z" fill="#f8fafc" />
        <path d="M65 31 Q70 29 75 31" stroke="#e2e8f0" strokeWidth={2} fill="none" strokeLinecap="round" />
        <circle cx={66.5} cy={23.5} r={1.1} fill="#1f2937" />
        <circle cx={73.5} cy={23.5} r={1.1} fill="#1f2937" />
        <circle cx={70} cy={27} r={1.8} fill="#f87171" />
        <path d="M60 21 C61 10 70 5 78 8 C85 10 89 15 91 22 C87 18 83 17 80 18 L80 21 Z" fill="#dc2626" />
        <rect x={59} y={17.5} width={23} height={5} rx={2.5} fill="#f8fafc" />
        <circle cx={91} cy={23} r={3.2} fill="#f8fafc" />
      </g>

      {/* trineo */}
      <path
        d="M6 56 L100 56 C108 56 112 52 116 46 C120 40 127 40 127 46 C127 52 121 54 119 60 C115 74 105 82 91 82 L24 82 C13 82 6 74 6 64 Z"
        fill="#b91c1c"
      />
      <path d="M6 59.5 H104" stroke="#facc15" strokeWidth={2} />
      <path d="M56 70 c0 -6 10 -6 10 0 c0 4 -6 4 -6 1" stroke="#facc15" strokeWidth={1.6} fill="none" strokeLinecap="round" />
      <path d="M2 95 L108 95 C120 95 128 89 128 81" stroke="#facc15" strokeWidth={3.5} fill="none" strokeLinecap="round" />
      <path d="M30 82 V95 M88 82 V95" stroke="#facc15" strokeWidth={3} />

      {/* renos */}
      <Reindeer x={192} />
      <Reindeer x={276} lead />
    </svg>
  );
}


function CamelKing({
  x,
  robe,
  skin,
  beard,
  blanket,
  delay,
}: {
  x: number;
  robe: string;
  skin: string;
  beard: string;
  blanket: string;
  delay: number;
}) {
  return (
    <g transform={`translate(${x} 0)`}>
      {/* patas de atrás */}
      <g className="xmas-walk" style={{ animationDelay: `${delay - 0.3}s` }}>
        <path d="M24 74 L20 112 M34 74 L36 112" stroke="#a16207" strokeWidth={4} strokeLinecap="round" />
      </g>
      <path d="M13 62 q-7 6 -4 15" stroke="#a16207" strokeWidth={2.2} fill="none" strokeLinecap="round" />
      {/* cuerpo con joroba */}
      <path
        d="M14 66 C12 52 22 46 30 46 C34 30 52 30 56 46 C64 46 80 48 84 60 C86 70 80 78 70 78 L24 78 C16 78 14 72 14 66 Z"
        fill="#d4a373"
      />
      <path d="M28 52 L62 52 L64 70 L26 70 Z" fill={blanket} />
      <path d="M26 70 H64" stroke="#facc15" strokeWidth={3} strokeDasharray="2 2" />
      {/* patas de adelante */}
      <g className="xmas-walk" style={{ animationDelay: `${delay}s` }}>
        <path d="M70 74 L74 112 M80 72 L80 112" stroke="#a16207" strokeWidth={4} strokeLinecap="round" />
      </g>
      {/* cuello y cabeza */}
      <path d="M78 60 C86 52 88 42 92 30" stroke="#d4a373" strokeWidth={10} fill="none" strokeLinecap="round" />
      <ellipse cx={98} cy={28} rx={10} ry={6.5} fill="#d4a373" />
      <ellipse cx={106} cy={31} rx={4} ry={3.5} fill="#c8955f" />
      <ellipse cx={90} cy={22} rx={3.2} ry={1.6} fill="#b07d4f" transform="rotate(-25 90 22)" />
      <circle cx={97} cy={25} r={1.3} fill="#1f2937" />
      <path d="M91 32 L105 34" stroke="#dc2626" strokeWidth={1.6} />
      {/* rey */}
      <path d="M33 50 C33 30 39 22 46 22 C53 22 59 30 59 50 Z" fill={robe} />
      <path d="M33 49 H59" stroke="#facc15" strokeWidth={2} />
      <path d="M50 33 L57 36" stroke={robe} strokeWidth={4.5} strokeLinecap="round" />
      <rect x={55} y={31} width={9} height={8} rx={1} fill="#facc15" stroke="#a16207" strokeWidth={0.8} />
      <circle cx={46} cy={16} r={7} fill={skin} />
      <path d="M40 17 C40 25 44 28 46 28 C48 28 52 25 52 17 C50 20 42 20 40 17 Z" fill={beard} />
      <circle cx={44} cy={14} r={0.9} fill="#1f2937" />
      <circle cx={48.5} cy={14} r={0.9} fill="#1f2937" />
      <polygon points="39,10 40.5,2 44,7 46,0 48,7 51.5,2 53,10" fill="#facc15" stroke="#ca8a04" strokeWidth={0.6} />
      <circle cx={46} cy={7} r={1.1} fill="#dc2626" />
    </g>
  );
}

export function ReyesCaravanSvg({ className }: { className?: string }) {
  const r = 9;
  const pts = Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * 0.45;
    return `${(420 + Math.cos(a) * rr).toFixed(1)},${(12 + Math.sin(a) * rr).toFixed(1)}`;
  }).join(" ");
  return (
    <svg viewBox="0 0 435 115" className={cn("overflow-visible", className)} aria-hidden>
      <CamelKing x={0} robe="#1d4ed8" skin="#8d5524" beard="#111827" blanket="#0f766e" delay={-0.2} />
      <CamelKing x={140} robe="#15803d" skin="#e0ac69" beard="#78350f" blanket="#9a3412" delay={-0.45} />
      <CamelKing x={280} robe="#7e22ce" skin="#f1c27d" beard="#f8fafc" blanket="#b91c1c" delay={0} />
      {/* estrella de Belén que los guía */}
      <polygon points={pts} fill="#fde047" stroke="#ca8a04" strokeWidth={0.8} className="xmas-star-glow" />
    </svg>
  );
}

const SPARKLE_COLORS = ["#f59e0b", "#facc15", "#fbbf24", "#ef4444", "#0ea5e9", "#22c55e"];

type TPlan = { id: number; ltr: boolean; duration: number; reyes: boolean; dropGift: boolean };

/** Regalo que cae del trineo y aterriza en el sidebar (o en la esquina). */
function dropGift(from: { x: number; y: number }, onLanded: () => void) {
  const target = document.querySelector<HTMLElement>("[data-xmas-gift-target]");
  const rect = target?.getBoundingClientRect();
  const visible = rect && rect.width > 0 && rect.right > 0 && rect.top < window.innerHeight;
  const to = visible
    ? { x: rect!.left + Math.min(rect!.width, 220) / 2, y: rect!.top + rect!.height / 2 }
    : { x: 56, y: window.innerHeight - 64 };
  const ctrl = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - 140 };

  const el = document.createElement("span");
  el.textContent = "🎁";
  el.setAttribute("aria-hidden", "true");
  el.style.cssText =
    "position:fixed;left:0;top:0;z-index:72;font-size:36px;line-height:1;pointer-events:none;" +
    "filter:drop-shadow(0 4px 6px rgba(15,23,42,.35));";
  document.body.appendChild(el);

  const steps = 24;
  const frames = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const x = (1 - t) ** 2 * from.x + 2 * (1 - t) * t * ctrl.x + t ** 2 * to.x;
    const y = (1 - t) ** 2 * from.y + 2 * (1 - t) * t * ctrl.y + t ** 2 * to.y;
    return {
      transform: `translate(${x - 18}px, ${y - 18}px) rotate(${t * 540}deg) scale(${1 - t * 0.35})`,
    };
  });
  const anim = el.animate(frames, { duration: 1500, easing: "ease-in" });
  anim.onfinish = () => {
    // Pequeña explosión de brillitos donde aterrizó.
    for (let i = 0; i < 14; i++) {
      const s = document.createElement("span");
      s.className = "xmas-sparkle";
      s.textContent = "✦";
      s.style.position = "fixed";
      s.style.zIndex = "72";
      s.style.left = `${to.x + Math.cos(i) * 26}px`;
      s.style.top = `${to.y + Math.sin(i) * 18}px`;
      s.style.color = SPARKLE_COLORS[i % SPARKLE_COLORS.length];
      s.style.fontSize = "16px";
      s.addEventListener("animationend", () => s.remove());
      document.body.appendChild(s);
    }
    el.remove();
    onLanded();
  };
}

export function SantaSleighFlight() {
  const { enabled, holiday, santaFlight, santaLanded, unlockTree } = useChristmas();
  const layerRef = useRef<HTMLDivElement>(null);
  const sleighRef = useRef<HTMLDivElement>(null);
  const [plan, setPlan] = useState<TPlan | null>(null);
  const landedRef = useRef(santaLanded);
  landedRef.current = santaLanded;
  const unlockRef = useRef(unlockTree);
  unlockRef.current = unlockTree;

  useEffect(() => {
    if (!santaFlight) return;
    const w = window.innerWidth;
    const reyes = holiday === "reyes";
    setPlan({
      id: santaFlight.id,
      ltr: Math.random() < 0.5,
      duration: reyes
        ? Math.min(14000, Math.max(9000, w * 9))
        : Math.min(8000, Math.max(4500, w * 4.2)),
      reyes,
      dropGift: santaFlight.dropGift,
    });
    // Solo cuando arranca un vuelo nuevo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [santaFlight?.id]);

  useEffect(() => {
    if (!plan || !enabled) return;
    const layer = layerRef.current;
    const sleigh = sleighRef.current;
    if (!layer || !sleigh) return;

    const W = window.innerWidth;
    const H = window.innerHeight;
    const sw = sleigh.offsetWidth;
    const sh = sleigh.offsetHeight;
    const { ltr, duration, reyes } = plan;

    let pos: (t: number) => { x: number; y: number };
    if (reyes) {
      // Caminando por abajo, con el bamboleo del camello.
      const ground = H - sh - 4;
      pos = (t) => ({
        x: ltr ? -sw + t * (W + sw) : W - t * (W + sw),
        y: ground - Math.abs(Math.sin(t * Math.PI * 14)) * 4,
      });
    } else {
      const baseY = H * (0.12 + Math.random() * 0.33);
      const wobble = H * (0.02 + Math.random() * 0.02);
      // Arco hacia arriba o hacia abajo, sin que se salga de la pantalla.
      const arcMag = H * (0.08 + Math.random() * 0.12);
      const arc =
        Math.random() < 0.5
          ? Math.min(arcMag, H - sh - baseY - wobble - 10)
          : -Math.max(0, Math.min(arcMag, baseY - wobble - H * 0.04));
      pos = (t) => ({
        x: ltr ? -sw + t * (W + sw) : W - t * (W + sw),
        y: baseY + Math.sin(t * Math.PI * 3) * wobble + Math.sin(t * Math.PI) * arc,
      });
    }

    let raf = 0;
    let lastSpark = 0;
    let done = false;
    let start = -1;
    let giftDropped = !plan.dropGift;

    const spark = (x: number, y: number) => {
      const el = document.createElement("span");
      el.className = "xmas-sparkle";
      el.textContent = Math.random() < 0.5 ? "✦" : "•";
      el.style.left = `${x + (Math.random() - 0.5) * 14}px`;
      el.style.top = `${y + (Math.random() - 0.5) * 14}px`;
      el.style.color = SPARKLE_COLORS[Math.floor(Math.random() * SPARKLE_COLORS.length)];
      el.style.fontSize = `${10 + Math.random() * 12}px`;
      el.addEventListener("animationend", () => el.remove());
      layer.appendChild(el);
    };

    const finish = () => {
      done = true;
      setPlan(null);
      landedRef.current();
    };

    const tick = (now: number) => {
      if (start < 0) start = now;
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      const p = pos(t);
      let angle = 0;
      if (!reyes) {
        const ahead = pos(Math.min(1, t + 0.01));
        const dx = ahead.x - p.x || (ltr ? 1 : -1);
        angle = (Math.atan2(ahead.y - p.y, Math.abs(dx)) * 180) / Math.PI;
        angle = Math.max(-14, Math.min(14, angle)) * (ltr ? 1 : -1);
      }
      sleigh.style.transform = `translate(${p.x}px, ${p.y}px) rotate(${angle}deg)`;

      if (now - lastSpark > (reyes ? 70 : 35)) {
        lastSpark = now;
        if (reyes) {
          // Brillitos que caen de la estrella (va adelante, arriba).
          spark(ltr ? p.x + sw * 0.97 : p.x + sw * 0.03, p.y + sh * 0.12);
        } else {
          // Estela detrás del trineo.
          spark(ltr ? p.x + sw * 0.04 : p.x + sw * 0.96, p.y + sh * 0.85);
        }
      }

      // Primera vez: suelta el regalo cuando el trineo ya está bien adentro.
      if (!giftDropped && t > 0.35) {
        giftDropped = true;
        const santaX = ltr ? p.x + sw * 0.2 : p.x + sw * 0.8;
        dropGift({ x: santaX, y: p.y + sh * 0.5 }, () => unlockRef.current());
      }

      if (t < 1) raf = requestAnimationFrame(tick);
      else finish();
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      if (!done) finish();
    };
  }, [plan, enabled]);

  if (!plan || !enabled) return null;

  return (
    <div ref={layerRef} aria-hidden className="pointer-events-none fixed inset-0 z-[71] overflow-hidden select-none">
      <div
        ref={sleighRef}
        className={cn(
          "absolute left-0 top-0 will-change-transform",
          plan.reyes ? "w-[300px] sm:w-[440px]" : "w-[220px] sm:w-[320px]",
        )}
        style={{ transform: "translate(-9999px, 0)" }}
      >
        {plan.reyes ? (
          <ReyesCaravanSvg
            className={cn("w-full drop-shadow-[0_4px_8px_rgba(15,23,42,0.3)]", !plan.ltr && "-scale-x-100")}
          />
        ) : (
          <SantaSleighSvg
            className={cn("w-full drop-shadow-[0_4px_10px_rgba(15,23,42,0.35)]", !plan.ltr && "-scale-x-100")}
          />
        )}
        <span
          className="xmas-hoho absolute -top-8 whitespace-nowrap rounded-full bg-white px-3 py-1 text-sm font-bold text-red-600 shadow-lg ring-1 ring-red-100"
          style={{
            [plan.ltr ? "left" : "right"]: plan.reyes ? "40%" : "14%",
            animationDuration: `${plan.duration}ms`,
          }}
        >
          {plan.reyes ? "¡Felices Reyes! 👑" : "¡Jo, jo, jo! 🎅"}
        </span>
      </div>
    </div>
  );
}
