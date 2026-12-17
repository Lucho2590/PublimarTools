"use client";

// Todas las ventas de la empresa en un solo lugar: Banderas (colección `sales`)
// y Vía Pública (colección `billings`), con su estado de facturación. Una venta
// con una factura cargada (a mano o emitida en ARCA) cuenta como facturada.
// Solo lectura: cada fila abre la venta o la facturación original.

import { useMemo, useState } from "react";
import Link from "next/link";
import { useFirestore, useFirestoreCollectionData } from "reactfire";
import { collection, limit, orderBy, query, where, type QueryConstraint } from "firebase/firestore";
import type { DateRange } from "react-day-picker";
import { startOfMonth, endOfMonth } from "date-fns";
import { ArrowLeft, Coins, Eye, FileText, Flag, MapPin, Receipt, Search, ShoppingCart } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { SummaryCard } from "@/components/admin/SummaryCard";
import { TablePagination } from "@/components/admin/TablePagination";
import { InvoiceStatusBadge } from "@/components/facturas/InvoiceStatusBadge";
import { SaleDetailsModal } from "@/app/publimar/banderas/ventas/modalVentas/saleDetailsModal";
import collections from "@/lib/collections";
import { filterActive } from "@/lib/softDelete";
import { LIST_FETCH_CAP } from "@/lib/queryLimits";
import { normalizeText } from "@/lib/searchText";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { formatDate, formatearPrecio } from "@/lib/utils";
import { invoicedAmount, saleInvoiceStatus, type TSaleInvoiceStatus } from "@/lib/arca/amounts";
import { ESaleDepartment, type TFactura, type TSale } from "@/types/sale";
import type { TBilling } from "@/types/billing";

type TUnidad = "banderas" | "via_publica";

type TVentaRow = {
  key: string;
  id: string;
  unidad: TUnidad;
  numero: string;
  fecha: unknown;
  fechaMs: number;
  cliente: string;
  total: number;
  facturado: number;
  pendiente: number;
  status: TSaleInvoiceStatus;
  facturas: TFactura[];
};

const UNIDAD_LABELS: Record<TUnidad, string> = {
  banderas: "Banderas",
  via_publica: "Vía Pública",
};

const toMs = (d: unknown): number => {
  if (!d) return 0;
  const v = d as { toDate?: () => Date; seconds?: number };
  if (typeof v.toDate === "function") return v.toDate().getTime();
  if (typeof v.seconds === "number") return v.seconds * 1000;
  const t = new Date(d as string).getTime();
  return Number.isNaN(t) ? 0 : t;
};

function buildRow(
  base: Omit<TVentaRow, "key" | "facturado" | "pendiente" | "status" | "fechaMs">,
  isInvoiced?: boolean,
): TVentaRow {
  const status = saleInvoiceStatus({ total: base.total, facturas: base.facturas, isInvoiced });
  const facturado = invoicedAmount(base.total, status, base.facturas);
  return {
    ...base,
    key: `${base.unidad}:${base.id}`,
    fechaMs: toMs(base.fecha),
    status,
    facturado,
    pendiente: Math.max(0, base.total - facturado),
  };
}

