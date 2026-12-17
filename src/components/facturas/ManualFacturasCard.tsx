"use client";

// Facturas cargadas a mano (emitidas fuera de la app). Con al menos una el
// documento cuenta como facturado en Administración → Ventas. Se usa en Vía
// Pública, que todavía no factura por ARCA desde la app.

import { useState } from "react";
import { FileText, Loader2, Pencil, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/ui/money-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDateString, formatearPrecio } from "@/lib/utils";
import { invoicedAmount, saleInvoiceStatus } from "@/lib/arca/amounts";
import { InvoiceStatusBadge } from "@/components/facturas/InvoiceStatusBadge";
import type { TFactura } from "@/types/sale";

const TIPOS = ["Factura A", "Factura B", "Factura C"];

const today = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

type TDraft = { tipo: string; numero: string; fecha: string; monto: number };

const emptyDraft = (defaultTipo?: string): TDraft => ({
  tipo: defaultTipo || "",
  numero: "",
  fecha: today(),
  monto: 0,
});

interface ManualFacturasCardProps {
  facturas: TFactura[];
  total: number;
  onSave: (facturas: TFactura[]) => Promise<void>;
  defaultTipo?: string;
}

export function ManualFacturasCard({ facturas, total, onSave, defaultTipo }: ManualFacturasCardProps) {
  const [draft, setDraft] = useState<TDraft | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const status = saleInvoiceStatus({ total, facturas });
  const facturado = invoicedAmount(total, status, facturas);

  const persist = async (next: TFactura[], okMsg: string) => {
    setSaving(true);
    try {
      await onSave(next);
      toast.success(okMsg);
      return true;
    } catch (e) {
      console.error("Error guardando facturas:", e);
      toast.error("No se pudieron guardar las facturas");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async () => {
    if (!draft) return;
    if (!draft.tipo || !draft.numero.trim() || !draft.fecha) {
      toast.error("Tipo, número y fecha son requeridos");
      return;
    }
    const fields = {
      tipo: draft.tipo,
      numero: draft.numero.trim(),
      fecha: draft.fecha,
      ...(draft.monto > 0 ? { monto: draft.monto } : {}),
    };
    const next = editingId
      ? facturas.map((f) => {
          if (f.id !== editingId) return f;
          const { monto: _omit, ...rest } = f;
          return { ...rest, ...fields };
        })
      : [...facturas, { id: `factura-${Date.now()}`, ...fields }];
    const ok = await persist(next, editingId ? "Factura actualizada" : "Factura cargada");
    if (ok) {
      setDraft(null);
      setEditingId(null);
    }
  };

  const handleEdit = (f: TFactura) => {
    setEditingId(f.id);
    setDraft({ tipo: f.tipo, numero: f.numero, fecha: f.fecha, monto: Number(f.monto) || 0 });
  };

  const handleDelete = async (f: TFactura) => {
    if (!window.confirm(`¿Quitar la ${f.tipo} ${f.numero}?`)) return;
    await persist(
      facturas.filter((x) => x.id !== f.id),
      "Factura quitada",
    );
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex justify-between items-center gap-2">
          <CardTitle className="text-lg flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Facturas
            <InvoiceStatusBadge status={status} pendiente={total - facturado} />
          </CardTitle>
          {!draft && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setEditingId(null);
                setDraft(emptyDraft(defaultTipo));
              }}
            >
              <Plus className="h-4 w-4 mr-2" />
              Cargar factura
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {facturas.length > 0 ? (
          <div className="space-y-2">
            {facturas.map((f) => (
              <div key={f.id} className="flex items-center justify-between p-3 bg-slate-50 rounded-lg">
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    {f.tipo} - {f.numero}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatDateString(f.fecha)}
                    {Number(f.monto) > 0 ? ` - ${formatearPrecio(Number(f.monto))}` : " - sin monto (cubre el total)"}
                  </p>
                </div>
                <div className="flex gap-1 shrink-0">
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleEdit(f)} disabled={saving}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-red-500 hover:text-red-700"
                    onClick={() => handleDelete(f)}
                    disabled={saving}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          !draft && (
            <p className="text-slate-500 text-center py-4 text-sm">
              Sin facturas cargadas. Cargá la factura emitida para que cuente como facturada.
            </p>
          )
        )}

        {draft && (
          <div className="border rounded-lg p-4 bg-blue-50 space-y-3">
            <h5 className="font-medium text-sm">{editingId ? "Editar factura" : "Nueva factura"}</h5>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Tipo</Label>
                <Select value={draft.tipo} onValueChange={(tipo) => setDraft({ ...draft, tipo })}>
                  <SelectTrigger className="h-9 bg-white">
                    <SelectValue placeholder="Tipo" />
                  </SelectTrigger>
                  <SelectContent>
                    {TIPOS.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Número</Label>
                <Input
                  value={draft.numero}
                  onChange={(e) => setDraft({ ...draft, numero: e.target.value })}
                  placeholder="0000-00000000"
                  className="h-9 bg-white"
                />
              </div>
              <div>
                <Label className="text-xs">Fecha</Label>
                <Input
                  type="date"
                  value={draft.fecha}
                  onChange={(e) => setDraft({ ...draft, fecha: e.target.value })}
                  className="h-9 bg-white"
                />
              </div>
              <div>
                <Label className="text-xs">Monto (vacío = cubre el total)</Label>
                <MoneyInput
                  value={draft.monto}
                  onValueChange={(monto) => setDraft({ ...draft, monto })}
                  placeholder="0"
                  className="h-9 bg-white"
                />
              </div>
            </div>
            <div className="flex gap-2 justify-end">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setDraft(null);
                  setEditingId(null);
                }}
                disabled={saving}
              >
                Cancelar
              </Button>
              <Button size="sm" className="bg-green-600 hover:bg-green-700" onClick={handleSubmit} disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                {editingId ? "Actualizar" : "Guardar"}
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
