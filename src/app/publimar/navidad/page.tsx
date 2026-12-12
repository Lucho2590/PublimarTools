'use client';

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useFirestore } from "reactfire";
import { toast } from "sonner";
import { Hand, Loader2, Lock, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import {
  MAX_ORNAMENTS,
  TPlacedOrnament,
  newOrnamentId,
  saveChristmasTree,
  subscribeChristmasTree,
} from "@/lib/christmasTree";
import { christmasSeasonYear, useChristmas } from "@/components/christmas/ChristmasContext";
import dynamic from "next/dynamic";
import { SECRETS } from "@/components/christmas/secrets";
import { ReindeerPeekSvg } from "@/components/christmas/PeekingReindeer";
import {
  IOrnamentDef,
  ORNAMENTS,
  ORNAMENTS_BY_TYPE,
  ORNAMENT_CATEGORIES,
  TOrnamentCategory,
} from "@/components/christmas/tree/ornaments";

// El árbol 3D (three.js) se carga solo en esta página y solo en el navegador.
const ChristmasTree3D = dynamic(() => import("@/components/christmas/tree/ChristmasTree3D"), {
  ssr: false,
  loading: () => (
    <div className="flex aspect-[5/6] w-full items-center justify-center rounded-2xl bg-[#0b1a3f]">
      <Loader2 className="h-8 w-8 animate-spin text-white/80" />
    </div>
  ),
});

/** Hitos: al llegar, Papá Noel pasa volando a festejar. */
const MILESTONES = [10, 25, 50, 100];
/** Con cuántos adornos se desbloquea el botón para llamar a Papá Noel. */
const SANTA_UNLOCK = 10;

function treeLevel(count: number) {
  if (count === 0) return { label: "Pelado", emoji: "🌲" };
  if (count < 10) return { label: "Arrancando", emoji: "✨" };
  if (count < 25) return { label: "Va quedando lindo", emoji: "😊" };
  if (count < 50) return { label: "¡Qué lindo arbolito!", emoji: "🤩" };
  if (count < 100) return { label: "Nivel duende experto", emoji: "🧝" };
  return { label: "Nivel Papá Noel", emoji: "🎅" };
}

function OrnamentThumb({ def }: { def: IOrnamentDef }) {
  const half = def.zone === "floor" ? 24 : 18;
  return (
    <svg viewBox={`${-half} ${-half} ${half * 2} ${half * 2}`} className="h-9 w-9 overflow-visible" aria-hidden>
      {def.render()}
    </svg>
  );
}

export default function DecoraTuArbolitoPage() {
  const firestore = useFirestore();
  const { user, userData } = useAuth();
  const {
    launchSanta,
    startRain,
    enabled: decorOn,
    progressReady,
    treeUnlocked,
    unlockTree,
    markGiftOpened,
    found,
    reindeerCaught,
  } = useChristmas();
  const uid = user?.uid ?? null;
  const season = useMemo(() => christmasSeasonYear(), []);

  const [ornaments, setOrnaments] = useState<TPlacedOrnament[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<TOrnamentCategory>("clasicos");
  const [toolType, setToolType] = useState<string | null>("ball-red");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [poppedId, setPoppedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const tool = toolType ? ORNAMENTS_BY_TYPE[toolType] ?? null : null;

  useEffect(() => {
    if (!uid) return;
    setLoading(true);
    return subscribeChristmasTree(
      firestore,
      uid,
      season,
      (data) => {
        setOrnaments(data);
        setLoading(false);
      },
      (error) => {
        console.error("Error cargando el arbolito:", error);
        toast.error("No se pudo cargar tu arbolito");
        setLoading(false);
      },
    );
  }, [firestore, uid, season]);

  // Si ya tiene un árbol decorado (ej. lo desbloqueó en otra compu), entra directo.
  useEffect(() => {
    if (progressReady && !treeUnlocked && !loading && ornaments.length > 0) {
      unlockTree({ silent: true });
    }
  }, [progressReady, treeUnlocked, loading, ornaments.length, unlockTree]);

  // Entró: el regalo del sidebar ya está abierto.
  useEffect(() => {
    if (treeUnlocked) markGiftOpened();
  }, [treeUnlocked, markGiftOpened]);

  // Esc suelta el adorno elegido.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setToolType(null);
        setSelectedId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const persist = useCallback(
    (next: TPlacedOrnament[]) => {
      if (!uid) return;
      setOrnaments(next);
      saveChristmasTree(firestore, uid, season, next, userData?.displayName || user?.email).catch(
        (error) => {
          console.error("Error guardando el arbolito:", error);
          toast.error("No se pudo guardar el adorno");
        },
      );
    },
    [firestore, uid, season, userData?.displayName, user?.email],
  );

  const handlePlace = (p: { px: number; py: number; pz: number }) => {
    if (!tool || loading) return;
    if (ornaments.length >= MAX_ORNAMENTS) {
      toast.info(`¡El arbolito no aguanta más! (máximo ${MAX_ORNAMENTS} adornos)`);
      return;
    }
    // Los stickers del árbol van un poquito torcidos; lo del piso, girado al azar.
    const r =
      tool.zone === "floor"
        ? Math.round((Math.random() - 0.5) * 90)
        : Math.round((Math.random() - 0.5) * 24);
    const placed: TPlacedOrnament = { id: newOrnamentId(), type: tool.type, ...p, r };
    const next = [...ornaments, placed];
    setPoppedId(placed.id);
    setSelectedId(null);
    persist(next);

    if (MILESTONES.includes(next.length)) {
      toast.success(`¡${next.length} adornos! Papá Noel vino a ver tu arbolito 🎅`);
      launchSanta();
    }
  };

  const handleRemove = (id: string) => {
    persist(ornaments.filter((o) => o.id !== id));
    setSelectedId(null);
  };

  const handleUndo = () => {
    if (!ornaments.length) return;
    persist(ornaments.slice(0, -1));
    setSelectedId(null);
  };

  const handleClear = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      window.setTimeout(() => setConfirmClear(false), 3500);
      return;
    }
    setConfirmClear(false);
    persist([]);
    setSelectedId(null);
    toast("Arbolito vaciado. ¡A decorar de nuevo!");
  };

  const count = ornaments.length;
  const level = treeLevel(count);
  const nextMilestone = MILESTONES.find((m) => m > count);
  const prevMilestone = [...MILESTONES].reverse().find((m) => m <= count) ?? 0;
  const progress = nextMilestone
    ? ((count - prevMilestone) / (nextMilestone - prevMilestone)) * 100
    : 100;

  const visibleOrnaments = ORNAMENTS.filter((o) => o.category === category);

  if (!progressReady || (!treeUnlocked && loading)) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-emerald-600" />
      </div>
    );
  }

  if (!treeUnlocked) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border bg-white p-8 text-center shadow-sm">
          <div className="relative mx-auto mb-4 w-fit text-7xl">
            🎁
            <Lock className="absolute -bottom-1 -right-2 h-8 w-8 rounded-full bg-white p-1.5 text-gray-500 shadow" />
          </div>
          <h1 className="text-xl font-bold text-gray-900">Este regalo todavía está envuelto</h1>
          <p className="mt-2 text-sm text-gray-500">
            Lo deja Papá Noel cuando lo encontrás volando por la app. Dicen que se asoma si
            sacudís el mouse con muchas ganas… 🖱️💨
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-full bg-gradient-to-b from-red-50 via-white to-emerald-50 p-4 md:p-6">
      <div className="mx-auto max-w-6xl">
        <div className="mb-5">
          <h1 className="text-2xl font-bold text-gray-900 md:text-3xl">🎄 Decorá tu arbolito</h1>
          <p className="mt-1 text-sm text-gray-500">
            Elegí un adorno y tocá el árbol para colgarlo (giralo para decorar también atrás).
            Los regalos y los muñecos van abajo, en la nieve. Es tu arbolito: solo vos lo ves.
          </p>
        </div>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,520px)_1fr]">
          {/* Árbol */}
          <div>
            <div className="relative">
              <ChristmasTree3D
                ornaments={ornaments}
                tool={tool}
                selectedId={selectedId}
                poppedId={poppedId}
                onPlace={handlePlace}
                onInvalid={(zone) =>
                  toast(zone === "tree" ? "Ese va colgado en el árbol 🎄" : "Ese va abajo del árbol, en la nieve ❄️")
                }
                onSelect={setSelectedId}
                onRemove={handleRemove}
                onStarClick={() => startRain("ornaments")}
              />
              {loading && (
                <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-blue-950/40">
                  <Loader2 className="h-8 w-8 animate-spin text-white" />
                </div>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={handleUndo} disabled={!count}>
                <Undo2 className="mr-1.5 h-4 w-4" /> Deshacer
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleClear}
                disabled={!count}
                className={cn(confirmClear && "border-red-300 bg-red-50 text-red-700 hover:bg-red-100")}
              >
                <Trash2 className="mr-1.5 h-4 w-4" />
                {confirmClear ? "¿Seguro? Tocá de nuevo" : "Vaciar"}
              </Button>
              {decorOn && (
                <Button
                  size="sm"
                  onClick={launchSanta}
                  disabled={count < SANTA_UNLOCK}
                  title={count < SANTA_UNLOCK ? `Se desbloquea con ${SANTA_UNLOCK} adornos` : undefined}
                  className="ml-auto bg-red-600 hover:bg-red-700"
                >
                  🎅 {count < SANTA_UNLOCK ? `Papá Noel (${count}/${SANTA_UNLOCK})` : "Llamar a Papá Noel"}
                </Button>
              )}
            </div>
            {selectedId && (
              <p className="mt-2 text-xs text-gray-500">Tocá la ✕ para sacar ese adorno.</p>
            )}
          </div>

          {/* Panel */}
          <div className="space-y-4">
            <div className="rounded-xl border bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs uppercase tracking-wide text-gray-400">Tu arbolito</p>
                  <p className="text-lg font-semibold text-gray-900">
                    {level.emoji} {level.label}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-2xl font-bold text-emerald-700">{count}</p>
                  <p className="text-xs text-gray-400">{count === 1 ? "adorno" : "adornos"}</p>
                </div>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-gray-100">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-red-500 via-amber-400 to-emerald-500 transition-all duration-500"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="mt-1.5 text-xs text-gray-400">
                {nextMilestone
                  ? `${nextMilestone - count} para el próximo nivel`
                  : "¡Llegaste al nivel máximo!"}
              </p>
            </div>

            <div className="rounded-xl border bg-white p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-gray-900">Adornos</p>
                <Button
                  variant={tool ? "ghost" : "secondary"}
                  size="sm"
                  onClick={() => setToolType(null)}
                  title="Soltar el adorno para poder elegir y sacar los que ya colgaste"
                >
                  <Hand className="mr-1.5 h-4 w-4" /> Elegir/sacar
                </Button>
              </div>

              <div className="mb-3 flex flex-wrap gap-1.5">
                {ORNAMENT_CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCategory(c.id)}
                    className={cn(
                      "rounded-full px-3 py-1 text-sm transition-colors",
                      category === c.id
                        ? "bg-emerald-600 text-white"
                        : "bg-gray-100 text-gray-600 hover:bg-gray-200",
                    )}
                  >
                    <span aria-hidden>{c.emoji}</span> {c.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-5">
                {visibleOrnaments.map((o) => {
                  const active = toolType === o.type;
                  return (
                    <button
                      key={o.type}
                      type="button"
                      onClick={() => {
                        setToolType(active ? null : o.type);
                        setSelectedId(null);
                      }}
                      aria-pressed={active}
                      className={cn(
                        "flex flex-col items-center gap-1 rounded-lg border p-2 text-center transition-all",
                        active
                          ? "border-emerald-500 bg-emerald-50 ring-2 ring-emerald-500/30"
                          : "border-gray-200 hover:border-emerald-300 hover:bg-emerald-50/40",
                      )}
                    >
                      <OrnamentThumb def={o} />
                      <span className="line-clamp-2 text-[11px] leading-tight text-gray-600">{o.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border bg-white p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-sm font-semibold text-gray-900">Secretos navideños</p>
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                  {found.length}/{SECRETS.length}
                </span>
              </div>
              <ul className="space-y-2">
                {SECRETS.map((secret) => {
                  const ok = found.includes(secret.id);
                  return (
                    <li key={secret.id} className="flex items-start gap-2.5 text-sm">
                      <span className={cn("text-lg leading-5", !ok && "grayscale opacity-40")} aria-hidden>
                        {ok ? secret.emoji : "❓"}
                      </span>
                      <div className="min-w-0">
                        <p className={cn("font-medium", ok ? "text-gray-900" : "text-gray-400")}>
                          {ok ? secret.title : "???"}
                          {ok && secret.id === "reno" && (
                            <span className="ml-1.5 text-xs font-normal text-gray-500">
                              ({reindeerCaught} atrapado{reindeerCaught === 1 ? "" : "s"})
                            </span>
                          )}
                        </p>
                        {!ok && <p className="text-xs text-gray-400">{secret.hint}</p>}
                      </div>
                      {ok && secret.id === "reno" && (
                        <ReindeerPeekSvg className="ml-auto h-6 w-6 shrink-0" />
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
