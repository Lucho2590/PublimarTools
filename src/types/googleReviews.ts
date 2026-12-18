// Reseñas del Perfil de empresa de Google (Google Business Profile).
// Los docs de `googleReviews` y `googleReviewsSummary/main` son públicos: los
// lee también la web de Banderas (misma base). La conexión con Google
// (`googleIntegration/main`, con el token cifrado) es solo del servidor.

/** `googleReviews/{reviewId}` — copia de una reseña de Google. */
export type TGoogleReview = {
  id: string;
  reviewId: string;
  /** "accounts/…/locations/…" de Google. */
  locationName: string;
  /** 1 a 5 (0 si Google no la informa). */
  rating: number;
  /** Texto original (sin la traducción automática de Google). Puede venir vacío. */
  comment: string;
  reviewerName: string;
  reviewerPhotoUrl: string | null;
  isAnonymous: boolean;
  createTime: unknown;
  updateTime: unknown;
  /** Respuesta del negocio, si la hay. */
  reply: { comment: string; updateTime: unknown } | null;
  /**
   * Si la web la muestra. Al entrar por primera vez se prende sola si tiene
   * 4-5 estrellas y texto; después la decide el equipo y la sincronización no
   * la pisa.
   */
  showOnWeb: boolean;
  syncedAt: unknown;
};

/** `googleReviewsSummary/main` — resumen público del perfil. */
export type TGoogleReviewsSummary = {
  averageRating: number | null;
  totalReviewCount: number;
  /** Nombre del local en Google. */
  locationTitle: string | null;
  /** Ficha del local en Google Maps. */
  mapsUrl: string | null;
  /** Link "Escribir una reseña" que informa Google. */
  googleReviewUrl: string | null;
  /** Link cargado a mano (tiene prioridad sobre el de Google). */
  reviewUrl: string | null;
  lastSyncAt: unknown;
};

/** Estado de la conexión que la API le devuelve a la pantalla (sin tokens). */
export type TGoogleReviewsStatus = {
  /** Faltan variables de entorno del servidor. */
  missingEnv: string[];
  /** URI de redirección que hay que cargar en Google Cloud (la de este dominio). */
  redirectUri: string;
  /** La de producción (Vercel), si se conoce. */
  productionRedirectUri: string | null;
  connected: boolean;
  email: string | null;
  locationName: string | null;
  locationTitle: string | null;
  lastSyncAt: string | null;
  lastSyncError: string | null;
  /** El usuario puede conectar/desconectar (admin o superuser). */
  canManage: boolean;
};

export type TGoogleLocationOption = {
  accountName: string;
  accountLabel: string;
  locationName: string;
  title: string;
  address: string;
};
