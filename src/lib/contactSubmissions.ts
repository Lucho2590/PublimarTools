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
import { onlyDigits, phoneMatchKey } from "@/lib/phone";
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

/**
 * Número para wa.me a partir de lo que la persona tipeó en el formulario
 * ("223 541-6600", "0223 15 541-6600", "+54 9 223 5416600"...). Si es un número
 * argentino (10 dígitos con característica) se arma como móvil AR (549...).
 * Devuelve "" si no hay un teléfono utilizable.
 */
export function contactWhatsappNumber(phone: string | undefined | null): string {
  const digits = onlyDigits(phone);
  if (digits.length < 8) return "";
  // Otro país con código explícito (+598..., etc.): se respeta tal cual.
  if (String(phone).trim().startsWith("+") && !digits.startsWith("54")) {
    return digits;
  }
  const key = phoneMatchKey(phone);
  return key.length === 10 ? `549${key}` : digits;
}
