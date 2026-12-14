// Clasificación de errores de ARCA: cuáles se reintentan y cuáles no.
// Sin dependencias: lo usan el login (WSAA) y la emisión (WSFEv1).

import type { TArcaMessage } from "@/types/arca";

export const ARCA_CODE = {
  /** El CUIT no está habilitado a emitir ese tipo de comprobante (p. ej. clase A → hay que emitir M). */
  NO_HABILITADO: 10000,
  PUNTO_VENTA_INEXISTENTE: 10005,
  /** Número o fecha fuera de correlatividad. */
  CORRELATIVIDAD: 10016,
  /** Número ya usado. */
  DUPLICADO: 10048,
  RECEPTOR_IGUAL_EMISOR: 10069,
} as const;

/** Errores internos de ARCA (aplicación, base de datos, autenticación): se reintentan. */
const TRANSIENT_CODES = new Set<number>([500, 501, 502, 503, ARCA_CODE.CORRELATIVIDAD]);

/** ARCA rechazó porque ese número ya no está libre: hay que consultar antes de pedir otro. */
const NUMBER_TAKEN_CODES = new Set<number>([ARCA_CODE.CORRELATIVIDAD, ARCA_CODE.DUPLICADO]);

/** Texto completo de un error de red/SOAP (mensaje + fault), para clasificarlo. */
export function errorText(error: unknown): string {
  if (error == null) return "";
  if (typeof error === "string") return error;
  const e = error as Record<string, any>;
  const parts: string[] = [];
  if (typeof e.message === "string") parts.push(e.message);
  if (e.code != null) parts.push(String(e.code));
  for (const extra of [e.faultcode, e.faultstring, e.root?.Envelope?.Body?.Fault, e.cause?.message, e.cause?.code]) {
    if (extra == null) continue;
    try {
      parts.push(typeof extra === "string" ? extra : JSON.stringify(extra));
    } catch {
      // objeto no serializable: se ignora
    }
  }
  return parts.join(" | ");
}

/** WSAA ya emitió un ticket que sigue vigente: no hay que pedir otro, hay que reusar el guardado. */
export function isAlreadyAuthenticated(error: unknown): boolean {
  return /alreadyAuthenticated|ya posee un TA valido/i.test(errorText(error));
}

/** Falla de login que no se arregla reintentando: certificado vencido, cruzado de ambiente o sin habilitar. */
export function isLoginFailure(error: unknown): boolean {
  if (isAlreadyAuthenticated(error)) return false;
  return /cms\.|wsaa\.LoginFault|LoginFault|coe\.notAuthorized|notAuthorized|Computador no autorizado|certificado (bloqueado|vencido|no emitido)/i.test(
    errorText(error),
  );
}

export function isNetworkFailure(error: unknown): boolean {
  return /ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|EPIPE|socket hang up|timeout|timed out|aborted|\b50[0-4]\b|empty response|Unexpected (end|token)/i.test(
    errorText(error),
  );
}

/** Excepción (sin respuesta de negocio de ARCA): ¿vale la pena reintentar? */
export function isRetryableException(error: unknown): boolean {
  return !isLoginFailure(error);
}

export const hasCode = (messages: TArcaMessage[] | undefined, code: number): boolean =>
  (messages || []).some((m) => Number(m.code) === code);

/** Rechazo de ARCA que se resuelve reintentando (correlatividad por fecha, caída interna). */
export function isTransientRejection(messages: TArcaMessage[]): boolean {
  return messages.length > 0 && messages.every((m) => m.code != null && TRANSIENT_CODES.has(Number(m.code)));
}

export function isNumberTakenRejection(messages: TArcaMessage[]): boolean {
  return messages.some((m) => m.code != null && NUMBER_TAKEN_CODES.has(Number(m.code)));
}

/** Mensaje legible para errores de red/SOAP de ARCA. */
export function describeArcaError(error: unknown): string {
  const text = errorText(error);
  const msg = error instanceof Error ? error.message : String(error);
  if (isAlreadyAuthenticated(error)) {
    return "ARCA indica que ya hay un ticket de acceso vigente que la app no tiene guardado. Vence solo (como mucho en 12 horas); reintentá más tarde.";
  }
  if (/cms\.cert\.untrusted/i.test(text)) {
    return "ARCA no reconoce el certificado: es de otro ambiente (homologación y producción usan certificados distintos) o no lo emitió ARCA.";
  }
  if (/cms\.|LoginFault|certificado (bloqueado|vencido|no emitido)/i.test(text)) {
    return "ARCA rechazó el certificado: no fue emitido por ARCA para este ambiente, está vencido o fue revocado.";
  }
  if (/notAuthorized|no autorizado|Computador no autorizado/i.test(text)) {
    return "El certificado no está autorizado para este servicio en ARCA (revisá la relación en el Administrador de Relaciones de Clave Fiscal; tarda unos minutos en impactar).";
  }
  if (isNetworkFailure(error)) {
    return "ARCA no respondió a tiempo. Reintentá en unos minutos.";
  }
  return msg;
}
