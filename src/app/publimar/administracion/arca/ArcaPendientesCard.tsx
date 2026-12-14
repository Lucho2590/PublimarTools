"use client";

// Comprobantes que quedaron sin terminar: ARCA no respondió o la respuesta se
// perdió, así que no se sabe si los autorizó. No aparecen en la orden hasta
// resolverse y cuentan como facturados para no emitir dos veces lo mismo.

import { useCallback, useEffect, useState } from "react";
import { useUser } from "reactfire";
import { AlertTriangle, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { getArcaPendientes, reconciliarArca } from "@/lib/arca/api";
import { cbteTipoLabel } from "@/lib/arca/constants";
import { formatearPrecio } from "@/lib/utils";
import type { TArcaInvoice } from "@/types/arca";

const detalle = (inv: TArcaInvoice) =>
  (inv.errores || [])
    .map((m) => (m.code ? `${m.code}: ${m.msg}` : m.msg))
    .filter(Boolean)
    .join(" · ");

export function ArcaPendientesCard() {
  const { data: user } = useUser();
  const [invoices, setInvoices] = useState<TArcaInvoice[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!user) return;
    getArcaPendientes(user)
      .then(setInvoices)
      .catch(() => undefined); // es un aviso: si falla no bloquea la pantalla
  }, [user]);

  useEffect(load, [load]);

  if (!invoices.length) return null;

  const run = async (mode: "send" | "resolve", id?: string) => {
    if (
      mode === "resolve" &&
      !window.confirm(
        "Se consulta en ARCA: si ya lo había autorizado, se registra; si no, se descarta sin emitirlo. ¿Continuar?",
      )
    ) {
      return;
    }
    setBusy(id ?? "all");
    try {
      const { results, invoices: left } = await reconciliarArca(user, { id, mode });
      setInvoices(left);
      const ok = results.filter((r) => r.status === "authorized");
      const discarded = results.filter((r) => r.status === "rejected");
      const still = results.filter((r) => r.status === "error" || r.status === "pending");
      if (ok.length) toast.success(`Autorizado${ok.length > 1 ? "s" : ""}: ${ok.map((r) => r.numero).join(", ")}`);
      if (discarded.length) toast.info(`${discarded.length} descartado${discarded.length > 1 ? "s" : ""} (ARCA no los había autorizado)`);
      if (still.length) toast.error(still[0].message || "ARCA sigue sin responder. Reintentá más tarde.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo resolver");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="border border-amber-200 bg-amber-50/60 shadow-sm">
      <CardContent className="p-5 space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-slate-900">
                {invoices.length === 1 ? "Hay 1 comprobante sin terminar" : `Hay ${invoices.length} comprobantes sin terminar`}
              </p>
              <p className="text-sm text-slate-600">
                ARCA no respondió y no se sabe si los autorizó. Mientras tanto cuentan como facturados para no emitirlos
                dos veces. Reintentar primero consulta en ARCA si ya salieron.
              </p>
            </div>
          </div>
          {invoices.length > 1 && (
            <Button size="sm" className="shrink-0" onClick={() => run("send")} disabled={busy !== null}>
              {busy === "all" ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-1.5" />}
              Reintentar todos
            </Button>
          )}
        </div>
        <ul className="divide-y divide-amber-200/70 rounded-lg border border-amber-200 bg-white">
          {invoices.map((inv) => (
            <li key={inv.id} className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 text-sm">
                <p className="font-medium text-slate-900">
                  {cbteTipoLabel(inv.cbteTipo)} por {formatearPrecio(inv.impTotal)}
                  <span className="font-normal text-slate-500">
                    {" · "}
                    {inv.receptor?.razonSocial || "Consumidor Final"}
                    {inv.documentNumber ? ` · N° ${inv.documentNumber}` : ""}
                  </span>
                </p>
                <p className="text-xs text-slate-500 break-words">
                  {new Date(inv.createdAt).toLocaleString("es-AR")}
                  {inv.numeroReservado ? ` · número pedido: ${inv.numeroReservado}` : " · no se llegó a enviar"}
                  {inv.status === "pending" ? " · emitiéndose" : ""}
                  {detalle(inv) ? ` · ${detalle(inv)}` : ""}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button size="sm" variant="outline" onClick={() => run("send", inv.id)} disabled={busy !== null}>
                  {busy === inv.id ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-1.5" />}
                  Reintentar
                </Button>
                <Button size="sm" variant="ghost" onClick={() => run("resolve", inv.id)} disabled={busy !== null}>
                  <Trash2 className="h-4 w-4 mr-1.5" />
                  Descartar
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
