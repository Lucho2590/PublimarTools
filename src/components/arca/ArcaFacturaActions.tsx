"use client";

import { useEffect, useRef, useState } from "react";
import { useUser } from "reactfire";
import { Eye, FileDown, Loader2, MessageCircle, Share2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MoneyInput } from "@/components/ui/money-input";
import { ArcaApiError, emitirNotaCredito, getComprobante, newRequestId } from "@/lib/arca/api";
import { ArcaObservaciones } from "./ArcaObservaciones";
import { arcaInvoicePdfFile, downloadArcaInvoicePdf } from "@/lib/arca/pdf";
import { whatsappNumber } from "@/lib/phone";
import { cbteTipoLabel } from "@/lib/arca/constants";
import { round2 } from "@/lib/arca/amounts";
import { cn, formatearPrecio } from "@/lib/utils";
import type { TArcaInvoice } from "@/types/arca";
import type { TFactura } from "@/types/order";

/** Badge "ARCA · CAE" para una factura emitida por web service. */
export function ArcaBadge({ factura }: { factura: TFactura }) {
  if (!factura.arcaInvoiceId) return null;
  return (
    <span
      className="inline-flex items-center rounded bg-emerald-100 text-emerald-800 px-1.5 py-0.5 text-[11px] font-medium"
      title={factura.cae ? `CAE ${factura.cae}` : undefined}
    >
      ARCA{factura.cae ? ` · CAE ${factura.cae}` : ""}
    </span>
  );
}

/**
 * Número de una factura ARCA en una sola línea, para celdas de tabla. Al
 * tocarlo descarga el PDF. La letra va sin la palabra "Factura": la da el
 * encabezado de la columna.
 */
export function ArcaFacturaLink({ factura, className }: { factura: TFactura; className?: string }) {
  const { data: user } = useUser();
  const [loading, setLoading] = useState(false);
  if (!factura.arcaInvoiceId) return null;
  const letra = String(factura.tipo || "").replace(/^factura\s+/i, "");

  const pdf = async () => {
    setLoading(true);
    try {
      const inv = await getComprobante(user, factura.arcaInvoiceId!);
      await downloadArcaInvoicePdf(inv);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo generar el PDF");
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={pdf}
      disabled={loading}
      title={`${factura.tipo} ${factura.numero} · Descargar PDF`}
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-medium tabular-nums text-emerald-800 transition-colors hover:bg-emerald-100 disabled:opacity-60",
        className,
      )}
    >
      {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
      {letra} {factura.numero}
    </button>
  );
}

/** A quién se le manda la factura por WhatsApp (sale de la orden/venta). */
export type TArcaFacturaContacto = { name?: string | null; phone?: string | null };

type TArcaPdf = { inv: TArcaInvoice; file: File; url: string };

/**
 * Trae el comprobante y arma el PDF una sola vez mientras `enabled` (algún
 * diálogo abierto). Queda listo antes del click para que descargar, abrir
 * WhatsApp o compartir corran sin await y el navegador no los bloquee.
 */
function useArcaPdf(facturaId: string | undefined, enabled: boolean) {
  const { data: user } = useUser();
  const [pdf, setPdf] = useState<TArcaPdf | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || !facturaId || pdf) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const inv = await getComprobante(user, facturaId);
        const file = await arcaInvoicePdfFile(inv);
        if (!cancelled) setPdf({ inv, file, url: URL.createObjectURL(file) });
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "No se pudo generar el PDF");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, facturaId, user?.uid]);

  useEffect(() => () => {
    if (pdf) URL.revokeObjectURL(pdf.url);
  }, [pdf]);

  return { pdf, loading, error };
}

