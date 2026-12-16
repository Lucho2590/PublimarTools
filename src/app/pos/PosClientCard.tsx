"use client";

import { UserPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cleanCuit, formatCuit } from "@/lib/cuit";
import { getTaxConditionLabel } from "@/lib/taxCondition";
import { PosClient } from "./types";

type Props = {
  client: PosClient | null;
  /** Abre el buscador / alta de clientes. */
  onOpen: () => void;
  onClear: () => void;
};

/** Cliente de la venta en el panel del carrito: botón para agregarlo o el elegido. */
export function PosClientCard({ client, onOpen, onClear }: Props) {
  return (
    <div className="px-4 py-3 border-b">
      {client ? (
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-semibold text-blue-700">
            {(client.name || "?").trim().charAt(0).toUpperCase()}
          </span>
          <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left" title="Cambiar cliente">
            <div className="truncate text-sm font-medium text-gray-900">{client.name}</div>
            <div className="truncate text-xs text-gray-500">
              {[
                client.cuit ? formatCuit(cleanCuit(client.cuit)) : "Sin CUIT",
                client.taxCondition ? getTaxConditionLabel(client.taxCondition) : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </div>
          </button>
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={onOpen}>
            Cambiar
          </Button>
          <button
            type="button"
            onClick={onClear}
            className="text-gray-400 hover:text-red-600"
            aria-label="Quitar cliente"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={onOpen}
          className="flex w-full items-center gap-3 rounded-lg border border-dashed border-gray-300 px-3 py-2.5 text-left hover:border-blue-400 hover:bg-blue-50/50"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-500">
            <UserPlus className="h-4 w-4" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-medium text-gray-900">Agregar cliente</span>
            <span className="block text-xs text-gray-500">Opcional · necesario para Factura A</span>
          </span>
        </button>
      )}
    </div>
  );
}
