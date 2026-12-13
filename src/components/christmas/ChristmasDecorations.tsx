'use client';

import React, { useMemo } from "react";
import { Snowflake } from "lucide-react";
import { cn } from "@/lib/utils";
import { useChristmas } from "./ChristmasContext";

/* ------------------------------------------------------------------ */
/* Guirnalda de lucecitas: cuelga del borde inferior del header.       */
/* ------------------------------------------------------------------ */

const SWAG_WIDTH = 56; // px entre lucecita y lucecita
const SWAG_COUNT = 60; // alcanza para pantallas de ~3300px; lo que sobra se recorta
const BULB_COLORS = ["#ef4444", "#facc15", "#22c55e", "#38bdf8"];

export function ChristmasGarland({ className }: { className?: string }) {
  const { enabled } = useChristmas();
  if (!enabled) return null;

  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-x-0 top-full h-[26px] overflow-hidden flex select-none",
        className,
      )}
    >
      {Array.from({ length: SWAG_COUNT }, (_, i) => {
        const color = BULB_COLORS[i % BULB_COLORS.length];
        return (
          <svg
            key={i}
            width={SWAG_WIDTH}
            height={26}
            viewBox={`0 0 ${SWAG_WIDTH} 26`}
            className="shrink-0 overflow-visible"
          >
            {/* cable */}
            <path
              d={`M0 0.5 Q${SWAG_WIDTH / 2} 19 ${SWAG_WIDTH} 0.5`}
              fill="none"
              stroke="#1f4d33"
              strokeWidth={1.4}
            />
            {/* hojita cada tanto */}
            {i % 3 === 1 && (
              <g transform={`translate(${SWAG_WIDTH - 8} 3) rotate(-25)`}>
                <ellipse cx={0} cy={0} rx={4} ry={1.8} fill="#15803d" />
                <circle cx={4} cy={1.5} r={1.3} fill="#dc2626" />
              </g>
            )}
            {/* portalámparas */}
            <rect x={SWAG_WIDTH / 2 - 2.5} y={8.5} width={5} height={4} rx={1} fill="#4b5563" />
            {/* lucecita */}
            <ellipse
              cx={SWAG_WIDTH / 2}
              cy={17.5}
              rx={3.8}
              ry={5.4}
              fill={color}
              className="xmas-bulb"
              style={
                {
                  "--bulb-color": color,
                  animationDelay: `${(i % 7) * 0.35}s`,
                } as React.CSSProperties
              }
            />
            {/* brillito */}
            <ellipse cx={SWAG_WIDTH / 2 - 1.3} cy={15.5} rx={1} ry={1.8} fill="white" opacity={0.55} />
          </svg>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Nieve suave (pensada para el sidebar azul oscuro).                  */
/* ------------------------------------------------------------------ */

// Pseudo-random determinístico: los copos quedan igual entre renders.
function seeded(n: number) {
  const x = Math.sin(n * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

export function ChristmasSnow({ count = 22 }: { count?: number }) {
  const { enabled } = useChristmas();

  const flakes = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        left: seeded(i + 1) * 100,
        size: 2 + seeded(i + 11) * 3.5,
        duration: 11 + seeded(i + 21) * 12,
        delay: -seeded(i + 31) * 22, // negativo: arrancan ya repartidos
        sway: 8 + seeded(i + 41) * 14,
        opacity: 0.35 + seeded(i + 51) * 0.45,
        star: i % 6 === 0,
      })),
    [count],
  );

  if (!enabled) return null;

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden select-none">
      {flakes.map((f, i) => (
        <span
          key={i}
          className="xmas-flake-fall absolute -top-4"
          style={{
            left: `${f.left}%`,
            animationDuration: `${f.duration}s`,
            animationDelay: `${f.delay}s`,
          }}
        >
          <span
            className="xmas-flake-sway block"
            style={
              {
                "--sway": `${f.sway}px`,
                animationDuration: `${3 + (i % 4)}s`,
                opacity: f.opacity,
              } as React.CSSProperties
            }
          >
            {f.star ? (
              <Snowflake className="text-white" style={{ width: f.size * 2.6, height: f.size * 2.6 }} strokeWidth={1.5} />
            ) : (
              <span
                className="block rounded-full bg-white"
                style={{ width: f.size, height: f.size }}
              />
            )}
          </span>
        </span>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Gorrito de Papá Noel para el logo.                                  */
/* ------------------------------------------------------------------ */

export function SantaHat({ className }: { className?: string }) {
  const { enabled } = useChristmas();
  if (!enabled) return null;

  return (
    <svg
      aria-hidden
      viewBox="0 0 40 32"
      className={cn("pointer-events-none absolute drop-shadow-sm", className)}
    >
      {/* gorro */}
      <path d="M5 24 C7 12 15 4 26 5 C31 5.5 35 9 36 15 C33 11 29 10 27 12 C30 16 32 20 33 24 Z" fill="#dc2626" />
      <path d="M26 5 C31 5.5 35 9 36 15 C33 11 29 10 27 12 Z" fill="#b91c1c" />
      {/* pompón */}
      <circle cx={36} cy={16.5} r={3.6} fill="#f8fafc" />
      {/* ribete */}
      <rect x={2} y={22} width={33} height={7.5} rx={3.75} fill="#f8fafc" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Saludo + botón para apagar/prender (solo en temporada).             */
/* ------------------------------------------------------------------ */

const GREETINGS = {
  navidad: { emoji: "🎄", text: "¡Felices fiestas!", title: "Psst… dicen que Papá Noel anda dando vueltas por acá 👀" },
  anionuevo: { emoji: "🥂", text: "¡Feliz año nuevo!", title: "Tocá para más fuegos artificiales 🎆" },
  reyes: { emoji: "👑", text: "¡Felices Reyes!", title: "Los Reyes andan cerca… sacudí el mouse 🐪" },
} as const;

export function ChristmasGreeting({ className }: { className?: string }) {
  const { enabled, holiday, launchFireworks } = useChristmas();
  if (!enabled) return null;
  const g = GREETINGS[holiday];
  const clickable = holiday === "anionuevo";
  return (
    <span
      title={g.title}
      onClick={clickable ? launchFireworks : undefined}
      className={cn(
        "inline-flex select-none items-center gap-1.5 whitespace-nowrap text-sm font-medium text-red-700",
        clickable && "cursor-pointer hover:text-red-600",
        className,
      )}
    >
      <span aria-hidden>{g.emoji}</span>
      {g.text}
    </span>
  );
}

export function ChristmasToggle({ className }: { className?: string }) {
  const { inSeason, enabled, toggle } = useChristmas();
  if (!inSeason) return null;

  const label = enabled ? "Apagar decoración navideña" : "Prender decoración navideña";
  return (
    <button
      type="button"
      onClick={toggle}
      title={label}
      aria-label={label}
      aria-pressed={enabled}
      className={cn(
        "p-1.5 rounded-lg transition-colors",
        enabled
          ? "text-sky-500 hover:bg-sky-50 hover:text-sky-600"
          : "text-gray-300 hover:bg-gray-100 hover:text-gray-500",
        className,
      )}
    >
      <Snowflake className="h-4 w-4" />
    </button>
  );
}
