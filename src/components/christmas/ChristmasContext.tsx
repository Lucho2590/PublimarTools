'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { SECRETS, TSecretId } from "./secrets";
import { playJingle } from "./jingle";

/**
 * Decoración navideña de la app + easter eggs.
 *
 * - Solo aparece en temporada (1 de diciembre → 6 de enero, Reyes), así que
 *   se apaga sola sin tener que tocar código.
 * - Cada usuario la puede apagar/prender desde el header; la preferencia queda
 *   en localStorage de ese navegador.
 * - Se resuelve en el cliente (fecha + localStorage) después de montar, para
 *   no generar diferencias de hidratación.
 *
 * Easter eggs (los dibujos viven en ChristmasEasterEggs y compañía):
 *  - 5 clicks seguidos en el logo → nevada.
 *  - Sacudir el mouse (o el dedo en el celu) → Papá Noel en trineo. La primera
 *    vez deja un regalo en el sidebar: la sección "Decorá tu arbolito".
 *    El 5 y 6 de enero en vez de Papá Noel pasan los Reyes Magos.
 *  - Tipear "jojojo" → cascabeles + lluvia de regalos.
 *  - Un reno se asoma cada tanto por abajo; si lo agarrás, suma.
 *  - 31/12 a la noche y 1/1 → fuegos artificiales.
 *  - Estrella del arbolito → lluvia de adornos.
 *
 * Modo prueba: `?xmas=reno|anionuevo|reyes|navidad` fuerza la fecha/el reno
 * rápido (queda en la pestaña), `?xmas=reset` borra el progreso del usuario y
 * `?xmas=off` vuelve a la normalidad.
 */

const STORAGE_KEY = "publimar:xmas-decor-off";
const DEBUG_KEY = "publimar:xmas-debug";

export function isChristmasSeason(date = new Date()): boolean {
  const month = date.getMonth(); // 0 = enero, 11 = diciembre
  const day = date.getDate();
  return month === 11 || (month === 0 && day <= 6);
}

/**
 * Año de la temporada: diciembre 2026 y enero 2027 son la temporada "2026".
 * Sirve para que el arbolito arranque pelado cada año.
 */
export function christmasSeasonYear(date = new Date()): number {
  return date.getMonth() === 0 ? date.getFullYear() - 1 : date.getFullYear();
}

export type THoliday = "navidad" | "anionuevo" | "reyes";

export function holidayFor(date = new Date()): THoliday {
  const month = date.getMonth();
  const day = date.getDate();
  if ((month === 11 && day === 31 && date.getHours() >= 18) || (month === 0 && day === 1)) {
    return "anionuevo";
  }
  if (month === 0 && (day === 5 || day === 6)) return "reyes";
  return "navidad";
}

type TDebugMode = "reno" | THoliday | null;

/* Easter eggs: parámetros --------------------------------------------- */

/** Clicks seguidos en el logo para largar la nevada. */
const LOGO_CLICKS_NEEDED = 5;
const LOGO_CLICK_WINDOW_MS = 2000;
const BLIZZARD_MS = 10_000;
const BLIZZARD_EXTEND_MS = 1_500;
const BLIZZARD_MAX_MS = 30_000;

/** "Sacudir" el mouse: cambios bruscos de dirección horizontal en poco tiempo. */
const SHAKE_REVERSALS_NEEDED = 7;
const SHAKE_WINDOW_MS = 1200;
const SHAKE_MIN_SEGMENT_PX = 35;
const SANTA_COOLDOWN_MS = 4_000;

/** Palabras mágicas (fuera de inputs, para no saltar al escribir un chat). */
const MAGIC_WORDS = ["jojojo", "hohoho"];

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

function isEditable(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
}

/* Progreso del usuario (por navegador, usuario y temporada) ----------- */

type TProgress = {
  found: TSecretId[];
  /** Ya abrió el regalo (entró a "Decorá tu arbolito" después de desbloquearlo). */
  giftOpened: boolean;
  reindeerCaught: number;
};

const EMPTY_PROGRESS: TProgress = { found: [], giftOpened: false, reindeerCaught: 0 };

function readProgress(key: string): TProgress {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return EMPTY_PROGRESS;
    const p = JSON.parse(raw) as Partial<TProgress>;
    return {
      found: Array.isArray(p.found) ? p.found : [],
      giftOpened: !!p.giftOpened,
      reindeerCaught: Number(p.reindeerCaught) || 0,
    };
  } catch {
    return EMPTY_PROGRESS;
  }
}