export default function AdminVentasPage() {
  const firestore = useFirestore();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [unidadFilter, setUnidadFilter] = useState<"all" | TUnidad>("all");
  const [facturaFilter, setFacturaFilter] = useState<"all" | "facturadas" | "pendientes" | "sin_factura">("all");
  const [dateRange, setDateRange] = useState<DateRange | undefined>(() => {
    const now = new Date();
    return { from: startOfMonth(now), to: endOfMonth(now) };
  });
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(25);
  const [selectedSaleId, setSelectedSaleId] = useState<string | null>(null);

  // Mismo rango de fechas para las dos colecciones (filtrado en Firestore).
  const constraints = useMemo(() => {
    const list: QueryConstraint[] = [];
    if (dateRange?.from) {
      const from = new Date(dateRange.from);
      from.setHours(0, 0, 0, 0);
      list.push(where("createdAt", ">=", from));
    }
    if (dateRange?.to) {
      const to = new Date(dateRange.to);
      to.setHours(23, 59, 59, 999);
      list.push(where("createdAt", "<=", to));
    }
    list.push(orderBy("createdAt", "desc"));
    if (!dateRange?.from && !dateRange?.to) list.push(limit(LIST_FETCH_CAP));
    return list;
  }, [dateRange]);

  const salesQuery = useMemo(
    () => query(collection(firestore, collections.SALES), ...constraints),
    [firestore, constraints],
  );
  const billingsQuery = useMemo(
    () => query(collection(firestore, collections.BILLINGS), ...constraints),
    [firestore, constraints],
  );

  const { status: salesStatus, data: sales } = useFirestoreCollectionData(salesQuery, { idField: "id" });
  const { status: billingsStatus, data: billings } = useFirestoreCollectionData(billingsQuery, { idField: "id" });
  const loading = salesStatus === "loading" || billingsStatus === "loading";

  const rows = useMemo<TVentaRow[]>(() => {
    const out: TVentaRow[] = [];
    for (const s of filterActive(sales as unknown as (TSale & { id: string })[])) {
      // Las ventas viejas no tienen departamento: son de Banderas.
      if (s.department && s.department !== ESaleDepartment.BANDERAS) continue;
      const legacy = s as unknown as { tempClientData?: { name?: string } };
      out.push(
        buildRow(
          {
            id: s.id,
            unidad: "banderas",
            numero: s.number ? `#${s.number}` : "-",
            fecha: s.createdAt,
            cliente: s.clientName || s.client?.name || legacy.tempClientData?.name || "Consumidor final",
            total: Number(s.finalTotal ?? s.total) || 0,
            facturas: Array.isArray(s.facturas) ? s.facturas : [],
          },
          s.isInvoiced,
        ),
      );
    }
    for (const b of filterActive(billings as unknown as TBilling[])) {
      out.push(
        buildRow({
          id: b.id,
          unidad: "via_publica",
          numero: b.number || b.quoteNumber || "-",
          fecha: b.createdAt,
          cliente: b.client?.name || "-",
          total: Number(b.totalAmount) || 0,
          facturas: Array.isArray(b.facturas) ? b.facturas : [],
        }),
      );
    }
    return out.sort((a, b) => b.fechaMs - a.fechaMs);
  }, [sales, billings]);

  // Filtros de unidad y búsqueda: base de los KPIs (el de facturación se
  // aplica después para que las tarjetas muestren siempre el reparto completo).
  const baseRows = useMemo(() => {
    const q = normalizeText(debouncedSearch.trim());
    return rows.filter((r) => {
      if (unidadFilter !== "all" && r.unidad !== unidadFilter) return false;
      if (!q) return true;
      return (
        normalizeText(r.cliente).includes(q) ||
        normalizeText(r.numero).includes(q) ||
        r.facturas.some((f) => normalizeText(`${f.tipo} ${f.numero}`).includes(q))
      );
    });
  }, [rows, unidadFilter, debouncedSearch]);

  const filtered = useMemo(
    () =>
      baseRows.filter((r) => {
        if (facturaFilter === "facturadas") return r.status === "full";
        if (facturaFilter === "pendientes") return r.status !== "full";
        if (facturaFilter === "sin_factura") return r.status === "none";
        return true;
      }),
    [baseRows, facturaFilter],
  );

  const stats = useMemo(() => {
    const acc = {
      total: 0,
      facturado: 0,
      pendiente: 0,
      pendientesCount: 0,
      byUnidad: { banderas: 0, via_publica: 0 } as Record<TUnidad, number>,
      pendByUnidad: { banderas: 0, via_publica: 0 } as Record<TUnidad, number>,
    };
    for (const r of baseRows) {
      acc.total += r.total;
      acc.facturado += r.facturado;
      acc.pendiente += r.pendiente;
      acc.byUnidad[r.unidad] += r.total;
      if (r.status !== "full") {
        acc.pendientesCount += 1;
        acc.pendByUnidad[r.unidad] += r.pendiente;
      }
    }
    return acc;
  }, [baseRows]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / itemsPerPage));
  const page = Math.min(currentPage, totalPages);
  const currentItems = filtered.slice((page - 1) * itemsPerPage, page * itemsPerPage);

  const resetPage = () => setCurrentPage(1);

  const openRow = (r: TVentaRow) => {
    if (r.unidad === "banderas") setSelectedSaleId(r.id);
    else window.open(`/publimar/viaPublica/facturacion/${r.id}`, "_blank");
  };

  const splitSubtitle = (byUnidad: Record<TUnidad, number>) =>
    unidadFilter === "all"
      ? `Banderas ${formatearPrecio(byUnidad.banderas)} · VP ${formatearPrecio(byUnidad.via_publica)}`
      : undefined;

  return (
    <div className="pb-8">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
        <div className="flex items-center gap-3">
          <Button asChild variant="ghost" size="icon" className="h-8 w-8">
            <Link href="/publimar/administracion">
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <div>
            <h1 className="text-2xl font-bold">Ventas</h1>
            <p className="text-slate-600 text-sm mt-1">
              Todas las ventas de Banderas y Vía Pública, con lo facturado y lo pendiente de facturar
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <SummaryCard
          title="Ventas"
          value={baseRows.length}
          icon={ShoppingCart}
          variant="blue"
          className="cursor-pointer"
          onClick={() => {
            setFacturaFilter("all");
            resetPage();
          }}
        />
        <SummaryCard
          title="Monto total"
          value={formatearPrecio(stats.total)}
          subtitle={splitSubtitle(stats.byUnidad)}
          icon={Coins}
          variant="slate"
        />
        <SummaryCard
          title="Facturado"
          value={formatearPrecio(stats.facturado)}
          icon={Receipt}
          variant="green"
          className="cursor-pointer"
          onClick={() => {
            setFacturaFilter("facturadas");
            resetPage();
          }}
        />
        <SummaryCard
          title={`Pendiente de facturar (${stats.pendientesCount})`}
          value={formatearPrecio(stats.pendiente)}
          subtitle={splitSubtitle(stats.pendByUnidad)}
          icon={FileText}
          variant="amber"
          className="cursor-pointer"
          onClick={() => {
            setFacturaFilter("pendientes");
            resetPage();
          }}
        />
      </div>

      <Card className="mb-6">
        <CardContent className="pt-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <Label>Buscar</Label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <Input
                  placeholder="Cliente, número o factura..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    resetPage();
                  }}
                  className="pl-9"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Unidad de negocio</Label>
              <Select
                value={unidadFilter}
                onValueChange={(v) => {
                  setUnidadFilter(v as typeof unidadFilter);
                  resetPage();
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas</SelectItem>
                  <SelectItem value="banderas">Banderas</SelectItem>
                  <SelectItem value="via_publica">Vía Pública</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Facturación</Label>
              <Select
                value={facturaFilter}
                onValueChange={(v) => {
                  setFacturaFilter(v as typeof facturaFilter);
                  resetPage();
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas</SelectItem>
                  <SelectItem value="facturadas">Facturadas</SelectItem>
                  <SelectItem value="pendientes">Pendientes (sin factura o en parte)</SelectItem>
                  <SelectItem value="sin_factura">Sin ninguna factura</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Período</Label>
              <DateRangePicker
                value={dateRange}
                onChange={(r) => {
                  setDateRange(r);
                  resetPage();
                }}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <Card className="border-0 shadow-sm">
          <CardContent className="p-4 space-y-2">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="flex items-center gap-4 p-3">
                <Skeleton className="h-9 w-9 rounded-lg" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-56" />
                </div>
                <Skeleton className="h-4 w-24" />
              </div>
            ))}
          </CardContent>
        </Card>
      ) : (
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base font-semibold">Ventas</CardTitle>
              <span className="text-sm text-muted-foreground">{filtered.length} resultados</span>
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            {currentItems.length > 0 ? (
              <div className="space-y-1">
                {currentItems.map((r) => {
                  const isBanderas = r.unidad === "banderas";
                  const Icon = isBanderas ? Flag : MapPin;
                  const facturasTxt = r.facturas
                    .map((f) => `${f.kind === "nc" ? "NC " : ""}${f.tipo} ${f.numero}`)
                    .join(" · ");
                  return (
                    <div
                      key={r.key}
                      onClick={() => openRow(r)}
                      className="flex items-center gap-4 p-3 rounded-lg hover:bg-slate-50 transition-colors duration-150 group cursor-pointer"
                    >
                      <div
                        className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 ${
                          isBanderas ? "bg-blue-50" : "bg-amber-50"
                        }`}
                      >
                        <Icon className={`h-4 w-4 ${isBanderas ? "text-blue-600" : "text-amber-600"}`} />
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium truncate">{r.cliente}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {UNIDAD_LABELS[r.unidad]} · {r.numero} · {formatDate(r.fecha)}
                          {facturasTxt ? ` · ${facturasTxt}` : ""}
                        </p>
                      </div>

                      <InvoiceStatusBadge status={r.status} pendiente={r.pendiente} className="hidden sm:inline-flex" />

                      <div className="text-right shrink-0">
                        <p className="text-sm font-semibold tabular-nums">{formatearPrecio(r.total)}</p>
                        <p className="text-xs sm:hidden">
                          <InvoiceStatusBadge status={r.status} pendiente={r.pendiente} />
                        </p>
                      </div>

                      <Eye className="h-4 w-4 text-slate-400 shrink-0 md:opacity-0 md:group-hover:opacity-100 transition-opacity" />
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-8 text-muted-foreground text-sm">
                No hay ventas con los filtros aplicados
              </div>
            )}

            {filtered.length > 0 && (
              <div className="border-t">
                <TablePagination
                  currentPage={page}
                  totalPages={totalPages}
                  totalItems={filtered.length}
                  itemsPerPage={itemsPerPage}
                  onPageChange={setCurrentPage}
                  onItemsPerPageChange={(n) => {
                    setItemsPerPage(n);
                    setCurrentPage(1);
                  }}
                  pageSizeOptions={[10, 25, 50, 100]}
                />
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <SaleDetailsModal
        open={!!selectedSaleId}
        onOpenChange={(open) => !open && setSelectedSaleId(null)}
        saleId={selectedSaleId}
        onSuccess={() => setSelectedSaleId(null)}
      />
    </div>
  );
}
