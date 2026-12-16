"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFirestore, useUser } from "reactfire";
import { AlertTriangle, CheckCircle2, FileDown, Loader2, Receipt } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ProductAutocomplete, type AutocompleteOption } from "@/components/ui/product-autocomplete";
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/ui/money-input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CuitInput } from "@/components/cuit-input";
import { ArcaPadronBadge, ValidarCuitButton, padronSnapshot } from "./ValidarCuitButton";
import { ArcaApiError, consultarPadron, emitirFactura, newRequestId } from "@/lib/arca/api";
import { ArcaObservaciones } from "./ArcaObservaciones";
import {
  MAX_CONCEPTO_LEN,
  buildSingleItem,
  buildTotalItems,
  invoicedNet,
  listInvoiceablePayments,
  normalizeConcepto,
  round2,
  splitIva,
  summarizeLines,
} from "@/lib/arca/amounts";
import {
  CONDICION_FISCAL,
  DOC_TIPO,
  LEYENDA_MONOTRIBUTO,
  LEYENDA_TRANSPARENCIA,
  leyendasFor,
} from "@/lib/arca/constants";
import { downloadArcaInvoicePdf } from "@/lib/arca/pdf";
import { cleanCuit, formatCuit, isValidCuitChecksum } from "@/lib/cuit";
import { taxConditionOptions } from "@/lib/taxCondition";
import { cn, formatDate, formatearPrecio } from "@/lib/utils";
import { PAYMENT_METHOD_LABELS, EPaymentMethod } from "@/types/sale";
import { EClientStatus, EClientTaxCondition, TClient } from "@/types/client";
import { useAuditLog } from "@/hooks/useAuditLog";
import { linkClientToSale } from "@/lib/sales";
import { isDeleted } from "@/lib/softDelete";
import type {
  TArcaAlcance,
  TArcaInvoice,
  TArcaPadronSnapshot,
  TArcaReceptorOrigen,
  TArcaSource,
} from "@/types/arca";

/** Revalidar en ARCA si la última consulta tiene más de 30 días. */
const PADRON_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

type TReceptorOption = {
  key: string;
  label: string;
  origen: TArcaReceptorOrigen;
  razonIndex?: number;
  docTipo: number;
  docNro: string;
  razonSocial: string;
  condicion?: EClientTaxCondition;
  domicilio: string;
  padron?: TArcaPadronSnapshot;
};

type TForm = {
  optionKey: string;
  docTipo: number;
  docNro: string;
  razonSocial: string;
  condicion?: EClientTaxCondition;
  domicilio: string;
  padron?: TArcaPadronSnapshot;
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  source: TArcaSource;
  /** Orden o venta tal como viene de Firestore (con id). */
  doc: Record<string, any> & { id: string };
  /** Ficha del cliente (para sus razones sociales y condición IVA). */
  client?: TClient | null;
  /**
   * Fichas para buscar a quién facturar cuando la venta se cargó sin cliente.
   * El cliente elegido queda vinculado a la venta al emitir.
   */
  clients?: TClient[];
  onEmitted?: (invoice: TArcaInvoice) => void;
  /** Se vinculó un cliente a la venta (para que quien guarda una copia local la actualice). */
  onClientLinked?: (client: TClient) => void;
  /**
   * Venta todavía sin guardar: se registra recién al confirmar la emisión, con
   * el cliente elegido en el buscador ya cargado. Devuelve el id de la venta.
   */
  registerDoc?: (client: TClient | null) => Promise<string>;
};

const CF_KEY = "cf";
const MANUAL_KEY = "manual";

