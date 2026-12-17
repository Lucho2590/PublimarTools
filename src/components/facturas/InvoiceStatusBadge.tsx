import { formatearPrecio } from "@/lib/utils";
import type { TSaleInvoiceStatus } from "@/lib/arca/amounts";

const STYLES: Record<TSaleInvoiceStatus, string> = {
  full: "bg-green-100 text-green-800",
  partial: "bg-amber-100 text-amber-800",
  none: "bg-slate-100 text-slate-600",
};

/** Estado de facturación de una venta (Banderas) o facturación (Vía Pública). */
export function InvoiceStatusBadge({
  status,
  pendiente,
  className = "",
}: {
  status: TSaleInvoiceStatus;
  pendiente?: number;
  className?: string;
}) {
  const label =
    status === "full"
      ? "Facturada"
      : status === "partial"
        ? `En parte${pendiente && pendiente > 0.009 ? ` · falta ${formatearPrecio(pendiente)}` : ""}`
        : "Sin facturar";
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${STYLES[status]} ${className}`}
    >
      {label}
    </span>
  );
}
