// Pedido de reseña por WhatsApp: link + mensaje armado.
import { TGoogleReviewsSummary } from "@/types/googleReviews";

/** Link para dejar reseña: el cargado a mano o, si no, el que informa Google. */
export function effectiveReviewUrl(summary: Partial<TGoogleReviewsSummary> | null | undefined): string {
  return (summary?.reviewUrl || summary?.googleReviewUrl || "").trim();
}

const firstName = (name: string | undefined | null) =>
  (name || "").trim().split(/\s+/)[0] || "";

export function reviewRequestMessage(clientName: string | undefined | null, url: string): string {
  const name = firstName(clientName);
  return (
    `¡Hola${name ? ` ${name}` : ""}! 👋 Gracias por tu compra en La Casa de las Banderas.\n\n` +
    `Si te gustó la atención, ¿nos dejarías una reseña en Google? Son 30 segundos y nos ayuda muchísimo 🙏\n\n` +
    url
  );
}

/** Acepta links de Google (g.page, maps, search.google.com/local/writereview...). */
export function looksLikeGoogleReviewUrl(url: string): boolean {
  try {
    const u = new URL(url.trim());
    return u.protocol === "https:" && /(^|\.)(google\.[a-z.]+|g\.page|goo\.gl|maps\.app\.goo\.gl)$/i.test(u.hostname);
  } catch {
    return false;
  }
}
