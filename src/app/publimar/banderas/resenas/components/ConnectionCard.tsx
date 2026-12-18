"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, LogOut, MapPin, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { TGoogleLocationOption, TGoogleReviewsStatus } from "@/types/googleReviews";
import { SetupSteps } from "./SetupSteps";
import { useGoogleReviewsApi } from "./useGoogleReviewsApi";

function GoogleLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

const formatDateTime = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("es-AR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "nunca";

/** Elegir cuál de los locales de la cuenta de Google es el de Banderas. */
function LocationPicker({ onChosen }: { onChosen: () => void }) {
  const api = useGoogleReviewsApi();
  const [locations, setLocations] = useState<TGoogleLocationOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    setLocations(null);
    try {
      const data = await api<{ locations: TGoogleLocationOption[] }>("locations");
      setLocations(data.locations);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron traer los locales");
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const choose = async (loc: TGoogleLocationOption) => {
    setSaving(loc.locationName);
    try {
      const r = await api<{ fetched: number }>("locations", { body: loc });
      toast.success(`Listo: se trajeron ${r.fetched} reseñas de "${loc.title}"`);
      onChosen();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo elegir el local");
    } finally {
      setSaving(null);
    }
  };

  if (error) {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
        <p className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
        <Button size="sm" variant="outline" className="mt-2" onClick={load}>
          <RefreshCw className="mr-1.5 h-4 w-4" />
          Reintentar
        </Button>
      </div>
    );
  }
  if (!locations) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Buscando los locales de la cuenta…
      </p>
    );
  }
  if (locations.length === 0) {
    return (
      <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
        Esa cuenta de Google no administra ningún Perfil de empresa. Desconectala y entrá con el Gmail que
        administra el perfil del local.
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">¿Cuál es el local?</p>
      {locations.map((loc) => (
        <div key={loc.locationName} className="flex items-center gap-3 rounded-lg border bg-white p-3">
          <MapPin className="h-4 w-4 shrink-0 text-slate-500" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{loc.title}</p>
            <p className="truncate text-xs text-muted-foreground">
              {[loc.address, loc.accountLabel].filter(Boolean).join(" · ")}
            </p>
          </div>
          <Button size="sm" disabled={!!saving} onClick={() => choose(loc)}>
            {saving === loc.locationName && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            Elegir
          </Button>
        </div>
      ))}
    </div>
  );
}

export function ConnectionCard({
  status,
  loading,
  error,
  onChanged,
}: {
  status: TGoogleReviewsStatus | null;
  loading: boolean;
  error: string | null;
  /** Se llama después de conectar, elegir local, sincronizar o desconectar. */
  onChanged: () => void;
}) {
  const api = useGoogleReviewsApi();
  const [busy, setBusy] = useState<"connect" | "sync" | "disconnect" | null>(null);
  const [changingLocation, setChangingLocation] = useState(false);

  const connect = async () => {
    setBusy("connect");
    try {
      const { url } = await api<{ url: string }>("oauth/start", { body: {} });
      window.location.href = url;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo iniciar la conexión");
      setBusy(null);
    }
  };

  const sync = async () => {
    setBusy("sync");
    try {
      const r = await api<{ fetched: number; added: number; removed: number }>("sync", { body: {} });
      toast.success(
        r.added > 0
          ? `${r.added} reseña${r.added === 1 ? "" : "s"} nueva${r.added === 1 ? "" : "s"} (${r.fetched} en total)`
          : `Reseñas al día (${r.fetched} en total)`
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudieron traer las reseñas");
    } finally {
      setBusy(null);
      onChanged();
    }
  };

  const disconnect = async () => {
    if (
      !confirm(
        "¿Desconectar la cuenta de Google? Las reseñas que ya se trajeron quedan guardadas y la web las sigue mostrando, pero dejan de actualizarse."
      )
    )
      return;
    setBusy("disconnect");
    try {
      await api("disconnect", { body: {} });
      toast.success("Cuenta de Google desconectada");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo desconectar");
    } finally {
      setBusy(null);
      onChanged();
    }
  };

  const configured = !!status && status.missingEnv.length === 0;
  const connected = !!status?.connected;
  const hasLocation = !!status?.locationName;

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-base font-semibold">
            <GoogleLogo className="h-5 w-5" />
            Conexión con Google
          </CardTitle>
          {status && (
            <span
              className={cn(
                "rounded-md border px-2 py-0.5 text-xs font-medium",
                connected && hasLocation
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-amber-200 bg-amber-50 text-amber-700"
              )}
            >
              {connected ? (hasLocation ? "Conectada" : "Falta elegir el local") : "Sin conectar"}
            </span>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4 pt-0">
        {loading && !status ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Revisando la conexión…
          </p>
        ) : error ? (
          <p className="text-sm text-red-600">{error}</p>
        ) : status ? (
          <>
            {!connected && (
              <div className="space-y-3">
                <p className="text-sm text-slate-600">
                  Conectá el Gmail que administra el Perfil de empresa de La Casa de las Banderas en Google. Las
                  reseñas se copian a la app (y la web las puede mostrar) y se actualizan solas una vez por día.
                </p>
                {status.canManage ? (
                  <Button onClick={connect} disabled={!configured || busy === "connect"} variant="outline" className="gap-2">
                    {busy === "connect" ? <Loader2 className="h-4 w-4 animate-spin" /> : <GoogleLogo className="h-4 w-4" />}
                    Conectar con Google
                  </Button>
                ) : (
                  <p className="text-sm text-muted-foreground">Pedile a un administrador que conecte la cuenta.</p>
                )}
              </div>
            )}

            {connected && (
              <div className="space-y-3">
                <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
                  <dt className="text-slate-500">Cuenta</dt>
                  <dd className="font-medium">{status.email || "—"}</dd>
                  {hasLocation && (
                    <>
                      <dt className="text-slate-500">Local</dt>
                      <dd className="font-medium">{status.locationTitle || status.locationName}</dd>
                      <dt className="text-slate-500">Última actualización</dt>
                      <dd>{formatDateTime(status.lastSyncAt)}</dd>
                    </>
                  )}
                </dl>

                {status.lastSyncError && (
                  <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    {status.lastSyncError}
                  </p>
                )}

                {status.canManage && (!hasLocation || changingLocation) && (
                  <LocationPicker
                    onChosen={() => {
                      setChangingLocation(false);
                      onChanged();
                    }}
                  />
                )}

                <div className="flex flex-wrap gap-2">
                  {hasLocation && (
                    <Button size="sm" onClick={sync} disabled={!!busy}>
                      {busy === "sync" ? (
                        <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                      ) : (
                        <RefreshCw className="mr-1.5 h-4 w-4" />
                      )}
                      Actualizar reseñas
                    </Button>
                  )}
                  {status.canManage && hasLocation && !changingLocation && (
                    <Button size="sm" variant="outline" onClick={() => setChangingLocation(true)}>
                      <MapPin className="mr-1.5 h-4 w-4" />
                      Cambiar local
                    </Button>
                  )}
                  {status.canManage && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-red-600 hover:bg-red-50 hover:text-red-700"
                      onClick={disconnect}
                      disabled={!!busy}
                    >
                      <LogOut className="mr-1.5 h-4 w-4" />
                      Desconectar
                    </Button>
                  )}
                </div>
                {hasLocation && !status.lastSyncError && (
                  <p className="flex items-center gap-1.5 text-xs text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Se actualiza sola todos los días.
                  </p>
                )}
              </div>
            )}

            {status.canManage && (!connected || !configured) && (
              <SetupSteps status={status} defaultOpen={!configured} />
            )}
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
