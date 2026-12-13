'use client';

import React, { useEffect, useRef, useState } from "react";
import { useChristmas } from "./ChristmasContext";

/**
 * Fuegos artificiales de Año Nuevo: un canvas a pantalla completa con la
 * pantalla oscurecida un ratito y un "¡Feliz 20XX!".
 */

const SHOW_MS = 9000;
const COLORS = ["#f43f5e", "#f59e0b", "#facc15", "#22c55e", "#38bdf8", "#a855f7", "#ffffff", "#fb7185"];

type TRocket = { x: number; y: number; vy: number; targetY: number; color: string };
type TParticle = { x: number; y: number; vx: number; vy: number; life: number; decay: number; color: string; size: number };

export function Fireworks() {
  const { enabled, fireworks } = useChristmas();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [show, setShow] = useState<{ id: number; fading: boolean } | null>(null);

  useEffect(() => {
    if (!fireworks) return;
    setShow({ id: fireworks, fading: false });
  }, [fireworks]);

  useEffect(() => {
    if (!show || show.fading || !enabled) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = window.innerWidth;
    const H = window.innerHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.scale(dpr, dpr);

    const rockets: TRocket[] = [];
    const particles: TParticle[] = [];
    let start = -1;
    let nextLaunch = 0;
    let raf = 0;

    const launch = () => {
      rockets.push({
        x: W * (0.12 + Math.random() * 0.76),
        y: H,
        vy: -(H * 0.017 + Math.random() * H * 0.006),
        targetY: H * (0.12 + Math.random() * 0.33),
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
      });
    };

    const explode = (r: TRocket) => {
      const n = 60 + Math.floor(Math.random() * 40);
      const speed = 2.2 + Math.random() * 2.5;
      const two = Math.random() < 0.4 ? COLORS[Math.floor(Math.random() * COLORS.length)] : null;
      for (let i = 0; i < n; i++) {
        const a = (Math.PI * 2 * i) / n + Math.random() * 0.1;
        const v = speed * (0.6 + Math.random() * 0.5);
        particles.push({
          x: r.x,
          y: r.y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          life: 1,
          decay: 0.009 + Math.random() * 0.01,
          color: two && i % 2 ? two : r.color,
          size: 1.6 + Math.random() * 1.6,
        });
      }
    };

    const tick = (now: number) => {
      if (start < 0) start = now;
      const elapsed = now - start;

      // Estela: en vez de borrar, se tapa con transparencia.
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = "lighter";

      if (elapsed < SHOW_MS - 2500 && now > nextLaunch) {
        launch();
        if (Math.random() < 0.35) launch();
        nextLaunch = now + 260 + Math.random() * 420;
      }

      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.y += r.vy;
        r.vy *= 0.985;
        ctx.fillStyle = r.color;
        ctx.beginPath();
        ctx.arc(r.x, r.y, 2.2, 0, Math.PI * 2);
        ctx.fill();
        if (r.y <= r.targetY || r.vy > -1.5) {
          explode(r);
          rockets.splice(i, 1);
        }
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.vx *= 0.985;
        p.vy = p.vy * 0.985 + 0.045;
        p.x += p.vx;
        p.y += p.vy;
        p.life -= p.decay;
        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.5 + p.life * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (elapsed < SHOW_MS || particles.length || rockets.length) {
        raf = requestAnimationFrame(tick);
      } else {
        setShow((s) => (s ? { ...s, fading: true } : s));
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [show, enabled]);

  // Después de terminar, se desvanece y se desmonta.
  useEffect(() => {
    if (!show?.fading) return;
    const id = window.setTimeout(() => setShow(null), 900);
    return () => window.clearTimeout(id);
  }, [show]);

  if (!show || !enabled) return null;

  const now = new Date();
  const year = now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear();

  return (
    <div
      key={show.id}
      aria-hidden
      className="xmas-fireworks-in pointer-events-none fixed inset-0 z-[69] select-none transition-opacity duration-700"
      style={{ opacity: show.fading ? 0 : 1 }}
    >
      <div className="absolute inset-0 bg-slate-950/70" />
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      <div className="absolute inset-x-0 top-[38%] flex justify-center">
        <span className="xmas-new-year bg-gradient-to-r from-amber-200 via-yellow-300 to-amber-200 bg-clip-text text-center text-5xl font-black tracking-tight text-transparent drop-shadow-[0_2px_12px_rgba(250,204,21,0.55)] sm:text-7xl">
          ¡Feliz {year}! 🥂
        </span>
      </div>
    </div>
  );
}
