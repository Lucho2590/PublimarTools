"use client";

import { UserPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cleanCuit, formatCuit } from "@/lib/cuit";
import { getTaxConditionLabel } from "@/lib/taxCondition";
import { cn } from "@/lib/utils";
import type { EClientTaxCondition } from "@/types/client";

type Props = {
  client: { name: string; cuit?: string; taxCondition?: EClientTaxCondition } | null;
  /** Abre "Agregar o buscar cliente". */
  onOpen: () => void;
  onClear: () => void;
  /** Texto chico bajo "Agregar o buscar cliente". */
  hint?: string;
  className?: string;
  disabled?: boolean;
};

/** Cliente elegido, o el botón "Agregar o buscar cliente" si no hay. */
export function SelectedClientCard({ client, onOpen, onClear, hint, className, disabled }: Props) {
  if (!client) {
    return (
      <button
        type="button"
        onClick={onOpen}
        disabled={disabled}
        className={cn(
          "flex w-full items-center gap-3 rounded-lg border border-dashed border-gray-300 px-3 py-2.5 text-left hover:border-blue-400 hover:bg-blue-50/50 disabled:opacity-60",
          className,
        )}
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-500">
          <UserPlus className="h-4 w-4" />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-medium text-gray-900">Agregar o buscar cliente</span>
          {hint && <span className="block text-xs text-gray-500">{hint}</span>}
        </span>
      </button>
    );
  }
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-semibold text-blue-700">
        {(client.name || "?").trim().charAt(0).toUpperCase()}
      </span>
      <button
        type="button"
        onClick={onOpen}
        disabled={disabled}
        className="min-w-0 flex-1 text-left"
        title="Cambiar cliente"
      >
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
      <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={onOpen} disabled={disabled}>
        Cambiar
      </Button>
      <button
        type="button"
        onClick={onClear}
        disabled={disabled}
        className="text-gray-400 hover:text-red-600"
        aria-label="Quitar cliente"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
