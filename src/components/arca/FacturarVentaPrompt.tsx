"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Loader2, Receipt, Save } from "lucide-react";
import { toast } from "sonner";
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
import { cn, formatearPrecio } from "@/lib/utils";
import type { TClient } from "@/types/client";

/** Venta lista para guardar (todavía no está en Firestore). */
export type TVentaPorRegistrar = {
  sale: Record<string, any>;
  /** Ficha del cliente de la venta, si tiene. */
  client: TClient | null;
  /** Id reservado para la venta: los reintentos escriben sobre el mismo documento. */
  saleId: string;
};

type Props = {
  /** null = cerrado. */
  venta: TVentaPorRegistrar | null;
  /** Fichas para buscar a quién facturar si la venta no tiene cliente. */
  clients?: TClient[];
  /**
   * Guarda la venta y devuelve su id. `client` es el cliente elegido al
   * facturar (la venta se guarda con él). Si falla, tira el error.
   */
  register: (client: TClient | null) => Promise<string>;
  /** Volvió sin registrar nada: la venta sigue abierta para corregirla. */
  onCancel: () => void;
  /** La venta quedó registrada (facturada o no). Se llama una sola vez por venta. */
  onDone: () => void;
};

/**
 * Cierre de una venta nueva: primero pregunta si se factura y recién después
 * la registra. Facturando, la venta se guarda al confirmar la emisión (ARCA
 * factura contra el documento guardado); si se arrepiente antes, no queda nada
 * registrado. Sin facturar se guarda en el momento y se factura luego desde la
 * lista de ventas.
 */
export function FacturarVentaPrompt({ venta, clients, register, onCancel, onDone }: Props) {
  const [step, setStep] = useState<"ask" | "emit">("ask");
  const [registering, setRegistering] = useState(false);
  // Cliente con el que se guardó la venta desde el diálogo de factura.
  const [linkedClient, setLinkedClient] = useState<TClient | null>(null);
  const registeredIdRef = useRef<string | null>(null);
  const busyRef = useRef(false);
  const doneRef = useRef(false);

  useEffect(() => {
    setStep("ask");
    setRegistering(false);
    setLinkedClient(null);
    registeredIdRef.current = null;
    busyRef.current = false;
    doneRef.current = false;
  }, [venta]);

  const doc = useMemo(
    () =>
      venta
        ? // Sin id: todavía no existe. El diálogo factura contra el id que devuelve registerDoc.
          { ...venta.sale, ...(linkedClient ? saleClientFields(linkedClient) : {}), id: "" }
        : null,
    [venta, linkedClient],
  );

  if (!venta || !doc) return null;

  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDone();
  };

  const registerOnce = async (client: TClient | null) => {
    if (registeredIdRef.current) return registeredIdRef.current;
    const id = await register(client);
    registeredIdRef.current = id;
    return id;
  };

  const registerWithoutInvoice = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setRegistering(true);
    try {
      await registerOnce(null);
      finish();
    } catch (e) {
      console.error("Error al registrar la venta:", e);
      toast.error("Error al registrar la venta");
    } finally {
      busyRef.current = false;
      setRegistering(false);
    }
  };

  const total = Number(venta.sale.finalTotal ?? venta.sale.total) || 0;
  const clientName = venta.client?.name || venta.sale.clientName;

  return (
    <>
      <Dialog
        open={step === "ask"}
        onOpenChange={(open) => {
          if (!open && !registering) onCancel();
        }}
      >
        <DialogContent className="max-w-lg" onInteractOutside={(e) => e.preventDefault()}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-blue-600" />
              ¿Facturás esta venta?
            </DialogTitle>
            <DialogDescription>
              {formatearPrecio(total)}
              {clientName ? ` · ${clientName}` : " · Sin cliente"}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-2">
            <ChoiceButton
              icon={<Receipt className="h-5 w-5" />}
              title="Facturar"
              onClick={() => setStep("emit")}
              disabled={registering}
              primary
            />
            <ChoiceButton
              icon={registering ? <Loader2 className="h-5 w-5 animate-spin" /> : <Save className="h-5 w-5" />}
              title={registering ? "Registrando…" : "Facturar luego"}
              onClick={registerWithoutInvoice}
              disabled={registering}
            />
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={onCancel} disabled={registering}>
              Volver a la venta
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <EmitirFacturaDialog
        open={step === "emit"}
        onOpenChange={(open) => {
          if (open) return;
          // Ya registrada (con o sin factura): se terminó. Si no, vuelve a elegir.
          if (registeredIdRef.current) finish();
          else setStep("ask");
        }}
        source="sale"
        doc={doc}
        client={linkedClient ?? venta.client}
        clients={clients}
        registerDoc={registerOnce}
        onClientLinked={setLinkedClient}
      />
    </>
  );
}

function ChoiceButton({
  icon,
  title,
  onClick,
  disabled,
  primary,
}: {
  icon: ReactNode;
  title: string;
  onClick: () => void;
  disabled?: boolean;
  primary?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex items-center justify-center gap-2 rounded-lg border p-5 text-base font-semibold transition-colors disabled:opacity-60",
        primary
          ? "border-blue-600 bg-blue-600 text-white hover:bg-blue-700"
          : "border-slate-200 bg-white hover:bg-slate-50",
      )}
    >
      {icon}
      {title}
    </button>
  );
}
