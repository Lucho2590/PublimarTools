// Llamadas a la API del Perfil de empresa de Google.
// - Cuentas:   mybusinessaccountmanagement v1
// - Locales:   mybusinessbusinessinformation v1
// - Reseñas:   mybusiness v4 (las reseñas siguen viviendo en la v4)
// Las tres necesitan que Google haya aprobado el acceso del proyecto de Google
// Cloud; antes de eso responden 403/429 y lo traducimos a un mensaje claro.

import { TGoogleLocationOption } from "@/types/googleReviews";

export class GoogleApiError extends Error {
  constructor(message: string, public status: number, public notApproved = false) {
    super(message);
  }
}

async function gget<T>(url: string, accessToken: string): Promise<T> {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const raw: string = data?.error?.message || `HTTP ${res.status}`;
    // Sin acceso aprobado: la API no está habilitada o tiene cuota 0.
    const notApproved =
      res.status === 429 ||
      (res.status === 403 &&
        /has not been used|is disabled|SERVICE_DISABLED|quota/i.test(
          raw + JSON.stringify(data?.error?.details ?? "")
        ));
    if (notApproved) {
      throw new GoogleApiError(
        "Google todavía no habilitó la API del Perfil de empresa para este proyecto (falta que aprueben el pedido de acceso, o hay que activar las APIs en Google Cloud).",
        res.status,
        true
      );
    }
    if (res.status === 403) {
      throw new GoogleApiError(
        "La cuenta de Google conectada no tiene permiso sobre ese perfil de empresa.",
        res.status
      );
    }
    throw new GoogleApiError(`Google respondió con un error: ${raw}`, res.status);
  }
  return data as T;
}

type TAccount = { name: string; accountName?: string; type?: string };
type TLocation = {
  name: string;
  title?: string;
  storefrontAddress?: { addressLines?: string[]; locality?: string };
  metadata?: { placeId?: string; mapsUri?: string; newReviewUri?: string };
};

export async function listAccounts(accessToken: string): Promise<TAccount[]> {
  const out: TAccount[] = [];
  let pageToken = "";
  for (let i = 0; i < 10; i++) {
    const url = new URL("https://mybusinessaccountmanagement.googleapis.com/v1/accounts");
    url.searchParams.set("pageSize", "20");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const data = await gget<{ accounts?: TAccount[]; nextPageToken?: string }>(url.toString(), accessToken);
    out.push(...(data.accounts ?? []));
    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }
  return out;
}

export async function listLocations(accessToken: string, accountName: string): Promise<TLocation[]> {
  const out: TLocation[] = [];
  let pageToken = "";
  for (let i = 0; i < 10; i++) {
    const url = new URL(
      `https://mybusinessbusinessinformation.googleapis.com/v1/${accountName}/locations`
    );
    url.searchParams.set("readMask", "name,title,storefrontAddress,metadata");
    url.searchParams.set("pageSize", "100");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const data = await gget<{ locations?: TLocation[]; nextPageToken?: string }>(url.toString(), accessToken);
    out.push(...(data.locations ?? []));
    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }
  return out;
}

/** Todos los locales de todas las cuentas a las que tiene acceso el usuario. */
export async function listAllLocations(accessToken: string): Promise<TGoogleLocationOption[]> {
  const accounts = await listAccounts(accessToken);
  const options: TGoogleLocationOption[] = [];
  for (const acc of accounts) {
    const locations = await listLocations(accessToken, acc.name);
    for (const loc of locations) {
      options.push({
        accountName: acc.name,
        accountLabel: acc.accountName || acc.name,
        // La v1 devuelve "locations/123"; para la v4 de reseñas va con la cuenta.
        locationName: `${acc.name}/${loc.name}`,
        title: loc.title || "Sin nombre",
        address: [
          ...(loc.storefrontAddress?.addressLines ?? []),
          loc.storefrontAddress?.locality,
        ]
          .filter(Boolean)
          .join(", "),
      });
    }
  }
  return options;
}

/** Datos públicos del local (links de Maps y de "escribir reseña"). */
export async function getLocationMetadata(accessToken: string, locationName: string) {
  // locationName = "accounts/X/locations/Y" → la v1 usa solo "locations/Y".
  const v1Name = locationName.slice(locationName.indexOf("locations/"));
  const url = new URL(`https://mybusinessbusinessinformation.googleapis.com/v1/${v1Name}`);
  url.searchParams.set("readMask", "name,title,metadata");
  const loc = await gget<TLocation>(url.toString(), accessToken);
  return {
    title: loc.title ?? null,
    mapsUrl: loc.metadata?.mapsUri ?? null,
    newReviewUrl: loc.metadata?.newReviewUri ?? null,
  };
}

export type TApiReview = {
  name: string;
  reviewId: string;
  reviewer?: { profilePhotoUrl?: string; displayName?: string; isAnonymous?: boolean };
  starRating?: "STAR_RATING_UNSPECIFIED" | "ONE" | "TWO" | "THREE" | "FOUR" | "FIVE";
  comment?: string;
  createTime?: string;
  updateTime?: string;
  reviewReply?: { comment?: string; updateTime?: string };
};

const MAX_REVIEW_PAGES = 40; // 40 × 50 = 2000 reseñas

/**
 * Trae todas las reseñas del local. `complete` es false si se cortó por el
 * tope de páginas (en ese caso no hay que borrar las que "faltan").
 */
export async function listAllReviews(accessToken: string, locationName: string) {
  const reviews: TApiReview[] = [];
  let averageRating: number | null = null;
  let totalReviewCount = 0;
  let pageToken = "";
  let complete = false;
  for (let i = 0; i < MAX_REVIEW_PAGES; i++) {
    const url = new URL(`https://mybusiness.googleapis.com/v4/${locationName}/reviews`);
    url.searchParams.set("pageSize", "50");
    url.searchParams.set("orderBy", "updateTime desc");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const data = await gget<{
      reviews?: TApiReview[];
      averageRating?: number;
      totalReviewCount?: number;
      nextPageToken?: string;
    }>(url.toString(), accessToken);
    reviews.push(...(data.reviews ?? []));
    if (typeof data.averageRating === "number") averageRating = data.averageRating;
    if (typeof data.totalReviewCount === "number") totalReviewCount = data.totalReviewCount;
    if (!data.nextPageToken) {
      complete = true;
      break;
    }
    pageToken = data.nextPageToken;
  }
  return { reviews, averageRating, totalReviewCount, complete };
}