/* Contexto ------------------------------------------------------------ */

export type TSantaFlight = {
  id: number;
  /** Primera vez: tira el regalo que desbloquea el arbolito. */
  dropGift: boolean;
};

export type TRain = { id: number; kind: "gifts" | "ornaments" };

interface ChristmasContextValue {
  /** Estamos en temporada navideña (independiente de la preferencia). */
  inSeason: boolean;
  /** Mostrar decoraciones: en temporada y el usuario no las apagó. */
  enabled: boolean;
  toggle: () => void;
  holiday: THoliday;
  debugMode: TDebugMode;

  /** Progreso cargado (para no mostrar el candado un instante de más). */
  progressReady: boolean;
  found: TSecretId[];
  treeUnlocked: boolean;
  giftOpened: boolean;
  reindeerCaught: number;
  unlockTree: (opts?: { silent?: boolean }) => void;
  markGiftOpened: () => void;

  /** Hasta cuándo dura la nevada fuerte (epoch ms; 0 = no hay). */
  blizzardUntil: number;
  registerLogoClick: () => void;

  santaFlight: TSantaFlight | null;
  launchSanta: () => void;
  santaLanded: () => void;

  rain: TRain | null;
  startRain: (kind: TRain["kind"]) => void;
  rainEnded: () => void;

  fireworks: number;
  launchFireworks: () => void;

  catchReindeer: () => void;
}

const noop = () => {};

const ChristmasContext = createContext<ChristmasContextValue>({
  inSeason: false,
  enabled: false,
  toggle: noop,
  holiday: "navidad",
  debugMode: null,
  progressReady: false,
  found: [],
  treeUnlocked: false,
  giftOpened: false,
  reindeerCaught: 0,
  unlockTree: noop,
  markGiftOpened: noop,
  blizzardUntil: 0,
  registerLogoClick: noop,
  santaFlight: null,
  launchSanta: noop,
  santaLanded: noop,
  rain: null,
  startRain: noop,
  rainEnded: noop,
  fireworks: 0,
  launchFireworks: noop,
  catchReindeer: noop,
});

