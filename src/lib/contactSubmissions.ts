import {
  Firestore,
  collection,
  getDocs,
  limit,
  orderBy,
  query,
} from "firebase/firestore";
import collections from "@/lib/collections";
import { isDeleted } from "@/lib/softDelete";
import { whatsappNumber } from "@/lib/phone";
import {
  TContactSubmission,
  contactSubmissionStatus,
} from "@/types/contactSubmission";

/** Tope de consultas que se leen para el badge (las más recientes). */
const BADGE_SCAN_LIMIT = 100;

/**
 * Cuenta las consultas nuevas (sin leer) del formulario de la web.
 *
 * La web crea el doc sin `status`, y Firestore no puede filtrar por "campo
 * ausente", así que no sirve un `where("status", "==", "new")` + count. Se leen
 * las últimas BADGE_SCAN_LIMIT y se cuentan en el cliente (es una colección
 * chica: una consulta vieja sin leer fuera de ese rango no suma al badge).
 */
export async function countNewContactSubmissions(
  firestore: Firestore
): Promise<number> {
  const snap = await getDocs(
    query(
      collection(firestore, collections.CONTACT_SUBMISSIONS),
      orderBy("timestamp", "desc"),
      limit(BADGE_SCAN_LIMIT)
    )
  );
  return snap.docs.filter((d) => {
    const data = d.data() as TContactSubmission;
    return !isDeleted(data) && contactSubmissionStatus(data) === "new";
  }).length;
}

/** Número para wa.me (ver whatsappNumber en lib/phone). */
export const contactWhatsappNumber = whatsappNumber;
