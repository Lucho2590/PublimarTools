// Colección en Firestore: "contactSubmissions"
//
// La escribe la web de Banderas (repo BanderasMDP, lib/contactHelpers.ts) cuando
// alguien completa el formulario de "Contactanos". La web NO manda mail: el
// mensaje solo queda acá y se atiende desde Tienda Online > Consultas.
//
// La web crea el doc sin `status`; los campos de seguimiento los agrega esta app.

import { Timestamp } from "firebase/firestore";

/** Sin `status` en el doc = consulta nueva (así llega desde la web). */
export type ContactSubmissionStatus = "new" | "read" | "answered";

export type TContactSubmission = {
  id: string;
  // --- Los escribe la web ---
  name: string;
  email: string;
  phone?: string;
  message: string;
  sessionId?: string;
  timestamp?: Timestamp;
  userAgent?: string;
  referrer?: string;
  // --- Los agrega la app ---
  status?: ContactSubmissionStatus;
  readAt?: Timestamp;
  answeredAt?: Timestamp;
  answeredBy?: string | null;
  answeredVia?: "whatsapp" | "email";
  deleted?: boolean;
  deletedAt?: Timestamp;
};

export const contactSubmissionStatus = (
  s: Pick<TContactSubmission, "status">
): ContactSubmissionStatus => s.status ?? "new";