function buildReceptorOptions(doc: Props["doc"], client?: TClient | null): TReceptorOption[] {
  const options: TReceptorOption[] = [];
  const docCuit = cleanCuit(doc.cuit);
  const clientCuit = cleanCuit(client?.cuit);
  const clientName = client?.businessName || client?.name || doc.clientName || "";

  if (docCuit && docCuit !== clientCuit) {
    options.push({
      key: "documento",
      label: `Datos ${doc.number ? `del documento N° ${doc.number}` : "del documento"} · ${formatCuit(docCuit)}`,
      origen: "documento",
      docTipo: DOC_TIPO.CUIT,
      docNro: docCuit,
      razonSocial: doc.clientName || clientName,
      condicion: client?.taxCondition,
      domicilio: doc.direccion || client?.address || "",
    });
  }
  if (client) {
    const dni = String(client.dni || "").replace(/\D/g, "");
    options.push({
      key: "cliente",
      label: `${clientName || "Cliente"}${clientCuit ? ` · ${formatCuit(clientCuit)}` : dni ? ` · DNI ${dni}` : ""}`,
      origen: "cliente",
      docTipo: clientCuit ? DOC_TIPO.CUIT : dni ? DOC_TIPO.DNI : DOC_TIPO.CONSUMIDOR_FINAL,
      docNro: clientCuit || dni,
      razonSocial: clientName,
      // Sin CUIT no puede llevar Factura A: si la ficha no dice otra cosa, es consumidor final.
      condicion: client.taxCondition ?? (clientCuit ? undefined : EClientTaxCondition.CONSUMIDOR_FINAL),
      domicilio: client.address || doc.direccion || "",
      padron: client.arcaPadron,
    });
    (client.razonesSociales || []).forEach((rs, i) => {
      const cuit = cleanCuit(rs.cuit);
      options.push({
        key: `rs-${i}`,
        label: `${rs.razonSocial}${cuit ? ` · ${formatCuit(cuit)}` : ""}`,
        origen: "razonSocialAlt",
        razonIndex: i,
        docTipo: cuit ? DOC_TIPO.CUIT : DOC_TIPO.CONSUMIDOR_FINAL,
        docNro: cuit,
        razonSocial: rs.razonSocial,
        condicion: rs.taxCondition,
        domicilio: rs.domicilio || "",
        padron: rs.arcaPadron,
      });
    });
  } else if (docCuit) {
    options.push({
      key: "documento",
      label: `${doc.clientName || "Datos del documento"} · ${formatCuit(docCuit)}`,
      origen: "documento",
      docTipo: DOC_TIPO.CUIT,
      docNro: docCuit,
      razonSocial: doc.clientName || "",
      domicilio: doc.direccion || "",
    });
  }
  options.push({
    key: CF_KEY,
    label: "Consumidor final · Factura B",
    origen: "manual",
    docTipo: DOC_TIPO.CONSUMIDOR_FINAL,
    docNro: "",
    razonSocial: "",
    condicion: EClientTaxCondition.CONSUMIDOR_FINAL,
    domicilio: "",
  });
  options.push({
    key: MANUAL_KEY,
    label: "Otro CUIT o DNI",
    origen: "manual",
    docTipo: DOC_TIPO.CUIT,
    docNro: "",
    razonSocial: "",
    domicilio: "",
  });
  return options;
}

function formFromOption(o: TReceptorOption): TForm {
  return {
    optionKey: o.key,
    docTipo: o.docTipo,
    docNro: o.docNro,
    razonSocial: o.razonSocial,
    condicion: o.condicion,
    domicilio: o.domicilio,
    padron: o.padron,
  };
}

const padronIsFresh = (p?: TArcaPadronSnapshot) =>
  !!p?.validatedAt && Date.now() - new Date(p.validatedAt).getTime() < PADRON_MAX_AGE_MS;

/** La venta no tiene cliente: se puede buscar uno al facturar. */
const saleHasNoClient = (doc: Props["doc"], client?: TClient | null) => !doc.clientId && !doc.client && !client;

