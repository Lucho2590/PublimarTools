// Ticket de acceso (TA) de WSAA. ARCA emite UN solo TA por certificado y
// servicio, dura ~12 h, y mientras esté vigente rechaza otro login con
// `coe.alreadyAuthenticated`. Por eso:
//   - el TA se guarda (cifrado) en Firestore, nunca en memoria del proceso;
//   - hay un solo login a la vez (lock), releyendo el TA bajo el lock;
//   - se renueva 5 minutos antes de vencer;
//   - si ARCA responde alreadyAuthenticated, se reusa el guardado;
//   - el TA guardado NUNCA se borra para forzar otro: el login fallaría y no
//     se podría facturar hasta que venza.
// El token y el sign no se loguean en ningún lado.

import { createHash } from "crypto";
import { AccessTicket, type ArcaServiceName, type ITicketStoragePort } from "@arcasdk/core";
import { AuthRepository } from "@arcasdk/core/lib/infrastructure/repositories/auth/auth.repository";
import { getFirestoreAdmin } from "@/lib/apiAuth";
import type { TArcaEnvironment } from "@/types/arca";
import { ARCA_CONFIG_COLLECTION, ticketDocId } from "./config";
import { isAlreadyAuthenticated } from "./errors";
import { withLock } from "./lock";
import { decryptSecret, encryptSecret } from "./secretBox";

/** Se pide un TA nuevo cuando al guardado le queda menos que esto. */
export const TICKET_RENEW_MARGIN_MS = 5 * 60_000;
/** Si ARCA no da uno nuevo, el guardado se sigue usando mientras le quede más que esto. */
export const TICKET_MIN_REUSE_MS = 60_000;

export type TStoredTicket = {
  ticket: AccessTicket;
  /** Milisegundos que le quedan de vida. */
  msLeft: number;
  /** false si se emitió con otro certificado (se cambió el certificado del ambiente). */
  sameCert: boolean;
};

export type TTicketDeps = {
  read: () => Promise<TStoredTicket | null>;
  save: (ticket: AccessTicket) => Promise<void>;
  login: () => Promise<AccessTicket>;
  /** Ejecuta `fn` con el lock de login tomado. */
  lock: <T>(fn: () => Promise<T>) => Promise<T>;
};

const isFresh = (s: TStoredTicket | null): boolean => !!s && s.sameCert && s.msLeft > TICKET_RENEW_MARGIN_MS;

/** Devuelve un TA vigente: el guardado si alcanza, o uno nuevo pedido bajo lock. */
export async function ensureAccessTicket(deps: TTicketDeps): Promise<AccessTicket> {
  const stored = await deps.read();
  if (stored && isFresh(stored)) return stored.ticket;

  return deps.lock(async () => {
    // Otra instancia pudo haber hecho el login mientras esperábamos el lock.
    const again = await deps.read();
    if (again && isFresh(again)) return again.ticket;
    try {
      const ticket = await deps.login();
      await deps.save(ticket);
      return ticket;
    } catch (error) {
      if (isAlreadyAuthenticated(error) && again && again.msLeft > TICKET_MIN_REUSE_MS) return again.ticket;
      throw error;
    }
  });
}

const certFingerprint = (certPem: string) => createHash("sha256").update(certPem.trim()).digest("hex").slice(0, 32);

export type TTicketContext = {
  environment: TArcaEnvironment;
  cuit: string;
  certPem: string;
  keyPem: string;
};

function firestoreDeps(ctx: TTicketContext, service: ArcaServiceName): TTicketDeps {
  const db = getFirestoreAdmin();
  const ref = db.collection(ARCA_CONFIG_COLLECTION).doc(ticketDocId(ctx.environment, service));
  const fp = certFingerprint(ctx.certPem);
  return {
    read: async () => {
      const snap = await ref.get();
      const data = snap.exists ? snap.data() : undefined;
      if (!data?.enc) return null;
      try {
        const ticket = AccessTicket.create(JSON.parse(decryptSecret(data.enc)));
        return {
          ticket,
          msLeft: ticket.getExpiration().getTime() - Date.now(),
          // Los tickets guardados antes de registrar el certificado se toman como del actual.
          sameCert: !data.certFp || data.certFp === fp,
        };
      } catch {
        return null;
      }
    },
    save: async (ticket) => {
      await ref.set({
        enc: encryptSecret(JSON.stringify(ticket.toLoginCredentials())),
        expiresAt: ticket.getExpiration().toISOString(),
        savedAt: new Date().toISOString(),
        certFp: fp,
      });
    },
    login: () =>
      // handleTicket: el SDK no guarda nada por su cuenta; el TA lo maneja esta capa.
      new AuthRepository({
        cert: ctx.certPem,
        key: ctx.keyPem,
        cuit: Number(ctx.cuit),
        production: ctx.environment === "produccion",
        handleTicket: true,
      }).requestLogin(service),
    lock: (fn) =>
      withLock(db, `wsaa_${ctx.environment}_${service}`, fn, {
        waitMs: 30_000,
        busyMessage: "Se está renovando el acceso a ARCA. Reintentá en unos segundos.",
      }),
  };
}

/**
 * Almacenamiento de tickets para el SDK. El SDK pide el TA antes de cada
 * llamada: `get` siempre devuelve uno vigente (o falla con el error de login),
 * así que el SDK nunca hace su propio login ni guarda/borra nada.
 */
export class ManagedTicketStorage implements ITicketStoragePort {
  constructor(private readonly ctx: TTicketContext) {}

  get(service: ArcaServiceName): Promise<AccessTicket | null> {
    return ensureAccessTicket(firestoreDeps(this.ctx, service));
  }

  async save(): Promise<void> {
    // Lo guarda ensureAccessTicket.
  }

  async delete(): Promise<void> {
    // El TA guardado no se borra nunca (ver arriba).
  }
}
