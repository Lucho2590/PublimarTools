// Un intento de autorización contra WSFEv1, con numeración sin duplicados.
//
// El riesgo real es que ARCA autorice y la respuesta se pierda: un reintento
// ingenuo pide "último + 1" otra vez y emite un segundo comprobante legal por
// lo mismo. Por eso:
//   1. Se pide FECompUltimoAutorizado, se suma 1 y ese número se GUARDA en el
//      registro del comprobante antes de enviar (`deps.reserve`).
//   2. Se envía FECAESolicitar con ese número explícito.
//   3. Todo reintento arranca resolviendo la reserva: si el último autorizado
//      ya alcanzó ese número, se consulta (FECompConsultar) y, si coincide con
//      lo que se quiso emitir (fecha, importe y documento), se adopta ese CAE.
//      Si el último autorizado todavía es menor, el número no se usó.
//
// Se llama siempre con el lock de numeración tomado (punto de venta + tipo).
// No toca Firestore: la persistencia entra por `deps`, así se puede probar.

// IVoucher choca con otro tipo homónimo en el barrel del SDK: se importa directo.
import type { IVoucher } from "@arcasdk/core/lib/domain/types/voucher.types";
import type { TArcaMessage, TArcaReceptor } from "@/types/arca";
import { CONCEPTO_PRODUCTOS, IVA_21 } from "../constants";
import {
  describeArcaError,
  isNumberTakenRejection,
  isRetryableException,
  isTransientRejection,
} from "./errors";

type TVoucherInfo = {
  codAutorizacion?: string | number;
  fchVto?: string;
  resultado?: string;
  docTipo?: number | string;
  docNro?: number | string;
  cbteFch?: string;
  impTotal?: number | string;
};

/** Lo que se usa de `arca.electronicBillingService`. */
export type TBillingPort = {
  getLastVoucher(puntoVenta: number, cbteTipo: number): Promise<{ cbteNro?: number; errors?: { err?: unknown } }>;
  createVoucher(voucher: IVoucher): Promise<{ response?: any; cae?: string; caeFchVto?: string }>;
  getVoucherInfo(numero: number, puntoVenta: number, cbteTipo: number): Promise<TVoucherInfo | null>;
};

export type TAttemptInput = {
  puntoVenta: number;
  cbteTipo: number;
  receptor: TArcaReceptor;
  impNeto: number;
  impIVA: number;
  impTotal: number;
  cbtesAsoc?: IVoucher["CbtesAsoc"];
  /** Número reservado en un intento anterior, todavía sin confirmar. */
  reservado?: { numero: number; fecha: string } | null;
};

export type TAttemptDeps = {
  billing: TBillingPort;
  /** Hoy en Argentina, YYYY-MM-DD. */
  today: () => string;
  /** Guarda el número (y la fecha) en el registro ANTES de enviar a ARCA. */
  reserve: (numero: number, fecha: string) => Promise<void>;
};

export type TAttemptResult =
  | {
      status: "authorized";
      numero: number;
      fecha: string;
      cae: string;
      caeVto?: string;
      observaciones: TArcaMessage[];
      /** true: el CAE salió de consultar un intento anterior, no de este envío. */
      adoptado?: boolean;
    }
  /** Rechazo definitivo: el número no se usó. */
  | { status: "rejected"; errores: TArcaMessage[]; observaciones: TArcaMessage[] }
  /** Sin respuesta clara: la reserva (si hay) se conserva para el próximo intento. */
  | { status: "error"; errores: TArcaMessage[]; observaciones: TArcaMessage[]; reintentable: boolean }
  /** Solo con `send: false`: no hay nada autorizado en ARCA para este comprobante. */
  | { status: "void" };

const asArray = <T>(v: T | T[] | null | undefined): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);

