"use client";

import { useState } from "react";
import { Building2, Check, Copy, User } from "lucide-react";
import { toast } from "sonner";
import { EClientType, TClient } from "@/types/client";
import { TSale } from "@/types/sale";
import { getTaxConditionLabel } from "@/lib/taxCondition";

type TRow = { label: string; value: string };

function CopyButton({ label, value }: TRow) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success(`${label} copiado`);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("No se pudo copiar");
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={`Copiar ${label.toLowerCase()}`}
      aria-label={`Copiar ${label.toLowerCase()}`}
      className="shrink-0 rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
    >
      {copied ? (
        <Check className="h-4 w-4 text-green-600" />
      ) : (
        <Copy className="h-4 w-4" />
      )}
    </button>
  );
}

/**
 * Datos del cliente de la venta (solo lectura) con botón para copiar cada
 * campo. Prioriza lo guardado en la venta y completa con la ficha del cliente.
 */
export function SaleClientInfo({
  sale,
  client,
}: {
  sale: TSale;
  client?: TClient | null;
}) {
  const isCompany = client?.type === EClientType.COMPANY;
  const clean = (v?: string | null) => (v ?? "").toString().trim();

  const name = clean(sale.clientName) || clean(client?.name);
  const businessName = clean(client?.businessName);
  const fantasyName = clean(client?.fantasyName);
  const cuit = clean(sale.cuit) || clean(client?.cuit);
  const dni = clean(client?.dni);
  const mainContact = client?.contacts?.[0];
  const contactName =
    clean((sale.contact as any)?.name) || clean(mainContact?.name);
  const phone =
    clean(sale.telefono) || clean(client?.phone) || clean(mainContact?.phone);
  const email =
    clean(sale.email) || clean(client?.email) || clean(mainContact?.email);
  const address = clean(sale.direccion) || clean(client?.address);
  const taxCondition = client?.taxCondition
    ? getTaxConditionLabel(client.taxCondition)
    : "";

  const rows: TRow[] = [];
  if (isCompany) {
    if (businessName && businessName !== name)
      rows.push({ label: "Razón social", value: businessName });
    if (fantasyName && fantasyName !== name)
      rows.push({ label: "Nombre de fantasía", value: fantasyName });
  }
  rows.push({ label: isCompany ? "CUIT" : "CUIT/CUIL", value: cuit });
  if (!isCompany && dni && !cuit) rows.push({ label: "DNI", value: dni });
  if (taxCondition) rows.push({ label: "Condición IVA", value: taxCondition });
  if (contactName && (isCompany || contactName !== name))
    rows.push({ label: "Contacto", value: contactName });
  rows.push({ label: "Teléfono", value: phone });
  if (email) rows.push({ label: "Email", value: email });
  rows.push({ label: "Dirección", value: address });

  const Icon = isCompany ? Building2 : User;

  return (
    <div className="rounded-lg border bg-white p-3">
      <div className="mb-2 flex items-center gap-2">
        <Icon className="h-4 w-4 shrink-0 text-slate-500" />
        <p className="min-w-0 flex-1 truncate font-medium" title={name}>
          {name || "Cliente"}
        </p>
        {name && <CopyButton label="Nombre" value={name} />}
        {client && (
          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
            {isCompany ? "Empresa" : "Particular"}
          </span>
        )}
      </div>
      <dl className="divide-y text-sm">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center gap-2 py-1.5">
            <dt className="w-28 shrink-0 text-slate-500">{row.label}</dt>
            <dd className="min-w-0 flex-1 break-words">
              {row.value || <span className="text-slate-400">—</span>}
            </dd>
            {row.value && <CopyButton {...row} />}
          </div>
        ))}
      </dl>
    </div>
  );
}
