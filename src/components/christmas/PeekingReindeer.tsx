'use client';

import React, { useEffect, useRef, useState } from "react";
import { useChristmas } from "./ChristmasContext";

/**
 * Reno que cada tanto se asoma desde el borde de abajo de la pantalla.
 * Si lo clickeás antes de que se esconda, cuenta como "atrapado".
 * Con `?xmas=reno` aparece enseguida y seguido (para probar).
 */

const VISIBLE_MS = 6500;

function randomBetween(a: number, b: number) {
  return a + Math.random() * (b - a);
}

export function ReindeerPeekSvg({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 90 84" className={className} aria-hidden>
      {/* astas */}
      <path
        d="M30 30 L22 12 M22 12 L14 8 M22 12 L24 2 M26 20 L16 20 M60 30 L68 12 M68 12 L76 8 M68 12 L66 2 M64 20 L74 20"
        stroke="#a16207"
        strokeWidth={3}
        strokeLinecap="round"
        fill="none"
      />
      {/* orejas */}
      <ellipse cx={22} cy={38} rx={8} ry={4} fill="#78350f" transform="rotate(-25 22 38)" />
      <ellipse cx={68} cy={38} rx={8} ry={4} fill="#78350f" transform="rotate(25 68 38)" />
      {/* cuello y cabeza */}
      <rect x={30} y={60} width={30} height={30} fill="#92400e" />
      <ellipse cx={45} cy={48} rx={22} ry={20} fill="#92400e" />
      {/* ojos */}
      <circle cx={37} cy={44} r={5} fill="#fff" />
      <circle cx={53} cy={44} r={5} fill="#fff" />
      <circle cx={38.5} cy={44.5} r={2.6} fill="#111827" className="xmas-eyes" />
      <circle cx={54.5} cy={44.5} r={2.6} fill="#111827" className="xmas-eyes" />
      {/* hocico y nariz */}
      <ellipse cx={45} cy={60} rx={12} ry={8.5} fill="#b45309" />
      <circle cx={45} cy={55.5} r={5} fill="#ef4444" className="xmas-red-nose" />
      <circle cx={43.5} cy={54} r={1.5} fill="#fff" opacity={0.7} />
      <path d="M40 63 Q45 66 50 63" stroke="#451a03" strokeWidth={1.4} fill="none" strokeLinecap="round" />
      {/* patitas agarradas del borde */}
      <ellipse cx={18} cy={80} rx={8} ry={5} fill="#451a03" />
      <ellipse cx={72} cy={80} rx={8} ry={5} fill="#451a03" />
    </svg>
  );
}

export function PeekingReindeer() {
  const { enabled, debugMode, catchReindeer } = useChristmas();
  const [peek, setPeek] = useState<{ left: number; state: "up" | "down" | "caught" } | null>(null);
  const [round, setRound] = useState(0);
  const fast = debugMode === "reno";
  const caughtRef = useRef(false);

  // Programa la próxima aparición.
  useEffect(() => {
    if (!enabled) return;
    const firstDelay = fast ? 2500 : randomBetween(60_000, 120_000);
    const laterDelay = fast ? 7000 : randomBetween(180_000, 360_000);
    const id = window.setTimeout(
      () => {
        if (document.hidden) {
          setRound((r) => r + 1);
          return;
        }
        caughtRef.current = false;
        setPeek({ left: randomBetween(12, 84), state: "up" });
      },
      round === 0 ? firstDelay : laterDelay,
    );
    return () => window.clearTimeout(id);
  }, [enabled, fast, round]);

  // Se esconde solo después de un rato.
  useEffect(() => {
    if (peek?.state !== "up") return;
    const id = window.setTimeout(() => setPeek((p) => (p ? { ...p, state: "down" } : p)), VISIBLE_MS);
    return () => window.clearTimeout(id);
  }, [peek?.state]);

  // Al terminar de esconderse, se desmonta y queda programada la próxima.
  useEffect(() => {
    if (peek?.state !== "down" && peek?.state !== "caught") return;
    const id = window.setTimeout(
      () => {
        setPeek(null);
        setRound((r) => r + 1);
      },
      peek.state === "caught" ? 1800 : 900,
    );
    return () => window.clearTimeout(id);
  }, [peek?.state]);

  if (!peek || !enabled) return null;

  return (
    <button
      type="button"
      aria-label="¡Un reno!"
      onClick={() => {
        if (caughtRef.current) return;
        caughtRef.current = true;
        catchReindeer();
        setPeek((p) => (p ? { ...p, state: "caught" } : p));
      }}
      className="fixed bottom-0 z-[68] w-[74px] -translate-x-1/2 cursor-pointer select-none sm:w-[90px]"
      style={{ left: `${peek.left}%` }}
    >
      <span
        className={
          peek.state === "up"
            ? "xmas-peek-up block"
            : peek.state === "caught"
              ? "xmas-peek-caught block"
              : "xmas-peek-down block"
        }
      >
        <ReindeerPeekSvg className="block w-full drop-shadow-[0_-2px_6px_rgba(15,23,42,0.25)]" />
      </span>
      {peek.state === "caught" && (
        <span className="absolute -top-9 left-1/2 -translate-x-1/2">
          <span
            className="xmas-hoho block whitespace-nowrap rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-amber-700 shadow-lg"
            style={{ animationDuration: "1.8s" }}
          >
            ¡Me atrapaste! 🦌
          </span>
        </span>
      )}
    </button>
  );
}
