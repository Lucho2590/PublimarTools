"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Receipt } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { EmitirFacturaDialog } from "./EmitirFacturaDialog";
import { saleClientFields } from "@/lib/sales";
import { formatearPrecio } from "@/lib/utils";
import type { TClient } from "@/types/client";

/** Venta recién guardada, tal como se escribió en Firestore más su id. */
export type TVentaRegistrada = {
  sale: Record<string, any> & { id: string };
  /** Ficha del cliente de la venta, si tiene. */
  client: TClient | null;
  /** La venta se guardó pero el stock no se pudo descontar. */
  stockWarning?: string;
  /** El usuario puede facturar y a la venta le queda algo por facturar. */
  canInvoice: boolean;
};

type Props = {
  /** null = cerrado. */
  venta: TVentaRegistrada | null;
  /** Fichas para buscar a quién facturar si la venta no tiene cliente. */
  clients?: TClient[];
  /** Terminó el flujo (facturó, o eligió hacerlo después). Se llama una sola vez por venta. */
  onDone: () => void;
};

/**
 * Cierre de una venta nueva: confirma que quedó registrada y pregunta si se
 * factura ahora o después. La venta ya está guardada cuando esto se muestra
 * (ARCA factura contra el documento), así que "facturar luego" no pierde nada:
 * se factura desde la lista de ventas.
 */
export function FacturarVentaPrompt({ venta, clients, onDone }: Props) {
  const [step, setStep] = useState<"ask" | "emit">("ask");
  // Cliente vinculado a la venta desde el diálogo de factura (la copia local no se entera sola).
  const [linkedClient, setLinkedClient] = useState<TClient | null>(null);
  const emittedRef = useRef(false);
  const doneRef = useRef<string | null>(null);

  const saleId = venta?.sale.id ?? null;
  useEffect(() => {
    setStep("ask");
    setLinkedClient(null);
    emittedRef.current = false;
  }, [saleId]);

  const doc = useMemo(
    () => (venta ? (linkedClient ? { ...venta.sale, ...saleClientFields(linkedClient) } : venta.sale) : null),
    [venta, linkedClient],
  );

  if (!venta || !doc) return null;

  const finish = () => {
    if (doneRef.current === venta.sale.id) return;
    doneRef.current = venta.sale.id;
    onDone();
  };

  const total = Number(venta.sale.finalTotal ?? venta.sale.total) || 0;
  const clientName = venta.client?.name || venta.sale.clientName;

  return (
    <>
      <Dialog open={step === "ask"}>
        <DialogContent
          className="max-w-md"
          onInteractOutside={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => e.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              Venta registrada
            </DialogTitle>
            <DialogDescription>
              Venta N° {venta.sale.number} · {formatearPrecio(total)}
              {clientName ? ` · ${clientName}` : ""}
            </DialogDescription>
          </DialogHeader>

          {venta.stockWarning && (
            <p className="text-sm flex items-start gap-2 rounded border border-amber-200 bg-amber-50 text-amber-800 px-3 py-2">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
              {venta.stockWarning}
            </p>
          )}

          {venta.canInvoice ? (
            <>
              <p className="text-sm">¿Querés facturarla ahora?</p>
              <p className="text-xs text-muted-foreground -mt-2">
                Si la dejás para después, la facturás desde la lista de ventas.
              </p>
              <DialogFooter className="gap-2">
                <Button variant="outline" onClick={finish}>
                  Facturar luego
                </Button>
                <Button onClick={() => setStep("emit")}>
                  <Receipt className="h-4 w-4 mr-1.5" />
                  Facturar ahora
                </Button>
              </DialogFooter>
            </>
          ) : (
            <DialogFooter>
              <Button onClick={finish}>Listo</Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      {venta.canInvoice && (
        <EmitirFacturaDialog
          open={step === "emit"}
          onOpenChange={(open) => {
            if (open) return;
            // Con la factura emitida no queda nada por preguntar; si canceló, vuelve a elegir.
            if (emittedRef.current) finish();
            else setStep("ask");
          }}
          source="sale"
          doc={doc}
          client={linkedClient ?? venta.client}
          clients={clients}
          onEmitted={() => {
            emittedRef.current = true;
          }}
          onClientLinked={setLinkedClient}
        />
      )}
    </>
  );
}
