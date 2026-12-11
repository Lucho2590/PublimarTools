'use client';

import React, { useEffect, useMemo } from "react";
import { useChristmas } from "./ChristmasContext";
import { ORNAMENTS } from "./tree/ornaments";

/**
 * Lluvia de cosas por toda la pantalla: regalos ("jojojo") o adornos del
 * arbolito (estrella del árbol).
 */

const GIFT_EMOJIS = ["🎁", "🎁", "🎁", "🎀", "🍬", "🧸", "🍭", "🔔", "⭐", "🍪"];
const HANGING = ORNAMENTS.filter((o) => o.zone === "tree");

export function ItemRain() {
  const { enabled, rain, rainEnded } = useChristmas();

  const drops = useMemo(() => {
    if (!rain) return [];
    const count = Math.round(Math.min(60, Math.max(28, window.innerWidth / 28)));
    return Array.from({ length: count }, (_, i) => ({
      left: Math.random() * 96,
      size: 26 + Math.random() * 22,
      duration: 2.4 + Math.random() * 2,
      delay: Math.random() * 2.2,
      spin: (Math.random() < 0.5 ? -1 : 1) * (120 + Math.random() * 360),
      sway: 10 + Math.random() * 30,
      emoji: GIFT_EMOJIS[i % GIFT_EMOJIS.length],
      ornament: HANGING[Math.floor(Math.random() * HANGING.length)],
    }));
  }, [rain]);

  useEffect(() => {
    if (!rain) return;
    const longest = Math.max(...drops.map((d) => d.delay + d.duration), 0);
    const id = window.setTimeout(rainEnded, longest * 1000 + 200);
    return () => window.clearTimeout(id);
  }, [rain, drops, rainEnded]);

  if (!rain || !enabled) return null;

  return (
    <div key={rain.id} aria-hidden className="pointer-events-none fixed inset-0 z-[70] overflow-hidden select-none">
      {drops.map((d, i) => (
        <span
          key={i}
          className="xmas-rain-fall absolute -top-16"
          style={
            {
              left: `${d.left}%`,
              animationDuration: `${d.duration}s`,
              animationDelay: `${d.delay}s`,
              "--spin": `${d.spin}deg`,
            } as React.CSSProperties
          }
        >
          <span
            className="xmas-flake-sway block"
            style={{ "--sway": `${d.sway}px`, animationDuration: "1.4s" } as React.CSSProperties}
          >
            {rain.kind === "gifts" ? (
              <span className="block leading-none drop-shadow-md" style={{ fontSize: d.size }}>
                {d.emoji}
              </span>
            ) : (
              <svg
                viewBox="-18 -18 36 36"
                className="block overflow-visible drop-shadow-md"
                style={{ width: d.size * 1.2, height: d.size * 1.2 }}
              >
                {d.ornament.render()}
              </svg>
            )}
          </span>
        </span>
      ))}
    </div>
  );
}