export function ChristmasProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const uid = user?.uid ?? null;

  const [inSeason, setInSeason] = useState(false);
  const [userOff, setUserOff] = useState(false);
  const [now0, setNow0] = useState<Date | null>(null);
  const [debugMode, setDebugMode] = useState<TDebugMode>(null);
  const [resetRequested, setResetRequested] = useState(false);

  useEffect(() => {
    setInSeason(isChristmasSeason());
    setNow0(new Date());
    try {
      setUserOff(window.localStorage.getItem(STORAGE_KEY) === "1");

      // Modo prueba por URL (queda guardado en la pestaña).
      const param = new URLSearchParams(window.location.search).get("xmas");
      if (param === "off") window.sessionStorage.removeItem(DEBUG_KEY);
      else if (param === "reset") setResetRequested(true);
      else if (param && ["reno", "anionuevo", "reyes", "navidad"].includes(param)) {
        window.sessionStorage.setItem(DEBUG_KEY, param);
      }
      const stored = window.sessionStorage.getItem(DEBUG_KEY) as TDebugMode;
      setDebugMode(stored);
      if (stored) setInSeason(true);
    } catch {
      // localStorage no disponible (modo privado, etc.): queda prendido
    }
  }, []);

  const toggle = useCallback(() => {
    setUserOff((prev) => {
      const next = !prev;
      try {
        if (next) window.localStorage.setItem(STORAGE_KEY, "1");
        else window.localStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignorar
      }
      return next;
    });
  }, []);

  const enabled = inSeason && !userOff;
  const holiday: THoliday =
    debugMode && debugMode !== "reno" ? debugMode : now0 ? holidayFor(now0) : "navidad";

  /* --- Progreso --- */
  const progressKey = uid && now0 ? `publimar:xmas:${uid}:${christmasSeasonYear(now0)}` : null;
  const [progress, setProgress] = useState<TProgress>(EMPTY_PROGRESS);
  const [progressReady, setProgressReady] = useState(false);
  const progressRef = useRef(progress);
  progressRef.current = progress;

  useEffect(() => {
    if (!progressKey) return;
    if (resetRequested) {
      try {
        window.localStorage.removeItem(progressKey);
      } catch {
        // ignorar
      }
      setResetRequested(false);
      toast("🔄 Progreso navideño reiniciado");
    }
    setProgress(readProgress(progressKey));
    setProgressReady(true);
  }, [progressKey, resetRequested]);

  const updateProgress = useCallback(
    (fn: (p: TProgress) => TProgress) => {
      const next = fn(progressRef.current);
      if (next === progressRef.current) return;
      progressRef.current = next;
      setProgress(next);
      if (progressKey) {
        try {
          window.localStorage.setItem(progressKey, JSON.stringify(next));
        } catch {
          // ignorar
        }
      }
    },
    [progressKey],
  );

  /** Marca un secreto como encontrado; avisa solo la primera vez. */
  const discover = useCallback(
    (id: TSecretId, opts?: { silent?: boolean }) => {
      if (progressRef.current.found.includes(id)) return;
      updateProgress((p) => ({ ...p, found: [...p.found, id] }));
      if (opts?.silent) return;
      const secret = SECRETS.find((s) => s.id === id);
      if (secret) {
        toast.success(`🔓 ¡Encontraste un secreto! ${secret.emoji} ${secret.title}`, {
          description: secret.foundText,
        });
      }
    },
    [updateProgress],
  );

  const treeUnlocked = progress.found.includes("santa");

  const unlockTree = useCallback(
    (opts?: { silent?: boolean }) => discover("santa", opts),
    [discover],
  );

  const markGiftOpened = useCallback(
    () => updateProgress((p) => (p.giftOpened ? p : { ...p, giftOpened: true })),
    [updateProgress],
  );

  /* --- Nevada: muchos clicks seguidos en el logo --- */
  const [blizzardUntil, setBlizzardUntil] = useState(0);
  const blizzardUntilRef = useRef(0);
  const logoClicks = useRef<number[]>([]);

  const registerLogoClick = useCallback(() => {
    if (!enabled || prefersReducedMotion()) return;
    const now = Date.now();
    let next: number;
    if (blizzardUntilRef.current > now) {
      // Ya está nevando: cada click la estira un poco más.
      next = Math.min(blizzardUntilRef.current + BLIZZARD_EXTEND_MS, now + BLIZZARD_MAX_MS);
    } else {
      logoClicks.current = [...logoClicks.current, now].filter(
        (t) => now - t < LOGO_CLICK_WINDOW_MS,
      );
      if (logoClicks.current.length < LOGO_CLICKS_NEEDED) return;
      logoClicks.current = [];
      next = now + BLIZZARD_MS;
      discover("nevada");
    }
    blizzardUntilRef.current = next;
    setBlizzardUntil(next);
  }, [enabled, discover]);

  // Apaga la nevada cuando vence.
  useEffect(() => {
    if (!blizzardUntil) return;
    const id = window.setTimeout(() => {
      blizzardUntilRef.current = 0;
      setBlizzardUntil(0);
    }, Math.max(0, blizzardUntil - Date.now()));
    return () => window.clearTimeout(id);
  }, [blizzardUntil]);

  /* --- Papá Noel (o los Reyes) --- */
  const [santaFlight, setSantaFlight] = useState<TSantaFlight | null>(null);
  const santaFlightRef = useRef<TSantaFlight | null>(null);
  const santaReadyAt = useRef(0);
  const flightSeq = useRef(0);

  const launchSanta = useCallback(() => {
    if (!enabled || prefersReducedMotion()) return;
    if (santaFlightRef.current || Date.now() < santaReadyAt.current) return;
    const flight = {
      id: ++flightSeq.current,
      dropGift: !progressRef.current.found.includes("santa"),
    };
    santaFlightRef.current = flight;
    setSantaFlight(flight);
    if (holiday === "reyes") discover("reyes");
  }, [enabled, holiday, discover]);

  const santaLanded = useCallback(() => {
    // Si el regalo no llegó a caer (ej. se cerró el sidebar), igual se desbloquea.
    if (santaFlightRef.current?.dropGift) unlockTree();
    santaFlightRef.current = null;
    setSantaFlight(null);
    santaReadyAt.current = Date.now() + SANTA_COOLDOWN_MS;
  }, [unlockTree]);

  // Sacudón de mouse (desktop) o de dedo (celular).
  useEffect(() => {
    if (!enabled) return;
    let lastX: number | null = null;
    let dir = 0; // -1 izquierda, 1 derecha
    let segment = 0; // px recorridos en la dirección actual
    let reversals: number[] = [];

    const track = (x: number) => {
      if (lastX === null) {
        lastX = x;
        return;
      }
      const dx = x - lastX;
      lastX = x;
      if (dx === 0) return;
      const d = dx > 0 ? 1 : -1;
      if (d === dir) {
        segment += Math.abs(dx);
        return;
      }
      // Cambio de dirección: cuenta solo si el tramo anterior fue un "sacudón".
      const now = performance.now();
      if (dir !== 0 && segment >= SHAKE_MIN_SEGMENT_PX) {
        reversals = [...reversals, now].filter((t) => now - t < SHAKE_WINDOW_MS);
        if (reversals.length >= SHAKE_REVERSALS_NEEDED) {
          reversals = [];
          launchSanta();
        }
      }
      dir = d;
      segment = Math.abs(dx);
    };

    const onMouse = (e: MouseEvent) => track(e.clientX);
    const onTouch = (e: TouchEvent) => {
      if (e.touches.length === 1) track(e.touches[0].clientX);
    };
    const onTouchEnd = () => {
      lastX = null;
    };

    window.addEventListener("mousemove", onMouse, { passive: true });
    window.addEventListener("touchmove", onTouch, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener("mousemove", onMouse);
      window.removeEventListener("touchmove", onTouch);
      window.removeEventListener("touchend", onTouchEnd);
    };
  }, [enabled, launchSanta]);

  /* --- Lluvias (regalos / adornos) --- */
  const [rain, setRain] = useState<TRain | null>(null);
  const rainSeq = useRef(0);

  const startRain = useCallback(
    (kind: TRain["kind"]) => {
      if (!enabled || prefersReducedMotion()) return;
      setRain({ id: ++rainSeq.current, kind });
      if (kind === "ornaments") discover("estrella");
    },
    [enabled, discover],
  );
  const rainEnded = useCallback(() => setRain(null), []);

  // "jojojo" tipeado en cualquier lado (menos en inputs).
  useEffect(() => {
    if (!enabled) return;
    let buffer = "";
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isEditable(e.target)) return;
      if (e.key.length !== 1) return;
      buffer = (buffer + e.key.toLowerCase()).slice(-12);
      if (MAGIC_WORDS.some((w) => buffer.endsWith(w))) {
        buffer = "";
        playJingle();
        startRain("gifts");
        discover("jojojo");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled, startRain, discover]);

  /* --- Fuegos artificiales (Año Nuevo) --- */
  const [fireworks, setFireworks] = useState(0);

  const launchFireworks = useCallback(() => {
    if (!enabled || prefersReducedMotion()) return;
    setFireworks((n) => n + 1);
    discover("fuegos");
  }, [enabled, discover]);

  // Primera vez que entra a la app en Año Nuevo (una vez por pestaña).
  useEffect(() => {
    if (!enabled || holiday !== "anionuevo" || !progressReady) return;
    try {
      const key = "publimar:xmas-fireworks-shown";
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, "1");
    } catch {
      // ignorar
    }
    const id = window.setTimeout(launchFireworks, 800);
    return () => window.clearTimeout(id);
  }, [enabled, holiday, progressReady, launchFireworks]);

  /* --- Reno escondido --- */
  const catchReindeer = useCallback(() => {
    updateProgress((p) => ({ ...p, reindeerCaught: p.reindeerCaught + 1 }));
    if (progressRef.current.found.includes("reno")) {
      toast(`🦌 ¡Otro reno! Ya atrapaste ${progressRef.current.reindeerCaught}`);
    } else {
      discover("reno");
    }
  }, [updateProgress, discover]);

  const value = useMemo<ChristmasContextValue>(
    () => ({
      inSeason,
      enabled,
      toggle,
      holiday,
      debugMode,
      progressReady,
      found: progress.found,
      treeUnlocked,
      giftOpened: progress.giftOpened,
      reindeerCaught: progress.reindeerCaught,
      unlockTree,
      markGiftOpened,
      blizzardUntil,
      registerLogoClick,
      santaFlight,
      launchSanta,
      santaLanded,
      rain,
      startRain,
      rainEnded,
      fireworks,
      launchFireworks,
      catchReindeer,
    }),
    [
      inSeason,
      enabled,
      toggle,
      holiday,
      debugMode,
      progressReady,
      progress,
      treeUnlocked,
      unlockTree,
      markGiftOpened,
      blizzardUntil,
      registerLogoClick,
      santaFlight,
      launchSanta,
      santaLanded,
      rain,
      startRain,
      rainEnded,
      fireworks,
      launchFireworks,
      catchReindeer,
    ],
  );

  return <ChristmasContext.Provider value={value}>{children}</ChristmasContext.Provider>;
}

export function useChristmas() {
  return useContext(ChristmasContext);
}
