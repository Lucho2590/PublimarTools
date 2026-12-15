// Emisión de Factura A/B/M y Nota de Crédito A/B/M contra WSFEv1.
//
// Flujo (el mismo para facturas y NCs):
//   1. RESERVA DE LA OPERACIÓN. En una transacción sobre el documento (orden,
//      venta o factura a anular) se valida monto y receptor contando también
//      los comprobantes sin terminar, y se crea `arcaInvoices/{requestId}` en
//      "pending". Dos disparos simultáneos (doble clic, dos pestañas, un
//      reintento) no pueden facturar dos veces lo mismo. El requestId lo genera
//      el diálogo al abrirse: reintentar con el mismo id retoma el comprobante.
//   2. AUTORIZACIÓN (`processEmission`, reanudable). Con el lock de numeración
//      (ambiente + punto de venta + tipo) se corre `attemptAuthorize`: reserva
//      el número en el registro antes de enviar y, en cada reintento, primero
//      consulta ese número en ARCA. Los errores transitorios se reintentan
//      acá mismo; los que quedan los retoma `reconcile` (barrido o a mano).
//   3. APLICACIÓN (`applyAuthorized`, idempotente). El comprobante autorizado
//      se agrega a `facturas[]` de la orden y de la venta vinculada, y se
//      marcan los pagos incluidos (o se actualiza la factura, si es una NC).

// IVoucher choca con otro tipo homónimo en el barrel del SDK: se importa directo.
import type { IVoucher } from "@arcasdk/core/lib/domain/types/voucher.types";
import type { DocumentReference, DocumentSnapshot, Firestore } from "firebase-admin/firestore";
import { getFirestoreAdmin } from "@/lib/apiAuth";
import collections from "@/lib/collections";
import { cleanCuit, isValidCuitChecksum } from "@/lib/cuit";
import { EClientTaxCondition } from "@/types/client";
import type { TFactura, TPaymentHistory } from "@/types/order";
import type {
  TArcaAlcance,
  TArcaInvoice,
  TArcaItem,
  TArcaLetra,
  TArcaReceptor,
  TArcaReceptorOrigen,
  TArcaSource,
} from "@/types/arca";
import {
  DOWN_PAYMENT_KEY,
  MAX_CONCEPTO_LEN,
  buildSingleItem,
  buildTotalItems,
  invoicedNet,
  listInvoiceablePayments,
  normalizeConcepto,
  paymentKey,
  round2,
  splitIva,
  summarizeLines,
} from "../amounts";
import {
  CBTE_TIPO,
  CONDICION_FISCAL,
  DOC_TIPO,
  IVA_21,
  cbteTipoFor,
  cbteTipoLabel,
  formatNumeroComprobante,
  leyendasFor,
} from "../constants";
import { attemptAuthorize, type TAttemptResult, type TBillingPort } from "./authorize";
import { ARCA_INVOICES_COLLECTION, setFacturaM, type TEmisionContext } from "./config";
import { getArcaClient } from "./client";
import { ARCA_CODE, describeArcaError, hasCode } from "./errors";
import { withLock } from "./lock";

