// Cliente de los web services de ARCA (WSAA + WSFEv1 + padrón constancia de
// inscripción) sobre @arcasdk/core. El ticket de acceso WSAA lo maneja
// `ticket.ts` (guardado en Firestore, un login a la vez).

import { Arca } from "@arcasdk/core";
import { getEmisionContext, type TEmisionContext } from "./config";
import { ManagedTicketStorage } from "./ticket";

export { describeArcaError } from "./errors";

export type TArcaClient = {
  arca: Arca;
  ctx: TEmisionContext;
};

export async function getArcaClient(): Promise<TArcaClient> {
  const ctx = await getEmisionContext();
  const arca = new Arca({
    production: ctx.environment === "produccion",
    cuit: Number(ctx.cuit),
    cert: ctx.certPem,
    key: ctx.keyPem,
    ticketStorage: new ManagedTicketStorage(ctx),
  });
  return { arca, ctx };
}