const yyyymmddToIso = (s?: string) =>
  s && /^\d{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : s || undefined;

const toMessages = (list: unknown): TArcaMessage[] =>
  asArray(list as Record<string, unknown> | Record<string, unknown>[])
    .filter(Boolean)
    .map((m) => {
      const code = m.Code ?? m.code;
      return { code: code != null ? Number(code) : undefined, msg: String(m.Msg ?? m.msg ?? "") };
    });

const failure = (error: unknown): TAttemptResult => ({
  status: "error",
  errores: [{ msg: describeArcaError(error) }],
  observaciones: [],
  reintentable: isRetryableException(error),
});

/** ¿El comprobante que ARCA tiene con ese número es el que quisimos emitir? */
function isOurs(info: TVoucherInfo | null, input: TAttemptInput, fecha: string): info is TVoucherInfo {
  if (!info?.codAutorizacion) return false;
  if (info.resultado && info.resultado !== "A") return false;
  if (Math.abs(Number(info.impTotal) - input.impTotal) >= 0.01) return false;
  if (String(Number(info.docNro)) !== String(Number(input.receptor.docNro))) return false;
  if (info.docTipo != null && Number(info.docTipo) !== Number(input.receptor.docTipo)) return false;
  if (info.cbteFch && String(info.cbteFch) !== fecha.replace(/-/g, "")) return false;
  return true;
}

const adopt = (info: TVoucherInfo, numero: number, fecha: string): TAttemptResult => ({
  status: "authorized",
  numero,
  fecha,
  cae: String(info.codAutorizacion),
  caeVto: yyyymmddToIso(info.fchVto),
  observaciones: [],
  adoptado: true,
});

/**
 * @param send false = solo resolver: adopta el CAE si ARCA ya autorizó el número
 *   reservado y, si no, devuelve "void" sin enviar nada.
 */
export async function attemptAuthorize(
  input: TAttemptInput,
  deps: TAttemptDeps,
  { send = true }: { send?: boolean } = {},
): Promise<TAttemptResult> {
  const { billing } = deps;
  const { puntoVenta, cbteTipo } = input;

  if (!send && !input.reservado) return { status: "void" };

  // 1. Último autorizado. También valida la cadena completa: login, habilitación y punto de venta.
  let ultimo: number;
  try {
    const last = await billing.getLastVoucher(puntoVenta, cbteTipo);
    const errs = toMessages(last.errors?.err);
    if (errs.length) {
      // Con una reserva sin resolver no se puede dar el comprobante por rechazado.
      if (input.reservado || isTransientRejection(errs)) {
        return { status: "error", errores: errs, observaciones: [], reintentable: isTransientRejection(errs) };
      }
      return { status: "rejected", errores: errs, observaciones: [] };
    }
    ultimo = Number(last.cbteNro) || 0;
  } catch (error) {
    return failure(error);
  }

  // 2. Resolver la reserva de un intento anterior.
  if (input.reservado) {
    const { numero, fecha } = input.reservado;
    if (ultimo >= numero) {
      // Ese número ya está usado en ARCA: ¿por nuestro comprobante?
      let info: TVoucherInfo | null;
      try {
        info = await billing.getVoucherInfo(numero, puntoVenta, cbteTipo);
      } catch (error) {
        return failure(error);
      }
      if (isOurs(info, input, fecha)) return adopt(info, numero, fecha);
      if (!info) {
        return {
          status: "error",
          errores: [{ msg: `ARCA no devolvió los datos del comprobante ${numero} para confirmar si es este` }],
          observaciones: [],
          reintentable: true,
        };
      }
      // Lo usó otro comprobante: el nuestro no llegó a autorizarse.
    }
    // ultimo < numero: ARCA nunca autorizó ese número. La reserva queda sin efecto.
    if (!send) return { status: "void" };
  }

  // 3. Reservar el siguiente y enviar.
  const numero = ultimo + 1;
  const fecha = deps.today();
  await deps.reserve(numero, fecha);

  const voucher: IVoucher = {
    CantReg: 1,
    PtoVta: puntoVenta,
    CbteTipo: cbteTipo,
    Concepto: CONCEPTO_PRODUCTOS,
    DocTipo: input.receptor.docTipo,
    DocNro: Number(input.receptor.docNro),
    CbteDesde: numero,
    CbteHasta: numero,
    CbteFch: fecha.replace(/-/g, ""),
    ImpTotal: input.impTotal,
    ImpTotConc: 0,
    ImpNeto: input.impNeto,
    ImpOpEx: 0,
    ImpIVA: input.impIVA,
    ImpTrib: 0,
    MonId: "PES",
    MonCotiz: 1,
    CondicionIVAReceptorId: input.receptor.condicionIvaReceptorId,
    Iva: [{ Id: IVA_21.id, BaseImp: input.impNeto, Importe: input.impIVA }],
    ...(input.cbtesAsoc?.length ? { CbtesAsoc: input.cbtesAsoc } : {}),
  };

  let result: Awaited<ReturnType<TBillingPort["createVoucher"]>>;
  try {
    result = await billing.createVoucher(voucher);
  } catch (error) {
    // Sin respuesta: pudo haberse autorizado igual. Se consulta antes de fallar.
    try {
      const info = await billing.getVoucherInfo(numero, puntoVenta, cbteTipo);
      if (isOurs(info, input, fecha)) return adopt(info, numero, fecha);
    } catch {
      // queda la reserva: lo resuelve el próximo intento
    }
    return failure(error);
  }

  const resp = result.response || {};
  const det = asArray(resp.FeDetResp?.FECAEDetResponse)[0] as Record<string, any> | undefined;
  // Algunos rechazos (el 10000) llegan solo en las observaciones del detalle.
  const observaciones = toMessages(det?.Observaciones?.Obs);
  const errores = toMessages(resp.Errors?.Err);
  const cae = result.cae || det?.CAE;

  if (det?.Resultado === "A" && cae && !errores.length) {
    return {
      status: "authorized",
      numero,
      fecha,
      cae: String(cae),
      caeVto: yyyymmddToIso(result.caeFchVto || det?.CAEFchVto),
      observaciones,
    };
  }

  const todos = [...errores, ...observaciones];
  if (isNumberTakenRejection(todos)) {
    // Número tomado o fuera de correlatividad: puede ser un intento nuestro anterior.
    try {
      const info = await billing.getVoucherInfo(numero, puntoVenta, cbteTipo);
      if (isOurs(info, input, fecha)) return adopt(info, numero, fecha);
    } catch (error) {
      return failure(error);
    }
    return { status: "error", errores: todos, observaciones: [], reintentable: true };
  }
  if (!det && !todos.length) {
    // Respuesta vacía: no se sabe si ARCA lo procesó.
    return {
      status: "error",
      errores: [{ msg: "ARCA devolvió una respuesta vacía" }],
      observaciones: [],
      reintentable: true,
    };
  }
  if (errores.length && isTransientRejection(errores)) {
    return { status: "error", errores, observaciones, reintentable: true };
  }
  return {
    status: "rejected",
    errores: errores.length ? errores : [{ msg: "ARCA rechazó el comprobante" }],
    observaciones,
  };
}