export function EmitirFacturaDialog({
  open,
  onOpenChange,
  source,
  doc,
  client,
  clients,
  onEmitted,
  onClientLinked,
  registerDoc,
}: Props) {
  const { data: user } = useUser();
  const firestore = useFirestore();
  const { logEvent } = useAuditLog();
  // Cliente elegido con el buscador (solo ventas sin cliente).
  const [pickedClient, setPickedClient] = useState<TClient | null>(null);
  const effectiveClient = pickedClient ?? client ?? null;
  const options = useMemo(() => buildReceptorOptions(doc, effectiveClient), [doc, effectiveClient]);
  const [form, setForm] = useState<TForm>(() => formFromOption(options[0]));
  const [padronNote, setPadronNote] = useState<string | null>(null);
  const [padronError, setPadronError] = useState<string | null>(null);
  const [autoValidating, setAutoValidating] = useState(false);
  // Se fija al abrir: al vincular el cliente la venta deja de estar "sin cliente".
  const [canPick, setCanPick] = useState(false);
  /** El usuario ya tocó el receptor: no se le pisa si la ficha llega tarde. */
  const receptorTouchedRef = useRef(false);
  const linkedClientIdRef = useRef<string | null>(null);

  const total = round2(Number(source === "sale" ? doc.finalTotal ?? doc.total : doc.total) || 0);
  const facturado = invoicedNet(doc.facturas);
  const pendiente = Math.max(0, round2(total - facturado));
  const payments = useMemo(() => (source === "order" ? listInvoiceablePayments(doc) : []), [doc, source]);
  const freePayments = payments.filter((p) => !p.arcaInvoiceId);

  const defaultAlcance: TArcaAlcance =
    freePayments.length > 0 ? "pago" : facturado > 0.009 ? "saldo" : "total";
  const [alcance, setAlcance] = useState<TArcaAlcance>(defaultAlcance);
  const [pagoKeys, setPagoKeys] = useState<string[]>([]);
  const [montoLibre, setMontoLibre] = useState(0);
  const [descripcion, setDescripcion] = useState("");
  /** Alcance "total": reemplazar el detalle de ítems por un concepto escrito a mano. */
  const [conceptoPropio, setConceptoPropio] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [emitting, setEmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emitted, setEmitted] = useState<TArcaInvoice | null>(null);
  const requestIdRef = useRef<string>(newRequestId());
  // Venta sin guardar (registerDoc): id con el que quedó registrada al emitir.
  const registeredIdRef = useRef<string | null>(null);
  const [registeredId, setRegisteredId] = useState<string | null>(null);
  const draft = !!registerDoc && !registeredId;

  // Reset al abrir.
  useEffect(() => {
    if (!open) return;
    setPickedClient(null);
    setCanPick(source === "sale" && !!clients && saleHasNoClient(doc, client));
    receptorTouchedRef.current = false;
    linkedClientIdRef.current = null;
    setForm(formFromOption(buildReceptorOptions(doc, client)[0]));
    setPadronNote(null);
    setPadronError(null);
    setAlcance(defaultAlcance);
    setPagoKeys(freePayments.length === 1 ? [freePayments[0].key] : []);
    setMontoLibre(0);
    setDescripcion("");
    setConceptoPropio(false);
    setConfirming(false);
    setError(null);
    setEmitted(null);
    requestIdRef.current = newRequestId();
    registeredIdRef.current = null;
    setRegisteredId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // La ficha del cliente puede llegar después de abrir (carga de Firestore):
  // se vuelve a proponer el receptor, salvo que el usuario ya lo haya cambiado.
  useEffect(() => {
    if (!open || emitted || receptorTouchedRef.current || pickedClient) return;
    setForm(formFromOption(buildReceptorOptions(doc, client)[0]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client?.id]);

  const label = source === "order" ? "Orden" : "Venta";
  const docNumber = doc.number ? String(doc.number) : doc.id;
  const lines: any[] = Array.isArray(doc.items) ? doc.items : [];
  const defaultDesc = `Pago a cuenta ${label} N° ${docNumber}${lines.length ? ` – ${summarizeLines(lines)}` : ""}`;

  const monto = (() => {
    switch (alcance) {
      case "total":
        return total;
      case "saldo":
        return pendiente;
      case "pago":
        return round2(payments.filter((p) => pagoKeys.includes(p.key)).reduce((s, p) => s + p.amount, 0));
      case "libre":
        return round2(montoLibre);
    }
  })();
  const concepto = normalizeConcepto(descripcion);
  const items =
    alcance === "total"
      ? conceptoPropio && concepto
        ? buildSingleItem(concepto, total)
        : buildTotalItems(lines, total)
      : buildSingleItem(concepto || (alcance === "saldo" ? `Saldo ${label} N° ${docNumber}` : defaultDesc), monto);
  const { neto, iva } = splitIva(monto);
  const fiscal = form.condicion ? CONDICION_FISCAL[form.condicion] : null;
  const leyendas = form.condicion ? leyendasFor(form.condicion) : [];

  const applyPadron = (snapshot: TArcaPadronSnapshot) => {
    setPadronError(null);
    setForm((prev) => {
      // Solo se avisa la diferencia contra una ficha guardada, no contra lo tipeado.
      const deFicha = prev.optionKey !== CF_KEY && prev.optionKey !== MANUAL_KEY;
      if (deFicha && prev.condicion && prev.condicion !== snapshot.condicion) {
        setPadronNote(
          `ARCA informa ${CONDICION_FISCAL[snapshot.condicion].label}; en la ficha figuraba ${CONDICION_FISCAL[prev.condicion].label}. Se usa la de ARCA.`,
        );
      } else {
        setPadronNote(null);
      }
      return {
        ...prev,
        razonSocial: snapshot.razonSocial || prev.razonSocial,
        domicilio: snapshot.domicilio || prev.domicilio,
        condicion: snapshot.condicion,
        padron: snapshot,
      };
    });
  };

  const selectedOption = options.find((o) => o.key === form.optionKey);
  const cacheTarget =
    effectiveClient?.id && selectedOption && cleanCuit(form.docNro) === cleanCuit(selectedOption.docNro)
      ? selectedOption.origen === "cliente"
        ? { clientId: effectiveClient.id }
        : selectedOption.origen === "razonSocialAlt"
        ? { clientId: effectiveClient.id, razonIndex: selectedOption.razonIndex ?? null }
        : undefined
      : undefined;

  /** El cliente elegido con el buscador es a quien se factura: queda vinculado a la venta. */
  const clientToLink =
    pickedClient && (selectedOption?.origen === "cliente" || selectedOption?.origen === "razonSocialAlt")
      ? pickedClient
      : null;

  const clientOptions = useMemo<AutocompleteOption[]>(
    () =>
      canPick
        ? (clients || [])
            .filter((c) => !isDeleted(c) && c.status !== EClientStatus.INACTIVE)
            .map((c) => ({
              id: c.id,
              label: c.businessName && c.businessName !== c.name ? `${c.name} · ${c.businessName}` : c.name,
              sublabel: c.cuit ? formatCuit(cleanCuit(c.cuit)) : undefined,
            }))
            .sort((a, b) => a.label.localeCompare(b.label, "es"))
        : [],
    [canPick, clients],
  );

  const pickClient = (id: string) => {
    const picked = (clients || []).find((c) => c.id === id) ?? null;
    receptorTouchedRef.current = true;
    setPickedClient(picked);
    const next = buildReceptorOptions(doc, picked);
    setForm(formFromOption((picked && next.find((o) => o.key === "cliente")) || next[0]));
    setPadronNote(null);
    setPadronError(null);
    setConfirming(false);
  };

  /** Cambio hecho a mano en los datos del receptor. */
  const editForm = (patch: Partial<TForm> | ((prev: TForm) => TForm)) => {
    receptorTouchedRef.current = true;
    setConfirming(false);
    setForm((prev) => (typeof patch === "function" ? patch(prev) : { ...prev, ...patch }));
  };

  // Validación automática en el padrón si la consulta guardada está vencida.
  useEffect(() => {
    if (!open || form.docTipo !== DOC_TIPO.CUIT || !isValidCuitChecksum(form.docNro)) return;
    if (padronIsFresh(form.padron)) return;
    let cancelled = false;
    setAutoValidating(true);
    setPadronError(null);
    consultarPadron(user, form.docNro, cacheTarget)
      .then((r) => {
        if (!cancelled) applyPadron(padronSnapshot(r));
      })
      .catch((e) => {
        if (!cancelled) setPadronError(e instanceof Error ? e.message : "No se pudo consultar ARCA");
      })
      .finally(() => !cancelled && setAutoValidating(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, form.optionKey, form.docTipo, form.docNro]);

  // Bloqueos antes de emitir.
  const blockers: string[] = [];
  if (form.docTipo === DOC_TIPO.CUIT && !form.docNro) {
    // Todavía no se cargó a quién: un solo aviso en vez de uno por cada dato que falta.
    blockers.push(canPick ? "Buscá el cliente o cargá su CUIT" : "Cargá el CUIT de quien recibe la factura");
  } else {
    if (!form.condicion) blockers.push("Falta la condición frente al IVA del receptor");
    if (fiscal?.requiresCuit && form.docTipo !== DOC_TIPO.CUIT)
      blockers.push(`${fiscal.label} lleva Factura A: requiere CUIT`);
    if (form.docTipo === DOC_TIPO.CUIT && !isValidCuitChecksum(form.docNro)) blockers.push("El CUIT no es válido");
    if (form.docTipo === DOC_TIPO.DNI && !/^\d{7,8}$/.test(form.docNro)) blockers.push("El DNI no es válido");
    if (form.docTipo === DOC_TIPO.CONSUMIDOR_FINAL && form.condicion !== EClientTaxCondition.CONSUMIDOR_FINAL)
      blockers.push("Sin documento solo se puede facturar a consumidor final");
    if (form.docTipo !== DOC_TIPO.CONSUMIDOR_FINAL && !form.razonSocial.trim())
      blockers.push("Falta la razón social / nombre");
  }
  if (alcance === "total" && conceptoPropio && !concepto)
    blockers.push("Escribí el concepto de la factura o destildá «Cambiar el concepto»");
  if (monto <= 0) blockers.push(alcance === "pago" ? "Elegí al menos un pago" : "El monto tiene que ser mayor a cero");
  if (monto > pendiente + 0.009)
    blockers.push(`El monto supera lo pendiente de facturar (${formatearPrecio(pendiente)})`);
  if (alcance === "total" && facturado > 0.009) blockers.push("Ya hay facturas: facturá el saldo o un monto libre");
  const warnings: string[] = [];
  if (form.padron && form.padron.estadoClave && form.padron.estadoClave.toUpperCase() !== "ACTIVO")
    warnings.push(`ARCA informa la clave fiscal del receptor como ${form.padron.estadoClave}`);
  if (!doc.applyIVA && alcance === "total")
    warnings.push("Esta operación no tenía el IVA desglosado: el total se toma como precio final con IVA incluido.");

  const emit = async () => {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setEmitting(true);
    setError(null);
    try {
      let sourceId = doc.id;
      if (registerDoc) {
        // La venta se guarda una sola vez, aunque la factura se reintente.
        if (!registeredIdRef.current) {
          try {
            registeredIdRef.current = await registerDoc(clientToLink);
          } catch (e) {
            throw new Error(
              `No se pudo registrar la venta${e instanceof Error && e.message ? `: ${e.message}` : ""}. No se emitió ninguna factura.`,
            );
          }
          setRegisteredId(registeredIdRef.current);
          if (clientToLink) {
            // Se guardó con el cliente adentro: no hace falta vincularlo después.
            linkedClientIdRef.current = clientToLink.id;
            onClientLinked?.(clientToLink);
          }
        }
        sourceId = registeredIdRef.current;
      }
      if (clientToLink && linkedClientIdRef.current !== clientToLink.id) {
        const linked = await linkClientToSale(firestore, logEvent, sourceId, clientToLink);
        if (!linked) {
          throw new Error("La venta ya tiene otro cliente asignado. Cerrá este cuadro y volvé a abrirlo.");
        }
        linkedClientIdRef.current = clientToLink.id;
        onClientLinked?.(clientToLink);
      }
      const invoice = await emitirFactura(user, {
        requestId: requestIdRef.current,
        source,
        sourceId,
        receptor: {
          docTipo: form.docTipo,
          docNro: form.docTipo === DOC_TIPO.CONSUMIDOR_FINAL ? "0" : form.docNro,
          razonSocial: form.razonSocial,
          condicion: form.condicion!,
          domicilio: form.domicilio,
          origen: selectedOption?.origen || "manual",
        },
        alcance,
        ...(alcance === "pago" ? { pagoKeys } : {}),
        ...(alcance === "libre" ? { monto } : {}),
        ...((alcance !== "total" || conceptoPropio) && concepto ? { descripcion: concepto } : {}),
      });
      setEmitted(invoice);
      onEmitted?.(invoice);
      toast.success(`Factura ${invoice.letra} ${invoice.numeroFormateado} autorizada`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "No se pudo emitir la factura";
      setError(msg);
      // Rechazo definitivo: el próximo intento es un comprobante nuevo.
      // Error transitorio (sin respuesta de ARCA): se reintenta con el mismo id.
      if (e instanceof ArcaApiError && e.status !== 502 && e.status !== 409) requestIdRef.current = newRequestId();
    } finally {
      setEmitting(false);
      setConfirming(false);
    }
  };

  const downloadPdf = async () => {
    if (!emitted) return;
    try {
      await downloadArcaInvoicePdf(emitted);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo generar el PDF");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !emitting && onOpenChange(o)}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Receipt className="h-5 w-5" />
            Emitir factura en ARCA
          </DialogTitle>
          <DialogDescription>
            {draft
              ? `${label} nueva · ${formatearPrecio(total)} · se registra al emitir la factura`
              : `${label} N° ${docNumber} · Facturado ${formatearPrecio(facturado)} de ${formatearPrecio(total)}`}
          </DialogDescription>
        </DialogHeader>

        {emitted ? (
          <div className="space-y-4 py-2">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 flex gap-3">
              <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0" />
              <div className="text-sm space-y-1">
                <p className="font-semibold text-emerald-900">
                  Factura {emitted.letra} {emitted.numeroFormateado} autorizada
                </p>
                <p className="text-emerald-800">
                  {emitted.receptor.razonSocial} · {formatearPrecio(emitted.impTotal)}
                </p>
                <p className="text-emerald-800">
                  CAE {emitted.cae} · vence {emitted.caeVto?.split("-").reverse().join("/")}
                </p>
                {emitted.environment !== "produccion" && (
                  <p className="text-amber-700 font-medium">Homologación: comprobante de prueba sin validez fiscal.</p>
                )}
              </div>
            </div>
            <ArcaObservaciones invoice={emitted} />
            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Cerrar
              </Button>
              <Button onClick={downloadPdf}>
                <FileDown className="h-4 w-4 mr-1.5" />
                Descargar PDF
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-5 py-1">
            {/* ¿A quién? */}
            <section className="space-y-3">
              <h4 className="text-sm font-semibold">¿A quién se factura?</h4>
              {canPick && (
                <div className="space-y-1.5">
                  <Label>Cliente</Label>
                  <ProductAutocomplete
                    options={clientOptions}
                    value={pickedClient?.id ?? ""}
                    onChange={pickClient}
                    placeholder="Buscar un cliente por nombre o CUIT"
                  />
                  <p className="text-xs text-muted-foreground">
                    {clientToLink
                      ? `Al emitir, la venta queda vinculada a ${clientToLink.name}.`
                      : "La venta no tiene cliente. Para Factura A buscalo acá, o elegí «Otro CUIT o DNI» y cargá su CUIT."}
                  </p>
                </div>
              )}
              <Select
                value={form.optionKey}
                onValueChange={(key) => {
                  const o = options.find((x) => x.key === key);
                  if (o) {
                    receptorTouchedRef.current = true;
                    setForm(formFromOption(o));
                    setPadronNote(null);
                    setPadronError(null);
                    setConfirming(false);
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {options.map((o) => (
                    <SelectItem key={o.key} value={o.key}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Documento</Label>
                  <div className="flex gap-2">
                    <Select
                      value={String(form.docTipo)}
                      onValueChange={(v) => editForm({ docTipo: Number(v), docNro: "", padron: undefined })}
                    >
                      <SelectTrigger className="w-36 shrink-0">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={String(DOC_TIPO.CUIT)}>CUIT</SelectItem>
                        <SelectItem value={String(DOC_TIPO.DNI)}>DNI</SelectItem>
                        <SelectItem value={String(DOC_TIPO.CONSUMIDOR_FINAL)}>Sin identificar</SelectItem>
                      </SelectContent>
                    </Select>
                    {form.docTipo === DOC_TIPO.CUIT ? (
                      <CuitInput
                        value={form.docNro}
                        onValueChange={(d) => editForm({ docNro: d, padron: undefined })}
                      />
                    ) : form.docTipo === DOC_TIPO.DNI ? (
                      <Input
                        value={form.docNro}
                        inputMode="numeric"
                        maxLength={8}
                        placeholder="DNI"
                        onChange={(e) => editForm({ docNro: e.target.value.replace(/\D/g, "") })}
                      />
                    ) : (
                      <Input value="Consumidor final" disabled />
                    )}
                  </div>
                  {form.docTipo === DOC_TIPO.CUIT && (
                    <div className="flex items-center gap-2 flex-wrap">
                      <ValidarCuitButton
                        cuit={form.docNro}
                        cache={cacheTarget}
                        onResult={(r) => applyPadron(padronSnapshot(r))}
                        onError={setPadronError}
                      />
                      {autoValidating ? (
                        <span className="text-xs text-muted-foreground flex items-center gap-1">
                          <Loader2 className="h-3 w-3 animate-spin" /> Consultando ARCA…
                        </span>
                      ) : (
                        <ArcaPadronBadge snapshot={form.padron} />
                      )}
                    </div>
                  )}
                  {form.docTipo === DOC_TIPO.CUIT && padronError && !autoValidating && (
                    <p className="text-xs text-red-700">No se pudo validar en ARCA: {padronError}</p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label>Condición frente al IVA</Label>
                  <Select
                    value={form.condicion ?? "none"}
                    onValueChange={(v) =>
                      editForm((p) => {
                        const condicion = v === "none" ? undefined : (v as EClientTaxCondition);
                        // Consumidor final sin CUIT cargado: lo normal es facturar sin identificar al comprador.
                        const sinIdentificar =
                          condicion === EClientTaxCondition.CONSUMIDOR_FINAL &&
                          p.docTipo === DOC_TIPO.CUIT &&
                          !p.docNro;
                        return { ...p, condicion, ...(sinIdentificar ? { docTipo: DOC_TIPO.CONSUMIDOR_FINAL } : {}) };
                      })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Seleccionar" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Sin definir</SelectItem>
                      {taxConditionOptions.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label} · {opt.invoice}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Razón social / Nombre</Label>
                  <Input
                    value={form.razonSocial}
                    onChange={(e) => editForm({ razonSocial: e.target.value })}
                    placeholder={form.docTipo === DOC_TIPO.CONSUMIDOR_FINAL ? "Consumidor Final" : ""}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Domicilio</Label>
                  <Input
                    value={form.domicilio}
                    onChange={(e) => editForm({ domicilio: e.target.value })}
                  />
                </div>
              </div>
              {padronNote && (
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1.5">
                  {padronNote}
                </p>
              )}
            </section>

            {/* ¿Cuánto? */}
            <section className="space-y-3 border-t pt-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold">¿Qué se factura?</h4>
                <span className="text-xs text-muted-foreground">
                  Pendiente de facturar: <b>{formatearPrecio(pendiente)}</b>
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    source === "order" && payments.length > 0 ? ["pago", "Un pago registrado"] : null,
                    ["saldo", "Lo pendiente"],
                    facturado <= 0.009 ? ["total", "El total con detalle"] : null,
                    ["libre", "Monto libre"],
                  ].filter(Boolean) as [TArcaAlcance, string][]
                ).map(([value, text]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      setAlcance(value);
                      setConfirming(false);
                    }}
                    className={cn(
                      "rounded-full border px-3 py-1 text-sm transition-colors",
                      alcance === value
                        ? "border-blue-600 bg-blue-600 text-white"
                        : "border-slate-200 bg-white hover:bg-slate-50",
                    )}
                  >
                    {text}
                  </button>
                ))}
              </div>

              {alcance === "pago" && (
                <div className="rounded-md border divide-y">
                  {payments.map((p) => {
                    const invoiced = !!p.arcaInvoiceId;
                    const checked = pagoKeys.includes(p.key);
                    return (
                      <label
                        key={p.key}
                        className={cn(
                          "flex items-center gap-3 px-3 py-2 text-sm",
                          invoiced ? "opacity-60" : "cursor-pointer hover:bg-slate-50",
                        )}
                      >
                        <Checkbox
                          checked={checked}
                          disabled={invoiced}
                          onCheckedChange={(c) => {
                            setConfirming(false);
                            setPagoKeys((prev) => (c ? [...prev, p.key] : prev.filter((k) => k !== p.key)));
                          }}
                        />
                        <span className="w-20 text-muted-foreground">{formatDate(p.date ?? doc.createdAt)}</span>
                        <span className="flex-1">
                          {p.type === "seña" ? "Seña" : "Pago"} ·{" "}
                          {PAYMENT_METHOD_LABELS[p.method as EPaymentMethod] || String(p.method)}
                        </span>
                        <span className="font-medium">{formatearPrecio(p.amount)}</span>
                        {invoiced && (
                          <span className="text-xs rounded bg-emerald-100 text-emerald-800 px-1.5 py-0.5">Facturado</span>
                        )}
                      </label>
                    );
                  })}
                </div>
              )}

              {alcance === "libre" && (
                <div className="space-y-1.5 max-w-xs">
                  <Label>Monto (IVA incluido)</Label>
                  <MoneyInput value={montoLibre} onValueChange={(n) => setMontoLibre(n)} placeholder="0" />
                </div>
              )}

              {alcance === "total" && (
                <div className="space-y-2">
                  <div className="rounded-md border divide-y text-sm max-h-44 overflow-y-auto">
                    {items.map((it, i) => (
                      <div key={i} className="flex items-start gap-3 px-3 py-1.5">
                        <span className="w-8 shrink-0 text-muted-foreground tabular-nums">{it.cantidad}</span>
                        <span className="flex-1 min-w-0 whitespace-pre-wrap break-words">{it.descripcion}</span>
                        <span className="shrink-0 tabular-nums">{formatearPrecio(it.subtotal)}</span>
                      </div>
                    ))}
                  </div>
                  <label className="flex items-center gap-2 text-sm cursor-pointer w-fit">
                    <Checkbox
                      checked={conceptoPropio}
                      onCheckedChange={(c) => {
                        setConceptoPropio(!!c);
                        setConfirming(false);
                      }}
                    />
                    Cambiar el concepto
                  </label>
                </div>
              )}

              {(alcance !== "total" || conceptoPropio) && (
                <div className="space-y-1.5">
                  <Label>{alcance === "total" ? "Concepto de la factura" : "Descripción en la factura"}</Label>
                  <Textarea
                    value={descripcion}
                    onChange={(e) => {
                      setDescripcion(e.target.value);
                      setConfirming(false);
                    }}
                    maxLength={MAX_CONCEPTO_LEN}
                    rows={alcance === "total" ? 3 : 2}
                    className="min-h-0"
                    placeholder={
                      alcance === "total"
                        ? "Ej.: Banderas y accesorios"
                        : alcance === "saldo"
                        ? `Saldo ${label} N° ${docNumber}`
                        : defaultDesc
                    }
                  />
                  <p className="text-xs text-muted-foreground flex justify-between gap-3">
                    <span>
                      {alcance === "total"
                        ? "Reemplaza el detalle de ítems: la factura sale con una sola línea por el total."
                        : "Si lo dejás vacío se usa el texto sugerido."}
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {descripcion.length}/{MAX_CONCEPTO_LEN}
                    </span>
                  </p>
                </div>
              )}
            </section>

            {/* Revisión */}
            <section className="space-y-2 border-t pt-4">
              <div className="rounded-lg bg-slate-50 border p-3 text-sm space-y-1">
                <div className="flex justify-between">
                  <span className="font-semibold">
                    {fiscal ? `Factura ${fiscal.letra}` : "Factura —"}
                    {form.condicion === EClientTaxCondition.MONOTRIBUTO && " (receptor monotributista)"}
                  </span>
                  <span className="text-muted-foreground">{items.length} línea{items.length === 1 ? "" : "s"}</span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>Neto gravado</span>
                  <span>{formatearPrecio(neto)}</span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>IVA 21%</span>
                  <span>{formatearPrecio(iva)}</span>
                </div>
                <div className="flex justify-between font-semibold text-base">
                  <span>Total</span>
                  <span>{formatearPrecio(monto)}</span>
                </div>
                {leyendas.includes(LEYENDA_MONOTRIBUTO) && (
                  <p className="text-xs text-slate-600 pt-1">Lleva la leyenda de la RG 5003 (Ley 27.618).</p>
                )}
                {leyendas.includes(LEYENDA_TRANSPARENCIA) && (
                  <p className="text-xs text-slate-600 pt-1">
                    Lleva la leyenda de Transparencia Fiscal con IVA contenido {formatearPrecio(iva)}.
                  </p>
                )}
              </div>

              {[...blockers.map((b) => ({ b, kind: "block" })), ...warnings.map((b) => ({ b, kind: "warn" }))].map(
                ({ b, kind }) => (
                  <p
                    key={b}
                    className={cn(
                      "text-xs flex items-start gap-1.5 rounded px-2 py-1.5",
                      kind === "block" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800",
                    )}
                  >
                    <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                    {b}
                  </p>
                ),
              )}
              {error && (
                <p className="text-sm rounded border border-red-200 bg-red-50 text-red-800 px-3 py-2">{error}</p>
              )}
              {registerDoc && registeredId && (
                <p className="text-sm flex items-start gap-2 rounded border border-emerald-200 bg-emerald-50 text-emerald-800 px-3 py-2">
                  <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
                  La venta ya quedó registrada. Reintentá la factura o cerrá y facturala después desde la lista de ventas.
                </p>
              )}
            </section>

            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={emitting}>
                {registerDoc && registeredId ? "Facturar luego" : draft ? "Volver" : "Cancelar"}
              </Button>
              <Button
                onClick={emit}
                disabled={emitting || autoValidating || blockers.length > 0}
                className={confirming ? "bg-amber-600 hover:bg-amber-700" : ""}
              >
                {emitting ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                    Emitiendo…
                  </>
                ) : confirming ? (
                  `Confirmar: ${draft ? "registrar y emitir " : ""}Factura ${fiscal?.letra ?? ""} por ${formatearPrecio(monto)}`
                ) : draft ? (
                  "Registrar y emitir en ARCA"
                ) : (
                  "Emitir en ARCA"
                )}
              </Button>
            </DialogFooter>
            {confirming && (
              <p className="text-xs text-muted-foreground text-right -mt-2">
                {draft && "La venta se registra en este momento, junto con la factura. "}
                Una factura autorizada no se puede borrar: solo se anula con una nota de crédito.
              </p>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