function saveFile(pdf: TArcaPdf) {
  const a = document.createElement("a");
  a.href = pdf.url;
  a.download = pdf.file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Vista previa, descargar PDF, enviar por WhatsApp y emitir nota de crédito para una factura ARCA. */
export function ArcaFacturaActions({
  factura,
  contacto,
  className,
}: {
  factura: TFactura;
  contacto?: TArcaFacturaContacto;
  className?: string;
}) {
  const { data: user } = useUser();
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [ncOpen, setNcOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [waOpen, setWaOpen] = useState(false);
  const shared = useArcaPdf(factura.arcaInvoiceId, previewOpen || waOpen);
  if (!factura.arcaInvoiceId) return null;

  const pdf = async () => {
    if (shared.pdf) return saveFile(shared.pdf);
    setLoadingPdf(true);
    try {
      const inv = await getComprobante(user, factura.arcaInvoiceId!);
      await downloadArcaInvoicePdf(inv);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo generar el PDF");
    } finally {
      setLoadingPdf(false);
    }
  };

  return (
    <div className={cn("flex gap-1", className)}>
      <Button type="button" size="sm" variant="outline" onClick={() => setPreviewOpen(true)} title="Ver factura">
        <Eye className="h-4 w-4" />
      </Button>
      <Button type="button" size="sm" variant="outline" onClick={pdf} disabled={loadingPdf} title="Descargar PDF">
        {loadingPdf ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => setWaOpen(true)}
        title="Enviar por WhatsApp"
        className="text-emerald-600 hover:text-emerald-700"
      >
        <MessageCircle className="h-4 w-4" />
      </Button>
      {factura.kind !== "nc" && (
        <>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setNcOpen(true)}
            title="Emitir nota de crédito"
            className="text-red-600 hover:text-red-700"
          >
            <Undo2 className="h-4 w-4" />
          </Button>
          <NotaCreditoDialog open={ncOpen} onOpenChange={setNcOpen} facturaId={factura.arcaInvoiceId} />
        </>
      )}
      <PreviewDialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        title={`${factura.tipo} ${factura.numero}`}
        {...shared}
        onWhatsapp={() => {
          setPreviewOpen(false);
          setWaOpen(true);
        }}
      />
      <WhatsappDialog
        open={waOpen}
        onOpenChange={setWaOpen}
        factura={factura}
        contacto={contacto}
        {...shared}
      />
    </div>
  );
}

function PreviewDialog({
  open,
  onOpenChange,
  title,
  pdf,
  loading,
  error,
  onWhatsapp,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  pdf: TArcaPdf | null;
  loading: boolean;
  error: string | null;
  onWhatsapp: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl h-[90vh] flex flex-col gap-3">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="flex-1 min-h-0 rounded border bg-slate-100 overflow-hidden">
          {pdf ? (
            <iframe src={pdf.url} title={title} className="h-full w-full" />
          ) : error ? (
            <p className="m-4 text-sm rounded border border-red-200 bg-red-50 text-red-800 px-3 py-2">{error}</p>
          ) : (
            loading && (
              <div className="h-full flex items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            )
          )}
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cerrar
          </Button>
          <Button
            variant="outline"
            onClick={onWhatsapp}
            disabled={!pdf}
            className="text-emerald-700 hover:text-emerald-800"
          >
            <MessageCircle className="h-4 w-4 mr-1.5" />
            Enviar por WhatsApp
          </Button>
          <Button onClick={() => pdf && saveFile(pdf)} disabled={!pdf}>
            <FileDown className="h-4 w-4 mr-1.5" />
            Descargar PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function WhatsappDialog({
  open,
  onOpenChange,
  factura,
  contacto,
  pdf,
  loading,
  error,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  factura: TFactura;
  contacto?: TArcaFacturaContacto;
  pdf: TArcaPdf | null;
  loading: boolean;
  error: string | null;
}) {
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [canShareFiles, setCanShareFiles] = useState(false);

  const messageTouched = useRef(false);

  // Al abrir: teléfono y saludo del contacto de la orden/venta (editables).
  useEffect(() => {
    if (!open) return;
    messageTouched.current = false;
    setPhone(contacto?.phone?.trim() || "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Sin nombre de contacto, el saludo usa la razón social de la factura, que
  // llega con el PDF: se rearma mientras no lo hayan editado a mano.
  useEffect(() => {
    if (!open || messageTouched.current) return;
    const nombre = contacto?.name?.trim() || pdf?.inv.receptor.razonSocial?.trim() || "";
    const que = factura.kind === "nc" ? "la nota de crédito" : "tu factura de compra";
    setMessage(`Hola${nombre ? ` ${nombre}` : ""}, te enviamos ${que}.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pdf]);

  useEffect(() => {
    setCanShareFiles(!!pdf && typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [pdf.file] }));
  }, [pdf]);

  const numero = whatsappNumber(phone);
  const waUrl = `https://wa.me/${numero}?text=${encodeURIComponent(message)}`;

  const downloadAndOpen = () => {
    if (!pdf) return;
    saveFile(pdf);
    window.open(waUrl, "_blank");
    toast.success("PDF descargado: adjuntalo en el chat con el clip 📎 o arrastrándolo");
    onOpenChange(false);
  };

  const share = async () => {
    if (!pdf) return;
    try {
      await navigator.share({ files: [pdf.file], text: message });
      onOpenChange(false);
    } catch (e) {
      // Cancelar la hoja de compartir no es un error.
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        toast.error("No se pudo compartir el PDF");
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Enviar por WhatsApp</DialogTitle>
          <DialogDescription>
            {factura.tipo} {factura.numero}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Teléfono</Label>
            <Input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Ej: 223 541-6600"
              inputMode="tel"
            />
            {!numero && (
              <p className="text-xs text-muted-foreground">
                Sin teléfono, WhatsApp te deja elegir el contacto.
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label>Mensaje</Label>
            <Textarea
              value={message}
              onChange={(e) => {
                messageTouched.current = true;
                setMessage(e.target.value);
              }}
              rows={3}
            />
          </div>

          {error && <p className="text-sm rounded border border-red-200 bg-red-50 text-red-800 px-3 py-2">{error}</p>}

          <p className={cn("text-xs text-muted-foreground", canShareFiles && "hidden md:block")}>
            Se descarga el PDF y se abre el chat con el mensaje. WhatsApp no deja adjuntar archivos desde un
            link: sumalo con el clip 📎 o arrastrándolo a la conversación.
          </p>
          {canShareFiles && (
            <p className="text-xs text-muted-foreground md:hidden">
              <b>Compartir PDF</b> manda el PDF con el mensaje: elegí WhatsApp y el contacto. <b>Abrir chat</b> va
              directo a la conversación, pero solo con el mensaje.
            </p>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            {canShareFiles && (
              <>
                <Button variant="outline" className="md:hidden" onClick={() => window.open(waUrl, "_blank")}>
                  <MessageCircle className="h-4 w-4 mr-1.5" />
                  Abrir chat
                </Button>
                <Button className="md:hidden bg-emerald-600 hover:bg-emerald-700" onClick={share} disabled={!pdf}>
                  <Share2 className="h-4 w-4 mr-1.5" />
                  Compartir PDF
                </Button>
              </>
            )}
            <Button
              onClick={downloadAndOpen}
              disabled={!pdf}
              className={cn("bg-emerald-600 hover:bg-emerald-700", canShareFiles && "hidden md:inline-flex")}
            >
              {loading ? (
                <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
              ) : (
                <MessageCircle className="h-4 w-4 mr-1.5" />
              )}
              Descargar PDF y abrir WhatsApp
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function NotaCreditoDialog({
  open,
  onOpenChange,
  facturaId,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  facturaId: string;
}) {
  const { data: user } = useUser();
  const [factura, setFactura] = useState<TArcaInvoice | null>(null);
  const [loading, setLoading] = useState(false);
  const [parcial, setParcial] = useState(false);
  const [monto, setMonto] = useState(0);
  const [motivo, setMotivo] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [emitting, setEmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emitted, setEmitted] = useState<TArcaInvoice | null>(null);
  const requestIdRef = useRef(newRequestId());

  useEffect(() => {
    if (!open) return;
    setParcial(false);
    setMonto(0);
    setMotivo("");
    setConfirming(false);
    setError(null);
    setEmitted(null);
    requestIdRef.current = newRequestId();
    setLoading(true);
    getComprobante(user, facturaId)
      .then(setFactura)
      .catch((e) => setError(e instanceof Error ? e.message : "No se pudo cargar la factura"))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, facturaId, user?.uid]);

  const restante = factura ? round2(factura.impTotal - (Number(factura.ncTotal) || 0)) : 0;
  // Con NCs previas, lo que queda se emite como ajuste (no como anulación con detalle).
  const esTotal = !parcial;
  const importe = esTotal ? restante : round2(monto);
  const letra = factura?.letra ?? "";
  const blocker = !factura
    ? null
    : factura.anulada
    ? "La factura ya está anulada"
    : importe <= 0
    ? "El monto tiene que ser mayor a cero"
    : importe > restante + 0.009
    ? `No puede superar ${formatearPrecio(restante)}`
    : null;

  const emit = async () => {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setEmitting(true);
    setError(null);
    try {
      const nc = await emitirNotaCredito(user, {
        requestId: requestIdRef.current,
        facturaId,
        ...(esTotal ? {} : { monto: importe }),
        ...(motivo.trim() ? { motivo: motivo.trim() } : {}),
      });
      setEmitted(nc);
      toast.success(`Nota de Crédito ${nc.letra} ${nc.numeroFormateado} autorizada`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo emitir la nota de crédito");
      if (e instanceof ArcaApiError && e.status !== 502 && e.status !== 409) requestIdRef.current = newRequestId();
    } finally {
      setEmitting(false);
      setConfirming(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !emitting && onOpenChange(o)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Nota de crédito {letra}</DialogTitle>
          <DialogDescription>
            {factura
              ? `${cbteTipoLabel(factura.cbteTipo)} ${factura.numeroFormateado} · ${factura.receptor.razonSocial}`
              : "Cargando factura…"}
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="py-8 flex justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : emitted ? (
          <div className="space-y-4">
            <p className="text-sm rounded border border-emerald-200 bg-emerald-50 text-emerald-900 px-3 py-2">
              Nota de Crédito {emitted.letra} {emitted.numeroFormateado} por {formatearPrecio(emitted.impTotal)}
              {" "}· CAE {emitted.cae}
            </p>
            <ArcaObservaciones invoice={emitted} />
            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Cerrar
              </Button>
              <Button
                onClick={() =>
                  downloadArcaInvoicePdf(emitted).catch((e) =>
                    toast.error(e instanceof Error ? e.message : "No se pudo generar el PDF"),
                  )
                }
              >
                <FileDown className="h-4 w-4 mr-1.5" />
                Descargar PDF
              </Button>
            </DialogFooter>
          </div>
        ) : factura ? (
          <div className="space-y-4">
            <div className="text-sm rounded bg-slate-50 border p-3 space-y-1">
              <div className="flex justify-between">
                <span>Total factura</span>
                <span>{formatearPrecio(factura.impTotal)}</span>
              </div>
              {Number(factura.ncTotal) > 0 && (
                <div className="flex justify-between text-muted-foreground">
                  <span>Notas de crédito previas</span>
                  <span>-{formatearPrecio(Number(factura.ncTotal))}</span>
                </div>
              )}
              <div className="flex justify-between font-semibold">
                <span>Disponible para acreditar</span>
                <span>{formatearPrecio(restante)}</span>
              </div>
            </div>

            <div className="flex gap-2">
              {[
                [false, Number(factura.ncTotal) > 0 ? "Todo lo disponible" : "Anular toda la factura"],
                [true, "Monto parcial"],
              ].map(([value, text]) => (
                <button
                  key={String(value)}
                  type="button"
                  onClick={() => {
                    setParcial(value as boolean);
                    setConfirming(false);
                  }}
                  className={cn(
                    "rounded-full border px-3 py-1 text-sm",
                    parcial === value ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 hover:bg-slate-50",
                  )}
                >
                  {text as string}
                </button>
              ))}
            </div>

            {parcial && (
              <div className="space-y-1.5">
                <Label>Monto (IVA incluido)</Label>
                <MoneyInput value={monto} onValueChange={setMonto} placeholder="0" />
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Motivo (opcional)</Label>
              <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej: error en el monto" />
            </div>

            {!parcial && !(Number(factura.ncTotal) > 0) && (
              <p className="text-xs text-muted-foreground">
                Anula la factura completa. Si incluía pagos de la orden, vuelven a quedar disponibles para facturar.
              </p>
            )}
            {blocker && <p className="text-xs rounded bg-red-50 text-red-700 px-2 py-1.5">{blocker}</p>}
            {error && <p className="text-sm rounded border border-red-200 bg-red-50 text-red-800 px-3 py-2">{error}</p>}

            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={emitting}>
                Cancelar
              </Button>
              <Button
                variant={confirming ? "destructive" : "default"}
                onClick={emit}
                disabled={emitting || !!blocker}
              >
                {emitting ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                    Emitiendo…
                  </>
                ) : confirming ? (
                  `Confirmar NC ${letra} por ${formatearPrecio(importe)}`
                ) : (
                  "Emitir nota de crédito"
                )}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          error && <p className="text-sm rounded border border-red-200 bg-red-50 text-red-800 px-3 py-2">{error}</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
