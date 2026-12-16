"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Loader2, Search, UserPlus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CuitInput } from "@/components/cuit-input";
import {
  ArcaPadronBadge,
  ValidarCuitButton,
  padronSnapshot,
} from "@/components/arca/ValidarCuitButton";
import { cleanCuit, formatCuit, isValidCuitChecksum } from "@/lib/cuit";
import { getTaxConditionLabel, taxConditionOptions } from "@/lib/taxCondition";
import { isDeleted } from "@/lib/softDelete";
import { cn } from "@/lib/utils";
import {
  EClientSection,
  EClientStatus,
  EClientTaxCondition,
  EClientType,
  TClient,
} from "@/types/client";
import type { TArcaPadronResult } from "@/types/arca";
import { PosClient, posClientFrom } from "./types";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clients: TClient[];
  loading: boolean;
  createClient: (data: Omit<TClient, "id" | "createdAt" | "updatedAt">) => Promise<string>;
  onSelect: (client: PosClient) => void;
};

const MAX_RESULTS = 8;

const normalize = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

const toMillis = (v: any): number => {
  if (!v) return 0;
  if (typeof v.toMillis === "function") return v.toMillis();
  const d = new Date(v);
  return isNaN(d.getTime()) ? 0 : d.getTime();
};

type TNewClient = {
  name: string;
  cuit: string;
  taxCondition?: EClientTaxCondition;
  address: string;
  padron?: TArcaPadronResult;
};

const EMPTY: TNewClient = { name: "", cuit: "", address: "" };

/**
 * Elegir el cliente de la venta del POS: buscador con autocompletado sobre las
 * fichas de Banderas, o alta rápida con nombre y CUIT/CUIL validado en ARCA.
 */