export class ArcaEmitError extends Error {
  constructor(message: string, readonly status: number = 400) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Saca los `undefined` (Firestore no los acepta). */
const clean = <T>(v: T): T => JSON.parse(JSON.stringify(v));

/** Fecha de hoy en Argentina (el servidor puede correr en UTC). */
function todayAR(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/** Lo que necesita la emisión: el contexto del emisor y el servicio de facturación de ARCA. */
export type TEmitClient = {
  ctx: TEmisionContext;
  billing: TBillingPort;
};

export type TEmitDeps = { db?: Firestore; client?: TEmitClient };

async function defaultClient(): Promise<TEmitClient> {
  const { arca, ctx } = await getArcaClient().catch((e) => {
    throw new ArcaEmitError(e instanceof Error ? e.message : String(e), 412);
  });
  return { ctx, billing: arca.electronicBillingService as unknown as TBillingPort };
}

// --------------------------------------------------------------------------
// Comprobantes sin terminar
// --------------------------------------------------------------------------

/** Una emisión "pending" más vieja que esto se da por muerta (la función dura 60 s como mucho). */
const RUNNING_WINDOW_MS = 90_000;

/** Sin CAE y sin rechazo definitivo: todavía puede terminar autorizado. */
const isOpen = (inv: Pick<TArcaInvoice, "status">) => inv.status === "pending" || inv.status === "error";

/** Hay un proceso emitiéndolo en este momento. */
const isRunning = (inv: Pick<TArcaInvoice, "status" | "updatedAt">) =>
  inv.status === "pending" && Date.now() - Date.parse(inv.updatedAt) < RUNNING_WINDOW_MS;

const money = (n: number) => n.toLocaleString("es-AR");

function assertRequestId(id: unknown): string {
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
    throw new ArcaEmitError("requestId inválido");
  }
  return id;
}

// --------------------------------------------------------------------------
// Documentos de origen (orden / venta) y su vinculado
// --------------------------------------------------------------------------

type TSourceDoc = Record<string, any> & { id: string };

type TLinkedDocs = {
  orderRef: DocumentReference | null;
  saleRef: DocumentReference | null;
  order: TSourceDoc | null;
  sale: TSourceDoc | null;
};

type TDocGetter = (ref: DocumentReference) => Promise<DocumentSnapshot>;

/** `get`: lectura directa o dentro de una transacción (`tx.get`). */
async function loadLinkedDocs(
  db: Firestore,
  ids: { orderId?: string | null; saleId?: string | null },
  get: TDocGetter = (ref) => ref.get(),
): Promise<TLinkedDocs> {
  let orderId = ids.orderId || null;
  let saleId = ids.saleId || null;
  let order: TSourceDoc | null = null;
  let sale: TSourceDoc | null = null;

  if (orderId) {
    const snap = await get(db.collection(collections.ORDERS).doc(orderId));
    if (snap.exists) {
      order = { id: snap.id, ...snap.data() };
      saleId = saleId || order.saleId || null;
    }
  }
  if (saleId) {
    const snap = await get(db.collection(collections.SALES).doc(saleId));
    if (snap.exists) {
      sale = { id: snap.id, ...snap.data() };
      if (!order && sale.orderId) {
        const o = await get(db.collection(collections.ORDERS).doc(sale.orderId));
        if (o.exists) order = { id: o.id, ...o.data() };
      }
    }
  }
  return {
    order,
    sale,
    orderRef: order ? db.collection(collections.ORDERS).doc(order.id) : null,
    saleRef: sale ? db.collection(collections.SALES).doc(sale.id) : null,
  };
}

function documentTotal(source: TArcaSource, doc: TSourceDoc): number {
  if (source === "sale") return round2(Number(doc.finalTotal ?? doc.total) || 0);
  return round2(Number(doc.total) || 0);
}

function clientIdOf(doc: TSourceDoc | null): string | null {
  if (!doc) return null;
  if (doc.clientId) return String(doc.clientId);
  if (typeof doc.client === "string") return doc.client;
  return doc.client?.id ? String(doc.client.id) : null;
}

// --------------------------------------------------------------------------
// Receptor
// --------------------------------------------------------------------------

export type TReceptorInput = {
  docTipo: number;
  docNro: string;
  razonSocial: string;
  condicion: EClientTaxCondition;
  domicilio?: string;
  origen: TArcaReceptorOrigen;
};

function normalizeReceptor(input: TReceptorInput, monto: number, umbralCF: number): TArcaReceptor {
  const fiscal = CONDICION_FISCAL[input?.condicion];
  if (!fiscal) throw new ArcaEmitError("Falta la condición frente al IVA del receptor");

  const docTipo = Number(input.docTipo);
  let docNro = String(input.docNro || "").replace(/\D/g, "");
  let razonSocial = String(input.razonSocial || "").trim();

  if (fiscal.requiresCuit && docTipo !== DOC_TIPO.CUIT) {
    throw new ArcaEmitError(`Para ${fiscal.label} la factura es A y requiere el CUIT del receptor`);
  }
  if (docTipo === DOC_TIPO.CUIT) {
    docNro = cleanCuit(docNro);
    if (!isValidCuitChecksum(docNro)) throw new ArcaEmitError("El CUIT del receptor no es válido");
  } else if (docTipo === DOC_TIPO.DNI) {
    if (!/^\d{7,8}$/.test(docNro)) throw new ArcaEmitError("El DNI del receptor no es válido (7 u 8 dígitos)");
  } else if (docTipo === DOC_TIPO.CONSUMIDOR_FINAL) {
    if (input.condicion !== EClientTaxCondition.CONSUMIDOR_FINAL) {
      throw new ArcaEmitError("Solo un consumidor final puede facturarse sin documento");
    }
    if (monto >= umbralCF) {
      throw new ArcaEmitError(
        `Desde ${umbralCF.toLocaleString("es-AR")} una factura a consumidor final exige identificar al comprador (DNI o CUIT)`,
      );
    }
    docNro = "0";
    razonSocial = razonSocial || "Consumidor Final";
  } else {
    throw new ArcaEmitError("Tipo de documento del receptor inválido");
  }
  if (!razonSocial) throw new ArcaEmitError("Falta la razón social / nombre del receptor");

  return {
    docTipo,
    docNro,
    razonSocial,
    condicion: input.condicion,
    condicionIvaReceptorId: fiscal.condicionIvaReceptorId,
    domicilio: String(input.domicilio || "").trim(),
    origen: input.origen || "manual",
  };
}

// --------------------------------------------------------------------------
// Persistencia
// --------------------------------------------------------------------------

const invoiceRef = (db: Firestore, id: string) => db.collection(ARCA_INVOICES_COLLECTION).doc(id);

const toInvoice = (snap: DocumentSnapshot): TArcaInvoice | null =>
  snap.exists ? ({ id: snap.id, ...snap.data() } as TArcaInvoice) : null;

async function loadInvoice(ref: DocumentReference): Promise<TArcaInvoice | null> {
  return toInvoice(await ref.get());
}

function facturaEntry(inv: TArcaInvoice): TFactura {
  return {
    id: `arca-${inv.id}`,
    tipo: cbteTipoLabel(inv.cbteTipo),
    numero: inv.numeroFormateado || "",
    fecha: inv.fecha,
    monto: inv.impTotal,
    arcaInvoiceId: inv.id,
    cae: inv.cae,
    kind: inv.kind,
    ...(inv.pagoKeys?.length ? { pagoKeys: inv.pagoKeys } : {}),
  };
}

/** Datos de factura que se escriben en una orden o venta al autorizar. */
function invoicedFields(doc: TSourceDoc, entry: TFactura) {
  const prev: TFactura[] = Array.isArray(doc.facturas) ? doc.facturas : [];
  const facturas = [...prev.filter((f) => f.id !== entry.id), entry];
  const first = facturas[0];
  return {
    facturas,
    isInvoiced: true,
    invoiceNumber: first.numero,
    invoiceType: first.tipo,
    invoiceDate: first.fecha ? new Date(`${first.fecha}T00:00:00`) : null,
    updatedAt: new Date(),
  };
}

/** Marca (o libera, con invoiceId = null) los pagos de la orden. */
function markPayments(
  order: TSourceDoc,
  invoiceId: string | null,
  match: { keys?: string[]; releaseInvoiceId?: string },
): { paymentHistory?: TPaymentHistory[]; downPaymentArcaInvoiceId?: string | null } {
  const updates: { paymentHistory?: TPaymentHistory[]; downPaymentArcaInvoiceId?: string | null } = {};
  const keys = new Set(match.keys || []);
  const history: TPaymentHistory[] = Array.isArray(order.paymentHistory) ? order.paymentHistory : [];
  let changed = false;
  const next = history.map((p, index) => {
    const hit = match.releaseInvoiceId
      ? p.arcaInvoiceId === match.releaseInvoiceId
      : keys.has(paymentKey(p, index));
    if (!hit) return p;
    changed = true;
    return {
      ...p,
      // La seña cargada al crear la orden no tiene id: se le asigna uno estable.
      id: p.id || `pago-arca-${index}-${Date.now()}`,
      arcaInvoiceId: invoiceId,
    };
  });
  if (changed) updates.paymentHistory = next;
  if (match.releaseInvoiceId ? order.downPaymentArcaInvoiceId === match.releaseInvoiceId : keys.has(DOWN_PAYMENT_KEY)) {
    updates.downPaymentArcaInvoiceId = invoiceId;
  }
  return updates;
}

/**
 * Refleja un comprobante autorizado en la orden/venta (y en la factura, si es
 * una NC). Idempotente: se puede volver a correr si la función murió entre que
 * ARCA autorizó y esto terminó.
 */
async function applyAuthorized(db: Firestore, id: string): Promise<void> {
  const ref = invoiceRef(db, id);
  await db.runTransaction(async (tx) => {
    const inv = toInvoice(await tx.get(ref));
    if (!inv || inv.status !== "authorized" || inv.aplicado) return;

    const facturaRef = inv.kind === "nc" && inv.facturaAsociadaId ? invoiceRef(db, inv.facturaAsociadaId) : null;
    const factura = facturaRef ? toInvoice(await tx.get(facturaRef)) : null;
    const orderSnap = inv.orderId ? await tx.get(db.collection(collections.ORDERS).doc(inv.orderId)) : null;
    const saleSnap = inv.saleId ? await tx.get(db.collection(collections.SALES).doc(inv.saleId)) : null;
    const order = orderSnap?.exists ? ({ id: orderSnap.id, ...orderSnap.data() } as TSourceDoc) : null;
    const sale = saleSnap?.exists ? ({ id: saleSnap.id, ...saleSnap.data() } as TSourceDoc) : null;
    const entry = facturaEntry(inv);

    let anulada = false;
    if (facturaRef && factura) {
      const ncIds = Array.isArray(factura.ncIds) ? factura.ncIds : [];
      const yaContada = ncIds.includes(inv.id);
      const ncTotal = yaContada ? Number(factura.ncTotal) || 0 : round2((Number(factura.ncTotal) || 0) + inv.impTotal);
      anulada = ncTotal >= factura.impTotal - 0.009;
      tx.update(facturaRef, {
        ncIds: yaContada ? ncIds : [...ncIds, inv.id],
        ncTotal,
        anulada,
        ncEnCursoId: factura.ncEnCursoId === inv.id ? null : factura.ncEnCursoId ?? null,
        updatedAt: new Date().toISOString(),
      });
    }
    if (order && orderSnap) {
      tx.update(orderSnap.ref, {
        ...invoicedFields(order, entry),
        ...(inv.kind === "factura" && inv.pagoKeys?.length ? markPayments(order, inv.id, { keys: inv.pagoKeys }) : {}),
        // NC que anula del todo la factura: sus pagos vuelven a quedar disponibles para facturar.
        ...(factura && anulada ? markPayments(order, null, { releaseInvoiceId: factura.id }) : {}),
      });
    }
    if (sale && saleSnap) tx.update(saleSnap.ref, invoicedFields(sale, entry));
    tx.update(ref, { aplicado: true, updatedAt: new Date().toISOString() });
  });
}

// --------------------------------------------------------------------------
// Autorización (reanudable)
// --------------------------------------------------------------------------

export type TEmissionMode =
  /** Emitir: resuelve la reserva pendiente y, si no hay nada autorizado, envía a ARCA. */
  | "send"
  /** Solo resolver: adopta el CAE si ARCA ya lo autorizó; si no, lo descarta sin enviar nada. */
  | "resolve";

/** Esperas entre reintentos dentro del mismo request (el resto lo retoma `reconcile`). */
const RETRY_WAITS_MS = [2_000, 5_000];
const RETRY_BUDGET_MS = 30_000;

async function cbtesAsocFor(db: Firestore, nc: TArcaInvoice): Promise<IVoucher["CbtesAsoc"]> {
  const factura = nc.facturaAsociadaId ? await loadInvoice(invoiceRef(db, nc.facturaAsociadaId)) : null;
  if (!factura?.numero) throw new ArcaEmitError("No se encontró la factura asociada a la nota de crédito", 404);
  return [
    {
      Tipo: factura.cbteTipo,
      PtoVta: factura.puntoVenta,
      Nro: Number(factura.numero),
      Cuit: nc.emisor.cuit,
      CbteFch: factura.fecha.replace(/-/g, ""),
    },
  ];
}

/** Un intento contra ARCA con el lock de numeración tomado; deja el resultado en el registro. */
async function attemptUnderLock(
  db: Firestore,
  client: TEmitClient,
  seen: TArcaInvoice,
  mode: TEmissionMode,
): Promise<TAttemptResult | null> {
  const ref = invoiceRef(db, seen.id);
  const lockKey = `${seen.environment}_${seen.puntoVenta}_${seen.cbteTipo}`;
  return withLock(
    db,
    lockKey,
    async () => {
      // Otro proceso pudo haberlo terminado (o cambiado de tipo) mientras esperábamos el lock.
      const inv = await loadInvoice(ref);
      if (!inv || !isOpen(inv) || inv.cbteTipo !== seen.cbteTipo) return null;

      await ref.update({ status: "pending", updatedAt: new Date().toISOString() });
      let intentos = Number(inv.intentos) || 0;
      let result: TAttemptResult;
      try {
        result = await attemptAuthorize(
          {
            puntoVenta: inv.puntoVenta,
            cbteTipo: inv.cbteTipo,
            receptor: inv.receptor,
            impNeto: inv.impNeto,
            impIVA: inv.impIVA,
            impTotal: inv.impTotal,
            cbtesAsoc: inv.kind === "nc" ? await cbtesAsocFor(db, inv) : undefined,
            reservado: inv.numeroReservado ? { numero: Number(inv.numeroReservado), fecha: inv.fecha } : null,
          },
          {
            billing: client.billing,
            today: todayAR,
            reserve: async (numero, fecha) => {
              intentos += 1;
              await ref.update({ numeroReservado: numero, fecha, intentos, updatedAt: new Date().toISOString() });
            },
          },
          { send: mode === "send" },
        );
      } catch (error) {
        result = {
          status: "error",
          errores: [{ msg: describeArcaError(error) }],
          observaciones: [],
          reintentable: !(error instanceof ArcaEmitError),
        };
      }

      const updatedAt = new Date().toISOString();
      switch (result.status) {
        case "authorized":
          await ref.update(
            clean({
              status: "authorized",
              numero: result.numero,
              numeroFormateado: formatNumeroComprobante(inv.puntoVenta, result.numero),
              fecha: result.fecha,
              cae: result.cae,
              caeVto: result.caeVto ?? null,
              observaciones: result.observaciones,
              errores: [],
              numeroReservado: null,
              reintentable: null,
              updatedAt,
            }),
          );
          break;
        case "rejected":
          await ref.update(
            clean({
              status: "rejected",
              errores: result.errores,
              observaciones: result.observaciones,
              numeroReservado: null,
              reintentable: null,
              updatedAt,
            }),
          );
          break;
        case "void":
          await ref.update({
            status: "rejected",
            errores: [{ msg: "Se descartó: ARCA no llegó a autorizarlo" }],
            observaciones: [],
            numeroReservado: null,
            reintentable: null,
            updatedAt,
          });
          break;
        case "error":
          // La reserva (si hay) se conserva: el próximo intento la resuelve antes de pedir otro número.
          await ref.update(
            clean({
              status: "error",
              errores: result.errores,
              observaciones: result.observaciones,
              reintentable: result.reintentable,
              updatedAt,
            }),
          );
          break;
      }
      return result;
    },
    { busyMessage: "Hay otro comprobante emitiéndose en este momento. Reintentá en unos segundos." },
  );
}

/**
 * Lleva un comprobante hasta un estado final. Se puede llamar las veces que
 * haga falta sobre el mismo registro: primer envío, reintento con el mismo
 * requestId, barrido de comprobantes sin terminar.
 */
export async function processEmission(
  db: Firestore,
  client: TEmitClient,
  id: string,
  mode: TEmissionMode = "send",
): Promise<TArcaInvoice> {
  const ref = invoiceRef(db, id);
  const started = Date.now();
  let retries = 0;

  for (let vuelta = 0; vuelta < 8; vuelta++) {
    const inv = await loadInvoice(ref);
    if (!inv) throw new ArcaEmitError("Comprobante no encontrado", 404);
    if (inv.status === "authorized") {
      if (!inv.aplicado) await applyAuthorized(db, id);
      return (await loadInvoice(ref)) || inv;
    }
    if (inv.status === "rejected") return inv;
    if (inv.environment !== client.ctx.environment) {
      throw new ArcaEmitError(
        `Este comprobante quedó sin terminar en ${inv.environment === "produccion" ? "producción" : "homologación"}: volvé a ese ambiente para resolverlo`,
        409,
      );
    }

    const result = await attemptUnderLock(db, client, inv, mode);
    if (!result) continue; // lo terminó otro proceso: se relee
    if (result.status === "authorized") continue; // se aplica en la próxima vuelta

    if (result.status === "rejected") {
      // ARCA no habilitó al emisor para clase A: se emite Factura M y se recuerda.
      const noHabilitado =
        hasCode(result.errores, ARCA_CODE.NO_HABILITADO) || hasCode(result.observaciones, ARCA_CODE.NO_HABILITADO);
      if (mode === "send" && inv.kind === "factura" && inv.cbteTipo === CBTE_TIPO.FACTURA_A && noHabilitado) {
        await ref.update({
          status: "pending",
          letra: "M",
          cbteTipo: CBTE_TIPO.FACTURA_M,
          leyendas: leyendasFor(inv.receptor.condicion, "M"),
          errores: [],
          observaciones: [],
          updatedAt: new Date().toISOString(),
        });
        await setFacturaM(true, inv.createdBy).catch(() => undefined);
        continue;
      }
      return (await loadInvoice(ref)) || inv;
    }

    if (
      result.status === "error" &&
      mode === "send" &&
      result.reintentable &&
      retries < RETRY_WAITS_MS.length &&
      Date.now() - started < RETRY_BUDGET_MS
    ) {
      await sleep(RETRY_WAITS_MS[retries++]);
      continue;
    }
    return (await loadInvoice(ref)) || inv;
  }
  return (await loadInvoice(ref))!;
}

/**
 * Antes de reservar una operación nueva sobre el mismo documento: resuelve los
 * comprobantes que quedaron sin terminar (adopta el CAE si ARCA ya los
 * autorizó; si no, los descarta). Los que no se puedan resolver ahora (ARCA
 * caído) siguen contando como facturados dentro de la transacción.
 */
async function resolveOpen(db: Firestore, client: TEmitClient, invoices: TArcaInvoice[]): Promise<void> {
  for (const inv of invoices) {
    if (!isOpen(inv) || isRunning(inv)) continue;
    await processEmission(db, client, inv.id, "resolve").catch(() => undefined);
  }
}

function rejectionMessage(inv: TArcaInvoice): string {
  const msgs = [...(inv.errores || []), ...(inv.observaciones || [])]
    .map((m) => (m.code ? `${m.code}: ${m.msg}` : m.msg))
    .filter(Boolean);
  return msgs.length ? msgs.join(" · ") : "ARCA rechazó el comprobante";
}

export function assertAuthorized(inv: TArcaInvoice): TArcaInvoice {
  if (inv.status === "authorized") return inv;
  if (inv.status === "pending") throw new ArcaEmitError("El comprobante se está emitiendo. Reintentá en unos segundos.", 409);
  throw new ArcaEmitError(rejectionMessage(inv), inv.status === "error" ? 502 : 422);
}

// --------------------------------------------------------------------------
// Factura A/B/M
// --------------------------------------------------------------------------

export type TEmitFacturaInput = {
  requestId: string;
  source: TArcaSource;
  sourceId: string;
  receptor: TReceptorInput;
  alcance: TArcaAlcance;
  pagoKeys?: string[];
  monto?: number;
  descripcion?: string;
};

type TInvoiceBase = Omit<TArcaInvoice, "status" | "createdAt" | "updatedAt">;

/** Valida el pedido contra el documento y arma el comprobante. Sin efectos: se corre dentro de la transacción. */
function planFactura(
  input: TEmitFacturaInput,
  linked: TLinkedDocs,
  abiertas: TArcaInvoice[],
  ctx: TEmisionContext,
  uid: string,
): TInvoiceBase {
  const source = input.source === "order" ? linked.order : linked.sale;
  if (!source || source.deleted) throw new ArcaEmitError("No se encontró el documento a facturar", 404);

  const total = documentTotal(input.source, source);
  const facturas: TFactura[] = Array.isArray(source.facturas) ? source.facturas : [];
  const enCurso = round2(abiertas.reduce((sum, inv) => sum + (Number(inv.impTotal) || 0), 0));
  const pending = Math.max(0, round2(total - invoicedNet(facturas) - enCurso));
  const avisoEnCurso = !enCurso
    ? ""
    : abiertas.every(isRunning)
    ? ` Hay otro comprobante por ${money(enCurso)} emitiéndose para este documento: reintentá en unos segundos.`
    : ` Hay un comprobante sin terminar por ${money(enCurso)} (ARCA no confirmó si lo autorizó): reintentá en unos minutos o resolvelo en Administración → Facturación ARCA.`;
  const label = input.source === "order" ? "Orden" : "Venta";
  const docNumber = source.number ? String(source.number) : source.id;
  const lines: any[] = Array.isArray(source.items) ? source.items : [];

  let monto = 0;
  let items: TArcaItem[];
  let pagoKeys: string[] | undefined;
  const descripcion = normalizeConcepto(input.descripcion);
  if (descripcion.length > MAX_CONCEPTO_LEN) {
    throw new ArcaEmitError(`El concepto no puede superar los ${MAX_CONCEPTO_LEN} caracteres`);
  }
  const defaultDesc = `Pago a cuenta ${label} N° ${docNumber}${lines.length ? ` – ${summarizeLines(lines)}` : ""}`;

  switch (input.alcance) {
    case "total":
      if (enCurso) throw new ArcaEmitError(`No se puede facturar el total.${avisoEnCurso}`, 409);
      if (invoicedNet(facturas) > 0.009) {
        throw new ArcaEmitError("El documento ya tiene facturas: facturá el saldo pendiente o un monto libre");
      }
      monto = total;
      // Con un concepto escrito a mano, el detalle de ítems se reemplaza por una sola línea.
      items = descripcion ? buildSingleItem(descripcion, total) : buildTotalItems(lines, total);
      break;
    case "saldo":
      monto = pending;
      items = buildSingleItem(descripcion || `Saldo ${label} N° ${docNumber}`, monto);
      break;
    case "pago": {
      if (input.source !== "order") throw new ArcaEmitError("Solo se pueden facturar pagos de una orden");
      const keys = Array.from(new Set(input.pagoKeys || []));
      if (!keys.length) throw new ArcaEmitError("Elegí al menos un pago");
      const payments = listInvoiceablePayments(source);
      const selected = keys.map((k) => payments.find((p) => p.key === k));
      if (selected.some((p) => !p)) throw new ArcaEmitError("Uno de los pagos ya no existe: recargá la orden", 409);
      if (selected.some((p) => p!.arcaInvoiceId)) throw new ArcaEmitError("Uno de los pagos ya está facturado", 409);
      const tomados = new Set(abiertas.flatMap((inv) => inv.pagoKeys || []));
      if (keys.some((k) => tomados.has(k))) {
        throw new ArcaEmitError("Uno de los pagos ya tiene una factura emitiéndose. Reintentá en unos segundos.", 409);
      }
      monto = round2(selected.reduce((s, p) => s + p!.amount, 0));
      items = buildSingleItem(descripcion || defaultDesc, monto);
      pagoKeys = keys;
      break;
    }
    case "libre":
      monto = round2(Number(input.monto) || 0);
      items = buildSingleItem(descripcion || defaultDesc, monto);
      break;
    default:
      throw new ArcaEmitError("Alcance inválido");
  }

  if (monto <= 0) {
    throw new ArcaEmitError(
      enCurso ? `No queda nada por facturar.${avisoEnCurso}` : "El monto a facturar tiene que ser mayor a cero",
      enCurso ? 409 : 400,
    );
  }
  if (monto > pending + 0.009) {
    throw new ArcaEmitError(
      `El monto (${money(monto)}) supera lo pendiente de facturar (${money(pending)}).${avisoEnCurso}`,
      enCurso ? 409 : 400,
    );
  }

  const receptor = normalizeReceptor(input.receptor, monto, ctx.umbralConsumidorFinal);
  if (receptor.docTipo === DOC_TIPO.CUIT && receptor.docNro === cleanCuit(ctx.cuit)) {
    // ARCA lo rechaza con el error 10069.
    throw new ArcaEmitError("El receptor no puede tener el mismo CUIT que el emisor");
  }
  const claseA = CONDICION_FISCAL[receptor.condicion].letra === "A";
  const letra: TArcaLetra = claseA ? (ctx.facturaM ? "M" : "A") : "B";
  const { neto, iva } = splitIva(monto);

  return {
    id: input.requestId,
    environment: ctx.environment,
    kind: "factura",
    letra,
    cbteTipo: cbteTipoFor(letra, "factura"),
    puntoVenta: ctx.puntoVenta,
    fecha: todayAR(),
    emisor: ctx.emisor,
    receptor,
    alcance: input.alcance,
    ...(pagoKeys ? { pagoKeys } : {}),
    items,
    impNeto: neto,
    impIVA: iva,
    impTotal: monto,
    iva: [{ id: IVA_21.id, baseImp: neto, importe: iva }],
    leyendas: leyendasFor(receptor.condicion, letra),
    orderId: linked.order?.id ?? null,
    saleId: linked.sale?.id ?? null,
    clientId: clientIdOf(source),
    documentNumber: docNumber,
    ncIds: [],
    ncTotal: 0,
    intentos: 0,
    numeroReservado: null,
    aplicado: false,
    createdBy: uid,
  };
}

export async function emitFactura(input: TEmitFacturaInput, uid: string, deps: TEmitDeps = {}): Promise<TArcaInvoice> {
  const db = deps.db ?? getFirestoreAdmin();
  const requestId = assertRequestId(input.requestId);
  const ref = invoiceRef(db, requestId);

  const prev = await loadInvoice(ref);
  if (prev?.status === "rejected" || (prev?.status === "authorized" && prev.aplicado)) return prev;

  const client = deps.client ?? (await defaultClient());
  if (!client.ctx.puntoVenta) throw new ArcaEmitError("Falta configurar el punto de venta en Administración → ARCA", 412);

  if (!prev) {
    if (input.source !== "order" && input.source !== "sale") throw new ArcaEmitError("Origen inválido");
    const sourceId = String(input.sourceId || "");
    if (!sourceId) throw new ArcaEmitError("No se encontró el documento a facturar", 404);
    const sourceRef = db.collection(input.source === "order" ? collections.ORDERS : collections.SALES).doc(sourceId);
    const abiertasQuery = db
      .collection(ARCA_INVOICES_COLLECTION)
      .where(input.source === "order" ? "orderId" : "saleId", "==", sourceId);
    const toAbiertas = (docs: DocumentSnapshot[]) =>
      docs
        .map((d) => toInvoice(d)!)
        .filter((inv) => inv.kind === "factura" && inv.id !== requestId && isOpen(inv));

    await resolveOpen(db, client, toAbiertas((await abiertasQuery.get()).docs));

    await db.runTransaction(async (tx) => {
      if ((await tx.get(ref)).exists) return; // mismo requestId en paralelo: lo retoma processEmission
      const linked = await loadLinkedDocs(
        db,
        input.source === "order" ? { orderId: sourceId } : { saleId: sourceId },
        (r) => tx.get(r),
      );
      const abiertas = toAbiertas((await tx.get(abiertasQuery)).docs);
      const base = planFactura({ ...input, requestId }, linked, abiertas, client.ctx, uid);
      const now = new Date().toISOString();
      tx.create(ref, clean({ ...base, status: "pending", createdAt: now, updatedAt: now }));
      // Escribir el documento serializa los intentos simultáneos sobre la misma orden/venta:
      // el segundo relee y ya encuentra este comprobante en curso.
      tx.update(sourceRef, { arcaIntentoAt: now });
    });
  }

  return processEmission(db, client, requestId, "send");
}

// --------------------------------------------------------------------------
// Nota de crédito A/B/M
// --------------------------------------------------------------------------

export type TEmitNotaCreditoInput = {
  requestId: string;
  facturaId: string;
  monto?: number;
  motivo?: string;
};

export async function emitNotaCredito(
  input: TEmitNotaCreditoInput,
  uid: string,
  deps: TEmitDeps = {},
): Promise<TArcaInvoice> {
  const db = deps.db ?? getFirestoreAdmin();
  const requestId = assertRequestId(input.requestId);
  const ref = invoiceRef(db, requestId);

  const prev = await loadInvoice(ref);
  if (prev?.status === "rejected" || (prev?.status === "authorized" && prev.aplicado)) return prev;

  const client = deps.client ?? (await defaultClient());

  if (!prev) {
    const facturaRef = invoiceRef(db, String(input.facturaId || "-"));

    // Una NC anterior sobre esta factura que quedó sin terminar: se resuelve antes de emitir otra.
    const enCursoId = (await loadInvoice(facturaRef))?.ncEnCursoId;
    if (enCursoId && enCursoId !== requestId) {
      const otra = await loadInvoice(invoiceRef(db, enCursoId));
      if (otra) await resolveOpen(db, client, [otra]);
    }

    await db.runTransaction(async (tx) => {
      if ((await tx.get(ref)).exists) return;
      const factura = toInvoice(await tx.get(facturaRef));
      if (!factura || factura.kind !== "factura" || factura.status !== "authorized") {
        throw new ArcaEmitError("No se encontró la factura autorizada a anular", 404);
      }
      if (factura.anulada) throw new ArcaEmitError("La factura ya está anulada por notas de crédito");
      if (client.ctx.environment !== factura.environment) {
        throw new ArcaEmitError("La factura se emitió en otro ambiente de ARCA (homologación/producción)");
      }
      // Una nota de crédito en curso bloquea emitir otra sobre la misma factura.
      if (factura.ncEnCursoId && factura.ncEnCursoId !== requestId) {
        const otra = toInvoice(await tx.get(invoiceRef(db, factura.ncEnCursoId)));
        if (otra && isOpen(otra)) {
          throw new ArcaEmitError(
            isRunning(otra)
              ? "Ya se está emitiendo una nota de crédito sobre esta factura. Reintentá en unos segundos."
              : "Hay una nota de crédito sin terminar sobre esta factura (ARCA no confirmó si la autorizó): reintentá en unos minutos o resolvela en Administración → Facturación ARCA.",
            409,
          );
        }
      }

      const restante = round2(factura.impTotal - (Number(factura.ncTotal) || 0));
      const monto = input.monto != null && Number(input.monto) > 0 ? round2(Number(input.monto)) : restante;
      if (monto <= 0) throw new ArcaEmitError("El monto de la nota de crédito tiene que ser mayor a cero");
      if (monto > restante + 0.009) {
        throw new ArcaEmitError(`El monto supera lo que queda de la factura (${money(restante)})`);
      }
      const total = Math.abs(monto - restante) < 0.01 && !(Number(factura.ncTotal) > 0);

      const facturaLabel = `${cbteTipoLabel(factura.cbteTipo)} ${factura.numeroFormateado}`;
      const motivo = String(input.motivo || "").trim();
      const items = total ? factura.items : buildSingleItem(motivo || `Ajuste s/ ${facturaLabel}`, monto);
      const { neto, iva } = total ? { neto: factura.impNeto, iva: factura.impIVA } : splitIva(monto);

      const base: TInvoiceBase = {
        id: requestId,
        environment: factura.environment,
        kind: "nc",
        letra: factura.letra,
        cbteTipo: cbteTipoFor(factura.letra, "nc"),
        // Mismo punto de venta que la factura.
        puntoVenta: factura.puntoVenta,
        fecha: todayAR(),
        emisor: client.ctx.emisor,
        receptor: factura.receptor,
        alcance: total ? "total" : "libre",
        items,
        impNeto: neto,
        impIVA: iva,
        impTotal: monto,
        iva: [{ id: IVA_21.id, baseImp: neto, importe: iva }],
        leyendas: factura.leyendas || [],
        orderId: factura.orderId ?? null,
        saleId: factura.saleId ?? null,
        clientId: factura.clientId ?? null,
        documentNumber: factura.documentNumber ?? null,
        facturaAsociadaId: factura.id,
        facturaAsociadaNumero: factura.numeroFormateado ?? null,
        facturaAsociadaCbteTipo: factura.cbteTipo,
        intentos: 0,
        numeroReservado: null,
        aplicado: false,
        createdBy: uid,
      };
      const now = new Date().toISOString();
      tx.create(ref, clean({ ...base, status: "pending", createdAt: now, updatedAt: now }));
      tx.update(facturaRef, { ncEnCursoId: requestId, updatedAt: now });
    });
  }

  return processEmission(db, client, requestId, "send");
}

// --------------------------------------------------------------------------
// Comprobantes sin terminar: listado y barrido
// --------------------------------------------------------------------------

export async function listUnfinished(db: Firestore = getFirestoreAdmin()): Promise<TArcaInvoice[]> {
  const snap = await db.collection(ARCA_INVOICES_COLLECTION).where("status", "in", ["pending", "error"]).get();
  return snap.docs
    .map((d) => toInvoice(d)!)
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
}

export type TReconcileResult = {
  id: string;
  status: TArcaInvoice["status"];
  numero?: string;
  message?: string;
};

/**
 * Retoma los comprobantes que fallaron por una caída de ARCA (o los descarta,
 * con `mode: "resolve"`). Sin `id` barre todos: es lo que corre el barrido
 * periódico. Los que se están emitiendo en este momento se saltean.
 */
export async function reconcile(
  { id, mode = "send" }: { id?: string; mode?: TEmissionMode } = {},
  deps: TEmitDeps = {},
): Promise<TReconcileResult[]> {
  const db = deps.db ?? getFirestoreAdmin();
  const one = id ? await loadInvoice(invoiceRef(db, assertRequestId(id))) : null;
  if (id && !one) throw new ArcaEmitError("Comprobante no encontrado", 404);
  const targets = one ? [one] : await listUnfinished(db);
  if (!targets.length) return [];

  const client = deps.client ?? (await defaultClient());
  const started = Date.now();
  const results: TReconcileResult[] = [];
  for (const inv of targets) {
    if (!isOpen(inv)) continue;
    const skip = (message: string) => results.push({ id: inv.id, status: inv.status, message });
    if (isRunning(inv)) {
      skip("Se está emitiendo en este momento");
      continue;
    }
    if (inv.environment !== client.ctx.environment) {
      skip("Quedó sin terminar en otro ambiente");
      continue;
    }
    // En el barrido no se insiste con los que reintentar no arregla (p. ej. certificado vencido).
    if (!id && mode === "send" && inv.status === "error" && inv.reintentable === false) {
      skip(rejectionMessage(inv));
      continue;
    }
    if (Date.now() - started > 40_000) {
      skip("Queda para la próxima pasada");
      continue;
    }
    try {
      const done = await processEmission(db, client, inv.id, mode);
      results.push({
        id: done.id,
        status: done.status,
        numero: done.numeroFormateado,
        message: done.status === "authorized" ? undefined : rejectionMessage(done),
      });
    } catch (error) {
      results.push({ id: inv.id, status: inv.status, message: error instanceof Error ? error.message : String(error) });
    }
  }
  return results;
}
