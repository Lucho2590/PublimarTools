// Observaciones con las que ARCA autorizó un comprobante. No frenan la emisión,
// pero pueden pedir una acción (p. ej. anular con una nota de crédito), así que
// se muestran siempre al terminar de emitir.

import { AlertTriangle } from "lucide-react";
import type { TArcaInvoice } from "@/types/arca";

export function ArcaObservaciones({ invoice }: { invoice: Pick<TArcaInvoice, "observaciones"> }) {
  const observaciones = (invoice.observaciones || []).filter((o) => o.msg);
  if (!observaciones.length) return null;
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900 space-y-1.5">
      <p className="flex items-center gap-1.5 font-semibold">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        ARCA lo autorizó con {observaciones.length === 1 ? "una observación" : "observaciones"}
      </p>
      <ul className="space-y-1">
        {observaciones.map((o, i) => (
          <li key={i}>
            {o.code ? <span className="font-mono text-xs">{o.code}: </span> : null}
            {o.msg}
          </li>
        ))}
      </ul>
    </div>
  );
}