export function ClientPickerDialog({ open, onOpenChange, clients, loading, createClient, onSelect }: Props) {
  const [mode, setMode] = useState<"search" | "create">("search");
  const [query, setQuery] = useState("");
  const [highlighted, setHighlighted] = useState(0);
  const [form, setForm] = useState<TNewClient>(EMPTY);
  const [padronError, setPadronError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setMode("search");
    setQuery("");
    setHighlighted(0);
    setForm(EMPTY);
    setPadronError(null);
  }, [open]);

  const active = useMemo(
    () => clients.filter((c) => !isDeleted(c) && c.status !== EClientStatus.INACTIVE),
    [clients],
  );

  const results = useMemo(() => {
    const q = normalize(query.trim());
    const digits = query.replace(/\D/g, "");
    if (!q) {
      // Sin texto: los últimos cargados, que suelen ser los de la venta en curso.
      return [...active].sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt)).slice(0, MAX_RESULTS);
    }
    return active
      .filter(
        (c) =>
          normalize(c.name || "").includes(q) ||
          normalize(c.businessName || "").includes(q) ||
          normalize(c.email || "").includes(q) ||
          (digits.length >= 3 &&
            (cleanCuit(c.cuit).includes(digits) || (c.phone || "").replace(/\D/g, "").includes(digits))),
      )
      .sort((a, b) => {
        // Primero los que empiezan con lo buscado.
        const sa = normalize(a.name || "").startsWith(q) ? 0 : 1;
        const sb = normalize(b.name || "").startsWith(q) ? 0 : 1;
        return sa - sb || (a.name || "").localeCompare(b.name || "", "es");
      })
      .slice(0, MAX_RESULTS);
  }, [active, query]);

  useEffect(() => setHighlighted(0), [query]);

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${highlighted}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [highlighted]);

  const pick = (c: TClient) => {
    onSelect(posClientFrom(c));
    onOpenChange(false);
  };

  const startCreate = () => {
    // Lo que se tipeó en el buscador: si son números es el CUIT, si no el nombre.
    const digits = query.replace(/\D/g, "");
    const looksLikeCuit = digits.length >= 8 && digits.length === query.replace(/[\s.-]/g, "").length;
    setForm({ ...EMPTY, ...(looksLikeCuit ? { cuit: digits.slice(0, 11) } : { name: query.trim() }) });
    setPadronError(null);
    setMode("create");
  };

  const onSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlighted((h) => Math.min(h + 1, results.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlighted((h) => Math.max(h - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      // El último lugar de la lista es "Crear cliente nuevo".
      if (highlighted < results.length) pick(results[highlighted]);
      else startCreate();
    }
  };

  const cuit = cleanCuit(form.cuit);
  const cuitValid = isValidCuitChecksum(cuit);
  const duplicate = useMemo(
    () => (cuit.length === 11 ? active.find((c) => cleanCuit(c.cuit) === cuit) : undefined),
    [active, cuit],
  );

  const applyPadron = (r: TArcaPadronResult) => {
    setPadronError(null);
    setForm((prev) => ({
      ...prev,
      name: prev.name.trim() ? prev.name : r.razonSocial,
      taxCondition: r.condicion,
      address: r.domicilio || prev.address,
      padron: r,
    }));
  };

  const blockers: string[] = [];
  if (!form.name.trim()) blockers.push("Falta el nombre");
  if (cuit && !cuitValid) blockers.push("El CUIT/CUIL no es válido");

  const handleCreate = async () => {
    if (blockers.length || saving) return;
    setSaving(true);
    try {
      const name = form.name.trim();
      const padron = form.padron && cleanCuit(form.padron.cuit) === cuit ? form.padron : undefined;
      // Firestore no acepta undefined: solo se escriben los datos que hay.
      const data: Record<string, any> = {
        name,
        type: /JURIDICA/i.test(padron?.tipoPersona || "") ? EClientType.COMPANY : EClientType.INDIVIDUAL,
        status: EClientStatus.ACTIVE,
        section: EClientSection.BANDERAS,
        cuit,
        address: form.address.trim(),
        email: "",
        phone: "",
        contacts: [],
      };
      if (form.taxCondition) data.taxCondition = form.taxCondition;
      if (padron) {
        data.arcaPadron = padronSnapshot(padron);
        if (padron.razonSocial && padron.razonSocial !== name) data.businessName = padron.razonSocial;
      }
      const id = await createClient(data as Omit<TClient, "id" | "createdAt" | "updatedAt">);
      onSelect({
        id,
        name,
        cuit: cuit || undefined,
        address: data.address || undefined,
        taxCondition: form.taxCondition,
      });
      toast.success(`Cliente ${name} creado`);
      onOpenChange(false);
    } catch (err) {
      console.error(err);
      toast.error("Error al crear el cliente");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !saving && onOpenChange(o)}>
      <DialogContent className="max-w-lg p-0 gap-0 overflow-hidden">
        {mode === "search" ? (
          <>
            <DialogHeader className="px-5 pt-5 pb-3">
              <DialogTitle>Cliente de la venta</DialogTitle>
              <DialogDescription>Buscalo por nombre, CUIT, teléfono o email, o crealo.</DialogDescription>
            </DialogHeader>
            <div className="px-5 pb-3">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <Input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={onSearchKeyDown}
                  placeholder="Buscar cliente…"
                  className="pl-9 h-11"
                />
              </div>
            </div>
            <div ref={listRef} className="border-t max-h-80 overflow-y-auto">
              {loading ? (
                <div className="flex items-center justify-center py-10 text-gray-400">
                  <Loader2 className="w-5 h-5 animate-spin" />
                </div>
              ) : results.length === 0 ? (
                <div className="px-5 py-6 text-sm text-gray-500 text-center">
                  {query.trim() ? `No hay clientes que coincidan con «${query.trim()}»` : "Todavía no hay clientes"}
                </div>
              ) : (
                <>
                  {!query.trim() && (
                    <div className="px-5 pt-3 pb-1 text-[11px] font-medium uppercase tracking-wide text-gray-400">
                      Últimos clientes
                    </div>
                  )}
                  {results.map((c, i) => (
                    <button
                      key={c.id}
                      type="button"
                      data-index={i}
                      onMouseEnter={() => setHighlighted(i)}
                      onClick={() => pick(c)}
                      className={cn(
                        "w-full text-left px-5 py-2.5 flex items-center gap-3",
                        highlighted === i ? "bg-blue-50" : "hover:bg-gray-50",
                      )}
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-600">
                        {(c.name || "?").trim().charAt(0).toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-gray-900">{c.name}</span>
                        <span className="block truncate text-xs text-gray-500">
                          {[
                            c.cuit ? formatCuit(cleanCuit(c.cuit)) : null,
                            c.taxCondition ? getTaxConditionLabel(c.taxCondition) : null,
                            c.phone,
                          ]
                            .filter(Boolean)
                            .join(" · ") || "Sin CUIT"}
                        </span>
                      </span>
                    </button>
                  ))}
                </>
              )}
            </div>
            <div className="border-t p-2">
              <button
                type="button"
                data-index={results.length}
                onMouseEnter={() => setHighlighted(results.length)}
                onClick={startCreate}
                className={cn(
                  "w-full flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium text-blue-700",
                  highlighted === results.length ? "bg-blue-50" : "hover:bg-blue-50",
                )}
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-100">
                  <UserPlus className="h-4 w-4" />
                </span>
                {query.trim() ? `Crear cliente «${query.trim()}»` : "Crear cliente nuevo"}
              </button>
            </div>
          </>
        ) : (
          <>
            <DialogHeader className="px-5 pt-5 pb-3">
              <button
                type="button"
                onClick={() => setMode("search")}
                className="flex w-fit items-center gap-1 text-xs text-gray-500 hover:text-gray-800"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Buscar un cliente existente
              </button>
              <DialogTitle>Nuevo cliente</DialogTitle>
              <DialogDescription>Con el CUIT validado en ARCA ya queda listo para facturarle.</DialogDescription>
            </DialogHeader>
            <div className="space-y-4 px-5 pb-5">
              <div className="space-y-1.5">
                <Label>Nombre *</Label>
                <Input
                  autoFocus={!form.name}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Nombre o razón social"
                />
              </div>
              <div className="space-y-1.5">
                <Label>CUIT / CUIL</Label>
                <div className="flex gap-2">
                  <CuitInput
                    autoFocus={!!form.name && !form.cuit}
                    value={form.cuit}
                    onValueChange={(d) => {
                      setPadronError(null);
                      setForm((prev) => ({ ...prev, cuit: d, padron: undefined }));
                    }}
                  />
                  <ValidarCuitButton
                    cuit={cuit}
                    size="default"
                    onResult={applyPadron}
                    onError={setPadronError}
                  />
                </div>
                {cuit.length === 11 && !cuitValid && (
                  <p className="text-xs text-red-700">El CUIT/CUIL no es válido: revisá los números.</p>
                )}
                {padronError && <p className="text-xs text-red-700">No se pudo validar en ARCA: {padronError}</p>}
                {duplicate && (
                  <div className="flex items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    <span>
                      Ya existe <b>{duplicate.name}</b> con este CUIT.
                    </span>
                    <Button type="button" size="sm" variant="outline" className="h-7" onClick={() => pick(duplicate)}>
                      Usar ese cliente
                    </Button>
                  </div>
                )}
              </div>

              {form.padron && (
                <div className="space-y-1 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm">
                  <ArcaPadronBadge snapshot={padronSnapshot(form.padron)} />
                  <p className="font-medium text-gray-900">{form.padron.razonSocial}</p>
                  {form.padron.domicilio && <p className="text-xs text-gray-600">{form.padron.domicilio}</p>}
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Condición frente al IVA</Label>
                  <Select
                    value={form.taxCondition ?? "none"}
                    onValueChange={(v) =>
                      setForm({ ...form, taxCondition: v === "none" ? undefined : (v as EClientTaxCondition) })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Sin definir" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Sin definir</SelectItem>
                      {taxConditionOptions.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {o.label} · {o.invoice}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Domicilio</Label>
                  <Input
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    placeholder="Opcional"
                  />
                </div>
              </div>
            </div>
            <DialogFooter className="border-t bg-gray-50 px-5 py-3">
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={handleCreate}
                disabled={saving || blockers.length > 0}
                title={blockers.join(" · ") || undefined}
              >
                {saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
                Crear y usar
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
