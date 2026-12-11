'use client';

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Snowflake } from "lucide-react";
import { cn } from "@/lib/utils";
import { useChristmas } from "./ChristmasContext";
import { SantaSleighFlight } from "./SantaFlight";
import { ItemRain } from "./ItemRain";
import { Fireworks } from "./Fireworks";
import { PeekingReindeer } from "./PeekingReindeer";

/*
 * Capas de los easter eggs navideños (solo con la decoración prendida).
 * La lógica de cuándo se disparan vive en ChristmasContext.
 */

export function ChristmasEasterEggsLayer() {
  return (
    <>
      <ChristmasBlizzard />
      <ItemRain />
      <Fireworks />
      <SantaSleighFlight />
      <PeekingReindeer />
    </>
  );
}

function seeded(n: number) {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/* ------------------------------------------------------------------ */
/* Logo clickeable                                                     */
/* ------------------------------------------------------------------ */

export function ChristmasLogoEasterEgg({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const { enabled, registerLogoClick } = useChristmas();
  const ref = useRef<HTMLDivElement>(null);

  const onClick = () => {
    if (!enabled) return;
    registerLogoClick();
    // Reinicia la animación de "rebote" en cada click.
    const el = ref.current;
    if (el) {
      el.classList.remove("xmas-logo-pop");
      void el.offsetWidth;
      el.classList.add("xmas-logo-pop");
    }
  };

  return (
    <div ref={ref} onClick={onClick} className={cn(enabled && "select-none", className)}>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Nevada fuerte                                                       */
/* ------------------------------------------------------------------ */

const FADE_OUT_MS = 2500;

export function ChristmasBlizzard() {
  const { enabled, blizzardUntil } = useChristmas();
  const active = enabled && blizzardUntil > 0;
  const [mounted, setMounted] = useState(false);
  const [grown, setGrown] = useState(false);

  useEffect(() => {
    if (active) {
      setMounted(true);
      // Doble rAF: que el montículo arranque en 0 y crezca con transición.
      let r2 = 0;
      const r1 = requestAnimationFrame(() => {
        r2 = requestAnimationFrame(() => setGrown(true));
      });
      return () => {
        cancelAnimationFrame(r1);
        cancelAnimationFrame(r2);
      };
    }
    setGrown(false);
    const id = window.setTimeout(() => setMounted(false), FADE_OUT_MS);
    return () => window.clearTimeout(id);
  }, [active]);

  const flakes = useMemo(() => {
    if (!mounted) return [];
    const count = Math.round(Math.min(170, Math.max(70, window.innerWidth / 9)));
    return Array.from({ length: count }, (_, i) => ({
      left: seeded(i + 1) * 100,
      size: 3 + seeded(i + 101) * 6,
      duration: 3.5 + seeded(i + 201) * 4.5,
      delay: seeded(i + 301) * 3.5,
      sway: 15 + seeded(i + 401) * 35,
      opacity: 0.6 + seeded(i + 501) * 0.4,
      star: i % 5 === 0,
    }));
  }, [mounted]);

  if (!mounted) return null;

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-[70] overflow-hidden select-none transition-opacity"
      style={{ opacity: active ? 1 : 0, transitionDuration: `${FADE_OUT_MS}ms` }}
    >
      {flakes.map((f, i) => (
        <span
          key={i}
          className="xmas-flake-fall absolute -top-8"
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
                animationDuration: `${1.6 + (i % 5) * 0.4}s`,
                opacity: f.opacity,
              } as React.CSSProperties
            }
          >
            {f.star ? (
              <Snowflake
                className="xmas-blizzard-flake text-white"
                style={{ width: f.size * 3, height: f.size * 3 }}
                strokeWidth={2}
              />
            ) : (
              <span
                className="xmas-blizzard-flake block rounded-full bg-white"
                style={{ width: f.size, height: f.size }}
              />
            )}
          </span>
        </span>
      ))}

      {/* La nieve se va juntando abajo */}
      <div
        className="absolute inset-x-0 bottom-0"
        style={{
          height: grown ? 70 : 0,
          transition: grown ? "height 9s ease-out" : `height ${FADE_OUT_MS}ms ease-in`,
        }}
      >
        <svg
          viewBox="0 0 100 20"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full drop-shadow-[0_-2px_4px_rgba(30,64,175,0.25)]"
        >
          <path
            d="M0 8 Q4 2 9 6 T18 5 T27 7 T36 4 T45 6 T54 3 T63 6 T72 4 T81 7 T90 4 T100 6 V20 H0 Z"
            fill="#ffffff"
          />
          <path
            d="M0 11 Q6 7 12 10 T24 9 T36 11 T48 8 T60 10 T72 9 T84 11 T100 9 V20 H0 Z"
            fill="#e0f2fe"
            opacity={0.7}
          />
        </svg>
      </div>
    </div>
  );
}
